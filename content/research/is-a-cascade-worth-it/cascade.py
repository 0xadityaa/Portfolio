"""Simulate a two-model cascade on answers that already exist: no model is run here except the tokenizer.

usage: python cascade.py SRC_RESULTS_DIR OUT_DIR
  SRC_RESULTS_DIR holds the calibration post's gen_qwen2.5-{0.5b,1.5b}.jsonl, graded_*.jsonl.
  OUT_DIR gets pairs.csv, cascade.json and cascade.txt.

The cascade: the 0.5B answers every question. If its confidence (the probability of its whole answer,
the product of its token probabilities) is below a threshold, the 1.5B answers too and its answer replaces
the 0.5B's. Grades are the hand-corrected grades from the calibration post (graded_*.jsonl, hand_correct).

Compute is parameter-flops per question, 2 x (non-embedding params x tokens processed + output-head params x
tokens generated), from each model's own token counts. Always-1.5B costs 1.0. Attention over the short context
and padding in the original batches are ignored. No dollars: there is no API price for a local pair.

Routers compared at the same escalation rate: the 0.5B's confidence, the 0.5B's answer length in tokens
(longer escalates first), and a random router. Ties are split fractionally, which is the expected value of
breaking them at random. Intervals are percentile bootstraps over questions (2,000 resamples, seed 7).
"""
import csv
import json
import math
import os
import random
import sys

import numpy as np

B = 2000
SEED = 7
SYSTEM = "Answer the trivia question. Reply with only the answer, a few words, no explanation."

# from each model's config.json (hidden, intermediate, layers, heads, kv heads, vocab; tied embeddings)
CFG = {
    "0.5b": dict(d=896, ff=4864, L=24, H=14, KV=2, V=151936),
    "1.5b": dict(d=1536, ff=8960, L=28, H=12, KV=2, V=151936),
}


def params(c):
    hd = c["d"] // c["H"]
    kvd = c["KV"] * hd
    attn = 2 * c["d"] * c["d"] + 2 * c["d"] * kvd + c["d"] + 2 * kvd  # q,o + k,v weights, q,k,v biases
    mlp = 3 * c["d"] * c["ff"]
    body = c["L"] * (attn + mlp + 2 * c["d"]) + c["d"]
    head = c["V"] * c["d"]
    return body, head


def flops(model, prompt_tokens, gen_tokens):
    body, head = params(CFG[model])
    return 2.0 * (body * (prompt_tokens + gen_tokens) + head * gen_tokens)


def load(src):
    gen, gr = {}, {}
    for tag in ("0.5b", "1.5b"):
        gen[tag] = [json.loads(l) for l in open(os.path.join(src, f"gen_qwen2.5-{tag}.jsonl")) if l.strip()]
        gr[tag] = [json.loads(l) for l in open(os.path.join(src, f"graded_qwen2.5-{tag}.jsonl")) if l.strip()]
    ids = [r["id"] for r in gen["0.5b"]]
    assert ids == [r["id"] for r in gen["1.5b"]] == [r["id"] for r in gr["0.5b"]] == [r["id"] for r in gr["1.5b"]]
    return gen, gr


def prompt_lengths(questions):
    from transformers import AutoTokenizer
    tok = AutoTokenizer.from_pretrained("Qwen/Qwen2.5-0.5B-Instruct")
    out = []
    for q in questions:
        p = tok.apply_chat_template([{"role": "system", "content": SYSTEM}, {"role": "user", "content": q}],
                                    tokenize=False, add_generation_prompt=True)
        out.append(len(tok(p)["input_ids"]))
    return out


def build(src):
    gen, gr = load(src)
    n = len(gen["0.5b"])
    P = prompt_lengths([r["question"] for r in gen["0.5b"]])
    d = {
        "id": [r["id"] for r in gen["0.5b"]],
        "prompt_tokens": np.array(P, float),
        "y_s": np.array([r["hand_correct"] for r in gr["0.5b"]], float),
        "y_l": np.array([r["hand_correct"] for r in gr["1.5b"]], float),
        "conf": np.array([math.exp(sum(r["logprobs"])) for r in gen["0.5b"]]),
        "ans_len": np.array([len(r["logprobs"]) for r in gen["0.5b"]], float),
        "trunc": np.array([bool(r["truncated"]) for r in gen["0.5b"]]),
    }
    for tag, key in (("0.5b", "s"), ("1.5b", "l")):
        g = np.array([len(r["logprobs"]) + (0 if r["lp_eos"] is None else 1) for r in gen[tag]], float)
        d[f"gen_{key}"] = g
        d[f"cost_{key}"] = np.array([flops(tag, p, x) for p, x in zip(P, g)])
    d["answer_s"] = [r["answer"] for r in gen["0.5b"]]
    d["answer_l"] = [r["answer"] for r in gen["1.5b"]]
    d["question"] = [r["question"] for r in gen["0.5b"]]
    return d, n


def weights_threshold(score, t):
    """Escalate when score < t."""
    return (score < t).astype(float)


def weights_rank(score, f):
    """Escalate the fraction f of questions with the lowest score; split ties fractionally."""
    n = len(score)
    k = f * n
    w = np.zeros(n)
    if k >= n:
        return np.ones(n)
    u, inv, cnt = np.unique(score, return_inverse=True, return_counts=True)
    cum = np.cumsum(cnt)
    j = int(np.searchsorted(cum, k - 1e-9))  # first group whose cumulative count reaches k
    before = cum[j - 1] if j > 0 else 0
    w[inv < j] = 1.0
    w[inv == j] = (k - before) / cnt[j]
    return w


def evaluate(d, idx, w):
    """Accuracy, escalation rate and relative compute of a cascade with escalation weights w (resample idx)."""
    ys, yl, cs, cl = d["y_s"][idx], d["y_l"][idx], d["cost_s"][idx], d["cost_l"][idx]
    ww = w[idx] if len(w) == len(d["y_s"]) else w
    acc = float(np.mean((1 - ww) * ys + ww * yl))
    esc = float(np.mean(ww))
    cost = float(np.sum(cs + ww * cl) / np.sum(cl))
    return acc, esc, cost


def split_line(d, idx, cost):
    """Accuracy of the no-cascade baseline at the same compute: send a random share g of questions straight
    to the 1.5B and the rest straight to the 0.5B. Compute is c_s x (1 - g) + g, in always-1.5B units."""
    share = float(np.sum(d["cost_s"][idx]) / np.sum(d["cost_l"][idx]))
    g = min(1.0, max(0.0, (cost - share) / (1 - share)))
    ym, yl_ = float(d["y_s"][idx].mean()), float(d["y_l"][idx].mean())
    return ym + g * (yl_ - ym)


def auroc(score, y):
    score, y = np.asarray(score, float), np.asarray(y, bool)
    pos, neg = score[y], score[~y]
    if len(pos) == 0 or len(neg) == 0:
        return float("nan")
    gt = (pos[:, None] > neg[None, :]).sum() + 0.5 * (pos[:, None] == neg[None, :]).sum()
    return float(gt / (len(pos) * len(neg)))


def pct(vals):
    return [float(np.percentile(vals, 2.5)), float(np.percentile(vals, 97.5))]


def main(src, out):
    os.makedirs(out, exist_ok=True)
    d, n = build(src)
    ALL = np.arange(n)
    rng = np.random.default_rng(SEED)
    boots = [rng.integers(0, n, n) for _ in range(B)]
    lines, R = [], {"n": n}

    def say(s=""):
        lines.append(s)

    body_s, head_s = params(CFG["0.5b"])
    body_l, head_l = params(CFG["1.5b"])
    R["params"] = {"0.5b": {"body": body_s, "head": head_s}, "1.5b": {"body": body_l, "head": head_l}}
    say(f"questions: {n}")
    say(f"non-embedding params: 0.5B {body_s/1e6:.1f}M, 1.5B {body_l/1e6:.1f}M; output head: {head_s/1e6:.1f}M, {head_l/1e6:.1f}M")
    say(f"mean prompt tokens {d['prompt_tokens'].mean():.1f}; mean generated tokens: 0.5B {d['gen_s'].mean():.2f}, 1.5B {d['gen_l'].mean():.2f}")
    c_small = float(d["cost_s"].sum() / d["cost_l"].sum())
    R["small_cost_share"] = c_small
    R["break_even_escalation"] = 1 - c_small
    say(f"0.5B call = {c_small:.3f} of a 1.5B call on these questions; a cascade is cheaper than always-1.5B only below {100*(1-c_small):.1f}% escalation")
    ys, yl = d["y_s"], d["y_l"]
    say(f"always-0.5B: {ys.sum():.0f}/{n} = {100*ys.mean():.1f}%; always-1.5B: {yl.sum():.0f}/{n} = {100*yl.mean():.1f}%")
    both = int(((ys == 1) & (yl == 1)).sum()); only_s = int(((ys == 1) & (yl == 0)).sum())
    only_l = int(((ys == 0) & (yl == 1)).sum()); none = int(((ys == 0) & (yl == 0)).sum())
    R["joint"] = {"both": both, "only_0.5b": only_s, "only_1.5b": only_l, "neither": none}
    say(f"joint grades: both right {both}, only 0.5B right {only_s}, only 1.5B right {only_l}, neither {none}")
    w_or = ((ys == 0) & (yl == 1)).astype(float)  # escalate exactly where the 1.5B adds a right answer
    a, e, c = evaluate(d, ALL, w_or)
    R["oracle"] = {"acc": a, "esc": e, "cost": c}
    say(f"oracle router (escalate only where only the 1.5B is right): accuracy {100*a:.1f}%, escalation {100*e:.1f}%, compute {c:.3f}")
    a2, e2, c2 = evaluate(d, ALL, np.where(ys == 0, 1.0, 0.0))
    say(f"ceiling any cascade could reach with a perfect 'is the 0.5B right' signal: escalate every 0.5B miss: accuracy {100*a2:.1f}%, escalation {100*e2:.1f}%, compute {c2:.3f}")
    say(f"0.5B answers that hit the 16-token cap: {int(d['trunc'].sum())}; right among them: {int(ys[d['trunc']].sum())}")
    say(f"0.5B confidence quantiles (min, 25, 50, 75, max): {np.round(np.percentile(d['conf'], [0, 25, 50, 75, 100]), 4).tolist()}")
    say(f"0.5B answer length quantiles in tokens (min, 25, 50, 75, max): {np.percentile(d['ans_len'], [0, 25, 50, 75, 100]).tolist()}")
    say("")

    # ---- 1. threshold sweep on 0.5B confidence
    thr = [0.0, 0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9, 1.01]
    say("1. CONFIDENCE ROUTER: escalate to the 1.5B when 0.5B confidence < threshold")
    say("   threshold  esc%   compute  accuracy%  [95% CI]        vs always-1.5B (pts) [CI]        vs random escalation (pts) [CI]   vs send-a-share-straight-to-each-model at same compute (pts) [CI]   0.5B kept: right/kept")
    rows = []
    for t in thr:
        w = weights_threshold(d["conf"], t)
        a, e, c = evaluate(d, ALL, w)
        ba, bc, bd, br, bs = [], [], [], [], []
        for idx in boots:
            ai, ei, ci = evaluate(d, idx, w)
            ba.append(ai); bc.append(ci)
            bd.append(ai - float(yl[idx].mean()))
            br.append(ai - ((1 - ei) * float(ys[idx].mean()) + ei * float(yl[idx].mean())))
            bs.append(ai - split_line(d, idx, ci))
        kept = w == 0
        row = {"threshold": t, "esc": e, "cost": c, "acc": a, "acc_ci": pct(ba), "cost_ci": pct(bc),
               "vs_1.5b": a - float(yl.mean()), "vs_1.5b_ci": pct(bd),
               "vs_random": a - ((1 - e) * float(ys.mean()) + e * float(yl.mean())), "vs_random_ci": pct(br),
               "vs_split": a - split_line(d, ALL, c), "vs_split_ci": pct(bs), "split_acc": split_line(d, ALL, c),
               "kept_n": int(kept.sum()), "kept_right_s": int(ys[kept].sum()), "kept_right_l": int(yl[kept].sum())}
        rows.append(row)
        say(f"   {t:8.2f}  {100*e:5.1f}  {c:6.3f}   {100*a:6.1f}    [{100*row['acc_ci'][0]:.1f}, {100*row['acc_ci'][1]:.1f}]    {100*row['vs_1.5b']:+5.1f} [{100*row['vs_1.5b_ci'][0]:+.1f}, {100*row['vs_1.5b_ci'][1]:+.1f}]    {100*row['vs_random']:+5.1f} [{100*row['vs_random_ci'][0]:+.1f}, {100*row['vs_random_ci'][1]:+.1f}]    {100*row['vs_split']:+5.1f} [{100*row['vs_split_ci'][0]:+.1f}, {100*row['vs_split_ci'][1]:+.1f}] (line {100*row['split_acc']:.1f}%)    {row['kept_right_s']}/{row['kept_n']} (1.5B would get {row['kept_right_l']})")
    R["threshold_sweep"] = rows
    say("")

    # ---- 2. matched escalation rates: confidence vs length vs random
    fr = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
    say("2. MATCHED ESCALATION RATE: the lowest-scoring fraction goes to the 1.5B (ties split)")
    say("   esc%  compute  conf acc%  length acc%  random acc%   conf-length (pts) [CI]   conf-random [CI]   length-random [CI]   conf-1.5B [CI]   conf vs split line [CI]   length vs split line [CI]")
    sc_conf = d["conf"]; sc_len = -d["ans_len"]
    rows2 = []
    for f in fr:
        wc, wl = weights_rank(sc_conf, f), weights_rank(sc_len, f)
        ac, _, cc = evaluate(d, ALL, wc)
        al, _, cl_ = evaluate(d, ALL, wl)
        ar = (1 - f) * float(ys.mean()) + f * float(yl.mean())
        bcl, bcr, blr, bc1, bsc, bsl = [], [], [], [], [], []
        for idx in boots:
            a_c, _, k_c = evaluate(d, idx, wc)
            a_l, _, k_l = evaluate(d, idx, wl)
            bsc.append(a_c - split_line(d, idx, k_c)); bsl.append(a_l - split_line(d, idx, k_l))
            a_r = (1 - f) * float(ys[idx].mean()) + f * float(yl[idx].mean())
            bcl.append(a_c - a_l); bcr.append(a_c - a_r); blr.append(a_l - a_r); bc1.append(a_c - float(yl[idx].mean()))
        row = {"esc": f, "compute_conf": cc, "compute_len": cl_, "acc_conf": ac, "acc_len": al, "acc_random": ar,
               "conf_minus_len": ac - al, "conf_minus_len_ci": pct(bcl),
               "conf_minus_random": ac - ar, "conf_minus_random_ci": pct(bcr),
               "len_minus_random": al - ar, "len_minus_random_ci": pct(blr),
               "conf_minus_1.5b": ac - float(yl.mean()), "conf_minus_1.5b_ci": pct(bc1),
               "conf_vs_split": ac - split_line(d, ALL, cc), "conf_vs_split_ci": pct(bsc),
               "len_vs_split": al - split_line(d, ALL, cl_), "len_vs_split_ci": pct(bsl)}
        rows2.append(row)
        say(f"   {100*f:4.0f}  {cc:6.3f}   {100*ac:6.1f}      {100*al:6.1f}      {100*ar:6.1f}      {100*row['conf_minus_len']:+5.1f} [{100*row['conf_minus_len_ci'][0]:+.1f}, {100*row['conf_minus_len_ci'][1]:+.1f}]   {100*row['conf_minus_random']:+5.1f} [{100*row['conf_minus_random_ci'][0]:+.1f}, {100*row['conf_minus_random_ci'][1]:+.1f}]   {100*row['len_minus_random']:+5.1f} [{100*row['len_minus_random_ci'][0]:+.1f}, {100*row['len_minus_random_ci'][1]:+.1f}]   {100*row['conf_minus_1.5b']:+5.1f} [{100*row['conf_minus_1.5b_ci'][0]:+.1f}, {100*row['conf_minus_1.5b_ci'][1]:+.1f}]   {100*row['conf_vs_split']:+5.1f} [{100*row['conf_vs_split_ci'][0]:+.1f}, {100*row['conf_vs_split_ci'][1]:+.1f}]   {100*row['len_vs_split']:+5.1f} [{100*row['len_vs_split_ci'][0]:+.1f}, {100*row['len_vs_split_ci'][1]:+.1f}]")
    R["matched"] = rows2
    say("")

    # ---- 3. length router thresholds (escalate when the answer has at least L tokens)
    say("3. LENGTH ROUTER: escalate when the 0.5B answer has at least L tokens")
    rows3 = []
    for L in sorted(set(int(x) for x in d["ans_len"])):
        w = (d["ans_len"] >= L).astype(float)
        a, e, c = evaluate(d, ALL, w)
        rows3.append({"min_tokens": L, "esc": e, "cost": c, "acc": a})
        say(f"   L>={L:2d}  esc {100*e:5.1f}%  compute {c:.3f}  accuracy {100*a:.1f}%")
    R["length_sweep"] = rows3
    say("")

    # ---- 4. cheapest cascade within a margin of always-1.5B, full confidence sweep (every distinct value)
    say("4. FULL CONFIDENCE SWEEP: cheapest threshold whose accuracy is within m points of always-1.5B")
    order = np.argsort(d["conf"])
    cand = sorted(set(d["conf"].tolist()))
    cand = [0.0] + cand + [1.01]
    best = {}
    curve = []
    for t in cand:
        w = weights_threshold(d["conf"], t)
        a, e, c = evaluate(d, ALL, w)
        curve.append((e, c, a, t))
    R["conf_curve"] = [{"esc": e, "cost": c, "acc": a, "t": t} for e, c, a, t in curve]
    # length curve: fractional ranks at every n/112 step
    lc = []
    for k in range(0, n + 1):
        w = weights_rank(sc_len, k / n)
        a, e, c = evaluate(d, ALL, w)
        lc.append({"esc": e, "cost": c, "acc": a})
    R["len_curve"] = lc
    base = float(yl.mean())
    for m in (0.0, 0.01, 0.02, 0.03, 0.05):
        ok = [(c, e, a, t) for e, c, a, t in curve if a >= base - m - 1e-12]
        c, e, a, t = min(ok)
        best[m] = {"cost": c, "esc": e, "acc": a, "threshold": t}
        say(f"   within {100*m:.0f} pts of always-1.5B ({100*(base-m):.1f}%+): cheapest confidence cascade costs {c:.3f} (escalates {100*e:.1f}%, accuracy {100*a:.1f}%, threshold {t:.4f})")
    R["cheapest_within"] = {str(k): v for k, v in best.items()}
    # same question for the length router
    for m in (0.0, 0.01, 0.02, 0.03, 0.05):
        ok = [(r["cost"], r["esc"], r["acc"]) for r in lc if r["acc"] >= base - m - 1e-12]
        c, e, a = min(ok)
        say(f"   length router within {100*m:.0f} pts: compute {c:.3f} (escalates {100*e:.1f}%, accuracy {100*a:.1f}%)")
    say("")

    # ---- 5. the best a threshold ever does against the straight line (flatters: picked on the same questions)
    cheaper = [r for r in R["conf_curve"] if r["cost"] < 1.0]
    bc_ = max(cheaper, key=lambda r: r["acc"])
    say(f"   best confidence cascade that costs less than always-1.5B: accuracy {100*bc_['acc']:.1f}% ({100*(bc_['acc']-base):+.1f} pts), compute {bc_['cost']:.3f}, escalates {100*bc_['esc']:.1f}%, threshold {bc_['t']:.4f}")
    cheaper = [r for r in lc if r["cost"] < 1.0]
    bl_ = max(cheaper, key=lambda r: r["acc"])
    say(f"   best length cascade that costs less than always-1.5B: accuracy {100*bl_['acc']:.1f}% ({100*(bl_['acc']-base):+.1f} pts), compute {bl_['cost']:.3f}, escalates {100*bl_['esc']:.1f}%")
    say("")

    say("5. BEST CASE: the largest gap between any confidence-cascade point and the no-cascade line at the same compute (picked on the same questions, so it flatters)")
    gaps = [(a - split_line(d, ALL, c), e, c, a, t) for e, c, a, t in curve if c <= 1.0]
    gbest = max(gaps)
    gl = [(r["acc"] - split_line(d, ALL, r["cost"]), r["esc"], r["cost"], r["acc"]) for r in lc if r["cost"] <= 1.0]
    glb = max(gl)
    R["best_gap"] = {"conf": {"gap": gbest[0], "esc": gbest[1], "cost": gbest[2], "acc": gbest[3], "t": gbest[4]},
                     "length": {"gap": glb[0], "esc": glb[1], "cost": glb[2], "acc": glb[3]}}
    say(f"   confidence: best gap {100*gbest[0]:+.1f} pts at threshold {gbest[4]:.4f} (escalates {100*gbest[1]:.1f}%, compute {gbest[2]:.3f}, accuracy {100*gbest[3]:.1f}%)")
    say(f"   length: best gap {100*glb[0]:+.1f} pts (escalates {100*glb[1]:.1f}%, compute {glb[2]:.3f}, accuracy {100*glb[3]:.1f}%)")
    say("")

    # ---- 6. why: what escalating buys, by confidence band
    say("6. WHAT ESCALATION BUYS, BY 0.5B CONFIDENCE BAND (right answers out of n)")
    edges = [0.0, 0.01, 0.05, 0.1, 0.2, 0.5, 1.01]
    bands = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (d["conf"] >= lo) & (d["conf"] < hi)
        bands.append({"lo": lo, "hi": hi, "n": int(m.sum()), "right_s": int(ys[m].sum()), "right_l": int(yl[m].sum())})
        say(f"   confidence {lo:.2f} to {min(hi, 1.0):.2f}: n={int(m.sum()):3d}  0.5B right {int(ys[m].sum()):2d}  1.5B right {int(yl[m].sum()):2d}  gain from escalating {int(yl[m].sum() - ys[m].sum()):+d}")
    R["bands"] = bands
    a1 = auroc(d["conf"], ys.astype(bool))
    a2 = auroc(d["conf"], yl.astype(bool))
    miss = ys == 0
    a3 = auroc(d["conf"][miss], yl[miss].astype(bool))
    ci1 = pct([auroc(d["conf"][i], ys[i].astype(bool)) for i in boots])
    ci2 = pct([auroc(d["conf"][i], yl[i].astype(bool)) for i in boots])
    ci3 = []
    for i in boots:
        mm = ys[i] == 0
        v = auroc(d["conf"][i][mm], yl[i][mm].astype(bool))
        if not math.isnan(v):
            ci3.append(v)
    ci3 = pct(ci3)
    R["auroc"] = {"conf_predicts_0.5b_right": [a1, ci1], "conf_predicts_1.5b_right": [a2, ci2],
                  "conf_predicts_1.5b_rescue_among_0.5b_misses": [a3, ci3, int(miss.sum()), int(yl[miss].sum())]}
    say(f"   AUROC of 0.5B confidence for: 0.5B right {a1:.3f} [{ci1[0]:.3f}, {ci1[1]:.3f}]; 1.5B right {a2:.3f} [{ci2[0]:.3f}, {ci2[1]:.3f}]; "
        f"1.5B right among the {int(miss.sum())} questions the 0.5B missed ({int(yl[miss].sum())} of them rescued) {a3:.3f} [{ci3[0]:.3f}, {ci3[1]:.3f}]")
    say(f"   questions with 0.5B confidence >= 0.2: n={int((d['conf']>=0.2).sum())}, 0.5B right {int(ys[d['conf']>=0.2].sum())}, 1.5B right {int(yl[d['conf']>=0.2].sum())}")
    say("")

    # ---- 7. rule-grader sensitivity (the calibration post's automatic grader instead of the hand grades)
    say("7. SENSITIVITY: same sweep with the automatic rule grade instead of the hand-corrected grade")
    gen, gr = load(src)
    rs = np.array([r["rule_correct"] for r in gr["0.5b"]], float)
    rl = np.array([r["rule_correct"] for r in gr["1.5b"]], float)
    d2 = dict(d); d2["y_s"], d2["y_l"] = rs, rl
    say(f"   always-0.5B {100*rs.mean():.1f}%, always-1.5B {100*rl.mean():.1f}%")
    sens = []
    for f in (0.3, 0.5, 0.7):
        wc, wl = weights_rank(sc_conf, f), weights_rank(sc_len, f)
        ac = evaluate(d2, ALL, wc)[0]; al = evaluate(d2, ALL, wl)[0]
        ar = (1 - f) * rs.mean() + f * rl.mean()
        bcl = [evaluate(d2, idx, wc)[0] - evaluate(d2, idx, wl)[0] for idx in boots]
        sens.append({"esc": f, "conf": ac, "len": al, "random": ar, "conf_minus_len": ac - al, "ci": pct(bcl)})
        say(f"   esc {100*f:.0f}%: confidence {100*ac:.1f}%, length {100*al:.1f}%, random {100*ar:.1f}%; confidence minus length {100*(ac-al):+.1f} [{100*pct(bcl)[0]:+.1f}, {100*pct(bcl)[1]:+.1f}]")
    R["rule_grader"] = {"acc_s": float(rs.mean()), "acc_l": float(rl.mean()), "matched": sens}

    # ---- pairs.csv
    with open(os.path.join(out, "pairs.csv"), "w", newline="") as fh:
        wr = csv.writer(fh)
        wr.writerow(["id", "right_0.5b", "right_1.5b", "conf_0.5b", "answer_tokens_0.5b", "truncated_0.5b",
                     "prompt_tokens", "gen_tokens_0.5b", "gen_tokens_1.5b", "gflops_0.5b", "gflops_1.5b"])
        for i in range(n):
            wr.writerow([d["id"][i], int(ys[i]), int(yl[i]), f"{d['conf'][i]:.6f}", int(d["ans_len"][i]), int(d["trunc"][i]),
                         int(d["prompt_tokens"][i]), int(d["gen_s"][i]), int(d["gen_l"][i]),
                         f"{d['cost_s'][i]/1e9:.3f}", f"{d['cost_l'][i]/1e9:.3f}"])
    json.dump(R, open(os.path.join(out, "cascade.json"), "w"))
    open(os.path.join(out, "cascade.txt"), "w").write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
