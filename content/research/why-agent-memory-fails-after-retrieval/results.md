# Agent Memory Post-Retrieval & Write-Path Benchmark Analysis

## 1. Same 72.0% retrieval, before vs after date stamping + header rule (Sonnet, n=400)

- Overall undated: 59.3% (237/400, 95% CI 54.4% to 64.0%)
- Overall dated + header sentence: 76.5% (306/400, 95% CI 72.1% to 80.4%)
- Paired sign test: 78 fixed, 9 broken, p = 7.47e-15

| LoCoMo category | Undated | Dated + rule | Delta (pp) |
| --- | --- | --- | --- |
| Temporal (n=99) | 27.3% (27/99) | 88.9% (88/99) | +61.6 |
| Multi-hop (n=78) | 46.2% (36/78) | 46.2% (36/78) | +0.0 |
| Open-domain (n=23) | 56.5% (13/23) | 69.6% (16/23) | +13.0 |
| Single-hop (n=200) | 80.5% (161/200) | 83.0% (166/200) | +2.5 |

## 2. Header-sentence ablation & full temporal confirmation (Llama-3.3-70B)

- 400-question temporal (n=84): undated 64.3% -> dates alone 64.3% -> dates + header rule 71.4%
- Full LoCoMo temporal (n=321): 66.4% (213/321, 95% CI 61.0% to 71.3%) -> 77.6% (249/321, 95% CI 72.7% to 81.8%) (54 fixed / 18 broken, p = 2.57e-5)

## 3. Changed facts through write pipeline (LongMemEval knowledge-update, n=78)

- Undated arrival-time writes: 70.5% (55/78, 95% CI 59.6% to 79.5%) (2 supersessions/q)
- Source capture time (capturedAt), in order: 79.5% (62/78, 95% CI 69.2% to 87.0%) (7 fixed / 0 broken, p = 0.0156)
- Source capture time (capturedAt), newest-first arrival: 78.2% (61/78, 95% CI 67.8% to 85.9%) (0 fixed / 1 broken vs in-order)
- Rejected naive recency header (n=72): 72.2% -> 69.4%

## 4. False supersession & dedup guards on LoCoMo

- Write-time cosine >= 0.92: 312 retired (62 true evidence) -> shared-word guard: 94 retired (3 true evidence, -95.2% evidence loss)
- Read-time numeric overwrite: 646 removed (85 evidence across 79/1536 questions) -> shared-word guard: 135 removed (5 evidence across 5 questions, -94.1% evidence loss)

## 5. Multi-hop full-evidence coverage ceiling (LoCoMo category 1, n=78)

- limit=10 (baseline): 25.6% (20/78) at 481 mean tokens
- limit=15: 25.6% (20/78) at 656 mean tokens
- limit=20: 28.2% (22/78) at 816 mean tokens
- limit=30: 29.5% (23/78) at 1088 mean tokens
- limit=10 + rewriteQuery: 23.1% (18/78) at 479 mean tokens
- limit=10 + decompose: 26.9% (21/78) at 483 mean tokens

## 6. Uncached input token cost at 3 volumes (Sonnet 5.5 $2.00/1M input tokens, checked 2026-11-14)

| Strategy | Tok/query | Recall | QA (n=1,536) | 1k q/mo | 50k q/mo | 1M q/mo |
| --- | --- | --- | --- | --- | --- | --- |
| limit=10 (packed) | 540 | 78.2% | 79.4% | $1.08 | $54.00 | $1,080.00 |
| limit=20 (shipped) | 914 | 82.7% | 82.9% | $1.83 | $91.40 | $1,828.00 |
| limit=40 | 1,392 | 85.7% | 83.8% | $2.78 | $139.20 | $2,784.00 |
| Full conversation paste | 18,853 | 99.7% | n/a | $37.71 | $1,885.30 | $37,706.00 |
