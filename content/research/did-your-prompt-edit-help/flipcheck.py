"""A prompt regression check you can run in CI: diff two prompt versions case by case.

usage: python flipcheck.py raw.jsonl base defs [--alpha 0.05]

Prints the flip matrix, the McNemar exact p-value, the cases the edit broke (index in the AG News test split, gold label,
old prediction, new prediction) and how the broken and fixed cases moved between labels. Exit code 1 if the edit made
accuracy worse AND the drop is significant, so a pipeline can block it. A drop that is not significant exits 0 but still
lists every broken case, because 'not significant' is not 'nothing broke'.
"""
import json, sys
from collections import Counter
from scipy.stats import binomtest

LABELS = ["World", "Sports", "Business", "Technology"]
path, old, new = sys.argv[1:4]
alpha = float(sys.argv[sys.argv.index("--alpha") + 1]) if "--alpha" in sys.argv else 0.05
rows = [json.loads(l) for l in open(path)]
get = lambda arm: {r["idx"]: r for r in rows if r["arm"] == arm}
a, b = get(old), get(new)
assert a.keys() == b.keys() and a, "both versions must be scored on the same cases"

fixed = [i for i in a if a[i]["pred"] != a[i]["gold"] and b[i]["pred"] == b[i]["gold"]]
broken = [i for i in a if a[i]["pred"] == a[i]["gold"] and b[i]["pred"] != b[i]["gold"]]
n = len(a)
both = sum(1 for i in a if a[i]["pred"] == a[i]["gold"] and b[i]["pred"] == b[i]["gold"])
neither = n - both - len(fixed) - len(broken)
d = len(fixed) + len(broken)
p = 1.0 if d == 0 else binomtest(len(fixed), d, 0.5).pvalue
net = len(fixed) - len(broken)

print(f"{old} -> {new} on {n} cases")
print(f"  right in both {both}   fixed {len(fixed)}   broken {len(broken)}   wrong in both {neither}")
print(f"  net {net:+d} cases ({100*net/n:+.1f} points), flips {d} ({100*d/n:.1f}%), McNemar exact p = {p:.4f}")
print(f"  broken cases (idx, gold, was -> now):")
for i in sorted(broken):
    print(f"    {i:5d}  {LABELS[a[i]['gold']]:10s} {LABELS[a[i]['pred']]} -> {LABELS[b[i]['pred']]}")
print("  fixed cases by label move:", dict(Counter(f"{LABELS[a[i]['pred']]}->{LABELS[b[i]['pred']]}" for i in fixed)))
print("  broken cases by label move:", dict(Counter(f"{LABELS[a[i]['pred']]}->{LABELS[b[i]['pred']]}" for i in broken)))
bad = net < 0 and p < alpha
print("  verdict:", "BLOCK, a significant drop" if bad else "pass (check the broken list above)")
sys.exit(1 if bad else 0)
