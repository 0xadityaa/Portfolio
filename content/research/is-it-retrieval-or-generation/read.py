"""Stage 2: run the reader (Qwen2.5-1.5B-Instruct, greedy, CPU) over the retrieved chunks.

Usage: python read.py OUT_DIR ARM [K] [N]
  ARM = rag      the top K chunks (default 4), in reranker order, best first
        oracle   only the first chunk that contains a gold span (skipped when none does)
        closed   no context at all
Appends one JSON line per question to OUT_DIR/reader_<ARM>.jsonl and skips questions already there,
so a stopped run resumes.
"""
import json
import os
import sys
import time
from pathlib import Path

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

THREADS = 4
MODEL = "Qwen/Qwen2.5-1.5B-Instruct"
MAX_NEW = 16
out_dir = Path(sys.argv[1])
arm = sys.argv[2]
K = int(sys.argv[3]) if len(sys.argv) > 3 else 4
N = int(sys.argv[4]) if len(sys.argv) > 4 else 10**9
torch.set_num_threads(THREADS)

retrieved = json.loads((out_dir / "retrieved.json").read_text())[:N]
chunks = json.loads((out_dir / "chunks.json").read_text())
tok = AutoTokenizer.from_pretrained(MODEL)
DTYPE = getattr(torch, os.environ.get("DTYPE", "float32"))
model = AutoModelForCausalLM.from_pretrained(MODEL, torch_dtype=DTYPE, low_cpu_mem_usage=True)
print("dtype", DTYPE, flush=True)
model.eval()

SYSTEM = ("You answer questions from the context you are given. Reply with the shortest phrase that answers the "
          "question, copied from the context where you can, and nothing else. If the context does not contain "
          "the answer, reply exactly: not in the context")
SYSTEM_CLOSED = "Reply with the shortest phrase that answers the question, and nothing else."


def prompt(o):
    if arm == "closed":
        msgs = [{"role": "system", "content": SYSTEM_CLOSED}, {"role": "user", "content": f"Question: {o['question']}"}]
    else:
        ids = o["top"][:K] if arm == "rag" else o["gold_chunks"][:1]
        ctx = "\n\n".join(f"[{j}] {chunks[str(c)].strip()}" for j, c in enumerate(ids, start=1))
        msgs = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": f"Context:\n{ctx}\n\nQuestion: {o['question']}"}]
    return tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)


# ONLY="3,7,9" restricts the run to those question numbers (used for the gold-chunk arm on the generation misses)
ONLY = {int(x) for x in os.environ.get("ONLY", "").split(",") if x}
path = out_dir / f"reader_{arm}.jsonl"
done = {json.loads(l)["i"] for l in path.read_text().splitlines()} if path.exists() else set()
t0 = time.time()
n_run = 0
with path.open("a") as f:
    for o in retrieved:
        if o["i"] in done:
            continue
        if arm == "oracle" and not o["gold_chunks"]:
            continue
        if ONLY and o["i"] not in ONLY:
            continue
        enc = tok(prompt(o), return_tensors="pt")
        t1 = time.time()
        with torch.no_grad():
            gen = model.generate(**enc, max_new_tokens=MAX_NEW, do_sample=False)
        ans = tok.decode(gen[0, enc["input_ids"].shape[1]:], skip_special_tokens=True).strip()
        f.write(json.dumps({"i": o["i"], "answer": ans, "prompt_tokens": int(enc["input_ids"].shape[1]),
                            "seconds": round(time.time() - t1, 2)}) + "\n")
        f.flush()
        n_run += 1
        if n_run % 10 == 0:
            print(f"{arm}: {n_run} done, {(time.time() - t0) / n_run:.1f} s each, elapsed {(time.time() - t0) / 60:.1f} min", flush=True)
print(f"{arm}: finished {n_run} new in {(time.time() - t0) / 60:.1f} min")
