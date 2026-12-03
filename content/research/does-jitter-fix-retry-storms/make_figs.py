"""Draw the two figures from series.json and results.json.

    python3 make_figs.py ../../../public/images/blog

Output: retry-herd-calls-per-second.svg and retry-overload-calls-per-success.svg
(final-frame SVGs with data-viz="" per docs/visuals.md).
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
series = json.load(open(os.path.join(HERE, "series.json")))
results = json.load(open(os.path.join(HERE, "results.json")))
main = results["main (rejected calls cost no tokens)"]

STYLE = ('<style data-standalone="">text{font-family:"DM Sans",Helvetica,Arial,sans-serif}'
         '.m{font-family:"DM Mono",Menlo,Consolas,monospace}'
         '.h{font-family:Newsreader,Georgia,serif;font-weight:500}</style>')
BG, INK, MUTED, GRID, CLAY = "#272725", "#FAF9F5", "#B5B3AA", "#474743", "#DB8061"


def svg(h, label, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" data-viz="" viewBox="0 0 560 {h}" width="560" height="{h}" '
            f'role="img" aria-label="{label}">{STYLE}<rect width="560" height="{h}" fill="{BG}"/>{body}</svg>\n')


# ---------------------------------------------------------------- figure 1: herd, calls per second
def fig_herd():
    x0, x1, tmax = 64, 536, 95
    sx = lambda t: x0 + (x1 - x0) * t / tmax
    cap = 2500.0
    ph = 78  # panel height
    parts = [
        f'<g class="a-fade" style="--d:0s;--t:.5s"><text class="h" x="24" y="42" font-size="24" fill="{INK}">Without jitter, 2,400 clients retry in walls</text>'
        f'<text x="24" y="66" font-size="15" fill="{MUTED}">API calls per second, all clients start at t=0. The limit is 16.7 a second.</text></g>',
    ]
    panels = [("backoff", 116, "No jitter"), ("full jitter", 234, "Full jitter")]
    for key, top, label in panels:
        base = top + ph
        calls = {int(k): v for k, v in series[key]["calls"].items()}
        parts.append(f'<text x="24" y="{top - 14}" font-size="15" fill="{INK}" font-weight="500">{label}</text>')
        parts.append(f'<path class="a-draw" pathLength="1" style="--d:.15s;--t:.5s" d="M{x0} {base}H{x1}" stroke="{MUTED}" stroke-width="1.5" stroke-linecap="round" fill="none"/>')
        if key == "backoff":
            for i, t in enumerate(sorted(calls)):
                h = min(calls[t], cap) / cap * ph
                parts.append(f'<rect class="a-growy" style="--d:{0.5 + 0.12 * i:.2f}s;--t:.5s" x="{sx(t) - 2:.1f}" y="{base - h:.1f}" width="4" height="{h:.1f}" rx="1" fill="{CLAY}"/>')
            parts.append(f'<g class="a-fade" style="--d:1.7s;--t:.4s"><text class="m" x="{x1}" y="{top - 14}" text-anchor="end" font-size="14" fill="{CLAY}" font-weight="500">8 walls of about 2,300 calls</text></g>')
        else:
            pts = []
            for t in range(0, tmax + 1):
                v = min(calls.get(t, 0), cap)
                pts.append((sx(t), base - v / cap * ph))
            d = f"M{x0} {base}" + "".join(f"L{x:.1f} {y:.1f}" for x, y in pts) + f"L{x1} {base}Z"
            parts.append(f'<path class="a-fade" style="--d:.9s;--t:.8s" d="{d}" fill="{MUTED}" fill-opacity=".55" stroke="{MUTED}" stroke-width="1"/>')
            first = calls.get(0, 0)
            total = sum(calls.values())
            parts.append(f'<g class="a-fade" style="--d:1.7s;--t:.4s"><text class="m" x="{x1}" y="{top - 14}" text-anchor="end" font-size="14" fill="{INK}">{first:,} in second one (clipped), then a smear</text></g>')
    ticks = [0, 30, 60, 90]
    yb = 234 + ph
    for t in ticks:
        parts.append(f'<text class="m a-fade" style="--d:.3s;--t:.4s" x="{sx(t):.0f}" y="{yb + 20}" text-anchor="middle" font-size="13" fill="{MUTED}">{t}</text>')
    parts.append(f'<text class="a-fade" style="--d:.3s;--t:.4s" x="{(x0 + x1) / 2:.0f}" y="{yb + 40}" text-anchor="middle" font-size="13" fill="{MUTED}">seconds since the herd arrived</text>')
    parts.append(f'<text class="m" x="{x0 - 8}" y="{116 + 6}" text-anchor="end" font-size="13" fill="{MUTED}">2,500</text>')
    parts.append(f'<text class="m" x="{x0 - 8}" y="{234 + 6}" text-anchor="end" font-size="13" fill="{MUTED}">2,500</text>')
    ta = sum(int(v) for v in series["backoff"]["calls"].values())
    tb = sum(int(v) for v in series["full jitter"]["calls"].values())
    label = (f"Calls per second against the API when 2,400 clients start at once, seed 0. Plain exponential backoff sends eight walls of about 2,300 calls at 0, 1, 3, 7, 15, 31, 61 and 91 seconds; "
             f"full jitter sends {first:,} calls in the first second and then a decaying spread. Totals: {ta:,} and {tb:,} calls.")
    return svg(yb + 54, label, "".join(parts)), ta, tb


# ---------------------------------------------------------------- figure 2: overload, calls per success
def fig_overload():
    names = ["retry-only", "backoff", "25% jitter", "full jitter", "token bucket", "full stack"]
    shown = {"retry-only": "Retry at once", "backoff": "Backoff", "25% jitter": "25% jitter",
             "full jitter": "Full jitter", "token bucket": "Token bucket", "full stack": "Bucket + shed"}
    vals = [main[f"overload|{n}"]["calls_per_success"][0] for n in names]
    x0 = 150
    sc = 40.0  # px per call
    parts = [
        f'<g class="a-fade" style="--d:0s;--t:.5s"><text class="h" x="24" y="42" font-size="24" fill="{INK}">Jitter does not cut calls under overload</text>'
        f'<text x="24" y="66" font-size="15" fill="{MUTED}">API calls per successful request. 25 requests a second against a 16.7 limit.</text></g>',
        f'<path class="a-draw" pathLength="1" style="--d:.15s;--t:.5s" d="M{x0} 90V{90 + 6 * 38 + 8}" stroke="{MUTED}" stroke-width="1.5" stroke-linecap="round" fill="none"/>',
    ]
    for i, (n, v) in enumerate(zip(names, vals)):
        y = 100 + i * 38
        w = v * sc
        color = CLAY if n == "full jitter" else MUTED
        strong = INK if n != "full jitter" else CLAY
        parts.append(f'<text class="a-fade" style="--d:{0.3 + 0.1 * i:.1f}s;--t:.4s" x="{x0 - 10}" y="{y + 19}" text-anchor="end" font-size="15" fill="{INK if n == "full jitter" else MUTED}">{shown[n]}</text>')
        parts.append(f'<rect class="a-growx" style="--d:{0.4 + 0.15 * i:.2f}s;--t:.6s" x="{x0}" y="{y}" width="{w:.1f}" height="26" rx="2" fill="{color}"/>')
        parts.append(f'<text class="m a-fade" style="--d:{0.9 + 0.15 * i:.2f}s;--t:.4s" x="{x0 + w + 8:.1f}" y="{y + 19}" font-size="15" fill="{strong}" font-weight="500">{v:.1f}</text>')
    bottom = 100 + 6 * 38 + 14
    label = ("Calls per successful request under sustained overload: retry at once " + f"{vals[0]:.1f}, plain backoff {vals[1]:.1f}, 25% jitter {vals[2]:.1f}, full jitter {vals[3]:.1f}, "
             f"a token bucket {vals[4]:.1f}, and a token bucket with load shedding {vals[5]:.1f}. Jitter leaves the call count where plain backoff puts it.")
    return svg(bottom, label, "".join(parts)), vals


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    s1, ta, tb = fig_herd()
    open(os.path.join(OUT, "retry-herd-calls-per-second.svg"), "w").write(s1)
    s2, vals = fig_overload()
    open(os.path.join(OUT, "retry-overload-calls-per-success.svg"), "w").write(s2)
    print("herd total calls: backoff", ta, "full jitter", tb)
    print("overload calls per success:", [round(v, 2) for v in vals])
