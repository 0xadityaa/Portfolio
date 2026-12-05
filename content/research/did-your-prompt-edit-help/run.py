"""Prompt edits on AG News with Qwen2.5-0.5B-Instruct on CPU: which cases flip when the instruction changes?

usage: python run.py --out raw.jsonl [--n 300] [--arms base,defs,...] [--probe K]

No text is generated. For every case the script reads the next-token logits at the answer position and picks the
label (World, Sports, Business, Technology) whose first token scores highest. The shared part of each prompt (the system
instruction) runs once per arm and its key/value cache is reused for every article. Each arm scores the same articles
in the same order, so arms compare case by case.

--probe K scores K articles on the base arm, prints seconds per case, and exits without writing results.
"""
import argparse, json, os, random, time
import pandas as pd
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer, DynamicCache

torch.set_num_threads(4)
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get("AG_DIR", HERE)
MODEL = "Qwen/Qwen2.5-0.5B-Instruct"
LABELS = ["World", "Sports", "Business", "Technology"]  # AG News label ids 0..3
MAX_CHARS = 300  # articles are cut at a word boundary

BASE = ("Classify the news article into one of these categories: World, Sports, Business, Technology. "
        "Answer with the category name only.")
ARMS = {
    "base": BASE,
    "defs": BASE + " World is international news and politics. Sports is games, athletes and teams. "
                   "Business is companies, markets and the economy. Technology is computing, the internet and science.",
    "persona": "You are an experienced news editor. " + BASE,
    "terse": "Category (World, Sports, Business, Technology)?",
    # control: the baseline text with doubled spaces after each full stop and a trailing newline
    "whitespace": BASE.replace(". ", ".  ") + "\n",
}


def clip(text):
    text = " ".join(text.replace("\\", " ").split())
    if len(text) <= MAX_CHARS:
        return text
    return text[:MAX_CHARS].rsplit(" ", 1)[0]


def load_items(n):
    test = pd.read_parquet(os.path.join(DATA, "ag_test.parquet"))
    per = n // 4
    rows = []
    for lab in range(4):
        sub = test[test.label == lab].sample(per, random_state=0)
        rows += [(int(i), clip(t), lab) for i, t in zip(sub.index, sub.text)]
    random.Random(0).shuffle(rows)
    return rows


def build(tok, instruction, text):
    msgs = [{"role": "system", "content": instruction}]
    pre = tok.apply_chat_template(msgs, tokenize=False)
    full = tok.apply_chat_template(msgs + [{"role": "user", "content": f"Article: {text}"}], tokenize=False,
                                   add_generation_prompt=True)
    assert full.startswith(pre)
    return pre, full[len(pre):]


def label_ids(tok):
    ids = [tok(w, add_special_tokens=False).input_ids[0] for w in LABELS]
    assert len(set(ids)) == 4
    return ids


@torch.no_grad()
def run_arm(model, tok, name, items, f, limit=None):
    instruction = ARMS[name]
    lids = label_ids(tok)
    pre0, _ = build(tok, instruction, "x")
    pre_ids = tok(pre0, add_special_tokens=False, return_tensors="pt").input_ids
    cache = DynamicCache()
    model(pre_ids, past_key_values=cache, use_cache=True)
    plen = pre_ids.shape[1]
    t0 = time.time()
    done = 0
    for j, (idx, text, gold) in enumerate(items[:limit]):
        pre, suf = build(tok, instruction, text)
        assert pre == pre0
        suf_ids = tok(suf, add_special_tokens=False, return_tensors="pt").input_ids
        assert tok(pre + suf, add_special_tokens=False).input_ids == pre_ids[0].tolist() + suf_ids[0].tolist()
        out = model(suf_ids, past_key_values=cache, use_cache=True)
        cache.crop(plen)
        logits = out.logits[0, -1].float()
        sub = logits[lids]
        top = sub.sort(descending=True).values
        if f:
            f.write(json.dumps(dict(arm=name, j=j, idx=idx, gold=gold, pred=int(sub.argmax()),
                                    mass=float(torch.log_softmax(logits, -1)[lids].exp().sum()),
                                    tokens=plen + suf_ids.shape[1], margin=float(top[0] - top[1]))) + "\n")
        done += 1
    if f:
        f.flush()
    return (time.time() - t0) / done


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="raw.jsonl")
    ap.add_argument("--n", type=int, default=300)
    ap.add_argument("--arms", default=",".join(ARMS))
    ap.add_argument("--probe", type=int, default=0)
    a = ap.parse_args()
    tok = AutoTokenizer.from_pretrained(MODEL)
    model = AutoModelForCausalLM.from_pretrained(MODEL, torch_dtype=torch.float32).eval()
    items = load_items(a.n)
    if a.probe:
        s = run_arm(model, tok, "base", items, None, a.probe)
        print(f"probe: {a.probe} cases, {s:.3f} s/case, load={os.getloadavg()[0]:.1f}", flush=True)
        raise SystemExit
    cnt = {}
    if os.path.exists(a.out):
        for line in open(a.out):
            r = json.loads(line)
            cnt[r["arm"]] = cnt.get(r["arm"], 0) + 1
        keep = [l for l in open(a.out) if cnt[json.loads(l)["arm"]] == len(items)]  # drop partial arms
        open(a.out, "w").writelines(keep)
    done = {k for k, v in cnt.items() if v == len(items)}
    with open(a.out, "a") as f:
        for name in a.arms.split(","):
            if name in done:
                continue
            s = run_arm(model, tok, name, items, f)
            print(f"{name:11s} n={len(items)} {s:.3f} s/case load={os.getloadavg()[0]:.1f}", flush=True)
