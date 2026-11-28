"""Stage 1: rebuild the retriever from the reranker post and write the top chunks for the first N questions.

Usage: python retrieve.py DATA_DIR CACHE_DIR OUT_DIR [N_QUESTIONS]

The retriever is the one from content/research/a-reranker-ties-fusion-at-15-times-the-latency/run.py
(256-token chunks, BM25 + bge-small fused with RRF k=60, cross-encoder reorders the top 20). Nothing is
re-scored: the cross-encoder scores come from that post's cached ce_scores_256.npz, and the embeddings
from its cache. The question sample is the same seeded permutation (seed 20261115), so the first N
questions here are the first N there.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import scipy.sparse as sp
import tiktoken

SEED = 20261115
SIZE = 256
TOPN = 100
POOL = 20
RRF_K = 60
K1, B = 1.2, 0.75
SAMPLE_N = 2000       # the reranker post drew 2,000 and scored the first 1,675
data_dir, cache_dir, out_dir = (Path(a) for a in sys.argv[1:4])
N = int(sys.argv[4]) if len(sys.argv) > 4 else 300
out_dir.mkdir(parents=True, exist_ok=True)
enc = tiktoken.get_encoding("o200k_base")

squad = json.loads((data_dir / "dev-v1.1.json").read_text())
docs, questions = [], []
for art in squad["data"]:
    parts, pos, para_off = [], 0, []
    for p in art["paragraphs"]:
        para_off.append(pos)
        parts.append(p["context"])
        pos += len(p["context"]) + 2
    text = "\n\n".join(parts)
    d = len(docs)
    docs.append({"title": art["title"], "text": text})
    for p, off in zip(art["paragraphs"], para_off):
        for qa in p["qas"]:
            spans, answers = set(), []
            for a in qa["answers"]:
                s = off + a["answer_start"]
                spans.add((s, s + len(a["text"])))
                answers.append(a["text"])
            questions.append({"id": qa["id"], "doc": d, "q": qa["question"], "spans": sorted(spans), "answers": answers})

rng = np.random.default_rng(SEED)
sample = rng.permutation(len(questions))[:SAMPLE_N]

chunks = []
for di, d in enumerate(docs):
    toks = enc.encode(d["text"])
    text, offs = enc.decode_with_offsets(toks)
    n = len(toks)
    for a in range(0, n, SIZE):
        b = min(a + SIZE, n)
        cs = offs[a]
        ce = offs[b] if b < n else len(d["text"])
        chunks.append((di, cs, ce, b - a))
        if b >= n:
            break
texts = [docs[di]["text"][cs:ce] for di, cs, ce, _ in chunks]
print("chunks", len(chunks))

WORD = re.compile(r"[a-z0-9]+")
vocab, rows, cols, vals, dl = {}, [], [], [], []
for r, t in enumerate(texts):
    words = WORD.findall(t.lower())
    dl.append(len(words))
    cnt = {}
    for w in words:
        cnt[w] = cnt.get(w, 0) + 1
    for w, c in cnt.items():
        j = vocab.setdefault(w, len(vocab))
        rows.append(r)
        cols.append(j)
        vals.append(c)
n = len(texts)
tf = sp.csr_matrix((vals, (rows, cols)), shape=(n, len(vocab)), dtype=np.float32)
dl = np.array(dl, dtype=np.float32)
df = np.asarray((tf > 0).sum(axis=0)).ravel()
idf = np.log(1 + (n - df + 0.5) / (df + 0.5)).astype(np.float32)
tf = tf.tocoo()
denom = tf.data + K1 * (1 - B + B * dl[tf.row] / dl.mean())
W = sp.csr_matrix((tf.data * (K1 + 1) / denom * idf[tf.col], (tf.row, tf.col)), shape=tf.shape)

qtexts = [questions[i]["q"] for i in sample]
qr, qc = [], []
for i, q in enumerate(qtexts):
    for w_ in set(WORD.findall(q.lower())):
        j = vocab.get(w_)
        if j is not None:
            qr.append(i)
            qc.append(j)
Q = sp.csr_matrix((np.ones(len(qr), dtype=np.float32), (qr, qc)), shape=(len(qtexts), len(vocab)))


def topn_rows(S, n_):
    idx = np.argpartition(-S, n_, axis=1)[:, :n_]
    part = np.take_along_axis(S, idx, axis=1)
    order = np.argsort(-part, axis=1, kind="stable")
    return np.take_along_axis(idx, order, axis=1)


top_bm = topn_rows((Q[:N] @ W.T).toarray(), TOPN)
Qe = np.load(cache_dir / f"queries_{SAMPLE_N}_{SEED}.npy")
De = np.load(cache_dir / f"emb_{SIZE}_0.npy")
assert De.shape[0] == len(chunks)
top_em = topn_rows(Qe[:N] @ De.T, TOPN)


def rrf(a, b, k=RRF_K):
    score = {}
    for lst in (a, b):
        for r, c in enumerate(lst, start=1):
            score[c] = score.get(c, 0.0) + 1.0 / (k + r)
    return [c for c, _ in sorted(score.items(), key=lambda kv: (-kv[1], kv[0]))[:TOPN]]


z = np.load(cache_dir / f"ce_{SIZE}_{SAMPLE_N}_{SEED}.npz")
ce = {(int(a), int(b)): float(c) for a, b, c in zip(z["q"], z["c"], z["s"])}

by_doc = {}
for ci, (di, cs, ce_, _) in enumerate(chunks):
    by_doc.setdefault(di, []).append((ci, cs, ce_))

out = []
for qi in range(N):
    q = questions[sample[qi]]
    fused = rrf(top_bm[qi], top_em[qi])[:POOL]
    sc = np.array([ce[(qi, int(c))] for c in fused])
    order = [int(fused[j]) for j in np.argsort(-sc, kind="stable")]
    gold = [ci for ci, cs, ce_ in by_doc[q["doc"]] if any(cs <= s and e <= ce_ for s, e in q["spans"])]
    first = next((r for r, c in enumerate(order, start=1) if c in gold), POOL + 1)
    out.append({
        "i": qi, "id": q["id"], "question": q["q"], "answers": q["answers"], "article": docs[q["doc"]]["title"],
        "gold_chunks": gold, "first_hit_rank": first, "top": order[:8],
        "chunk_tokens": {str(c): chunks[c][3] for c in order[:8]},
        "chunk_article": {str(c): docs[chunks[c][0]]["title"] for c in order[:8] + gold},
    })
(out_dir / "retrieved.json").write_text(json.dumps(out))
need = {c for o in out for c in o["top"] + o["gold_chunks"]}
(out_dir / "chunks.json").write_text(json.dumps({str(c): texts[c] for c in sorted(need)}))
for k in (1, 2, 3, 4, 8):
    print(f"hit@{k} = {np.mean([o['first_hit_rank'] <= k for o in out]):.4f}")
print("answer fits no 256-token chunk (span straddles a boundary):", sum(len(o["gold_chunks"]) == 0 for o in out))
