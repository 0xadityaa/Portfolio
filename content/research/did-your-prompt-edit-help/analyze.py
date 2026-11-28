"""Flip matrices, McNemar tests and power curves from raw.jsonl (no model, no network, seconds on a laptop).

usage: python analyze.py raw.jsonl > output.txt        (also writes results.json next to this file)

For every edit arm vs the base arm, on the same cases:
  fixed  = base wrong, edit right      broken = base right, edit wrong
  net    = fixed - broken              flips  = fixed + broken
McNemar's exact test is a two-sided binomial test of `fixed` out of `flips` against 1/2.
The power section resamples the real cases (with replacement) up to a bigger N and counts how often the exact test
rejects at 5%, so the flip rate and the fixed/broken split are the measured ones, not assumed.
"""
import json, math, os, sys
import numpy as np
from scipy.stats import binomtest

rows = [json.loads(l) for l in open(sys.argv[1])]
arms = []
for r in rows:
    if r["arm"] not in arms:
        arms.append(r["arm"])
by = {a: sorted([r for r in rows if r["arm"] == a], key=lambda r: r["j"]) for a in arms}
n = len(by["base"])
gold = np.array([r["gold"] for r in by["base"]])
ok = {a: np.array([r["pred"] == r["gold"] for r in by[a]]) for a in arms}
margin = np.array([r["margin"] for r in by["base"]])
assert all(len(by[a]) == n for a in arms)
assert all([r["idx"] for r in by[a]] == [r["idx"] for r in by["base"]] for a in arms)
LABELS = ["World", "Sports", "Business", "Technology"]
rng = np.random.default_rng(0)


def wilson(k, n, z=1.96):
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return c - h, c + h


def mcnemar(fixed, broken):
    d = fixed + broken
    return 1.0 if d == 0 else binomtest(fixed, d, 0.5).pvalue


def boot_net(b_ok, e_ok, reps=10000):
    idx = rng.integers(0, n, size=(reps, n))
    diff = (e_ok.astype(int) - b_ok.astype(int))[idx].mean(1)
    return np.percentile(diff, [2.5, 97.5])


def power(fx, bk, N, reps=4000):
    """Chance the exact McNemar test rejects at 5% when cases are drawn with the measured fixed/broken/same rates."""
    p = np.array([fx / n, bk / n, 1 - (fx + bk) / n])
    draws = rng.multinomial(N, p, size=reps)
    rej = 0
    cache = {}
    for f, b, _ in draws:
        key = (int(f), int(b))
        if key not in cache:
            cache[key] = mcnemar(*key) < 0.05
        rej += cache[key]
    return rej / reps


out = {"n": n, "arms": {}, "edits": {}}
print(f"cases: {n} (75 per class), model Qwen2.5-0.5B-Instruct, zero shots, labels read from logits\n")
print("accuracy per arm (95% Wilson interval)")
for a in arms:
    k = int(ok[a].sum())
    lo, hi = wilson(k, n)
    out["arms"][a] = dict(correct=k, acc=k / n, lo=lo, hi=hi)
    print(f"  {a:11s} {k:3d}/{n} = {100*k/n:5.1f}%   [{100*lo:.1f}, {100*hi:.1f}]")

print("\nflip matrix vs base (rows: base right/wrong, columns: edit right/wrong)")
for a in arms[1:]:
    both = int((ok["base"] & ok[a]).sum())
    broken = int((ok["base"] & ~ok[a]).sum())
    fixed = int((~ok["base"] & ok[a]).sum())
    neither = int((~ok["base"] & ~ok[a]).sum())
    net = fixed - broken
    flips = fixed + broken
    p = mcnemar(fixed, broken)
    lo, hi = boot_net(ok["base"], ok[a])
    changed_pred = int(sum(x["pred"] != y["pred"] for x, y in zip(by["base"], by[a])))
    # when the exact test cannot reject, how many cases would it take?  N = (z_a + z_b)^2 * flip_rate / net_rate^2
    nr = net / n
    need = None if net == 0 else math.ceil(((1.96 + 0.8416) ** 2) * (flips / n) / nr ** 2)
    out["edits"][a] = dict(both=both, fixed=fixed, broken=broken, neither=neither, net=net, net_pts=100 * net / n,
                           flips=flips, flip_pct=100 * flips / n, p=p, ci_lo=100 * lo, ci_hi=100 * hi,
                           pred_changed=changed_pred, n_for_80pct_power=need)
    print(f"\n  {a}")
    print(f"                   edit right   edit wrong")
    print(f"    base right     {both:6d}       {broken:6d}   (broken)")
    print(f"    base wrong     {fixed:6d}       {neither:6d}   (fixed)")
    print(f"    net {net:+d} cases = {100*net/n:+.1f} points, 95% bootstrap interval [{100*lo:+.1f}, {100*hi:+.1f}]")
    print(f"    flips {flips} = {100*flips/n:.1f}% of cases; fixed:broken = {fixed}:{broken}; "
          f"net is {abs(net)/flips*100 if flips else 0:.0f}% of the flips")
    print(f"    labels changed on {changed_pred} cases ({100*changed_pred/n:.1f}%), including wrong-to-wrong swaps")
    print(f"    McNemar exact p = {p:.4f}")
    print(f"    cases needed for 80% power at these rates: {need}")

print("\nwhere the flips are: median base margin (logit gap between its top two labels), flipped vs stable cases")
for a in arms[1:]:
    flipped = ok["base"] != ok[a]
    mf, ms = float(np.median(margin[flipped])), float(np.median(margin[~flipped]))
    out["edits"][a].update(margin_flipped=mf, margin_stable=ms)
    print(f"  {a:11s} flipped {mf:.2f} (n={int(flipped.sum())})  stable {ms:.2f} (n={int((~flipped).sum())})")

print("\nflips by gold label (fixed/broken per edit)")
for lab in range(4):
    cells = []
    for a in arms[1:]:
        m = gold == lab
        cells.append(f"{a} {int((~ok['base'] & ok[a] & m).sum())}/{int((ok['base'] & ~ok[a] & m).sum())}")
    print(f"  {LABELS[lab]:11s} " + "   ".join(cells))

print("\nbase accuracy by gold label")
for lab in range(4):
    m = gold == lab
    print(f"  {LABELS[lab]:11s} {100*ok['base'][m].mean():.1f}%")

print("\noverlap between the two small edits (defs, persona) and the control")
fl = {a: ok["base"] != ok[a] for a in arms[1:]}
fixd = {a: ~ok["base"] & ok[a] for a in arms[1:]}
brk = {a: ok["base"] & ~ok[a] for a in arms[1:]}
both_fl = int((fl["defs"] & fl["persona"]).sum())
print(f"  defs flips {int(fl['defs'].sum())}, persona flips {int(fl['persona'].sum())}, flipped by both {both_fl}, "
      f"flipped by either {int((fl['defs'] | fl['persona']).sum())}")
print(f"  fixed by both {int((fixd['defs'] & fixd['persona']).sum())}, broken by both {int((brk['defs'] & brk['persona']).sum())}")
print(f"  whitespace flips {int(fl['whitespace'].sum())}, of which also flipped by defs {int((fl['whitespace'] & fl['defs']).sum())}")
out["overlap"] = dict(defs=int(fl["defs"].sum()), persona=int(fl["persona"].sum()), both=both_fl,
                      either=int((fl["defs"] | fl["persona"]).sum()),
                      fixed_both=int((fixd["defs"] & fixd["persona"]).sum()),
                      broken_both=int((brk["defs"] & brk["persona"]).sum()))

print("\nwhat a 100-case test set says about the same edits: 10,000 resamples of 100 cases from the 300")
out["slices"] = {}
for a in ("defs", "persona", "whitespace", "terse"):
    d = (ok[a].astype(int) - ok["base"].astype(int))
    idx = rng.integers(0, n, size=(10000, 100))
    net = d[idx].sum(1)
    fx = (d[idx] == 1).sum(1)
    bk = (d[idx] == -1).sum(1)
    sig = np.array([mcnemar(int(f_), int(b_)) < 0.05 for f_, b_ in zip(fx, bk)])
    res = dict(up=float((net > 0).mean()), tie=float((net == 0).mean()), down=float((net < 0).mean()),
               sig=float(sig.mean()), sig_up=float((sig & (net > 0)).mean()), sig_down=float((sig & (net < 0)).mean()))
    out["slices"][a] = res
    print(f"  {a:11s} net>0 {100*res['up']:.0f}%  net=0 {100*res['tie']:.0f}%  net<0 {100*res['down']:.0f}%  "
          f"p<0.05 {100*res['sig']:.0f}% (up {100*res['sig_up']:.0f}%, down {100*res['sig_down']:.0f}%)")
print("  the three disjoint 100-case thirds of the real sample, net change in cases (fixed/broken):")
for a in ("defs", "persona", "whitespace", "terse"):
    cells = []
    for s0 in range(0, n, 100):
        sl = slice(s0, s0 + 100)
        fx = int((~ok["base"][sl] & ok[a][sl]).sum())
        bk = int((ok["base"][sl] & ~ok[a][sl]).sum())
        cells.append(f"{fx - bk:+d} ({fx}/{bk})")
    print(f"    {a:11s} " + "   ".join(cells))

print("\npower: share of resampled test sets where exact McNemar p < 0.05, using each edit's measured flips")
sizes = [50, 100, 200, 300, 500, 700, 1000, 1500, 2000, 3000, 5000, 10000]
out["power"] = {}
head = "  N       " + "".join(f"{a:>12s}" for a in arms[1:] if a != "whitespace")
print(head)
for N in sizes:
    row = []
    for a in arms[1:]:
        e = out["edits"][a]
        if a == "whitespace":
            continue  # a control: its measured net is noise, so using it as a true effect would mislead
        w = power(e["fixed"], e["broken"], N)
        out["power"].setdefault(a, {})[N] = w
        row.append(w)
    print(f"  {N:<8d}" + "".join(f"{100*w:11.0f}%" for w in row))

print("\ncases needed for 80% power at 5% two-sided significance, by net change (rows) and flip rate (columns)")
print("  rule: N = 7.85 * flip_rate / net_rate^2")
grid = {}
for net_pts in (1, 2, 3, 5):
    for flip in (5, 10, 15, 20):
        N = math.ceil(7.85 * (flip / 100) / (net_pts / 100) ** 2)
        grid[f"{net_pts}/{flip}"] = N
out["grid"] = grid
print("  net\\flips " + "".join(f"{f:>9d}%" for f in (5, 10, 15, 20)))
for net_pts in (1, 2, 3, 5):
    print(f"  {net_pts:>3d} pts   " + "".join(f"{grid[f'{net_pts}/{f}']:>10,d}" for f in (5, 10, 15, 20)))

json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "results.json"), "w"), indent=1)
