"""Discrete-event simulation of client retry policies against a rate-limited API.

Pure standard library, single thread, no network, no model calls.
Every constant is either taken from a published doc (tagged DOC) or is an assumption (tagged ASSUMED).
See README.md for the sources.

    python3 simulate.py > output.txt        # writes results.json and series.json next to it
"""
import heapq
import json
import os
import math
import random
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
from collections import deque

# ---- server: Anthropic-style token bucket on requests per minute -------------------------------
RPM = 1000                    # DOC: Claude Sonnet 5, Start tier, 1,000 RPM (platform.claude.com/docs/en/api/rate-limits)
R = RPM / 60.0                # refill, requests per second. DOC: "continuously replenished" token bucket
BURST = 17                    # ASSUMED: bucket holds about one second of refill; the doc does not publish capacity
T_429 = 0.05                  # ASSUMED: a rejection comes back in 50 ms
T_529 = 0.5                   # ASSUMED: a fast provider error (529 overloaded) comes back in 0.5 s
SVC_MEDIAN, SVC_SIGMA = 3.0, 0.5   # ASSUMED: a successful call takes lognormal(median 3 s, sigma 0.5)
TIMEOUT = 30.0                # ASSUMED: client timeout per attempt
DEADLINE = 120.0              # ASSUMED: the caller gives up on a request 120 s after it first asked
HANG_SHARE = 0.5              # ASSUMED: half of brownout failures are slow (the client waits for its timeout)

# ---- client policies --------------------------------------------------------------------------
BASE, CAP = 1.0, 30.0         # ASSUMED backoff base and cap in seconds (AWS post: sleep = min(cap, base * 2^attempt))
MAX_ATTEMPTS = 8              # ASSUMED (the SDK default is 3: DEFAULT_MAX_RETRIES = 2)
GATEWAY_RATE = 0.9 * R        # ASSUMED: the gateway paces itself at 90% of the published limit
SHED_WAIT = 30.0              # ASSUMED: the gateway sheds a call that would wait more than 30 s for a token (the call timeout)
BREAKER_WINDOW, BREAKER_MIN, BREAKER_RATIO, BREAKER_OPEN = 20, 10, 0.5, 30.0   # ASSUMED

POLICIES = [
    # name, backoff kind, gateway, shed, breaker
    ("retry-only", "none", False, False, False),
    ("backoff", "plain", False, False, False),
    ("25% jitter", "narrow", False, False, False),
    ("full jitter", "full", False, False, False),
    ("token bucket", "full", True, False, False),
    ("breaker", "full", False, False, True),
    ("full stack", "full", True, True, True),
]

SCENARIOS = {
    # name: (arrival kind, window seconds, brownout (start, end, failure prob))
    "herd": ("herd", 120.0, None),          # 2,400 requests at t=0
    "overload": ("poisson25", 300.0, None), # 25 req/s = 1.5x the limit
    "brownout": ("poisson8", 300.0, (60.0, 180.0, 0.8)),  # 8 req/s, 80% failures for 120 s
}
HERD_N = 2400


class Breaker:
    def __init__(self):
        self.window = deque(maxlen=BREAKER_WINDOW)
        self.state = "closed"
        self.until = 0.0
        self.probe = False
        self.trips = 0

    def allow(self, t):
        if self.state == "closed":
            return True
        if self.state == "open":
            if t >= self.until:
                self.state, self.probe = "half", True
                return True
            return False
        if not self.probe:        # half-open: one probe at a time
            self.probe = True
            return True
        return False

    def record(self, t, ok):
        if self.state == "half":
            self.probe = False
            if ok:
                self.state = "closed"
                self.window.clear()
            else:
                self.state, self.until = "open", t + BREAKER_OPEN
                self.trips += 1
            return
        if self.state == "open":
            return
        self.window.append(0 if ok else 1)
        if len(self.window) >= BREAKER_MIN and sum(self.window) / len(self.window) >= BREAKER_RATIO:
            self.state, self.until = "open", t + BREAKER_OPEN
            self.trips += 1
            self.window.clear()


def run(scenario, policy, seed, reject_cost=0.0, max_attempts=MAX_ATTEMPTS, retry_after=False, breaker_counts_429=False, want_series=False):
    name, kind, gateway, shed, use_breaker = policy
    rng = random.Random(f"{scenario}-{name}-{seed}-{reject_cost}-{max_attempts}-{retry_after}")
    inflight = {"n": 0, "peak": 0}
    arr_kind, window, brown = SCENARIOS[scenario]

    # server limiter
    srv = {"tokens": float(BURST), "last": 0.0}
    floor = -float(BURST)

    # gateway limiter (client side, shared)
    gw = {"tokens": float(BURST), "last": 0.0}
    breaker = Breaker() if use_breaker else None

    heap, seq = [], 0

    def push(t, fn, *args):
        nonlocal seq
        seq += 1
        heapq.heappush(heap, (t, seq, fn, args))

    reqs = []
    calls = []        # (send_time, ok, kind)
    series_calls = {}
    series_429 = {}

    def sleep_for(n, hint):
        w = min(CAP, BASE * 2 ** n)
        if kind == "none":
            d = 0.0
        elif kind == "plain":
            d = w
        elif kind == "narrow":
            d = w * (1 - 0.25 * rng.random())
        else:
            d = rng.uniform(0, w)
        if retry_after and hint is not None:
            d = max(d, hint)
        return d

    def finish(req, t, ok, why):
        req["done"], req["ok"], req["end"], req["why"] = True, ok, t, why

    # every handler takes the event time first
    def start_attempt(t, req):
        if t >= req["deadline"]:
            finish(req, t, False, "deadline")
            return
        if gateway:
            g = gw
            g["tokens"] = min(float(BURST), g["tokens"] + (t - g["last"]) * GATEWAY_RATE)
            g["last"] = t
            g["tokens"] -= 1.0
            wait = max(0.0, -g["tokens"] / GATEWAY_RATE)
            if (shed and wait > SHED_WAIT) or t + wait >= req["deadline"]:
                g["tokens"] += 1.0
                finish(req, t, False, "shed" if (shed and wait > SHED_WAIT) else "deadline")
                return
            if wait > 0:
                push(t + wait, send, req)
                return
        send(t, req)

    def send(t, req):
        if breaker is not None and not breaker.allow(t):
            req["short"] += 1
            if gateway:
                gw["tokens"] = min(float(BURST), gw["tokens"] + 1.0)
            finish(req, t, False, "open")   # fail fast: the call is never made
            return
        req["calls"] += 1
        inflight["n"] += 1
        inflight["peak"] = max(inflight["peak"], inflight["n"])
        srv["tokens"] = min(float(BURST), srv["tokens"] + (t - srv["last"]) * R)
        srv["last"] = t
        tmo = min(TIMEOUT, req["deadline"] - t)
        if srv["tokens"] >= 1.0:
            srv["tokens"] -= 1.0
            if brown and brown[0] <= t < brown[1] and rng.random() < brown[2]:
                if rng.random() < HANG_SHARE:
                    push(t + tmo, resolve, req, t, False, "timeout", None)
                else:
                    push(t + min(T_529, tmo), resolve, req, t, False, "529", None)
            else:
                svc = SVC_MEDIAN * math.exp(rng.gauss(0, SVC_SIGMA))
                if svc <= tmo:
                    push(t + svc, resolve, req, t, True, "ok", None)
                else:
                    push(t + tmo, resolve, req, t, False, "timeout", None)
        else:
            srv["tokens"] = max(floor, srv["tokens"] - reject_cost)
            hint = max(0.0, (1.0 - srv["tokens"]) / R)
            push(t + T_429, resolve, req, t, False, "429", hint)

    def resolve(t, req, t_send, ok, why, hint):
        inflight["n"] -= 1
        calls.append((t_send, ok, why))
        if want_series:
            b = int(t_send)
            series_calls[b] = series_calls.get(b, 0) + 1
            if why == "429":
                series_429[b] = series_429.get(b, 0) + 1
        if breaker is not None and (why != "429" or breaker_counts_429):
            breaker.record(t, ok)
        if ok:
            finish(req, t, True, "ok")
        else:
            fail(t, req, hint)

    def fail(t, req, hint):
        req["attempt"] += 1
        if req["attempt"] >= max_attempts:
            finish(req, t, False, "attempts")
            return
        d = sleep_for(req["attempt"] - 1, hint)
        push(t + d, start_attempt, req)

    def arrive(t):
        req = {"t0": t, "deadline": t + DEADLINE, "attempt": 0, "calls": 0, "short": 0,
               "done": False, "ok": False, "end": None, "why": None}
        reqs.append(req)
        start_attempt(t, req)

    if arr_kind == "herd":
        for _ in range(HERD_N):
            push(rng.uniform(0, 0.05), lambda t: arrive(t))
    else:
        lam = 25.0 if arr_kind == "poisson25" else 8.0
        t = 0.0
        while True:
            t += rng.expovariate(lam)
            if t >= window:
                break
            push(t, lambda tt: arrive(tt))

    while heap:
        t, _, fn, args = heapq.heappop(heap)
        fn(t, *args)

    done = reqs
    ok = [r for r in done if r["ok"]]
    n = len(done)
    lat = sorted(r["end"] - r["t0"] for r in ok)

    def pct(xs, q):
        if not xs:
            return float("nan")
        return xs[min(len(xs) - 1, int(math.ceil(q * len(xs))) - 1)]

    total_calls = len(calls)
    bad_calls = sum(1 for c in calls if not c[1])
    n429 = sum(1 for c in calls if c[2] == "429")
    out = {
        "requests": n,
        "success_pct": 100.0 * len(ok) / n,
        "goodput": sum(1 for r in ok if r["end"] <= window) / window,
        "p99": pct(lat, 0.99),
        "p50": pct(lat, 0.50),
        "calls": total_calls,
        "calls_per_request": total_calls / n,
        "calls_per_success": total_calls / len(ok) if ok else float("nan"),
        "peak_inflight": inflight["peak"],
        "open_pct": 100.0 * sum(1 for r in done if r["why"] == "open") / n,
        "wasted_pct": 100.0 * bad_calls / total_calls if total_calls else 0.0,
        "rate_limited_pct": 100.0 * n429 / total_calls if total_calls else 0.0,
        "shed_pct": 100.0 * sum(1 for r in done if r["why"] == "shed") / n,
        "short_circuit": sum(r["short"] for r in done),
        "trips": breaker.trips if breaker else 0,
    }
    if want_series:
        out["series_calls"] = series_calls
        out["series_429"] = series_429
    return out


def ci(xs):
    xs = [x for x in xs if not math.isnan(x)]
    if len(xs) < 2:
        return (xs[0] if xs else float("nan"), 0.0)
    m = statistics.mean(xs)
    t = {19: 2.093, 9: 2.262, 29: 2.045}.get(len(xs) - 1, 2.0)
    return m, t * statistics.stdev(xs) / math.sqrt(len(xs))


METRICS = ["goodput", "success_pct", "p99", "wasted_pct", "calls_per_request", "calls_per_success", "peak_inflight", "rate_limited_pct", "shed_pct", "open_pct", "trips"]


def sweep(label, seeds, **kw):
    res = {}
    for scen in SCENARIOS:
        for pol in POLICIES:
            runs = [run(scen, pol, s, **kw) for s in range(seeds)]
            res[f"{scen}|{pol[0]}"] = {m: ci([r[m] for r in runs]) for m in METRICS}
    return res


def fmt(res, scen):
    lines = [f"| policy | goodput/s | success % | p99 s (successes) | wasted calls % | calls/success | peak in flight | 429 % of calls | shed % | breaker-open % | trips |",
             "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
    for pol in POLICIES:
        r = res[f"{scen}|{pol[0]}"]
        def c(m, d=1):
            mean, h = r[m]
            return f"{mean:.{d}f} ±{h:.{d}f}"
        lines.append(f"| {pol[0]} | {c('goodput',2)} | {c('success_pct')} | {c('p99')} | {c('wasted_pct')} | {c('calls_per_success',1)} | {c('peak_inflight',0)} | {c('rate_limited_pct')} | {c('shed_pct')} | {c('open_pct')} | {c('trips')} |")
    return "\n".join(lines)


if __name__ == "__main__":
    seeds = int(sys.argv[1]) if len(sys.argv) > 1 else 20
    print(f"# simulate.py, {seeds} seeds per cell, limit {RPM} RPM = {R:.2f}/s, burst {BURST}")
    allres = {}
    variants = [
        ("main (rejected calls cost no tokens)", dict(reject_cost=0.0)),
        ("rejected calls debit the bucket (reject cost 1, OpenAI-style)", dict(reject_cost=1.0)),
        ("3 attempts per request (the SDK default)", dict(max_attempts=3)),
        ("main, but honoring Retry-After as a floor", dict(retry_after=True)),
        ("main, but the breaker also counts 429s as failures", dict(breaker_counts_429=True)),
    ]
    for label, kw in variants:
        res = sweep(label, seeds, **kw)
        allres[label] = res
        print(f"\n## {label}")
        for scen in SCENARIOS:
            print(f"\n### {scen}\n")
            print(fmt(res, scen))
    json.dump(allres, open(os.path.join(HERE, "results.json"), "w"), indent=1)
    # series for the figure: herd, seed 0, backoff vs full jitter
    ser = {}
    for pol in POLICIES:
        if pol[0] in ("backoff", "full jitter"):
            r = run("herd", pol, 0, want_series=True)
            ser[pol[0]] = {"calls": r["series_calls"], "r429": r["series_429"]}
    json.dump(ser, open(os.path.join(HERE, "series.json"), "w"))
