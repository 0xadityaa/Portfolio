"""Write the two animated SVG figures from results/cascade.json.

usage: python make_figs.py RESULTS_DIR OUT_DIR
Outputs OUT_DIR/cascade-vs-split.svg and OUT_DIR/routing-vs-chance.svg
"""
import json
import sys

res, out = sys.argv[1], sys.argv[2]
R = json.load(open(f"{res}/cascade.json"))

BG, INK, MUTE, GRID, CLAY = "#272725", "#FAF9F5", "#B5B3AA", "#474743", "#DB8061"
STYLE = ('<style data-standalone="">text{font-family:"DM Sans",Helvetica,Arial,sans-serif}'
         '.m{font-family:"DM Mono",Menlo,Consolas,monospace}'
         '.h{font-family:Newsreader,Georgia,serif;font-weight:500}</style>')


def head(h, label):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" data-viz="" viewBox="0 0 560 {h}" width="560" height="{h}" '
            f'role="img" aria-label="{label}">{STYLE}<rect width="560" height="{h}" fill="{BG}"/>')


# ---------- figure 1: accuracy against compute ----------
acc_s = R["threshold_sweep"][0]["acc"]
cost_s = R["small_cost_share"]
acc_l = R["threshold_sweep"][-1]["acc"]
xmax, ymin, ymax = 1.3, 0.05, 0.32
px, py, pw, ph, H = 64, 92, 456, 240, 410


def X(v):
    return px + v / xmax * pw


def Y(v):
    return py + ph - (v - ymin) / (ymax - ymin) * ph


conf = [(r["cost"], r["acc"]) for r in R["conf_curve"] if r["cost"] <= xmax]
conf.sort()
leng = [(r["cost"], r["acc"]) for r in R["len_curve"] if r["cost"] <= xmax]
leng.sort()
sw = {r["threshold"]: r for r in R["threshold_sweep"]}
t10 = sw[0.1]
split10 = t10["split_acc"]
orc = R["oracle"]

label = (f"Accuracy against compute for Qwen2.5 on 112 trivia questions. Always using the 0.5B costs {cost_s:.2f} and scores "
         f"{100 * acc_s:.0f} percent, always using the 1.5B costs 1.00 and scores {100 * acc_l:.0f} percent. "
         f"A cascade that escalates below a 0.5B confidence of 0.1 costs {t10['cost']:.2f} and scores {100 * t10['acc']:.0f} percent, "
         f"{100 * (split10 - t10['acc']):.0f} points under the straight line between the two models.")
s = [head(H, label)]
s.append(f'<g class="a-fade" style="--d:0s;--t:.5s"><text class="h" x="24" y="42" font-size="24" fill="{INK}">The cascade lands under the line</text>'
         f'<text x="24" y="66" font-size="15" fill="{MUTE}">Accuracy against compute, 112 questions. Always-1.5B costs 1.00.</text></g>')
for v in (0.1, 0.2, 0.3):
    s.append(f'<path class="a-fade" style="--d:.3s;--t:.5s" d="M{px} {Y(v):.1f}H{px + pw}" stroke="{GRID}" stroke-width="1" stroke-dasharray="3 4"/>')
    s.append(f'<text class="m a-fade" style="--d:.4s;--t:.5s" x="{px - 8}" y="{Y(v) + 4:.1f}" text-anchor="end" font-size="13" fill="{MUTE}">{int(v * 100)}%</text>')
for v in (0.25, 0.5, 0.75, 1.0):
    s.append(f'<text class="m a-fade" style="--d:.4s;--t:.5s" x="{X(v):.1f}" y="{py + ph + 20}" text-anchor="middle" font-size="13" fill="{MUTE}">{v:.2f}</text>')
s.append(f'<path class="a-draw" pathLength="1" style="--d:.15s;--t:.5s" d="M{px} {py}V{py + ph}H{px + pw}" stroke="{MUTE}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>')
s.append(f'<text class="a-fade" style="--d:.4s;--t:.5s" x="{px + pw / 2}" y="{py + ph + 42}" text-anchor="middle" font-size="14" fill="{MUTE}">Compute per question (always-1.5B = 1.00)</text>')
# straight line: send a random share of questions straight to each model
s.append(f'<path class="a-draw" pathLength="1" style="--d:.5s;--t:.7s" d="M{X(cost_s):.1f} {Y(acc_s):.1f}L{X(1.0):.1f} {Y(acc_l):.1f}H{X(xmax):.1f}" stroke="{MUTE}" stroke-width="1.5" stroke-dasharray="3 4" fill="none"/>')
# length cascade
d = "M" + "L".join(f"{X(a):.1f} {Y(b):.1f}" for a, b in leng)
s.append(f'<path class="a-draw" pathLength="1" style="--d:.9s;--t:.9s" d="{d}" stroke="{MUTE}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>')
# confidence cascade (step through every distinct threshold)
d = "M" + "L".join(f"{X(a):.1f} {Y(b):.1f}" for a, b in conf)
s.append(f'<path class="a-draw" pathLength="1" style="--d:1.1s;--t:1.0s" d="{d}" stroke="{CLAY}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>')
# endpoints and oracle
s.append(f'<g class="a-fade" style="--d:.7s;--t:.4s"><circle cx="{X(cost_s):.1f}" cy="{Y(acc_s):.1f}" r="5" fill="{INK}"/>'
         f'<text x="{X(cost_s) + 10:.1f}" y="{Y(acc_s) + 20:.1f}" font-size="14" fill="{INK}">always 0.5B, {100 * acc_s:.1f}%</text></g>')
s.append(f'<g class="a-fade" style="--d:.7s;--t:.4s"><circle cx="{X(1.0):.1f}" cy="{Y(acc_l):.1f}" r="5" fill="{INK}"/>'
         f'<text x="{px + pw:.1f}" y="{Y(acc_l) - 12:.1f}" text-anchor="end" font-size="14" fill="{INK}">always 1.5B, {100 * acc_l:.1f}%</text></g>')
s.append(f'<g class="a-fade" style="--d:1.4s;--t:.4s"><path d="M{X(orc["cost"]) - 5:.1f} {Y(orc["acc"]) - 5:.1f}l10 10m0 -10l-10 10" stroke="{INK}" stroke-width="2" stroke-linecap="round"/>'
         f'<text x="{X(orc["cost"]) + 12:.1f}" y="{Y(orc["acc"]) + 5:.1f}" font-size="14" fill="{INK}">perfect router, {100 * orc["acc"]:.1f}%</text></g>')
# direct labels
s.append(f'<g class="a-fade" style="--d:2.0s;--t:.4s"><text x="{X(0.31):.1f}" y="{Y(0.252):.1f}" font-size="14" fill="{MUTE}">straight line: each</text>'
         f'<text x="{X(0.31):.1f}" y="{Y(0.252) + 17:.1f}" font-size="14" fill="{MUTE}">question to one model</text></g>')
s.append(f'<g class="a-fade" style="--d:2.2s;--t:.4s"><g class="a-pop"><text x="{px + pw:.1f}" y="{Y(0.16):.1f}" text-anchor="end" font-size="15" fill="{CLAY}">0.5B confidence cascade</text></g></g>')
s.append(f'<text class="a-fade" style="--d:2.4s;--t:.4s" x="{px + pw:.1f}" y="{Y(0.16) + 18:.1f}" text-anchor="end" font-size="14" fill="{MUTE}">grey: escalate on answer length</text>')
s.append("</svg>")
open(f"{out}/cascade-vs-split.svg", "w").write("".join(s))

# ---------- figure 2: gain over escalating at random, at matched escalation rates ----------
rows = R["matched"]
ylo, yhi = -8.0, 8.0
px, py, pw, ph, H2 = 64, 108, 456, 232, 424


def Y2(v):
    return py + ph - (v - ylo) / (yhi - ylo) * ph


step = pw / len(rows)
label = ("Accuracy gain over escalating at random, at eight escalation rates from 20 to 90 percent, for the 0.5B confidence router and "
         "an answer-length router. Every 95 percent interval crosses zero. "
         f"The confidence router ranges from {100 * min(r['conf_minus_random'] for r in rows):.1f} to {100 * max(r['conf_minus_random'] for r in rows):+.1f} points.")
s = [head(H2, label)]
s.append(f'<g class="a-fade" style="--d:0s;--t:.5s"><text class="h" x="24" y="42" font-size="24" fill="{INK}">Neither signal beats picking at random</text>'
         f'<text x="24" y="66" font-size="15" fill="{MUTE}">Accuracy gain over a random escalation at the same rate, with 95% intervals.</text></g>')
for v in (-6, -3, 3, 6):
    s.append(f'<path class="a-fade" style="--d:.3s;--t:.5s" d="M{px} {Y2(v):.1f}H{px + pw}" stroke="{GRID}" stroke-width="1" stroke-dasharray="3 4"/>')
    s.append(f'<text class="m a-fade" style="--d:.4s;--t:.5s" x="{px - 8}" y="{Y2(v) + 4:.1f}" text-anchor="end" font-size="13" fill="{MUTE}">{v:+d}</text>')
s.append(f'<path class="a-draw" pathLength="1" style="--d:.15s;--t:.5s" d="M{px} {Y2(0):.1f}H{px + pw}" stroke="{MUTE}" stroke-width="1.5" stroke-linecap="round" fill="none"/>')
s.append(f'<text class="m a-fade" style="--d:.4s;--t:.5s" x="{px - 8}" y="{Y2(0) + 4:.1f}" text-anchor="end" font-size="13" fill="{MUTE}">0</text>')
s.append(f'<text class="a-fade" style="--d:.4s;--t:.5s" x="24" y="{py - 14}" font-size="14" fill="{MUTE}">Points of accuracy</text>')
for i, r in enumerate(rows):
    cx = px + step * (i + 0.5)
    d0 = 0.6 + i * 0.15
    s.append(f'<text class="m a-fade" style="--d:.4s;--t:.5s" x="{cx:.1f}" y="{py + ph + 20}" text-anchor="middle" font-size="13" fill="{MUTE}">{int(round(100 * r["esc"]))}%</text>')
    for key, dx, col in (("len_minus_random", 9, MUTE), ("conf_minus_random", -9, CLAY)):
        v, (lo, hi) = 100 * r[key], [100 * z for z in r[key + "_ci"]]
        x = cx + dx
        s.append(f'<path class="a-fade" style="--d:{d0:.2f}s;--t:.4s" d="M{x:.1f} {Y2(max(lo, ylo)):.1f}V{Y2(min(hi, yhi)):.1f}" stroke="{col}" stroke-width="2" stroke-linecap="round"/>')
        s.append(f'<circle class="a-fade" style="--d:{d0 + 0.1:.2f}s;--t:.4s" cx="{x:.1f}" cy="{Y2(v):.1f}" r="4" fill="{col}"/>')
s.append(f'<text class="a-fade" style="--d:.4s;--t:.5s" x="{px + pw / 2}" y="{py + ph + 42}" text-anchor="middle" font-size="14" fill="{MUTE}">Share of questions escalated to the 1.5B</text>')
s.append(f'<g class="a-fade" style="--d:2.0s;--t:.4s"><circle cx="{px + 4}" cy="{H2 - 22}" r="4" fill="{CLAY}"/><text x="{px + 16}" y="{H2 - 17}" font-size="14" fill="{INK}">0.5B confidence</text>'
         f'<circle cx="{px + 160}" cy="{H2 - 22}" r="4" fill="{MUTE}"/><text x="{px + 172}" y="{H2 - 17}" font-size="14" fill="{INK}">answer length</text></g>')
s.append("</svg>")
open(f"{out}/routing-vs-chance.svg", "w").write("".join(s))
print("figures written")
