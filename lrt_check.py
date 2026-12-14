"""
Klang Valley rail alert
-----------------------
Checks free public sources for problems on the lines your family uses, sends
Telegram alerts at set times, logs 👍/👎 feedback, and updates the dashboard.

Everything you might want to change is in the SETTINGS block below.
"""

import html
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from functools import lru_cache
from pathlib import Path

# ============================== SETTINGS ==================================
# Telegram alert times (Malaysia time, 24h), Monday-Friday.
# (hour, minute, how many minutes after that a late run still counts)
# This is the default; a person can have their own "alerts" list in PEOPLE.
ALERT_SLOTS = [(6, 30, 15), (6, 45, 15), (7, 0, 30), (17, 45, 45)]

# Who travels where. "telegram": True is the owner, who gets alerts on the
# TELEGRAM_CHAT_ID secret. Anyone else gets alerts by tapping their own link,
# t.me/<your bot>?start=<id> (e.g. ?start=imran), then Start. No setup on their side.
# "alerts" = their own alert times (leave out to use ALERT_SLOTS).
# "holidays" is where they work: "KL" or "Selangor".
# Each leg is (line, from station, to station), spelled as in LINES below.
PEOPLE = [
    {"id": "adam", "name": "Adam", "company": "Huawei", "holidays": "KL", "telegram": True, "routes": [
        {"id": "klsentral", "name": "Menara Shell", "legs": [("kjl", "Alam Megah", "KL Sentral")]},
        {"id": "intermark", "name": "Integra Tower", "legs": [("kjl", "Alam Megah", "Ampang Park")]},
        {"id": "intermark-mrt", "name": "Integra Tower via MRT", "legs": [
            ("kjl", "Alam Megah", "Putra Heights"),
            ("spl", "Putra Heights", "Sungai Besi"),
            ("pyl", "Sungai Besi", "Ampang Park"),
        ]},
    ]},
    {"id": "firdaus", "name": "Firdaus", "company": "WEBQLO", "holidays": "Selangor", "telegram": False,
     "alerts": [(7, 15, 15), (7, 30, 15), (7, 45, 15), (17, 45, 45)], "routes": [
        {"id": "ara", "name": "Ara Damansara", "legs": [("kjl", "Alam Megah", "Ara Damansara")]},
    ]},    {"id": "imran", "name": "Imran", "company": "MNRB", "holidays": "KL", "telegram": False,
     "alerts": [(7, 30, 15), (7, 45, 15), (8, 0, 30), (17, 45, 45)], "routes": [
        {"id": "semantan", "name": "Semantan", "legs": [("kjl", "Setiawangsa", "Pasar Seni"), ("sbk", "Pasar Seni", "Semantan")]},
    ]},
]

# Public holidays on weekdays (no Telegram alerts these days). Update once a
# year. Islamic dates can still move by a day after moon sighting.
HOLIDAYS = {
    "KL": ["2026-12-25", "2027-01-01", "2027-01-22", "2027-02-01", "2027-02-08", "2027-02-24",
           "2027-03-10", "2027-03-11", "2027-05-17", "2027-05-20", "2027-06-07", "2027-08-16",
           "2027-08-31", "2027-09-16", "2027-10-28"],
    "Selangor": ["2026-12-11", "2026-12-25", "2027-01-01", "2027-01-22", "2027-02-08", "2027-02-24",
                 "2027-03-10", "2027-03-11", "2027-05-17", "2027-05-20", "2027-06-07", "2027-08-16",
                 "2027-08-31", "2027-09-16", "2027-10-28"],
}

# True = message right away when someone's route goes Down (and again when it clears),
# not just at their alert times. Weekdays 6am-10pm.
URGENT_ALERTS_BETWEEN_SLOTS = True

# Only reports this fresh can change the colour (minutes before the check).
NOTICE_FRESH_MIN = 30   # Rapid KL notices
NEWS_FRESH_MIN = 60     # news headlines (they lag a bit)
LRTDOWN_DOWN = 8        # riders reporting on LRTDown.my in an hour before a line counts as Down
# ==========================================================================

LINES = {
    "kjl": {
        "name": "Kelana Jaya Line", "short": "Kelana Jaya", "table": "Kelana Jaya Line", "color": "#D50032",
        "match": r"kelana jaya|\bkjl\b|lrt kj\b|laluan kelana",
        "news": ['"Kelana Jaya" LRT', '"LRT Kelana Jaya"'],
        "x": "https://x.com/search?q=%22kelana%20jaya%22%20OR%20%22lrt%20kj%22%20OR%20%23LRTKelanaJaya&f=live",
        "threads": "https://www.threads.com/search?q=lrt%20kelana%20jaya&serp_type=default&filter=recent",
        "stations": ["Gombak", "Taman Melati", "Wangsa Maju", "Sri Rampai", "Setiawangsa", "Jelatek",
                     "Dato' Keramat", "Damai", "Ampang Park", "KLCC", "Kampung Baru", "Dang Wangi",
                     "Masjid Jamek", "Pasar Seni", "KL Sentral", "Bangsar", "Abdullah Hukum", "Kerinchi",
                     "Universiti", "Taman Jaya", "Asia Jaya", "Taman Paramount", "Taman Bahagia",
                     "Kelana Jaya", "Lembah Subang", "Ara Damansara", "Glenmarie", "Subang Jaya", "SS 15",
                     "SS 18", "USJ 7", "Taipan", "Wawasan", "USJ 21", "Alam Megah", "Subang Alam",
                     "Putra Heights"],
        "code": "KJ",  # codes are KJ1..KJ37 in station order
    },
    "spl": {
        "name": "Sri Petaling Line", "short": "Sri Petaling", "table": "Sri Petaling Line", "color": "#76232F",
        "match": r"sri petaling|ampang/sri petaling|\bspl\b",
        "news": ['"LRT Sri Petaling"', '"Sri Petaling line"'],
        "x": "https://x.com/search?q=%22lrt%20sri%20petaling%22%20OR%20%22sri%20petaling%20line%22&f=live",
        "threads": "https://www.threads.com/search?q=lrt%20sri%20petaling&serp_type=default&filter=recent",
        "stations": ["Sentul Timur", "Sentul", "Titiwangsa", "PWTC", "Sultan Ismail", "Bandaraya",
                     "Masjid Jamek", "Plaza Rakyat", "Hang Tuah", "Pudu", "Chan Sow Lin", "Cheras",
                     "Salak Selatan", "Bandar Tun Razak", "Bandar Tasik Selatan", "Sungai Besi", "Bukit Jalil",
                     "Sri Petaling", "Awan Besar", "Muhibbah", "Alam Sutera", "Kinrara BK5", "IOI Puchong Jaya",
                     "Pusat Bandar Puchong", "Taman Perindustrian Puchong", "Bandar Puteri", "Puchong Perdana",
                     "Puchong Prima", "Putra Heights"],
    },
    "pyl": {
        "name": "MRT Putrajaya Line", "short": "Putrajaya", "table": "Putrajaya Line", "color": "#FFCD00",
        "match": r"mrt putrajaya|putrajaya line|laluan putrajaya|\bpyl\b",
        "news": ['"MRT Putrajaya"', '"Putrajaya line" MRT'],
        "x": "https://x.com/search?q=%22mrt%20putrajaya%22%20OR%20%22putrajaya%20line%22&f=live",
        "threads": "https://www.threads.com/search?q=mrt%20putrajaya&serp_type=default&filter=recent",
        "stations": ["Kwasa Damansara", "Kampung Selamat", "Sungai Buloh", "Damansara Damai",
                     "Sri Damansara Barat", "Sri Damansara Sentral", "Sri Damansara Timur", "Metro Prima",
                     "Kepong Baru", "Jinjang", "Sri Delima", "Kampung Batu", "Kentonmen", "Jalan Ipoh",
                     "Sentul Barat", "Titiwangsa", "Hospital Kuala Lumpur", "Raja Uda", "Ampang Park",
                     "Persiaran KLCC", "Conlay", "Tun Razak Exchange", "Chan Sow Lin", "Kuchai",
                     "Taman Naga Emas", "Sungai Besi", "Serdang Raya Utara", "Serdang Raya Selatan",
                     "Serdang Jaya", "UPM", "Taman Equine", "Putra Permai", "16 Sierra", "Cyberjaya Utara",
                     "Cyberjaya City Centre", "Putrajaya Sentral"],
    },
    # key is LRTDown.my's id for this line (lrtdown.my/line/sbk)
    "sbk": {
        "name": "MRT Kajang Line", "short": "Kajang", "table": "Kajang Line", "color": "#047940",
        "match": r"mrt kajang|kajang line|laluan kajang|\bsbk\b",
        "news": ['"MRT Kajang"', '"Kajang line" MRT'],
        "x": "https://x.com/search?q=%22mrt%20kajang%22%20OR%20%22kajang%20line%22&f=live",
        "threads": "https://www.threads.com/search?q=mrt%20kajang&serp_type=default&filter=recent",
        "stations": ["Kwasa Damansara", "Kwasa Sentral", "Kota Damansara", "Surian", "Mutiara Damansara",
                     "Bandar Utama", "TTDI", "Phileo Damansara", "Pusat Bandar Damansara", "Semantan",
                     "Muzium Negara", "Pasar Seni", "Merdeka", "Bukit Bintang", "Tun Razak Exchange", "Cochrane",
                     "Maluri", "Taman Pertama", "Taman Midah", "Taman Mutiara", "Taman Connaught", "Taman Suntex",
                     "Sri Raya", "Bandar Tun Hussein Onn", "Batu 11 Cheras", "Bukit Dukung", "Sungai Jernih",
                     "Stadium Kajang", "Kajang"],
    },
}
for _k, _l in LINES.items():
    _l["id"] = _k
    _l["lrtdown"] = f"https://lrtdown.my/line/{_k}"

# Station names that are also line or area names only count with "station"/"stesen" next to them
AMBIGUOUS = {"Kajang", "Kelana Jaya", "Universiti", "Sri Petaling", "Putra Heights", "Sentul", "Cheras", "Ampang Park"}

MYT = timezone(timedelta(hours=8))
ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "docs" / "data"
STATE_FILE = ROOT / "data" / "state.json"
FEEDBACK_FILE = ROOT / "data" / "feedback.json"
UA = ("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36")
MYRAPID = "https://myrapid.com.my/"
MYRAPID_X = "https://x.com/MyRapidKL"

BAD_WORDS = [
    "delay", "delays", "delayed", "disruption", "disrupted", "breakdown",
    "broke down", "stuck", "stalled", "halted", "suspended", "technical",
    "fault", "signalling", "signaling", "longer waiting", "long wait",
    "waiting time", "slow", "not moving", "shuttle", "revised service", "turn back",
    "gangguan", "lambat", "kelewatan", "rosak", "tergendala", "terhenti",
    "tersekat", "lama tunggu", "tunggu lama", "tak gerak",
]
# Words that mean the service is actually down, not just slow. Everything else in
# BAD_WORDS counts as "Slow".
DOWN_WORDS = [
    "disruption", "disrupted", "breakdown", "broke down", "stalled", "halted", "suspended",
    "not in service", "shuttle", "turn back", "service interruption", "stuck",
    "gangguan", "tergendala", "terhenti", "rosak", "tersekat", "tak gerak",
]
# Peak-hour crowding is routine, so it's shown as info and never turns an alert yellow.
CROWD_WORDS = ["crowding", "crowded", "packed", "sesak", "kesesakan", "padat"]
RESTORED_WORDS = ["restored", "resumed", "back to normal", "normal service", "pulih",
                  "seperti biasa", "sediakala", "beroperasi semula"]


# ------------------------------------------------------------------ helpers
def now_myt():
    override = os.environ.get("FAKE_NOW")  # for testing only
    return datetime.fromisoformat(override).replace(tzinfo=MYT) if override else datetime.now(MYT)


def fetch(url, timeout=20, accept="*/*", data=None):
    req = urllib.request.Request(url, data=data, headers={
        "User-Agent": UA, "Accept": accept, "Accept-Language": "en-MY,en;q=0.9,ms;q=0.8",
        **({"Content-Type": "application/json"} if data else {}),
    })
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        print(f"  [debug] HTTP {e.code} from {url.split('/bot')[0][:80]}")
        raise


def html_to_text(raw):
    raw = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", raw)
    raw = re.sub(r"(?i)<br\s*/?>|</(p|div|li|h\d|tr|td|span|section)>", "\n", raw)
    raw = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    raw = re.sub(r"[ \t\r\f\v]+", " ", raw)
    return re.sub(r"\n\s*\n+", "\n", raw).strip()


def has_any(text, words):
    t = text.lower()
    return any(re.search(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", t) for w in words)


def stations_in(text, line):
    t = text.lower()
    found = []
    for s in LINES[line]["stations"]:
        name = re.escape(s.lower()).replace(r"\ ", r"\s?")
        pat = rf"{name} (?:lrt |mrt )?(?:stations?|stesen)|stesen (?:lrt |mrt )?{name}" if s in AMBIGUOUS else name
        if re.search(r"(?<![a-z])(?:" + pat + r")(?![a-z])", t):
            found.append(s)
    # "between Pasar Seni and Universiti" means every station in between
    if len(found) == 2 and re.search(r"\b(between|antara|from)\b", t):
        found = leg_stations(line, *found)
    return found


def leg_stations(line, a, b):
    st = LINES[line]["stations"]
    i, j = st.index(a), st.index(b)
    return st[i:j + 1] if i <= j else st[j:i + 1][::-1]


def code(line, s):
    c = LINES[line].get("code")
    return f"{c}{LINES[line]['stations'].index(s) + 1}" if c else ""


def ago(dt, now):
    mins = int((now - dt).total_seconds() // 60)
    if mins < 1:
        return "just now"
    if mins < 60:
        return f"{mins} min ago"
    return f"{mins // 60} hr ago" if mins < 1440 else f"{mins // 1440} day ago"


def parse_rss_date(s):
    try:
        d = parsedate_to_datetime(s)
        return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).astimezone(MYT)
    except Exception:
        return None


def mentions(text, line):
    return bool(re.search(LINES[line]["match"], text.lower()))


def item(title, url, source, time, level, stations, line):
    return {"title": title, "url": url, "source": source, "time": time.isoformat(),
            "level": level, "stations": stations, "line": line}


def new_source(name, url):
    return {"name": name, "url": url, "ok": False, "level": 0, "summary": "", "items": []}


# ------------------------------------------------------------------ sources
def src_lrtdown(line, now):
    L = LINES[line]
    out = new_source("LRTDown.my", L["lrtdown"])
    try:
        raw = fetch(L["lrtdown"], accept="text/html")
    except Exception as e:
        out["summary"] = f"Couldn't reach ({type(e).__name__})"
        return out
    flat = re.sub(r"\s+", " ", html_to_text(raw))
    m = re.search(r"(\d+)\s+independent community signals?\s+in the past hour", flat, re.I)
    m2 = re.search(r"rolling hour:?\s*(\d+)\s+unique devices?", flat, re.I)
    if not m and not m2:
        out["summary"] = "Page loaded but couldn't read it"
        return out
    out["ok"] = True
    count = max(int(m.group(1)) if m else 0, int(m2.group(1)) if m2 else 0)
    # Down = a big cluster of riders; Slow = a few; one lone report is shown but unconfirmed
    out["level"] = 2 if count >= LRTDOWN_DOWN else 1 if count >= 2 else 0
    out["summary"] = (f"{count} rider report{'s' if count != 1 else ''} in the past hour"
                      if count else "No rider reports in the past hour")
    if count == 1:
        out["items"].append(item("1 rider reported a problem on LRTDown.my (unconfirmed)",
                                 L["lrtdown"], "LRTDown.my", now, 0, [], line))
    elif count:
        out["items"].append(item(f"{count} riders reported problems on LRTDown.my in the past hour",
                                 L["lrtdown"], "LRTDown.my", now, out["level"], [], line))

    # Operator notice shown on LRTDown, e.g. "Official 29 Nov, 08:30 · Service restored · MyRapid Alerts"
    n = re.search(r"Official\s*(\d{1,2}\s+[A-Za-z]{3}),?\s*(\d{1,2}:\d{2})\s*[·\-|]?\s*(.+?)\s*[·\-|]\s*MyRapid", flat)
    if not n:
        return out
    try:
        dt = datetime.strptime(f"{n.group(1)} {now.year} {n.group(2)}", "%d %b %Y %H:%M").replace(tzinfo=MYT)
        if dt > now + timedelta(days=1):
            dt = dt.replace(year=now.year - 1)
    except ValueError:
        return out
    notice = n.group(3).strip()[:200]
    # The statement itself lives on Rapid KL's site; link there, not to LRTDown.
    link = (re.search(r'href="(https://(?:www\.)?myrapid\.com\.my/[^"]+)"[^>]*>[^<]*(?:statement|kenyataan)', raw, re.I)
            or re.search(r'href="(https://(?:www\.)?myrapid\.com\.my/(?!wp-|bus-train)[^"]+)"', raw))
    url = link.group(1) if link else L["lrtdown"]
    # station names in the link come after "stesen" (e.g. ...-stesen-kerinchi-bangsar-...)
    slug = url.replace("-", " ").split(" stesen ", 1)
    stations = stations_in(notice + (" station " + slug[1] if len(slug) > 1 else ""), line)
    age_min = (now - dt).total_seconds() / 60
    if has_any(notice, RESTORED_WORDS):
        lvl, kind = 0, "restored"
    elif has_any(notice, CROWD_WORDS):
        lvl, kind = 0, "routine crowding"
    elif has_any(notice, DOWN_WORDS):
        lvl, kind = 2, "problem"
    elif has_any(notice, BAD_WORDS):
        lvl, kind = 1, "delay"
    else:
        lvl, kind = 0, "info"
    fresh = age_min <= NOTICE_FRESH_MIN
    if not fresh:
        lvl = 0
    if age_min <= 12 * 60:
        when = dt.strftime("%-I:%M%p").lower()
        out["items"].append(item(f"Rapid KL notice ({when}, {ago(dt, now)}): {notice}", url, "Rapid KL",
                                 dt, lvl, stations, line))
        out["level"] = max(out["level"], lvl)
        note = "" if fresh and lvl else f" (not counted: {'old' if not fresh else kind})"
        out["summary"] += f" · Rapid KL: “{notice}” {ago(dt, now)}{note}"
    return out


@lru_cache(maxsize=1)
def myrapid_page():
    raw = fetch(MYRAPID, accept="text/html")
    rows = {}
    for row in re.findall(r"(?is)<tr[^>]*>(.*?)</tr>", raw):
        cells = [html_to_text(c) for c in re.findall(r"(?is)<td[^>]*>(.*?)</td>", row)]
        if len(cells) >= 4:
            rows[cells[0].strip().lower()] = (cells[2].strip(), cells[3].strip())
    ticker = [(u, html_to_text(t)) for u, t in
              re.findall(r'(?is)<a href="([^"]+)"[^>]*class="ticker-content-link"[^>]*>(.*?)</a>', raw)]
    return rows, ticker


def src_myrapid(line, now):
    """Rapid KL homepage: official status table + scrolling alerts strip."""
    L = LINES[line]
    out = new_source("Rapid KL (official)", MYRAPID)
    try:
        rows, ticker = myrapid_page()
    except Exception as e:
        out["summary"] = f"Couldn't reach ({type(e).__name__})"
        return out
    status, detail = rows.get(L["table"].lower(), (None, ""))
    alerts = [(u, t) for u, t in ticker if mentions(t, line)]
    if status is None and not ticker:
        out["summary"] = "Page loaded but couldn't read it"
        return out
    out["ok"] = True
    parts = []
    if status:
        if status.lower() != "normal service":
            # Official, so trust it; but "delay" is Slow, only a real stoppage is Down
            out["level"] = 1 if has_any(f"{status} {detail}", BAD_WORDS) and not has_any(f"{status} {detail}", DOWN_WORDS) else 2
            out["items"].append(item(f"Rapid KL status: {status}" + (f" — {detail}" if detail else ""),
                                     MYRAPID, "Rapid KL", now, out["level"], stations_in(detail, line), line))
        parts.append(f"Line status: {status}" + (f" ({detail[:120]})" if detail else ""))
    if alerts:
        url, title = alerts[0]
        lvl = 0 if has_any(title, RESTORED_WORDS) else (2 if has_any(title, DOWN_WORDS) else 1 if has_any(title, BAD_WORDS) else 0)
        # The strip has no times; only trust a "problem" headline if the status table agrees
        if lvl and status and status.lower() == "normal service":
            lvl = 0
        if lvl:
            out["items"].append(item(f"Rapid KL alert: {title}", url, "Rapid KL", now, lvl,
                                     stations_in(title, line), line))
            out["level"] = max(out["level"], lvl)
        parts.append(f"latest alert: “{title}”")
    out["summary"] = " · ".join(parts) or f"No {L['short']} info shown"
    return out


def src_google_news(line, now):
    L = LINES[line]
    out = new_source("News (Google News)", "https://news.google.com/search?q=" + urllib.parse.quote(L["news"][0]))
    seen = set()
    for q, hl, ceid in [(L["news"][0], "en-MY", "MY:en"), (L["news"][1], "ms-MY", "MY:ms")]:
        url = (f"https://news.google.com/rss/search?q={urllib.parse.quote(q + ' when:1d')}"
               f"&hl={hl}&gl=MY&ceid={urllib.parse.quote(ceid)}")
        try:
            root = ET.fromstring(fetch(url, accept="application/rss+xml"))
        except Exception:
            continue
        out["ok"] = True
        for it in root.iter("item"):
            title = html.unescape(it.findtext("title") or "")
            key = title.lower()[:60]
            dt = parse_rss_date(it.findtext("pubDate") or "")
            if key in seen or not dt or now - dt > timedelta(minutes=NEWS_FRESH_MIN) or not mentions(title, line):
                continue
            seen.add(key)
            if has_any(title, RESTORED_WORDS):
                lvl = 0
            elif has_any(title, BAD_WORDS):
                lvl = 1
            else:
                continue
            src = it.find("source")
            out["items"].append(item(title, it.findtext("link") or "", src.text if src is not None and src.text else "News",
                                     dt, lvl, stations_in(title, line), line))
    if not out["ok"]:
        out["summary"] = "Couldn't reach"
        return out
    bad = [i for i in out["items"] if i["level"] >= 1]
    out["level"] = 2 if len(bad) >= 3 else 1 if bad else 0
    out["summary"] = (f"{len(bad)} news report{'s' if len(bad) != 1 else ''} about problems in the past "
                      f"{NEWS_FRESH_MIN} min") if bad else f"Nothing in the past {NEWS_FRESH_MIN} min"
    return out


def check_line(line, now):
    sources = []
    for fn in (src_lrtdown, src_myrapid, src_google_news):
        try:
            sources.append(fn(line, now))
        except Exception as e:  # never let one source break the run
            sources.append({**new_source(fn.__name__, ""), "summary": f"Error: {e}"})
    ok = [s for s in sources if s["ok"]]
    items = sorted((i for s in sources for i in s["items"]), key=lambda i: i["time"], reverse=True)
    for s in sources:
        print(f"[{line}] [{s['name']}] ok={s['ok']} level={s['level']} :: {s['summary']}")
    return {"id": line, "name": LINES[line]["name"], "short": LINES[line]["short"], "color": LINES[line]["color"],
            "level": max((s["level"] for s in ok), default=-1),
            "sources": [{k: s[k] for k in ("name", "url", "ok", "level", "summary")} for s in sources],
            "items": items, "links": {"x": LINES[line]["x"], "threads": LINES[line]["threads"],
                                      "lrtdown": LINES[line]["lrtdown"]}}


def assess_route(route, lines):
    """A problem with known stations off your stretch is only a heads-up (yellow), not red."""
    level, hits, elsewhere, legs, unknown, general = 0, [], [], [], False, False
    for line, a, b in route["legs"]:
        lr = lines[line]
        stretch = leg_stations(line, a, b)
        legs.append({"line": line, "from": a, "to": b, "stations": stretch,
                     "codes": [code(line, s) for s in stretch]})
        if lr["level"] < 0:
            unknown = True
            continue
        located = any(i["level"] >= 1 and i["stations"] for i in lr["items"])
        for i in lr["items"]:
            if i["level"] < 1:
                continue
            if not i["stations"] and located:
                continue  # a report with no station is taken as the same incident the located ones describe
            on = [s for s in i["stations"] if s in stretch]
            if on:
                hits += [(line, s) for s in on if (line, s) not in hits]
                level = max(level, i["level"])
            elif i["stations"]:
                elsewhere += [(line, s) for s in i["stations"] if (line, s) not in elsewhere]
                level = max(level, 1)
            else:
                general = True
                level = max(level, i["level"])
    if unknown and level == 0:
        level = -1
    if hits:
        order = [(l, s) for leg in legs for s in leg["stations"] for l in [leg["line"]]]
        hits.sort(key=lambda h: order.index(h) if h in order else 0)
        first, last = hits[0], hits[-1]
        note = f"Affected: {first[1]}" + (f" to {last[1]}" if last != first else "") + f" ({LINES[first[0]]['short']})"
    elif elsewhere and not general:
        note = f"Problem elsewhere on the line ({', '.join(s for _, s in elsewhere[:3])}), not on your stretch"
    else:
        note = ""
    return {"id": route["id"], "name": route["name"], "level": level, "legs": legs,
            "hits": [{"line": l, "station": s} for l, s in hits], "note": note,
            "summary": f"{route['legs'][0][1]} → {route['legs'][-1][2]}"}


# ------------------------------------------------------------------ alert timing
def slots_for(person):
    return person.get("alerts") or ALERT_SLOTS


def workday(day, person):
    return day.weekday() < 5 and day.strftime("%Y-%m-%d") not in HOLIDAYS.get(person["holidays"], [])


def current_slot(now, state, test, person):
    if test:
        return "test"
    if not workday(now, person):
        return None
    sent = state.get("sent", {}).get(now.strftime("%Y-%m-%d"), [])
    for h, m, window in slots_for(person):
        start = now.replace(hour=h, minute=m, second=0, microsecond=0)
        label = f"{h:02d}:{m:02d}"
        tag = label if person.get("telegram") else f"{person['id']} {label}"  # owner keeps plain labels
        if start - timedelta(minutes=3) <= now < start + timedelta(minutes=window) and tag not in sent:
            return label
    return None


def next_alert(now, person):
    for d in range(10):
        day = now + timedelta(days=d)
        if not workday(day, person):
            continue
        for h, m, _ in slots_for(person):
            t = day.replace(hour=h, minute=m, second=0, microsecond=0)
            if t > now:
                return t.isoformat()
    return None


VERDICT = {
    -1: ("⚪", "Couldn't check"),
    0: ("🟢", "Normal"),
    1: ("🟡", "Slow"),
    2: ("🔴", "Down"),
}


def fmt_time(h_m):
    h, m = map(int, h_m.split(":"))
    return f"{(h % 12) or 12}:{m:02d}{'am' if h < 12 else 'pm'}"


# ------------------------------------------------------------------ telegram
def tg(method, payload):
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        return None
    try:
        return json.loads(fetch(f"https://api.telegram.org/bot{token}/{method}",
                                data=json.dumps(payload).encode(), accept="application/json"))
    except urllib.error.HTTPError as e:
        print(f"!! Telegram {method} error:", e.code, e.read().decode(errors="replace")[:300])
    except Exception as e:
        print(f"!! Telegram {method} error:", e)
    return None


def build_message(now, slot, person, routes, lines, dashboard_url):
    e = html.escape
    worst = max(r["level"] for r in routes)
    n = len(routes)
    hit = [r for r in routes if r["level"] == worst]
    if worst == 0:
        head = "🟢 <b>All your routes look normal</b>" if n > 1 else "🟢 <b>Looks normal</b>"
    elif worst < 0:
        head = "⚪ <b>Couldn't check</b>"
    else:
        word = VERDICT[worst][1]
        head = f"{VERDICT[worst][0]} <b>{word}" + (f" on {len(hit)} of {n} routes</b>" if n > 1 else "</b>")
        best = min(routes, key=lambda r: (r["level"] if r["level"] >= 0 else 9))
        if n > 1 and best["level"] < worst:
            head += f"\nBest option: {e(best['name'])}"
    when = {"test": "🧪 Test message", "urgent": "⚡ Just now", "clear": "✅ Cleared"}.get(slot) or f"{fmt_time(slot)} check"
    lines_txt = [head, f"<i>{when} · {now.strftime('%a %d %b, %I:%M%p').replace(' 0', ' ')}</i>", ""]
    for r in routes:
        lines_txt.append(f"{VERDICT[r['level']][0]} <b>{e(r['name'])}</b>  {e(r['summary'])}")
        if r["note"]:
            lines_txt.append(f"     {e(r['note'])}")
    lines_txt.append("")
    mine = [lines[l] for l in dict.fromkeys(leg["line"] for r in routes for leg in r["legs"])]
    for lr in mine:
        icon = "✖️" if lr["level"] < 0 else ["✅", "⚠️", "🚨"][lr["level"]]
        bits = [s["summary"] for s in lr["sources"] if s["ok"] and s["level"] >= 1]
        lines_txt.append(f"{icon} {e(lr['name'])}" + (f": {e(bits[0])}" if bits else ""))
    problems = sorted((i for lr in mine for i in lr["items"] if i["level"] >= 1),
                      key=lambda i: i["time"], reverse=True)[:4]
    if problems:
        lines_txt += ["", "<b>Latest reports</b>"]
        for i in problems:
            lines_txt.append(f"• <a href=\"{e(i['url'])}\">{e(i['title'][:110])}</a> "
                             f"<i>({e(i['source'])}, {ago(datetime.fromisoformat(i['time']), now)})</i>")
    lines_txt += ["", "Was this right? Tap below. It's logged at the next check."]
    key = now.strftime("%Y-%m-%dT%H:%M")
    kb = [[{"text": "👍 Right", "callback_data": f"fb|{key}|up"},
           {"text": "👎 Wrong", "callback_data": f"fb|{key}|down"}],
          [{"text": "X live posts", "url": LINES[mine[0]["id"]]["x"]}, {"text": "Threads", "url": LINES[mine[0]["id"]]["threads"]}],
          [{"text": "LRTDown.my", "url": LINES[mine[0]["id"]]["lrtdown"]}, {"text": "Rapid KL on X", "url": MYRAPID_X}]]
    if dashboard_url:
        kb.insert(1, [{"text": "Open dashboard", "url": f"{dashboard_url}?p={person['id']}"}])
    return "\n".join(lines_txt), {"inline_keyboard": kb}, key


def chat_of(person, state):
    if person.get("telegram"):
        return os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    return state.get("subs", {}).get(person["id"], "")


def process_updates(state):
    """Since the last run: log 👍/👎 taps, and sign people up when they tap their /start link."""
    res = tg("getUpdates", {"offset": state.get("tg_offset", 0) + 1, "allowed_updates": ["callback_query", "message"],
                            "timeout": 0})
    if not res or not res.get("ok"):
        return
    subs = state.setdefault("subs", {})
    known = {chat_of(p, state): p["id"] for p in PEOPLE if chat_of(p, state)}
    log = load_json(FEEDBACK_FILE, [])
    for up in res["result"]:
        state["tg_offset"] = up["update_id"]
        msg = up.get("message")
        if msg:
            chat, text = str(msg["chat"]["id"]), (msg.get("text") or "").strip()
            who = next((p for p in PEOPLE if text.lower() == f"/start {p['id']}"), None)
            if who and not who.get("telegram"):
                subs[who["id"]] = chat
                times = ", ".join(fmt_time(f"{h:02d}:{m:02d}") for h, m, _ in slots_for(who))
                tg("sendMessage", {"chat_id": chat, "parse_mode": "HTML", "text":
                    f"You're in, {html.escape(who['name'])} 👋\n\nYou'll get your route status on weekdays at {times}, "
                    "and a message right away if your line goes down.\n\nSend /stop any time to stop."})
                print(f"Signed up: {who['id']}")
            elif text.lower() == "/stop":
                gone = [pid for pid, c in subs.items() if c == chat]
                for pid in gone:
                    del subs[pid]
                tg("sendMessage", {"chat_id": chat, "text": "Stopped. You won't get alerts any more." if gone
                                   else "You weren't signed up."})
            elif text.lower().startswith("/start"):
                tg("sendMessage", {"chat_id": chat, "text": "Hi! Ask the person who runs TrenOk for your own sign-up link."})
            continue
        cq = up.get("callback_query")
        chat = str((cq or {}).get("message", {}).get("chat", {}).get("id"))
        if not cq or chat not in known:
            continue  # only taps from people we send to count
        parts = (cq.get("data") or "").split("|")
        if len(parts) != 3 or parts[0] != "fb":
            continue
        _, key, vote = parts
        pid = known[chat]
        log = [f for f in log if not (f["alert"] == key and f.get("who", pid) == pid)] + [{  # last tap wins
            "alert": key, "who": pid, "vote": vote, "tapped_at": now_myt().isoformat(),
            "snapshot": state["alerts"].get(f"{pid} {key}") or state["alerts"].get(key)}]
        tg("answerCallbackQuery", {"callback_query_id": cq["id"], "text": "Logged, thanks"})
        kb = cq["message"].get("reply_markup", {}).get("inline_keyboard", [])
        if kb:
            kb[0] = [{"text": "✓ Marked right" if vote == "up" else "✓ Marked wrong, thanks",
                      "callback_data": f"fb|{key}|{vote}"}]
            tg("editMessageReplyMarkup", {"chat_id": cq["message"]["chat"]["id"],
                                          "message_id": cq["message"]["message_id"],
                                          "reply_markup": {"inline_keyboard": kb}})
        print(f"Feedback logged: {pid} {key} {vote}")
    FEEDBACK_FILE.parent.mkdir(parents=True, exist_ok=True)
    FEEDBACK_FILE.write_text(json.dumps(log[-500:], ensure_ascii=False, indent=1))


def load_json(path, default):
    try:
        return json.loads(Path(path).read_text())
    except Exception:
        return default


# ------------------------------------------------------------------ main
def main():
    now = now_myt()
    test = os.environ.get("TEST_MODE", "").lower() == "true"
    dashboard_url = os.environ.get("DASHBOARD_URL", "").strip()
    state = load_json(STATE_FILE, {"sent": {}})
    state.setdefault("alerts", {})

    process_updates(state)

    used = sorted({leg[0] for p in PEOPLE for r in p["routes"] for leg in r["legs"]}, key=list(LINES).index)
    lines = {l: check_line(l, now) for l in used}

    people = []
    for p in PEOPLE:
        routes = [assess_route(r, lines) for r in p["routes"]]
        people.append({"id": p["id"], "name": p["name"], "company": p.get("company", ""), "holidays": p["holidays"],
                       "holiday_today": now.strftime("%Y-%m-%d") in HOLIDAYS.get(p["holidays"], []),
                       "level": max(r["level"] for r in routes), "routes": routes})

    owner = next((p for p in PEOPLE if p.get("telegram")), None)
    sent_msg, slot, failed = False, None, False
    last = state.setdefault("last", {})
    for p in PEOPLE:
        chat = chat_of(p, state)
        if not chat:
            continue
        me = next(x for x in people if x["id"] == p["id"])
        ps = current_slot(now, state, test, p)
        lvl, was = max(me["level"], 0), last.get(p["id"], 0)
        live = URGENT_ALERTS_BETWEEN_SLOTS and not ps and workday(now, p) and 6 <= now.hour < 22
        kind = ps or ("urgent" if live and lvl == 2 and was < 2 else "clear" if live and was == 2 and lvl == 0 else None)
        last[p["id"]] = lvl if lvl in (0, 2) else was  # Slow neither raises nor clears a Down alert
        if not kind:
            continue
        text, kb, key = build_message(now, kind, p, me["routes"], lines, dashboard_url)
        print(f"\n----- message to {p['id']} -----\n" + text + "\n-------------------")
        res = tg("sendMessage", {"chat_id": chat, "text": text, "parse_mode": "HTML",
                                 "disable_web_page_preview": True, "reply_markup": kb})
        ok = bool(res and res.get("ok"))
        if not os.environ.get("TELEGRAM_BOT_TOKEN"):
            print("!! TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing. Check your GitHub secrets.")
        if ok:
            state["alerts"][key if p.get("telegram") else f"{p['id']} {key}"] = {
                "level": me["level"], "routes": {r["id"]: r["level"] for r in me["routes"]},
                "lines": {l: v["level"] for l, v in lines.items()},
                "top": [i["title"] for v in lines.values() for i in v["items"]][:3]}
            if ps and ps != "test":
                state.setdefault("sent", {}).setdefault(now.strftime("%Y-%m-%d"), []).append(
                    ps if p.get("telegram") else f"{p['id']} {ps}")
        elif ps:
            failed = True
        if p is owner:
            sent_msg, slot = ok, ps
    if not sent_msg and not slot:
        print("No alerts due. Updating the dashboard only.")

    cutoff = (now - timedelta(days=14)).strftime("%Y-%m-%d")
    state["sent"] = {d: v for d, v in state.get("sent", {}).items() if d >= cutoff}
    state["alerts"] = {k: v for k, v in state["alerts"].items() if k >= cutoff}

    # ---- dashboard data
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    next_slot = next_alert(now, owner) if owner else None
    for x, p in zip(people, PEOPLE):
        x["next_alert"] = next_alert(now, p)
        x["alert_slots"] = [f"{h:02d}:{m:02d}" for h, m, _ in slots_for(p)]

    fb = load_json(FEEDBACK_FILE, [])
    week = (now - timedelta(days=7)).isoformat()
    status = {
        "checked_at": now.isoformat(),
        "lines": lines,
        "people": people,
        "next_alert": next_slot,
        "alert_slots": [f"{h:02d}:{m:02d}" for h, m, _ in ALERT_SLOTS],
        "myrapid_x": MYRAPID_X,
        "feedback": {"up": sum(f["vote"] == "up" for f in fb if f["tapped_at"] >= week),
                     "down": sum(f["vote"] == "down" for f in fb if f["tapped_at"] >= week)},
        "notified": sent_msg, "slot": slot,
    }
    (DATA_DIR / "status.json").write_text(json.dumps(status, ensure_ascii=False, indent=1))

    all_items = sorted((i for v in lines.values() for i in v["items"]), key=lambda i: i["time"], reverse=True)
    top = next((i["title"][:120] for i in all_items if i["level"] >= 1), "")
    history = load_json(DATA_DIR / "history.json", [])
    history.append({"t": now.isoformat(), "slot": slot, "top": top,
                    "level": people[0]["level"] if people else 0,
                    "people": {p["id"]: {r["id"]: r["level"] for r in p["routes"]} for p in people}})
    (DATA_DIR / "history.json").write_text(json.dumps(history[-800:], ensure_ascii=False))

    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(state, indent=1))

    if failed:
        sys.exit(1)  # makes the GitHub run show red so you notice


if __name__ == "__main__":
    main()
