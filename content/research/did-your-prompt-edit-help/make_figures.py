"""Draw the two animated figures from results.json (final frame is the file; motion classes follow docs/visuals.md).

usage: python3 make_figures.py          (run from this folder; writes ../../../public/images/blog/prompt-edit-*.svg)
"""
import json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "..", "public", "images", "blog")
R = json.load(open(os.path.join(HERE, "results.json")))
INK, MUTED, LINE, BG, CLAY = "#FAF9F5", "#B5B3AA", "#474743", "#272725", "#DB8061"
STYLE = ('<style data-standalone="">text{font-family:"DM Sans",Helvetica,Arial,sans-serif}'
         '.m{font-family:"DM Mono",Menlo,Consolas,monospace}'
         '.h{font-family:Newsreader,Georgia,serif;font-weight:500}</style>')


def head(h, label):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" data-viz="" viewBox="0 0 560 {h}" width="560" height="{h}" '
            f'role="img" aria-label="{label}">{STYLE}<rect width="560" height="{h}" fill="{BG}"/>')


def title(t, sub):
    return (f'<g class="a-fade" style="--d:0s;--t:.5s"><text class="h" x="24" y="42" font-size="24" fill="{INK}">{t}</text>'
            f'<text x="24" y="66" font-size="15" fill="{MUTED}">{sub}</text></g>')


def text(x, y, t, d, size=15, fill=INK, anchor=None, m=False, dur=.4):
    a = f' text-anchor="{anchor}"' if anchor else ""
    return (f'<text class="{"m " if m else ""}a-fade" style="--d:{d:.2f}s;--t:{dur}s" x="{x:.1f}" y="{y:.1f}"{a} '
            f'font-size="{size}" fill="{fill}">{t}</text>')


def save(name, s):
    s += "</svg>\n"
    open(os.path.join(OUT, name), "w").write(s)
    print(name, len(s))


# ---- figure 1: fixed and broken per edit -------------------------------------------------------------------------
rows = [("defs", "Add definitions"), ("persona", "Add a persona"), ("whitespace", "Whitespace only"),
        ("terse", "Cut to a stub")]
CX, K = 300, 2.4  # axis x and pixels per case
s = head(290, "Cases fixed and broken against the baseline prompt on 300 articles. Adding definitions fixed 13 and broke 6, "
              "net plus 7. Adding a persona fixed 8 and broke 2. Extra whitespace fixed 4 and broke 1. Cutting the "
              "prompt to a stub fixed 6 and broke 59.")
s += title("Even a whitespace edit flips cases", "Cases fixed and broken against the baseline, 300 articles.")
s += text(CX - 8, 98, "broken", .3, 13, MUTED, "end") + text(CX + 8, 98, "fixed", .3, 13, MUTED)
s += text(440, 98, "net", .3, 13, MUTED, "end") + text(536, 98, "McNemar p", .3, 13, MUTED, "end")
s += (f'<path class="a-draw" pathLength="1" style="--d:.15s;--t:.5s" d="M{CX} 104V262" stroke="{MUTED}" '
      f'stroke-width="1.5" stroke-linecap="round" fill="none"/>')
for i, (key, label) in enumerate(rows):
    e = R["edits"][key]
    y = 112 + i * 40
    d = .5 + i * .3
    bw, fw = e["broken"] * K, e["fixed"] * K
    s += text(24, y + 19, label, d, 15, INK)
    # bars: fixed grows right from the axis, broken fades in on its left
    s += (f'<rect class="a-growx" style="--d:{d:.2f}s;--t:.6s" x="{CX}" y="{y}" width="{fw:.1f}" height="26" rx="2" '
          f'fill="{MUTED}"/>')
    s += (f'<rect class="a-fade" style="--d:{d:.2f}s;--t:.6s" x="{CX - bw:.1f}" y="{y}" width="{bw:.1f}" height="26" '
          f'rx="2" fill="{CLAY}"/>')
    s += text(CX - bw - 6, y + 19, str(e["broken"]), d + .3, 15, CLAY, "end", m=True)
    s += text(CX + fw + 6, y + 19, str(e["fixed"]), d + .3, 15, INK, m=True)
    s += text(440, y + 19, f'{e["net"]:+d}', d + .4, 15, INK, "end", m=True)
    p = e["p"]
    s += text(536, y + 19, "&lt;0.001" if p < 0.001 else f"{p:.2f}", d + .4, 15, INK, "end", m=True)
save("prompt-edit-flips.svg", s)

# ---- figure 2: power against test-set size ------------------------------------------------------------------------
X0, X1, Y0, Y1 = 64, 520, 236, 100  # plot box; y runs from 0% at Y0 to 100% at Y1
lo, hi = math.log10(50), math.log10(10000)
px = lambda n: X0 + (math.log10(n) - lo) / (hi - lo) * (X1 - X0)
py = lambda p: Y0 - p * (Y0 - Y1)
s = head(300, "Chance that a McNemar test calls the edit real, against the number of test cases. Adding definitions reaches "
              "80 percent at about 1,000 cases and is at 28 percent with 300. Adding a persona reaches 93 percent at "
              "1,000 cases. Cutting the prompt to a stub is caught 98 percent of the time with only 100 cases.")
s += title("Calling a 2-point change takes 1,000 cases", "Share of test sets where McNemar rejects at 5%, flips as measured.")
for f in (0, .5, 1):
    s += (f'<path class="a-fade" style="--d:.3s;--t:.5s" d="M{X0} {py(f):.1f}H{X1}" stroke="{LINE}" stroke-width="1" '
          f'stroke-dasharray="3 4"/>')
    s += text(X0 - 8, py(f) + 5, f"{int(f*100)}%", .4, 13, MUTED, "end", m=True)
s += (f'<path class="a-fade" style="--d:.4s;--t:.5s" d="M{X0} {py(.8):.1f}H{X1}" stroke="{MUTED}" stroke-width="1" '
      f'stroke-dasharray="3 4"/>' + text(X0 - 8, py(.8) + 5, "80%", .4, 13, INK, "end", m=True))
s += (f'<path class="a-draw" pathLength="1" style="--d:.15s;--t:.5s" d="M{X0} {Y1 - 6}V{Y0}H{X1}" stroke="{MUTED}" '
      f'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>')
for n in (100, 300, 1000, 3000, 10000):
    s += text(px(n), Y0 + 22, f"{n:,}", .4, 13, MUTED, "middle", m=True)
s += text(X1, Y0 + 40, "test cases (log scale)", .4, 13, MUTED, "end")
series = [("terse", MUTED, 1.0, "Cut to a stub"), ("persona", INK, 1.4, "Add a persona"), ("defs", CLAY, 1.8, "Add definitions")]
for key, col, d, label in series:
    pw = R["power"][key]
    pts = [(int(n), v) for n, v in pw.items()]
    path = "M" + "L".join(f"{px(n):.1f} {py(v):.1f}" for n, v in pts)
    s += (f'<path class="a-draw" pathLength="1" style="--d:{d - .5:.2f}s;--t:.9s" d="{path}" stroke="{col}" '
          f'stroke-width="{3 if key == "defs" else 2}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>')
# legend, lower right where no curve runs
for i, (key, col, d, label) in enumerate(reversed(series)):
    y = 176 + i * 22
    s += (f'<path class="a-fade" style="--d:2s;--t:.4s" d="M372 {y}h20" stroke="{col}" stroke-width="{3 if key == "defs" else 2}" '
          f'stroke-linecap="round"/>' + text(400, y + 5, label, 2.0, 15, col if key != "terse" else MUTED))
# annotation for defs at 300 and 1,000
s += (f'<g class="a-fade" style="--d:2.2s;--t:.4s"><circle cx="{px(300):.1f}" cy="{py(R["power"]["defs"]["300"]):.1f}" r="4" fill="{CLAY}"/>'
      f'<circle cx="{px(1000):.1f}" cy="{py(R["power"]["defs"]["1000"]):.1f}" r="4" fill="{CLAY}"/></g>')
s += text(px(300) + 10, py(R["power"]["defs"]["300"]) + 22, f'{round(100*R["power"]["defs"]["300"])}% at 300', 2.2, 15, CLAY, m=False)
s += text(px(1000) + 10, py(R["power"]["defs"]["1000"]) + 24, f'{round(100*R["power"]["defs"]["1000"])}% at 1,000', 2.3, 15, CLAY)
save("prompt-edit-power.svg", s)
