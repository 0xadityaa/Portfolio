"""Stage 3: grade the reader, build the confusion table and write the failure dump for hand labelling.

Usage: python analyze.py OUT_DIR [K]
Reads retrieved.json, reader_rag.jsonl, reader_oracle.jsonl, reader_closed.jsonl. Writes analysis.txt,
analysis.json and failures.json (every question the pipeline got wrong, with what a labeller needs).
"""
import json
import math
import re
import string
import sys
from collections import Counter
from pathlib import Path

out_dir = Path(sys.argv[1])
K = int(sys.argv[2]) if len(sys.argv) > 2 else 4
F1_PASS = 0.5


# SQuAD v1.1 official normalisation and scores
def norm(s):
    s = s.lower()
    s = "".join(ch for ch in s if ch not in set(string.punctuation))
    s = re.sub(r"\b(a|an|the)\b", " ", s)
    return " ".join(s.split())


def f1(pred, gold):
    p, g = norm(pred).split(), norm(gold).split()
    common = Counter(p) & Counter(g)
    ns = sum(common.values())
    if ns == 0:
        return 0.0
    pr, rc = ns / len(p), ns / len(g)
    return 2 * pr * rc / (pr + rc)


def best(pred, golds):
    em = max(float(norm(pred) == norm(g)) for g in golds)
    return em, max(f1(pred, g) for g in golds)


def wilson(k, n, z=1.96):
    if n == 0:
        return (float("nan"),) * 2
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return c - h, c + h


def pct(k, n):
    lo, hi = wilson(k, n)
    return f"{100 * k / n:.1f}% [{100 * lo:.1f}, {100 * hi:.1f}] ({k}/{n})" if n else "n/a"


def load(arm):
    p = out_dir / f"reader_{arm}.jsonl"
    return {r["i"]: r for r in map(json.loads, p.read_text().splitlines())} if p.exists() else {}


ret = json.loads((out_dir / "retrieved.json").read_text())
chunks = json.loads((out_dir / "chunks.json").read_text())
rag, orc, clo = load("rag"), load("oracle"), load("closed")
ABSTAIN = "not in the context"
rows = []
for o in ret:
    i = o["i"]
    if i not in rag:
        continue
    em, f = best(rag[i]["answer"], o["answers"])
    r = {"i": i, "hit": o["first_hit_rank"] <= K, "rank": o["first_hit_rank"], "em": em, "f1": f, "correct": f >= F1_PASS,
         "abstain": norm(rag[i]["answer"]).startswith(norm(ABSTAIN)), "answer": rag[i]["answer"],
         "prompt_tokens": rag[i]["prompt_tokens"], "seconds": rag[i]["seconds"], "has_gold_chunk": bool(o["gold_chunks"])}
    for name, arm in (("oracle", orc), ("closed", clo)):
        if i in arm:
            e, g = best(arm[i]["answer"], o["answers"])
            r[name] = {"answer": arm[i]["answer"], "f1": g, "em": e, "correct": g >= F1_PASS}
    rows.append(r)
n = len(rows)
L = []
w = L.append
w(f"questions {n}, retrieval top {K} chunks of 256 tokens, reader Qwen2.5-1.5B-Instruct, correct = token F1 >= {F1_PASS} against any gold answer")
w(f"mean prompt tokens {sum(r['prompt_tokens'] for r in rows) / n:.0f}, mean reader seconds {sum(r['seconds'] for r in rows) / n:.1f}")
hit = [r for r in rows if r["hit"]]
miss = [r for r in rows if not r["hit"]]
a = sum(r["hit"] and r["correct"] for r in rows)
b = sum(r["hit"] and not r["correct"] for r in rows)
c = sum(not r["hit"] and r["correct"] for r in rows)
d = sum(not r["hit"] and not r["correct"] for r in rows)
w("")
w("CONFUSION TABLE (rows: was a gold span in the retrieved chunks; columns: was the answer correct)")
w(f"                    correct   wrong   total")
w(f"answer in context   {a:7d} {b:7d} {a + b:7d}")
w(f"answer not in ctx   {c:7d} {d:7d} {c + d:7d}")
w(f"total               {a + c:7d} {b + d:7d} {n:7d}")
w("")
w(f"retrieval hit rate:            {pct(len(hit), n)}")
w(f"accuracy overall:              {pct(a + c, n)}")
w(f"accuracy when answer in ctx:   {pct(a, a + b)}")
w(f"accuracy when not in ctx:      {pct(c, c + d)}")
fails = b + d
w("")
w(f"WRONG ANSWERS: {fails}")
w(f"  generation misses (answer was in the context): {pct(b, fails)}")
w(f"  retrieval misses (answer was not in the context): {pct(d, fails)}")
w(f"  share of the wrong answers that more retrieval hit-rate could remove at best: {pct(d, fails)}")
w("")
w("CEILINGS")
w(f"  if retrieval were perfect and the reader unchanged (accuracy when in ctx applied to all): {100 * a / max(a + b, 1):.1f}%")
w(f"  if the reader were perfect and retrieval unchanged (hit rate): {100 * len(hit) / n:.1f}%")
import csv
art_dir = Path(__file__).parent
lab_early = {int(x["i"]): x for x in csv.DictReader(open(art_dir / "labels.tsv"), delimiter="\t", quoting=csv.QUOTE_NONE)}
true_gen = [r for r in rows if lab_early.get(r["i"], {}).get("side") == "generation" and lab_early[r["i"]]["category"] != "grader-miss"]
oc = [r for r in true_gen if "oracle" in r]
w(f"  gold chunk alone (oracle) was run on the generation misses, in a fixed order, until time ran out: {len(oc)} of the {len(true_gen)} generation misses the hand labels count as wrong")
if oc:
    w(f"    right with the gold chunk alone: {pct(sum(r['oracle']['correct'] for r in oc), len(oc))}")
    w(f"    still wrong with the gold chunk alone: {pct(sum(not r['oracle']['correct'] for r in oc), len(oc))}")
cl = [r for r in rows if "closed" in r]
if cl:
    w(f"  closed book (no context), {len(cl)} questions: {pct(sum(r['closed']['correct'] for r in cl), len(cl))}")
    w(f"  of the {c} correct answers without the answer in context, closed book also right: {sum(1 for r in cl if (not r['hit']) and r['correct'] and r['closed']['correct'])}")
w("")
w("ABSTAINING ('not in the context')")
w(f"  when the answer was in the context: {pct(sum(r['abstain'] for r in hit), len(hit))}")
w(f"  when it was not: {pct(sum(r['abstain'] for r in miss), len(miss))}")
w("")
w("GRADER CHECK")
w(f"  exact match overall: {pct(sum(r['em'] == 1 for r in rows), n)}")
w(f"  F1 >= 0.5 but not exact: {sum(r['correct'] and r['em'] < 1 for r in rows)} answers (read by hand in grader_check.json)")
w(f"  rank of the first gold chunk among hits: " + ", ".join(f"{k}:{v}" for k, v in sorted(Counter(r['rank'] for r in hit).items())))
w(f"  misses with the gold chunk at rank 5 to 20: {sum(1 for r in miss if 5 <= r['rank'] <= 20)}; beyond the 20 reranked: {sum(1 for r in miss if r['rank'] > 20)}")

import csv
art_dir = Path(__file__).parent
lab_rows = list(csv.DictReader(open(art_dir / "labels.tsv"), delimiter="\t", quoting=csv.QUOTE_NONE))
w("")
w("HAND LABELS (one reader, one pass; art/labels.tsv)")
for side in ("retrieval", "generation"):
    cnt = Counter(x["category"] for x in lab_rows if x["side"] == side)
    w(f"  {side} misses: {sum(cnt.values())}")
    for k_, v_ in cnt.most_common():
        w(f"    {k_}: {v_}")
retd0 = {o["i"]: o for o in ret}
adj = 0
nret = 0
for x in lab_rows:
    if x["side"] != "retrieval":
        continue
    o = retd0[int(x["i"])]
    nret += 1
    if any(abs(c - g) == 1 for c in o["top"][:K] for g in o["gold_chunks"]):
        adj += 1
w(f"  retrieval misses where a retrieved chunk sat directly next to the gold chunk: {adj} of {nret}")
gl = list(csv.DictReader(open(art_dir / "grader_check_labels.tsv"), delimiter="\t", quoting=csv.QUOTE_NONE))
gc = Counter(x["verdict"] for x in gl)
w(f"  of the {len(gl)} answers passed by F1 but not exact match, read by hand: right {gc['right']}, wrong {gc['wrong']}, arguable {gc['arguable']}")
gmiss = sum(1 for x in lab_rows if x["category"] == "grader-miss")
w(f"  of the {len(lab_rows)} answers flagged wrong, labelled grader-miss (the answer was right or arguably right): {gmiss} generation + 2 retrieval (#86, #166)")
(out_dir / "analysis.txt").write_text("\n".join(L) + "\n")
print("\n".join(L))

# failure dump for the hand labels
def around(text, answers, width=160):
    t = text
    for ans in answers:
        j = t.find(ans)
        if j >= 0:
            return t[max(0, j - width): j + len(ans) + width].replace("\n", " ")
    return None


retd = {o["i"]: o for o in ret}
fail = []
for r in rows:
    if r["correct"]:
        continue
    o = retd[r["i"]]
    gold_ctx = next((around(chunks[str(c)], o["answers"]) for c in o["gold_chunks"]), None)
    retrieved_snips = [{"rank": j, "chunk": c, "is_gold_chunk": c in o["gold_chunks"], "starts": chunks[str(c)].strip()[:110].replace("\n", " ")}
                       for j, c in enumerate(o["top"][:K], start=1)]
    fail.append({"i": r["i"], "id": o["id"], "article": o["article"], "question": o["question"], "gold_answers": sorted(set(o["answers"])),
                 "answer_in_context": r["hit"], "first_gold_chunk_rank": r["rank"], "reader_answer": r["answer"], "f1": round(r["f1"], 2),
                 "abstained": r["abstain"], "oracle_answer": r.get("oracle", {}).get("answer"), "oracle_correct": r.get("oracle", {}).get("correct"),
                 "closed_answer": r.get("closed", {}).get("answer"), "gold_passage": gold_ctx, "retrieved": retrieved_snips,
                 "has_gold_chunk": r["has_gold_chunk"]})
(out_dir / "failures.json").write_text(json.dumps(fail, indent=1))
chk = [{"i": r["i"], "question": retd[r["i"]]["question"], "gold": sorted(set(retd[r["i"]]["answers"])), "answer": r["answer"], "f1": round(r["f1"], 2)}
       for r in rows if r["correct"] and r["em"] < 1]
(out_dir / "grader_check.json").write_text(json.dumps(chk, indent=1))
(out_dir / "analysis.json").write_text(json.dumps({"n": n, "K": K, "a_hit_correct": a, "b_hit_wrong": b, "c_miss_correct": c, "d_miss_wrong": d,
                                                    "rows": rows}))
print(f"wrote {len(fail)} failures, {len(chk)} grader-check answers")
