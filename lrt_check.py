"""
LRT Kelana Jaya alert
---------------------
Checks free public sources for Kelana Jaya Line problems, sends a Telegram
message at your alert times, and updates the dashboard data.

You normally never need to edit this file. The only part you might change is
the SETTINGS block right below.
"""

import html
import json
import os
import re
import sys
import urllib.parse
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

# ============================== SETTINGS ==================================
# Alert times (Malaysia time, 24h), Monday-Friday only.
# Each entry: (hour, minute, how many minutes after that a late run still counts)
ALERT_SLOTS = [
    (6, 30, 15),
    (6, 45, 15),
    (7, 0, 30),
    (17, 45, 45),
]

# Your stations. The alert says "on your route" when a report mentions any
# station between these two (inclusive).
ROUTE_FROM = "Alam Megah"
ROUTE_TO = "Ampang Park"

# True = also message you outside the alert times, but ONLY when the line goes
# red (a confirmed disruption) on a weekday between 6am and 10pm.
URGENT_ALERTS_BETWEEN_SLOTS = False

# How far back to look for reports (hours)
LOOKBACK_HOURS = 3
# ==========================================================================

MYT = timezone(timedelta(hours=8))
ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "docs" / "data"
STATE_FILE = ROOT / "data" / "state.json"

UA = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36"
)

STATIONS = [
    "Gombak", "Taman Melati", "Wangsa Maju", "Sri Rampai", "Setiawangsa",
    "Jelatek", "Dato' Keramat", "Damai", "Ampang Park", "KLCC",
    "Kampung Baru", "Dang Wangi", "Masjid Jamek", "Pasar Seni", "KL Sentral",
    "Bangsar", "Abdullah Hukum", "Kerinchi", "Universiti", "Taman Jaya",
    "Asia Jaya", "Taman Paramount", "Taman Bahagia", "Kelana Jaya",
    "Lembah Subang", "Ara Damansara", "Glenmarie", "Subang Jaya", "SS 15",
    "SS 18", "USJ 7", "Taipan", "Wawasan", "USJ 21", "Alam Megah",
    "Subang Alam", "Putra Heights",
]

BAD_WORDS = [
    "delay", "delays", "delayed", "disruption", "disrupted", "breakdown",
    "broke down", "stuck", "stalled", "halted", "suspended", "technical",
    "fault", "signalling", "signaling", "longer waiting", "long wait",
    "waiting time", "slow", "crowded", "packed", "not moving", "shuttle",
    "gangguan", "lambat", "kelewatan", "rosak", "tergendala", "terhenti",
    "tersekat", "sesak", "lama tunggu", "tunggu lama", "tak gerak",
]
RESTORED_WORDS = [
    "restored", "resumed", "back to normal", "normal service", "pulih",
    "seperti biasa", "sediakala", "beroperasi semula",
]

LINKS = {
    "x": "https://x.com/search?q=%22kelana%20jaya%22%20OR%20%22lrt%20kj%22%20OR%20%23LRTKelanaJaya&f=live",
    "threads": "https://www.threads.com/search?q=lrt%20kelana%20jaya&filter=recent",
    "lrtdown": "https://lrtdown.my/line/kjl",
    "myrapid_x": "https://x.com/MyRapidKL",
    "myrapid": "https://myrapid.com.my/",
}


# ------------------------------------------------------------------ helpers
def now_myt():
    override = os.environ.get("FAKE_NOW")  # for testing only
    if override:
        return datetime.fromisoformat(override).replace(tzinfo=MYT)
    return datetime.now(MYT)


def fetch(url, timeout=20, accept="*/*"):
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Accept": accept,
            "Accept-Language": "en-MY,en;q=0.9,ms;q=0.8",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        print(f"  [debug] HTTP {e.code} from {url[:80]}")
        raise


def html_to_text(raw):
    raw = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", raw)
    raw = re.sub(r"(?i)<br\s*/?>|</(p|div|li|h\d|tr|td|span|section)>", "\n", raw)
    raw = re.sub(r"<[^>]+>", " ", raw)
    raw = html.unescape(raw)
    raw = re.sub(r"[ \t\r\f\v]+", " ", raw)
    raw = re.sub(r"\n\s*\n+", "\n", raw)
    return raw.strip()


def has_any(text, words):
    t = text.lower()
    return any(re.search(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", t) for w in words)


def stations_in(text):
    t = text.lower()
    found = []
    for s in STATIONS:
        pat = re.escape(s.lower()).replace(r"\ ", r"\s?")
        if s == "Kelana Jaya":
            # "Kelana Jaya" is also the line name; only count "Kelana Jaya station"
            pat = r"kelana jaya (?:lrt )?(?:station|stesen)|stesen (?:lrt )?kelana jaya"
        if s == "Universiti":
            pat = r"universiti (?:station|lrt)|stesen universiti"
        if re.search(r"(?<![a-z])" + pat + r"(?![a-z])", t):
            found.append(s)
    return found


def route_stations():
    a, b = STATIONS.index(ROUTE_FROM), STATIONS.index(ROUTE_TO)
    lo, hi = min(a, b), max(a, b)
    return set(STATIONS[lo:hi + 1])


def ago(dt, now):
    if not dt:
        return ""
    mins = int((now - dt).total_seconds() // 60)
    if mins < 1:
        return "just now"
    if mins < 60:
        return f"{mins} min ago"
    h = mins // 60
    return f"{h} hr ago" if h < 24 else f"{h // 24} day ago"


def parse_rss_date(s):
    try:
        d = parsedate_to_datetime(s)
        if d.tzinfo is None:
            d = d.replace(tzinfo=timezone.utc)
        return d.astimezone(MYT)
    except Exception:
        return None


def mentions_line(text):
    t = text.lower()
    return bool(re.search(r"kelana jaya|\bkjl\b|lrt kj\b|laluan kelana", t))


# ------------------------------------------------------------------ sources
# Each source returns a dict:
#   name, ok (bool), level (0 green / 1 amber / 2 red), summary, items[list]
# items: {title, url, source, time (iso), level, stations}

def src_lrtdown(now):
    out = {"name": "LRTDown.my", "url": LINKS["lrtdown"], "ok": False,
           "level": 0, "summary": "", "items": []}
    try:
        text = html_to_text(fetch(LINKS["lrtdown"], accept="text/html"))
    except Exception as e:
        out["summary"] = f"Couldn't reach ({type(e).__name__})"
        return out

    flat = re.sub(r"\s+", " ", text)
    m = re.search(r"(\d+)\s+independent community signals?\s+in the past hour", flat, re.I)
    m2 = re.search(r"rolling hour:?\s*(\d+)\s+unique devices?", flat, re.I)
    if not m and not m2 and "Kelana Jaya" not in flat:
        out["summary"] = "Page loaded but couldn't read it"
        return out

    out["ok"] = True
    signals = int(m.group(1)) if m else 0
    devices = int(m2.group(1)) if m2 else 0
    count = max(signals, devices)
    quiet = re.search(r"No problems reported|Good to travel", flat, re.I) is not None

    if count >= 5:
        out["level"] = 2
    elif count >= 2 or (count >= 1 and not quiet):
        out["level"] = 1
    out["summary"] = (
        f"{count} community report{'s' if count != 1 else ''} in the past hour"
        if count else "No community reports in the past hour"
    )
    if count:
        out["items"].append({
            "title": f"{count} riders reported problems on LRTDown.my in the past hour",
            "url": LINKS["lrtdown"], "source": "LRTDown.my",
            "time": now.isoformat(), "level": out["level"], "stations": [],
        })

    # Official operator notice shown on LRTDown (e.g. "Official 29 Nov, 08:30 · Service restored · MyRapid Alerts")
    n = re.search(
        r"Official\s*(\d{1,2}\s+[A-Za-z]{3}),?\s*(\d{1,2}:\d{2})\s*[·\-|]?\s*(.+?)\s*[·\-|]\s*MyRapid",
        flat,
    )
    if n:
        try:
            dt = datetime.strptime(f"{n.group(1)} {now.year} {n.group(2)}", "%d %b %Y %H:%M").replace(tzinfo=MYT)
            if dt > now + timedelta(days=1):
                dt = dt.replace(year=now.year - 1)
        except ValueError:
            dt = None
        notice = n.group(3).strip()[:200]
        fresh = dt and (now - dt) <= timedelta(hours=LOOKBACK_HOURS + 3)
        if fresh:
            lvl = 0 if has_any(notice, RESTORED_WORDS) else (2 if has_any(notice, BAD_WORDS) else 1)
            out["items"].append({
                "title": f"Rapid KL notice: {notice}", "url": LINKS["lrtdown"],
                "source": "MyRapid Alerts (via LRTDown)", "time": dt.isoformat(),
                "level": lvl, "stations": stations_in(notice),
            })
            out["level"] = max(out["level"], lvl)
            out["summary"] += f" · Rapid KL: “{notice}” ({ago(dt, now)})"
    return out


def src_myrapid(now):
    out = {"name": "Rapid KL website", "url": LINKS["myrapid"], "ok": False,
           "level": 0, "summary": "", "items": []}
    status = None
    try:
        raw = fetch("https://myrapid.com.my/", accept="text/html")
        text = re.sub(r"\s+", " ", html_to_text(raw))
        t = re.search(r"(?is)<title>(.*?)</title>", raw)
        print(f"  [debug] myrapid homepage: {len(raw)} bytes, title={t.group(1).strip()[:60] if t else None!r}, "
              f"mentions Kelana={'Kelana Jaya' in text}")
        m = re.search(r"Kelana Jaya Line\s*[|\-–]?\s*[|\-–]?\s*([A-Za-z][A-Za-z ]{2,40}?)\s*[|]?\s*KJ\b", text)
        if m:
            status = m.group(1).strip()
            out["ok"] = True
    except Exception as e:
        out["summary"] = f"Couldn't reach ({type(e).__name__})"

    # Rapid KL posts its alerts as website posts too; read the RSS feed.
    try:
        root = ET.fromstring(fetch("https://myrapid.com.my/feed/", accept="application/rss+xml"))
        out["ok"] = True
        for it in root.iter("item"):
            title = html.unescape(it.findtext("title") or "")
            dt = parse_rss_date(it.findtext("pubDate") or "")
            if not dt or now - dt > timedelta(hours=LOOKBACK_HOURS + 3) or not mentions_line(title):
                continue
            lvl = 0 if has_any(title, RESTORED_WORDS) else 2 if has_any(title, BAD_WORDS) else 1
            out["items"].append({
                "title": title, "url": it.findtext("link") or LINKS["myrapid"],
                "source": "Rapid KL", "time": dt.isoformat(), "level": lvl,
                "stations": stations_in(title),
            })
    except Exception as e:
        print(f"  [debug] myrapid feed failed: {e!r}"[:200])
        # Fallback: WordPress posts API
        try:
            posts = json.loads(fetch("https://myrapid.com.my/wp-json/wp/v2/posts?search=kelana&per_page=10",
                                     accept="application/json"))
            out["ok"] = True
            for p in posts:
                title = html_to_text(p.get("title", {}).get("rendered", ""))
                dt = datetime.fromisoformat(p.get("date", "1970-01-01T00:00:00")).replace(tzinfo=MYT)
                if now - dt > timedelta(hours=LOOKBACK_HOURS + 3) or not mentions_line(title):
                    continue
                lvl = 0 if has_any(title, RESTORED_WORDS) else 2 if has_any(title, BAD_WORDS) else 1
                out["items"].append({"title": title, "url": p.get("link", LINKS["myrapid"]),
                                     "source": "Rapid KL", "time": dt.isoformat(), "level": lvl,
                                     "stations": stations_in(title)})
        except Exception as e2:
            print(f"  [debug] myrapid wp-json failed: {e2!r}"[:200])

    if not out["ok"]:
        out["summary"] = out["summary"] or "Couldn't read the page"
        return out

    if status:
        if status.lower() != "normal service":
            out["level"] = 2
        out["summary"] = f"Line status: {status}"
    else:
        out["summary"] = "Line status not shown"
    if out["items"]:
        newest = sorted(out["items"], key=lambda i: i["time"])[-1]
        out["level"] = max(out["level"], newest["level"])
        out["summary"] += f" · latest post: “{newest['title'][:90]}”"
    return out


def src_google_news(now):
    out = {"name": "News (Google News)", "url": "https://news.google.com/search?q=lrt%20kelana%20jaya",
           "ok": False, "level": 0, "summary": "", "items": []}
    feeds = [
        ("%22Kelana%20Jaya%22%20LRT%20when%3A1d", "en-MY", "MY:en"),
        ("%22LRT%20Kelana%20Jaya%22%20when%3A1d", "ms-MY", "MY:ms"),
    ]
    seen = set()
    for q, hl, ceid in feeds:
        url = f"https://news.google.com/rss/search?q={q}&hl={hl}&gl=MY&ceid={urllib.parse.quote(ceid)}"
        try:
            root = ET.fromstring(fetch(url, accept="application/rss+xml"))
        except Exception:
            continue
        out["ok"] = True
        for it in root.iter("item"):
            title = html.unescape(it.findtext("title") or "")
            key = title.lower()[:60]
            dt = parse_rss_date(it.findtext("pubDate") or "")
            if key in seen or not dt or now - dt > timedelta(hours=LOOKBACK_HOURS) or not mentions_line(title):
                continue
            seen.add(key)
            if has_any(title, RESTORED_WORDS):
                lvl = 0
            elif has_any(title, BAD_WORDS):
                lvl = 1
            else:
                continue  # not about a problem
            src = it.find("source")
            out["items"].append({
                "title": title, "url": it.findtext("link") or "",
                "source": (src.text if src is not None and src.text else "News"),
                "time": dt.isoformat(), "level": lvl, "stations": stations_in(title),
            })
    if not out["ok"]:
        out["summary"] = "Couldn't reach"
        return out
    bad = [i for i in out["items"] if i["level"] >= 1]
    out["level"] = 2 if len(bad) >= 3 else 1 if bad else 0
    out["summary"] = (f"{len(bad)} news report{'s' if len(bad) != 1 else ''} about problems "
                      f"in the past {LOOKBACK_HOURS} hrs") if bad else f"Nothing in the past {LOOKBACK_HOURS} hrs"
    return out


def src_reddit(now):
    out = {"name": "Reddit", "url": "https://www.reddit.com/r/malaysia/search/?q=kelana%20jaya&sort=new",
           "ok": False, "level": 0, "summary": "", "items": []}
    q = "r/malaysia+kualalumpur+malaysians/search{ext}?q=kelana%20jaya%20OR%20lrt&restrict_sr=on&sort=new&t=day&limit=25"
    posts, last_err = None, None
    for host in ("https://www.reddit.com/", "https://old.reddit.com/"):
        try:
            data = json.loads(fetch(host + q.format(ext=".json"), accept="application/json"))
            posts = [c.get("data", {}) for c in data.get("data", {}).get("children", [])]
            break
        except Exception as e:
            last_err = e
            print(f"  [debug] reddit json {host}: {e!r}"[:160])
    if posts is None:
        try:  # RSS/Atom fallback
            root = ET.fromstring(fetch("https://www.reddit.com/" + q.format(ext=".rss"), accept="application/atom+xml"))
            ns = {"a": "http://www.w3.org/2005/Atom"}
            posts = []
            for en in root.findall("a:entry", ns):
                upd = en.findtext("a:updated", "", ns) or en.findtext("a:published", "", ns)
                link = en.find("a:link", ns)
                cat = en.find("a:category", ns)
                posts.append({
                    "title": en.findtext("a:title", "", ns),
                    "selftext": html_to_text(en.findtext("a:content", "", ns))[:500],
                    "created_utc": datetime.fromisoformat(upd).timestamp() if upd else 0,
                    "url_full": link.get("href") if link is not None else "",
                    "subreddit": cat.get("term") if cat is not None else "",
                })
        except Exception as e:
            print(f"  [debug] reddit rss: {e!r}"[:160])
            out["summary"] = f"Couldn't reach ({type(last_err or e).__name__})"
            return out
    out["ok"] = True
    for p in posts:
        title = p.get("title", "")
        body = p.get("selftext", "")[:500]
        dt = datetime.fromtimestamp(p.get("created_utc", 0), tz=timezone.utc).astimezone(MYT)
        if now - dt > timedelta(hours=LOOKBACK_HOURS):
            continue
        full = f"{title} {body}"
        if not (mentions_line(full) or re.search(r"\blrt\b", full, re.I)) or not has_any(full, BAD_WORDS):
            continue
        out["items"].append({
            "title": title, "url": p.get("url_full") or "https://www.reddit.com" + p.get("permalink", ""),
            "source": "r/" + p.get("subreddit", ""), "time": dt.isoformat(),
            "level": 1, "stations": stations_in(full),
        })
    out["level"] = 1 if out["items"] else 0
    out["summary"] = (f"{len(out['items'])} post{'s' if len(out['items']) != 1 else ''} about problems"
                      if out["items"] else f"Nothing in the past {LOOKBACK_HOURS} hrs")
    return out


# ------------------------------------------------------------------ logic
def current_slot(now, state, test):
    """Return the alert slot label (e.g. '06:30') if a message should go out now."""
    if test:
        return "test"
    if now.weekday() >= 5:  # Sat/Sun
        return None
    today = now.strftime("%Y-%m-%d")
    sent = state.get("sent", {}).get(today, [])
    for h, m, window in ALERT_SLOTS:
        start = now.replace(hour=h, minute=m, second=0, microsecond=0)
        label = f"{h:02d}:{m:02d}"
        if start - timedelta(minutes=3) <= now < start + timedelta(minutes=window) and label not in sent:
            return label
    return None


def overall(sources):
    ok = [s for s in sources if s["ok"]]
    if not ok:
        return -1
    return max(s["level"] for s in ok)


VERDICT = {
    -1: ("⚪", "Couldn't check", "None of the sources could be reached. Tap the links below to check yourself."),
    0: ("🟢", "Looks normal", "No reports of problems right now."),
    1: ("🟡", "Some reports", "A few people are reporting delays. Expect longer waits."),
    2: ("🔴", "Disruption", "Breakdown or serious delays reported. Consider driving or leaving earlier."),
}


def fmt_time(h_m):
    h, m = map(int, h_m.split(":"))
    suffix = "am" if h < 12 else "pm"
    return f"{(h % 12) or 12}:{m:02d}{suffix}"


def build_message(now, slot, level, sources, items, route_hits, dashboard_url):
    emoji, title, advice = VERDICT[level]
    when = {"test": "🧪 Test message", "urgent": "⚡ Urgent alert"}.get(slot) or f"{fmt_time(slot)} check"
    direction = (f"{ROUTE_FROM} → {ROUTE_TO}" if now.hour < 12 else f"{ROUTE_TO} → {ROUTE_FROM}")
    e = html.escape
    lines = [
        f"{emoji} <b>LRT Kelana Jaya: {title}</b>",
        f"<i>{when} · {now.strftime('%a %d %b, %I:%M%p').replace(' 0', ' ')}</i>",
        "",
        e(advice),
    ]
    if route_hits:
        lines += ["", f"🚩 <b>On your route ({e(direction)}):</b> {e(', '.join(sorted(route_hits)))}"]
    lines.append("")
    for s in sources:
        icon = "✖️" if not s["ok"] else ["✅", "⚠️", "🚨"][s["level"]]
        lines.append(f"{icon} <b>{e(s['name'])}</b>: {e(s['summary'])}")
    problem_items = [i for i in items if i["level"] >= 1][:4]
    if problem_items:
        lines += ["", "<b>Latest reports</b>"]
        for i in problem_items:
            t = datetime.fromisoformat(i["time"])
            lines.append(f"• <a href=\"{e(i['url'])}\">{e(i['title'][:110])}</a> "
                         f"<i>({e(i['source'])}, {ago(t, now)})</i>")
    lines += ["", "X and Threads posts aren't read automatically. Tap the buttons below for live posts."]
    text = "\n".join(lines)

    buttons = [
        [{"text": "🐦 X live posts", "url": LINKS["x"]},
         {"text": "🧵 Threads", "url": LINKS["threads"]}],
        [{"text": "📍 LRTDown.my", "url": LINKS["lrtdown"]},
         {"text": "🚆 Rapid KL on X", "url": LINKS["myrapid_x"]}],
    ]
    if dashboard_url:
        buttons.insert(0, [{"text": "📊 Open dashboard", "url": dashboard_url}])
    return text, {"inline_keyboard": buttons}


def send_telegram(text, keyboard):
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    chat = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat:
        print("!! TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing. Check your GitHub secrets.")
        return False
    payload = json.dumps({
        "chat_id": chat, "text": text, "parse_mode": "HTML",
        "disable_web_page_preview": True, "reply_markup": keyboard,
    }).encode()
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendMessage", data=payload,
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            ok = json.loads(r.read()).get("ok", False)
            print("Telegram sent." if ok else "Telegram said not ok.")
            return ok
    except urllib.error.HTTPError as e:
        print("!! Telegram error:", e.code, e.read().decode(errors="replace")[:300])
        return False
    except Exception as e:
        print("!! Telegram error:", e)
        return False


def load_json(path, default):
    try:
        return json.loads(Path(path).read_text())
    except Exception:
        return default


def main():
    now = now_myt()
    test = os.environ.get("TEST_MODE", "").lower() == "true"
    dashboard_url = os.environ.get("DASHBOARD_URL", "").strip()
    state = load_json(STATE_FILE, {"sent": {}, "last_level": 0})

    sources = []
    for fn in (src_lrtdown, src_myrapid, src_google_news, src_reddit):
        try:
            sources.append(fn(now))
        except Exception as e:  # never let one source break the run
            sources.append({"name": fn.__name__.replace("src_", ""), "url": "", "ok": False,
                            "level": 0, "summary": f"Error: {e}", "items": []})
    for s in sources:
        print(f"[{s['name']}] ok={s['ok']} level={s['level']} :: {s['summary']}")

    level = overall(sources)
    items = sorted((i for s in sources for i in s["items"]), key=lambda i: i["time"], reverse=True)
    route = route_stations()
    route_hits = {st for i in items if i["level"] >= 1 for st in i["stations"] if st in route}

    slot = current_slot(now, state, test)
    urgent = (
        URGENT_ALERTS_BETWEEN_SLOTS and slot is None and level == 2
        and state.get("last_level", 0) < 2 and now.weekday() < 5 and 6 <= now.hour < 22
    )

    sent_msg = False
    if slot or urgent:
        text, kb = build_message(now, slot or "urgent", level, sources, items, route_hits, dashboard_url)
        print("\n----- message -----\n" + text + "\n-------------------")
        sent_msg = send_telegram(text, kb)
        if slot and slot != "test" and sent_msg:
            today = now.strftime("%Y-%m-%d")
            state.setdefault("sent", {}).setdefault(today, []).append(slot)
    else:
        print("Not an alert time. Updating the dashboard only.")

    # keep only the last 7 days of "sent" records
    cutoff = (now - timedelta(days=7)).strftime("%Y-%m-%d")
    state["sent"] = {d: v for d, v in state.get("sent", {}).items() if d >= cutoff}
    state["last_level"] = max(level, 0)

    # ---- dashboard data
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    emoji, title, advice = VERDICT[level]
    next_slot = None
    for d in range(0, 8):
        day = now + timedelta(days=d)
        if day.weekday() >= 5:
            continue
        for h, m, _ in ALERT_SLOTS:
            t = day.replace(hour=h, minute=m, second=0, microsecond=0)
            if t > now:
                next_slot = t.isoformat()
                break
        if next_slot:
            break

    status = {
        "checked_at": now.isoformat(),
        "level": level, "emoji": emoji, "title": title, "advice": advice,
        "route": {"from": ROUTE_FROM, "to": ROUTE_TO, "hits": sorted(route_hits)},
        "sources": [{k: s[k] for k in ("name", "url", "ok", "level", "summary")} for s in sources],
        "items": items[:30],
        "links": LINKS,
        "next_alert": next_slot,
        "alert_slots": [f"{h:02d}:{m:02d}" for h, m, _ in ALERT_SLOTS],
        "notified": bool(sent_msg),
        "slot": slot,
    }
    (DATA_DIR / "status.json").write_text(json.dumps(status, ensure_ascii=False, indent=1))

    history = load_json(DATA_DIR / "history.json", [])
    history.append({"t": now.isoformat(), "level": level, "slot": slot,
                    "top": (items[0]["title"][:120] if items and items[0]["level"] >= 1 else "")})
    history = history[-600:]
    (DATA_DIR / "history.json").write_text(json.dumps(history, ensure_ascii=False))

    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(state, indent=1))

    if (slot or urgent) and not sent_msg:
        sys.exit(1)  # makes the GitHub run show red so you notice


if __name__ == "__main__":
    main()
