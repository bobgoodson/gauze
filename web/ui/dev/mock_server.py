#!/usr/bin/env python3
"""A mock Gauze dashboard API for developing and screenshotting web/ui/ (see web/API.md).

    python3 web/ui/dev/mock_server.py [--port 8642] [--setup]

Serves web/ui/ and a believable (made-up) household. --setup starts in first-run mode.
Loopback only. Password for the sign-in page: "gauze-demo"; setup code "482913".
"""
import argparse
import json
import math
import os
import random
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

UI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml"}
CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; frame-ancestors 'none'"

NOW0 = time.time()
rng = random.Random(7)

CATEGORIES = [("ads", "Adverts"), ("trackers", "Trackers"), ("malware", "Malware"), ("scam", "Scams and phishing"), ("adult", "Adult content"),
              ("gambling", "Gambling"), ("social", "Social media"), ("gaming", "Games"), ("dating", "Dating"), ("violence", "Violence"),
              ("drugs", "Drugs"), ("piracy", "Piracy"), ("video", "Video streaming"), ("bypass", "Filter workarounds")]
CAT_NAMES = dict(CATEGORIES)

SERVICES = [("tiktok", "TikTok"), ("youtube", "YouTube"), ("roblox", "Roblox"), ("fortnite", "Fortnite"), ("instagram", "Instagram"),
            ("snapchat", "Snapchat"), ("discord", "Discord"), ("minecraft", "Minecraft"), ("whatsapp", "WhatsApp"), ("netflix", "Netflix"),
            ("twitch", "Twitch"), ("reddit", "Reddit"), ("facebook", "Facebook"), ("x", "X (Twitter)"), ("steam", "Steam"), ("spotify", "Spotify"),
            ("pinterest", "Pinterest"), ("telegram", "Telegram")]


def now():
    return time.time()


def sched(id_, name, enabled, days, s, e):
    return {"id": id_, "name": name, "enabled": enabled, "days": days, "start_min": s, "end_min": e, "action": "internet_off", "categories": []}


STATE = {
    "setup_done": True,
    "signed_in": True,
    "protection": "on",
    "paused_until": 0,
    "log_mode": "memory",
    "default_profile": "adults",
    "profiles": [
        {"id": "kids", "name": "Kids", "kind": "kids", "categories": ["ads", "trackers", "malware", "scam", "adult", "gambling", "dating", "violence", "drugs", "bypass"],
         "services": ["tiktok", "snapchat", "instagram"], "safe_search": True, "youtube": "strict", "block_bypass": True,
         "schedules": [sched("bedtime", "Bedtime", True, 127, 1230, 420)], "allow": ["bbc.co.uk", "school-portal.example.org"], "block": [], "paused_until": 0, "disabled_until": 0},
        {"id": "teen", "name": "Teen", "kind": "teen", "categories": ["ads", "trackers", "malware", "scam", "adult", "gambling", "dating", "bypass"],
         "services": [], "safe_search": True, "youtube": "moderate", "block_bypass": True,
         "schedules": [sched("school-nights", "School nights", True, 79, 1350, 390)], "allow": [], "block": ["omegle.com"], "paused_until": 0, "disabled_until": 0},
        {"id": "adults", "name": "Adults", "kind": "adults", "categories": ["ads", "trackers", "malware", "scam"], "services": [], "safe_search": False, "youtube": "off",
         "block_bypass": False, "schedules": [], "allow": [], "block": [], "paused_until": 0, "disabled_until": 0},
        {"id": "devices", "name": "Smart devices", "kind": "devices", "categories": ["ads", "trackers", "malware", "scam"], "services": [], "safe_search": False, "youtube": "off",
         "block_bypass": False, "schedules": [], "allow": [], "block": [], "paused_until": 0, "disabled_until": 0},
    ],
    "devices": [
        {"id": "3a:91:5c:22:10:01", "name": "Kid's iPad", "ips": ["192.168.1.23"], "profile": "kids", "icon": "tablet", "assigned": True, "busy": 1.0, "kind": "tablet"},
        {"id": "3a:91:5c:22:10:02", "name": "Teen's phone", "ips": ["192.168.1.24"], "profile": "teen", "icon": "phone", "assigned": True, "busy": 1.6, "kind": "phone"},
        {"id": "3a:91:5c:22:10:03", "name": "Living room TV", "ips": ["192.168.1.30"], "profile": "devices", "icon": "tv", "assigned": True, "busy": 1.3, "kind": "tv"},
        {"id": "3a:91:5c:22:10:04", "name": "Parent's iPhone", "ips": ["192.168.1.12"], "profile": "adults", "icon": "phone", "assigned": True, "busy": 1.1, "kind": "phone"},
        {"id": "3a:91:5c:22:10:05", "name": "Work laptop", "ips": ["192.168.1.14"], "profile": "adults", "icon": "laptop", "assigned": True, "busy": 1.4, "kind": "laptop"},
        {"id": "3a:91:5c:22:10:06", "name": "Kitchen speaker", "ips": ["192.168.1.41"], "profile": "devices", "icon": "speaker", "assigned": True, "busy": 0.6, "kind": "speaker"},
        {"id": "3a:91:5c:22:10:07", "name": "PlayStation", "ips": ["192.168.1.35"], "profile": "kids", "icon": "console", "assigned": True, "busy": 0.7, "kind": "console"},
        {"id": "3a:91:5c:22:10:08", "name": "Doorbell camera", "ips": ["192.168.1.44"], "profile": "devices", "icon": "camera", "assigned": True, "busy": 0.4, "kind": "camera"},
        {"id": "ip:192.168.1.57", "name": "Galaxy-Tab-A", "ips": ["192.168.1.57"], "profile": "adults", "icon": "", "assigned": False, "busy": 0.5, "kind": "tablet"},
        {"id": "ip:192.168.1.61", "name": "android-3f2a91", "ips": ["192.168.1.61"], "profile": "adults", "icon": "", "assigned": False, "busy": 0.3, "kind": "phone"},
    ],
    "settings": {
        "upstreams": [{"name": "Cloudflare", "kind": "tls", "addr": "1.1.1.1:853", "host": "cloudflare-dns.com", "path": "/dns-query"},
                      {"name": "Quad9", "kind": "tls", "addr": "9.9.9.9:853", "host": "dns.quad9.net", "path": "/dns-query"}],
        "log_mode": "memory", "log_days": 7, "block_style": "nxdomain", "blocked_ttl": 60, "cache_entries": 20000, "default_profile": "adults",
        "local_name": "gauze.home", "dns_listen": ["0.0.0.0:53"], "web_listen": "0.0.0.0:80", "timezone": "Europe/London", "weekly_report": True,
        "allow": [], "block": [], "dhcp": {"enabled": False, "interface": "", "range_start": "", "range_end": "", "netmask": "255.255.255.0", "router": "", "lease_secs": 3600, "domain": "home"},
    },
    "lists": [
        {"id": "hagezi-pro", "name": "Adverts and trackers", "url": "https://example.org/lists/pro.txt", "enabled": True, "categories": ["ads", "trackers"], "custom": False, "entries": 168233, "last_error": "", "description": "Blocks adverts and tracking for everyone."},
        {"id": "malware", "name": "Scams and malware", "url": "https://example.org/lists/tif.txt", "enabled": True, "categories": ["malware", "scam"], "custom": False, "entries": 201554, "last_error": "", "description": "Known harmful and fake websites."},
        {"id": "adult", "name": "Adult content", "url": "https://example.org/lists/nsfw.txt", "enabled": True, "categories": ["adult"], "custom": False, "entries": 42810, "last_error": "", "description": "Only blocks for profiles that block adult content."},
        {"id": "gambling", "name": "Gambling", "url": "https://example.org/lists/gambling.txt", "enabled": True, "categories": ["gambling"], "custom": False, "entries": 9120, "last_error": "", "description": "Betting and casino sites."},
        {"id": "social", "name": "Social media", "url": "https://example.org/lists/social.txt", "enabled": False, "categories": ["social"], "custom": False, "entries": 0, "last_error": "", "description": "For profiles that block social media."},
    ],
    "setup_seen": 0,
}
STATE["profiles"][1]["paused_until"] = int(NOW0 + 24 * 60 + 30)

# What each kind of device talks to: (domain, weight, category if blocked, cadence secs or 0, sub names)
TRAFFIC = {
    "tablet": [("youtube.com", 18, "", 0, ["www.youtube.com", "i.ytimg.com"]), ("roblox.com", 14, "", 0, ["apis.roblox.com"]), ("apple.com", 10, "", 0, ["gateway.icloud.com"]),
               ("doubleclick.net", 7, "ads", 0, ["googleads.g.doubleclick.net"]), ("app-measurement.com", 5, "trackers", 0, ["app-measurement.com"]), ("bbc.co.uk", 6, "", 0, ["www.bbc.co.uk"]),
               ("tiktok.com", 3, "service:tiktok", 0, ["www.tiktok.com"]), ("unity3d.com", 4, "ads", 0, ["config.uca.cloud.unity3d.com"]), ("googleapis.com", 8, "", 0, ["fonts.googleapis.com"])],
    "phone": [("instagram.com", 16, "", 0, ["i.instagram.com"]), ("whatsapp.net", 12, "", 600, ["g.whatsapp.net"]), ("snapchat.com", 10, "", 0, ["app.snapchat.com"]), ("apple.com", 9, "", 0, ["gateway.icloud.com"]),
              ("facebook.com", 7, "", 0, ["graph.facebook.com"]), ("doubleclick.net", 6, "ads", 0, ["ad.doubleclick.net"]), ("spotify.com", 6, "", 0, ["spclient.wg.spotify.com"]),
              ("crashlytics.com", 4, "trackers", 0, ["settings.crashlytics.com"]), ("icloud.com", 2, "bypass", 0, ["mask.icloud.com"])],
    "tv": [("samsungcloudsolution.com", 22, "", 300, ["log-config.samsungcloudsolution.com", "time.samsungcloudsolution.com"]), ("samsungads.com", 12, "ads", 600, ["config.samsungads.com"]),
           ("netflix.com", 10, "", 0, ["api-global.netflix.com"]), ("samsungacr.com", 9, "trackers", 900, ["acr0.samsungcloudsolution.com"]), ("youtube.com", 6, "", 0, ["www.youtube.com"]),
           ("bbc.co.uk", 4, "", 0, ["ibl.api.bbc.co.uk"]), ("samsungotn.net", 3, "", 3600, ["otnprd10.samsungotn.net"])],
    "laptop": [("google.com", 16, "", 0, ["www.google.com"]), ("microsoft.com", 12, "", 0, ["login.microsoftonline.com"]), ("slack.com", 10, "", 0, ["edgeapi.slack.com"]), ("zoom.us", 6, "", 0, ["us05web.zoom.us"]),
               ("github.com", 8, "", 0, ["api.github.com"]), ("googletagmanager.com", 5, "trackers", 0, ["www.googletagmanager.com"]), ("hotjar.com", 3, "trackers", 0, ["script.hotjar.com"]), ("apple.com", 5, "", 0, ["swscan.apple.com"])],
    "speaker": [("device-metrics-us.amazon.com", 20, "trackers", 180, ["device-metrics-us.amazon.com"]), ("amazon.com", 12, "", 600, ["avs-alexa-eu.amazon.com"]), ("amazonaws.com", 8, "", 1200, ["dp-gw-na.amazon.com"]),
                ("spotify.com", 4, "", 0, ["ap-gew4.spotify.com"])],
    "console": [("playstation.net", 16, "", 900, ["np.playstation.net"]), ("fortnite.com", 10, "", 0, ["fortnite-public-service.ol.epicgames.com"]), ("epicgames.com", 8, "", 0, ["account-public-service.epicgames.com"]),
                ("sonyentertainmentnetwork.com", 6, "", 1800, ["telemetry.sonyentertainmentnetwork.com"]), ("discord.com", 2, "", 0, ["discord.com"])],
    "camera": [("ring.com", 16, "", 120, ["fw.ring.com"]), ("amazonaws.com", 8, "", 600, ["iot.us-east-1.amazonaws.com"])],
}
DEVICE_BLOCK = {"kids": {"service:tiktok"}, "teen": set()}

QUERIES = []  # newest last
LAST_GEN = [NOW0 - 3600]


def dev_rate(d, t):
    """Queries per minute for a device at local time t (synthetic daily rhythm)."""
    hr = (t % 86400) / 3600.0
    k = d["kind"]
    base = {"tablet": 6, "phone": 9, "tv": 5, "laptop": 8, "speaker": 2.5, "console": 4, "camera": 1.2}[k] * d["busy"]
    if k in ("tv", "speaker", "camera"):
        day = 0.55 + 0.45 * (1 if 17 <= hr <= 23 else 0.3)
        return base * day
    if k == "laptop":
        return base * (1.0 if 8 <= hr <= 18 else 0.08)
    if d["profile"] == "kids":
        return base * (0.0 if (hr >= 20.5 or hr < 7) else (1.3 if 15 <= hr <= 19 else 0.4))
    if k == "console":
        return base * (1.2 if 16 <= hr <= 21 else 0.05)
    return base * (0.12 if 1 <= hr < 6.5 else 1.0 if hr >= 17 else 0.6)


def pick(d):
    opts = TRAFFIC[d["kind"]]
    total = sum(o[1] for o in opts)
    r = rng.uniform(0, total)
    for o in opts:
        r -= o[1]
        if r <= 0:
            return o
    return opts[0]


def profile(pid):
    for p in STATE["profiles"]:
        if p["id"] == pid:
            return p
    return None


def decide(d, o):
    p = profile(d["profile"]) or profile("adults")
    t = now()
    name = rng.choice(o[4])
    if p["paused_until"] > t:
        return name, "blocked", "Paused by a parent until " + time.strftime("%-I:%M%p", time.gmtime(p["paused_until"])).lower(), "paused"
    cat = o[2]
    if cat.startswith("service:"):
        if cat[8:] in p["services"]:
            return name, "blocked", "Blocked: " + dict(SERVICES).get(cat[8:], cat) + " is switched off", cat
        cat = ""
    if cat and (cat in p["categories"] or (cat == "bypass" and p["block_bypass"])):
        return name, "blocked", "Blocked: " + CAT_NAMES[cat].lower(), "tag:" + cat
    if "youtube" in name and p["youtube"] != "off":
        return name, "rewritten", "YouTube restricted mode", "safe_search"
    return name, ("cached" if rng.random() < 0.5 else "forwarded"), "", ""


def generate():
    t1 = now()
    t = LAST_GEN[0]
    while t < t1:
        step = 2.0
        for d in STATE["devices"]:
            lam = dev_rate(d, t) / 60.0 * step
            n = 0
            if rng.random() < lam - math.floor(lam):
                n += 1
            n += int(math.floor(lam))
            for _ in range(n):
                o = pick(d)
                name, outcome, reason, code = decide(d, o)
                QUERIES.append({"t_ms": int((t + rng.random() * step) * 1000), "device_id": d["id"], "device_name": d["name"], "client": d["ips"][0], "name": name,
                                "type": rng.choice(["A", "A", "AAAA", "HTTPS"]), "outcome": outcome, "blocked": outcome == "blocked", "reason": reason or ("Answered from memory" if outcome == "cached" else "Allowed"),
                                "reason_code": code, "profile": d["profile"], "latency_us": rng.randint(40, 30000)})
        t += step
    LAST_GEN[0] = t
    QUERIES.sort(key=lambda q: q["t_ms"])
    del QUERIES[:-4000]


def series(d, hours=24, bucket=600):
    """Synthetic per-bucket counts (stable), ending now."""
    out = []
    t_end = now()
    n = int(hours * 3600 / bucket)
    r = random.Random(hash(d["id"]) & 0xFFFF)
    for i in range(n):
        t = t_end - (n - i) * bucket
        v = dev_rate(d, t) * bucket / 60.0
        out.append(max(0, int(v * r.uniform(0.6, 1.4))))
    return out


def hours_of_week(d):
    """168 numbers, Monday 00:00 first: busy 10-minute slots per hour (0..6)."""
    r = random.Random(hash(d["id"]) & 0xFFFF)
    monday = now() - (now() - 4 * 86400) % (7 * 86400)  # 1970-01-05 was a Monday
    peak = max(dev_rate(d, monday + k * 600) for k in range(144))
    limit = 0.02 if d["kind"] in ("camera", "speaker") else max(1.5, 0.3 * peak)
    out = []
    for i in range(168):
        day, hr = divmod(i, 24)
        weekend = day >= 5
        busy = 0
        for k in range(6):
            t = monday + i * 3600 + k * 600
            if weekend and d["kind"] in ("tablet", "console", "tv") and 8 <= hr < 12:
                t -= 4 * 3600  # weekend mornings look like weekday evenings
            if dev_rate(d, t) * r.uniform(0.3, 1.5) > limit:
                busy += 1
        out.append(busy)
    return out


def block_share(d):
    return {"tablet": 0.16, "phone": 0.11, "tv": 0.31, "laptop": 0.07, "speaker": 0.38, "console": 0.06, "camera": 0.02}[d["kind"]]


def device_obj(d):
    act = series(d)
    q = sum(act[-int(((now() % 86400) / 600)) or -1:]) if True else 0
    last = now() - (rng.randint(5, 200) if act[-1] > 0 else 3600 * 3 + hash(d["id"]) % 5000)
    return {"id": d["id"], "name": d["name"], "mac": "" if d["id"].startswith("ip:") else d["id"], "ips": d["ips"], "profile": d["profile"], "icon": d["icon"],
            "known": not d["id"].startswith("ip:") or d["assigned"], "assigned": d["assigned"], "first_seen": int(NOW0 - 86400 * 40), "last_seen": int(last),
            "queries": q, "blocked": int(q * block_share(d)), "activity": act}


def profile_obj(p):
    t = now()
    st = "open"
    sname = ""
    if p["paused_until"] > t:
        st = "paused"
    elif p["disabled_until"] > t:
        st = "unfiltered"
    else:
        lm = int((t % 86400) / 60)
        for s in p["schedules"]:
            if s["enabled"] and s["action"] == "internet_off":
                a, b = s["start_min"], s["end_min"]
                if (a <= lm < b) if a < b else (lm >= a or lm < b):
                    st, sname = "schedule", s["name"]
    out = dict(p)
    out["state"] = st
    out["schedule"] = sname
    out["devices"] = [d["id"] for d in STATE["devices"] if d["profile"] == p["id"]]
    return out


def status_obj():
    t = now()
    devs = [device_obj(d) for d in STATE["devices"]]
    q = sum(d["queries"] for d in devs)
    b = sum(d["blocked"] for d in devs)
    if STATE["protection"] == "paused" and STATE["paused_until"] <= t:
        STATE["protection"], STATE["paused_until"] = "on", 0
    return {"setup_done": True, "signed_in": True, "version": "0.1.0", "now": int(t), "utc_offset_min": 0, "protection": STATE["protection"], "paused_until": STATE["paused_until"],
            "uptime_secs": int(t - NOW0 + 86400 * 6 + 3600 * 5), "today": {"queries": q, "blocked": b, "cached": q // 2, "blocked_share": b / max(1, q)}, "qps": 1.4, "cache_hit_rate": 0.52,
            "avg_latency_ms": 11.8, "upstreams": [{"name": u["name"], "kind": u["kind"], "addr": u["addr"], "healthy": True, "error": ""} for u in STATE["settings"]["upstreams"]],
            "lists": {"enabled": sum(1 for l in STATE["lists"] if l["enabled"]), "total": len(STATE["lists"]), "entries": sum(l["entries"] for l in STATE["lists"] if l["enabled"]), "updating": False},
            "memory_bytes": 23_400_000, "devices": len(devs), "unassigned_devices": sum(1 for d in STATE["devices"] if not d["assigned"]), "log_mode": STATE["settings"]["log_mode"],
            "local_name": "gauze.home", "profiles": [{k: profile_obj(p)[k] for k in ("id", "name", "state", "paused_until", "schedule")} for p in STATE["profiles"]]}


def stats_obj(hours):
    bucket = 60 if hours <= 2 else 600
    n = int(hours * 3600 / bucket)
    t_end = now()
    tot = [0] * n
    for d in STATE["devices"]:
        s = series(d, hours, bucket)
        for i in range(n):
            tot[i] += s[i]
    buckets = []
    for i in range(n):
        t = int(t_end - (n - i) * bucket)
        buckets.append({"t": t - t % bucket, "total": tot[i], "blocked": int(tot[i] * (0.13 + 0.05 * math.sin(i / 9)))})
    devs = sorted((device_obj(d) for d in STATE["devices"]), key=lambda d: -d["queries"])
    return {"hours": hours, "bucket_secs": bucket, "buckets": buckets,
            "top_blocked": [{"name": "samsungads.com", "count": 1412, "category": "ads"}, {"name": "device-metrics-us.amazon.com", "count": 1203, "category": "trackers"},
                            {"name": "googleads.g.doubleclick.net", "count": 812, "category": "ads"}, {"name": "app-measurement.com", "count": 455, "category": "trackers"},
                            {"name": "acr0.samsungcloudsolution.com", "count": 390, "category": "trackers"}, {"name": "config.uca.cloud.unity3d.com", "count": 214, "category": "ads"},
                            {"name": "www.tiktok.com", "count": 61, "category": ""}],
            "top_devices": [{"id": d["id"], "name": d["name"], "queries": d["queries"], "blocked": d["blocked"]} for d in devs[:6]],
            "categories": [{"id": "ads", "name": "Adverts", "blocked": 2630}, {"id": "trackers", "name": "Trackers", "blocked": 2150}, {"id": "adult", "name": "Adult content", "blocked": 12}]}


def house_obj(hours):
    out = []
    for d in STATE["devices"]:
        s = series(d, hours)
        q = sum(s)
        opts = TRAFFIC[d["kind"]]
        tw = sum(o[1] for o in opts)
        dests = []
        for o in opts:
            n = int(q * o[1] / tw)
            blocked = n if o[2] and not o[2].startswith("service:") and o[2] in (profile(d["profile"]) or {"categories": []})["categories"] else 0
            dests.append({"domain": o[0], "queries": n, "share": n / max(1, q), "blocked": blocked, "cadence_secs": o[3], "names": o[4]})
        dests.sort(key=lambda x: -x["queries"])
        night_rate = sum(dev_rate(d, h * 3600) for h in range(1, 6)) * 60
        night = int(night_rate)
        top = dests[0]["domain"] if dests else ""
        out.append({"id": d["id"], "name": d["name"], "profile": d["profile"], "queries": q, "per_hour": q / hours, "blocked_share": block_share(d), "destinations": dests[:10],
                    "night_queries": night, "night_top": [{"domain": x["domain"], "queries": int(night * x["share"])} for x in dests if x["cadence_secs"]][:2] or ([{"domain": top, "queries": night}] if night else [])})
    out.sort(key=lambda x: -x["queries"])
    return {"hours": hours, "coverage_from": int(now() - hours * 3600), "night": {"start_min": 60, "end_min": 360}, "devices": out}


def report_obj():
    t = now()
    days = []
    for i in range(6, -1, -1):
        day = time.strftime("%Y-%m-%d", time.gmtime(t - i * 86400))
        r = random.Random(i)
        q = int(r.uniform(26000, 36000) * (1.25 if i in (1, 2) else 1))
        days.append({"date": day, "queries": q, "blocked": int(q * r.uniform(0.11, 0.16)), "bypass_attempts": [0, 2, 0, 1, 0, 0, 3][i]})
    tq = sum(d["queries"] for d in days)
    tb = sum(d["blocked"] for d in days)
    devs = []
    for d in STATE["devices"]:
        s = sum(series(d)) * 7
        devs.append({"id": d["id"], "name": d["name"], "profile": d["profile"], "queries": s, "blocked": int(s * block_share(d)),
                     "bypass_attempts": 4 if d["name"] == "Teen's phone" else (2 if d["name"] == "Kid's iPad" else 0),
                     "active_hours": round({"tablet": 19.5, "phone": 34.2, "tv": 61.0, "laptop": 38.5, "speaker": 160.0, "console": 9.5, "camera": 168.0}[d["kind"]] * d["busy"], 1),
                     "late_nights": 3 if d["name"] == "Teen's phone" else 0, "hours_of_week": hours_of_week(d)})
    devs.sort(key=lambda x: -x["queries"])
    return {"from": days[0]["date"], "to": days[-1]["date"], "days": days,
            "totals": {"queries": tq, "blocked": tb, "bypass_attempts": 6, "blocked_share": tb / tq},
            "categories": [{"id": "ads", "name": "Adverts", "blocked": int(tb * 0.52)}, {"id": "trackers", "name": "Trackers", "blocked": int(tb * 0.36)},
                           {"id": "scam", "name": "Scams and phishing", "blocked": int(tb * 0.03)}, {"id": "malware", "name": "Malware", "blocked": int(tb * 0.01)},
                           {"id": "adult", "name": "Adult content", "blocked": int(tb * 0.012)}, {"id": "gambling", "name": "Gambling", "blocked": int(tb * 0.006)},
                           {"id": "bypass", "name": "Filter workarounds", "blocked": 6}],
            "devices": devs,
            "top_blocked": ["samsungads.com", "device-metrics-us.amazon.com", "doubleclick.net", "app-measurement.com", "samsungacr.com", "unity3d.com", "crashlytics.com", "hotjar.com"],
            "highlights": ["Gauze blocked " + format(tb, ",") + " requests this week, " + str(round(tb * 100 / tq)) + "% of the total.",
                           "The Living room TV was the chattiest device: it checks in with Samsung every 5 minutes, day and night.",
                           "Teen's phone tried to get round the filter 4 times (iCloud Private Relay). Gauze stopped it each time.",
                           "Kids' bedtime held every night this week: nothing got through after 8:30pm."]}


def services_obj():
    return {"services": [{"id": i, "name": n, "domains": 8 + len(n), "blocked_by": [p["id"] for p in STATE["profiles"] if i in p["services"]]} for i, n in SERVICES]}


def lists_obj():
    t = now()
    for l in STATE["lists"]:
        l.setdefault("updated", int(t - 3600 * 7) if l["entries"] else 0)
    sub = {l["id"] for l in STATE["lists"]}
    catalog = [{"id": l["id"], "name": l["name"], "categories": l["categories"], "default_on": True, "subscribed": True, "description": l["description"]} for l in STATE["lists"] if not l["custom"]]
    catalog.append({"id": "piracy", "name": "Piracy", "categories": ["piracy"], "default_on": False, "subscribed": "piracy" in sub, "description": "Illegal streaming and download sites."})
    return {"entries": sum(l["entries"] for l in STATE["lists"] if l["enabled"]), "updating": False, "lists": STATE["lists"], "catalog": catalog}


def clean_name(v):
    v = (v or "").strip().lower()
    v = re.sub(r"^[a-z]+://", "", v).split("/")[0].rstrip(".")
    if not re.match(r"^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$", v):
        return None
    return v


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json; charset=utf-8", extra=None):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-cache")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def err(self, code, msg, **kw):
        d = {"error": msg}
        d.update(kw)
        self.send(code, d)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        try:
            return json.loads(self.rfile.read(n) or b"{}")
        except Exception:
            return None

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        path = u.path
        if not path.startswith("/api/"):
            f = "index.html" if path in ("/", "") else path.lstrip("/")
            full = os.path.normpath(os.path.join(UI, f))
            if not full.startswith(UI) or "/dev/" in full or not os.path.isfile(full):
                full = os.path.join(UI, "index.html")
            with open(full, "rb") as fh:
                return self.send(200, fh.read(), TYPES.get(os.path.splitext(full)[1], "application/octet-stream"))
        if path == "/api/health":
            return self.send(200, {"ok": True, "version": "0.1.0"})
        if path == "/api/setup/detect":
            if STATE["setup_done"]:
                return self.err(403, "Setup is already finished.")
            STATE["setup_seen"] += 1
            n = min(len(STATE["devices"]), 2 + STATE["setup_seen"])
            return self.send(200, {"addresses": ["192.168.1.40"], "primary": "192.168.1.40", "gateway_guess": "192.168.1.1", "dashboard_url": "http://gauze.home/",
                                   "setup_code_required": True, "dns_reached": True, "dns_detail": "Gauze answered a test question on 192.168.1.40 in 2 ms.",
                                   "devices": [] if STATE.get("password_reset") else [{"id": "ip:" + d["ips"][0], "name": d["name"] if i % 3 else "", "ips": d["ips"][:1]} for i, d in enumerate(STATE["devices"][:n])]})
        if path == "/api/dev/conflict":   # mock only: the next N changes answer 409 "same moment"
            STATE["conflicts"] = int(q.get("n") or 1)
            return self.send(200, {"ok": True})
        if path == "/api/status":
            if not STATE["setup_done"] or not STATE["signed_in"]:
                return self.send(200, {"setup_done": STATE["setup_done"], "password_reset": STATE.get("password_reset", False), "signed_in": False, "version": "0.1.0"})
            return self.send(200, status_obj())
        if not STATE["signed_in"]:
            return self.err(401, "Please sign in.")
        generate()
        if path == "/api/stats":
            return self.send(200, stats_obj(int(q.get("hours", 24))))
        if path == "/api/queries":
            if STATE["settings"]["log_mode"] == "off":
                return self.send(200, {"log_mode": "off", "newest_ms": 0, "queries": []})
            after = int(q.get("after", 0))
            lim = int(q.get("limit", 200))
            res = [x for x in reversed(QUERIES) if x["t_ms"] > after and (not q.get("device") or x["device_id"] == q["device"]) and (q.get("blocked") != "1" or x["outcome"] in ("blocked", "rewritten"))][:lim]
            return self.send(200, {"log_mode": STATE["settings"]["log_mode"], "newest_ms": QUERIES[-1]["t_ms"] if QUERIES else 0, "queries": res})
        if path == "/api/devices":
            return self.send(200, {"default_profile": STATE["default_profile"], "devices": [device_obj(d) for d in STATE["devices"]]})
        if path == "/api/profiles":
            return self.send(200, {"default_profile": STATE["default_profile"], "categories": [{"id": a, "name": b} for a, b in CATEGORIES], "profiles": [profile_obj(p) for p in STATE["profiles"]]})
        if path == "/api/services":
            return self.send(200, services_obj())
        if path == "/api/lists":
            return self.send(200, lists_obj())
        if path == "/api/settings":
            return self.send(200, STATE["settings"])
        if path == "/api/house":
            if STATE["settings"]["log_mode"] == "off":
                return self.send(200, {"hours": 24, "coverage_from": 0, "night": {"start_min": 60, "end_min": 360}, "devices": []})
            return self.send(200, house_obj(int(q.get("hours", 24))))
        if path == "/api/report/week":
            return self.send(200, report_obj())
        if path == "/api/check":
            n = clean_name(q.get("name"))
            if not n:
                return self.err(400, "That doesn't look like a website name.", field="name")
            res = []
            for p in STATE["profiles"]:
                cat = "social" if "tiktok" in n or "instagram" in n else "ads" if "doubleclick" in n else ""
                blocked = cat and (cat in p["categories"] or ("tiktok" in n and "tiktok" in p["services"]))
                res.append({"profile": p["id"], "profile_name": p["name"], "action": "block" if blocked else "allow", "reason": ("Blocked: " + CAT_NAMES[cat].lower()) if blocked else "Allowed", "reason_code": "", "target": ""})
            return self.send(200, {"name": n, "categories": [], "services": [], "results": res})
        return self.err(404, "Not here.")

    def do_POST(self):
        self.mutate("POST")

    def do_PUT(self):
        self.mutate("PUT")

    def do_DELETE(self):
        self.mutate("DELETE")

    def mutate(self, method):
        if self.headers.get("X-Gauze") != "1":
            return self.err(403, "Missing X-Gauze header.")
        path = unquote(urlparse(self.path).path)
        b = self.body()
        if b is None:
            return self.err(400, "That wasn't valid JSON.")
        t = now()
        if path == "/api/login":
            if b.get("password") == "gauze-demo":
                STATE["signed_in"] = True
                return self.send(200, {"ok": True})
            return self.err(401, "That password isn't right.")
        if path == "/api/setup/finish":
            if STATE["setup_done"]:
                return self.err(403, "Setup is already finished.")
            if b.get("setup_code") != "482913":
                return self.err(400, "That setup code isn't right. Check the window where Gauze started.", field="setup_code")
            STATE["setup_done"] = True
            STATE["password_reset"] = False
            STATE["signed_in"] = True
            return self.send(200, {"ok": True})
        if not STATE["signed_in"]:
            return self.err(401, "Please sign in.")
        if STATE.get("conflicts", 0) > 0:
            STATE["conflicts"] -= 1
            return self.err(409, "The settings were changing at the same moment. Please try again.")
        if not STATE["signed_in"]:
            return self.err(401, "Please sign in.")
        if path == "/api/logout":
            STATE["signed_in"] = False
            return self.send(200, {"ok": True})
        m = re.match(r"^/api/profiles/([^/]+)(/pause|/resume)?$", path)
        if m:
            p = profile(m.group(1))
            if not p:
                return self.err(404, "There's no profile called that.")
            if m.group(2) == "/pause":
                p["paused_until"] = int(t + 60 * int(b.get("minutes", 30)))
            elif m.group(2) == "/resume":
                p["paused_until"] = 0
                p["disabled_until"] = 0
            elif method == "PUT":
                for k in ("name", "kind", "categories", "services", "safe_search", "youtube", "block_bypass", "schedules", "allow", "block", "disabled_until"):
                    if k in b:
                        p[k] = b[k]
                for i, s in enumerate(p["schedules"]):
                    s.setdefault("id", "s%d" % i)
            elif method == "DELETE":
                if p["id"] == STATE["default_profile"]:
                    return self.err(409, "You can't delete the default profile.")
                STATE["profiles"].remove(p)
                for d in STATE["devices"]:
                    if d["profile"] == p["id"]:
                        d["profile"] = STATE["default_profile"]
                return self.send(200, {"ok": True})
            return self.send(200, profile_obj(p))
        if path == "/api/profiles" and method == "POST":
            name = (b.get("name") or "").strip()
            if not name:
                return self.err(400, "Please give the profile a name.", field="name")
            base = profile(b.get("copy_from") or "adults") or profile("adults")
            pid = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "profile"
            np = json.loads(json.dumps(base))
            np.update({"id": pid, "name": name, "kind": "custom", "paused_until": 0})
            STATE["profiles"].append(np)
            return self.send(201, profile_obj(np))
        m = re.match(r"^/api/devices/(.+)$", path)
        if m:
            d = next((x for x in STATE["devices"] if x["id"] == m.group(1)), None)
            if not d:
                return self.err(404, "Gauze hasn't seen that device.")
            if method == "DELETE":
                STATE["devices"].remove(d)
                return self.send(200, {"ok": True})
            if "name" in b:
                if not b["name"].strip():
                    return self.err(400, "Please give it a name.", field="name")
                d["name"] = b["name"].strip()[:64]
            if "profile" in b:
                if not profile(b["profile"]):
                    return self.err(400, "There's no profile called that.", field="profile")
                d["profile"] = b["profile"]
                d["assigned"] = True
            if "icon" in b:
                d["icon"] = b["icon"]
            return self.send(200, device_obj(d))
        if path == "/api/protection":
            if b.get("on") is False and b.get("pause_minutes"):
                STATE["protection"], STATE["paused_until"] = "paused", int(t + 60 * int(b["pause_minutes"]))
            elif b.get("on") is False:
                STATE["protection"], STATE["paused_until"] = "off", 0
            else:
                STATE["protection"], STATE["paused_until"] = "on", 0
            return self.send(200, {"protection": STATE["protection"], "paused_until": STATE["paused_until"]})
        if path in ("/api/allow", "/api/block", "/api/unallow", "/api/unblock"):
            n = clean_name(b.get("name"))
            if not n:
                return self.err(400, "That doesn't look like a website name.", field="name")
            scope = profile(b.get("profile")) if b.get("profile") else STATE["settings"]
            kind = "allow" if path.endswith("allow") else "block"
            other = "block" if kind == "allow" else "allow"
            if path.startswith("/api/un"):
                if n not in scope[kind]:
                    return self.err(404, "That wasn't on the list.")
                scope[kind].remove(n)
            else:
                if n not in scope[kind]:
                    scope[kind].append(n)
                if n in scope[other]:
                    scope[other].remove(n)
            return self.send(200, {"ok": True, "name": n, "profile": b.get("profile") or "", "list": kind})
        if path == "/api/lists" and method == "PUT":
            new = []
            for e in b.get("lists", []):
                ex = next((l for l in STATE["lists"] if l["id"] == e.get("id")), None)
                if ex and not ex["custom"]:
                    ex["enabled"] = e.get("enabled", True)
                    new.append(ex)
                elif e.get("id") == "piracy":
                    new.append({"id": "piracy", "name": "Piracy", "url": "https://example.org/p.txt", "enabled": True, "categories": ["piracy"], "custom": False, "entries": 0, "last_error": "", "description": "Illegal streaming and download sites."})
                else:
                    if not re.match(r"^https?://", e.get("url", "")):
                        return self.err(400, "A list needs a web address starting with https://", field="url")
                    new.append({"id": e.get("id") or re.sub(r"[^a-z0-9]+", "-", e["name"].lower()), "name": e["name"], "url": e["url"], "enabled": e.get("enabled", True),
                                "categories": e.get("categories") or ["ads"], "custom": True, "entries": 0, "last_error": "", "description": "Your own list"})
            STATE["lists"] = new
            return self.send(200, lists_obj())
        if path == "/api/lists/refresh":
            return self.send(202, {"ok": True})
        if path == "/api/settings" and method == "PUT":
            STATE["settings"].update(b)
            return self.send(200, STATE["settings"])
        if path == "/api/password":
            if b.get("current") != "gauze-demo":
                return self.err(403, "That's not the current password.")
            return self.send(200, {"ok": True})
        if path == "/api/forget":
            QUERIES.clear()
            return self.send(200, {"ok": True})
        return self.err(404, "Not here.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8642)
    ap.add_argument("--setup", action="store_true")
    ap.add_argument("--signed-out", action="store_true")
    ap.add_argument("--password-reset", action="store_true", help="as after `gauze reset-password`")
    ap.add_argument("--protection", choices=["on", "paused", "off"], default="on")
    ap.add_argument("--log-mode", choices=["off", "memory", "anonymous", "full"], default="memory")
    a = ap.parse_args()
    if a.setup:
        STATE["setup_done"] = False
        STATE["signed_in"] = False
    if a.password_reset:
        STATE["setup_done"], STATE["signed_in"], STATE["password_reset"] = False, False, True
    if a.signed_out:
        STATE["signed_in"] = False
    if a.protection == "paused":
        STATE["protection"], STATE["paused_until"] = "paused", int(now() + 12 * 60 + 40)
    elif a.protection == "off":
        STATE["protection"] = "off"
    STATE["settings"]["log_mode"] = a.log_mode
    generate()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), H)
    print("Gauze mock on http://127.0.0.1:%d/" % a.port, flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
