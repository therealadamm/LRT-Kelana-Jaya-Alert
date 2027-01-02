"""Checks that a phone works out everyone's routes exactly like lrt_check.py, and that names stay out of the public files.
Run: python3 tests/family.py   (needs Playwright)"""
import base64, functools, http.server, json, os, random, shutil, subprocess, sys, tempfile, threading
from datetime import datetime, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
FAMILY = [
    {"id": "sara", "name": "Sara", "key": "k1", "join": "j-abc", "color": "indigo", "holidays": "Selangor", "telegram": True, "alerts": [[7, 15, 15], [17, 45, 45]],
     "routes": [{"id": "r1", "name": "Office", "legs": [["kjl", "Alam Megah", "Putra Heights"], ["spl", "Putra Heights", "Sungai Besi"], ["pyl", "Sungai Besi", "Ampang Park"]]},
                {"id": "r2", "name": "Mum", "legs": [["kjl", "Alam Megah", "Ampang Park"]]}]},
    {"id": "omar", "name": "Omar", "key": "k2", "join": "j-def", "color": "teal", "holidays": "KL", "telegram": False,
     "routes": [{"id": "r3", "name": "Semantan", "legs": [["kjl", "Setiawangsa", "Pasar Seni"], ["sbk", "Pasar Seni", "Semantan"]]}]},
]
SECRET = base64.b64encode(json.dumps(FAMILY).encode()).decode()
os.environ["FAMILY"] = SECRET
import lrt_check as L
assert L.PEOPLE == FAMILY


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


site = Path(tempfile.mkdtemp()) / "docs"; shutil.copytree(ROOT / "docs", site)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(site)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{srv.server_port}/"
now = L.now_myt()


def status(seed):
    rnd, lines = random.Random(seed), {}
    for k, l in L.LINES.items():
        items = [L.item(f"Report {i}", "https://example.com", "Rapid KL", now, rnd.choice([0, 1, 2]), rnd.sample(l["stations"], rnd.choice([0, 0, 1, 3])), k) for i in range(rnd.choice([0, 0, 1, 2, 3]))]
        lines[k] = {"id": k, "stations": l["stations"], "code": l.get("code", ""), "name": l["name"], "short": l["short"], "color": l["color"], "items": items,
                    "level": rnd.choice([-1, 0]) if not items else max(i["level"] for i in items), "sources": [L.new_source("LRTDown.my", "")], "links": {"x": "", "threads": "", "lrtdown": ""}}
    return {"checked_at": now.isoformat(), "lines": lines, "holidays": L.HOLIDAYS, "next_alert": None, "alert_slots": [f"{h:02d}:{m:02d}" for h, m, _ in L.ALERT_SLOTS], "myrapid_x": ""}


# 1. A real run with the secret: nothing about people in what gets published, and chat IDs are locked
work = Path(tempfile.mkdtemp()); L.DATA_DIR, L.STATE_FILE = work / "d", work / "s" / "state.json"
L.DATA_DIR.mkdir(); (L.DATA_DIR / "history.json").write_text(json.dumps([{"t": now.isoformat(), "slot": "06:30", "top": "", "level": 1, "people": {"sara": {"r1": 1, "r2": 0}}}]))
L.STATE_FILE.parent.mkdir(); L.STATE_FILE.write_text(json.dumps({"sent": {}, "last": {"sara": 2}, "subs": {}}))
calls = []
os.environ.update(TELEGRAM_BOT_TOKEN="123:test", TELEGRAM_CHAT_ID="111", TEST_MODE="true")
updates = [{"update_id": 5, "message": {"chat": {"id": 98765}, "text": "/start omar"}}, {"update_id": 6, "message": {"chat": {"id": 45454}, "text": "/start j-def"}}]
def tg(method, payload):
    calls.append((method, payload)); return {"ok": True, "result": updates if method == "getUpdates" else {}}
L.tg, L.check_line = tg, lambda line, now: status(3)["lines"][line]
L.main()
public = "".join(f.read_text() for f in work.rglob("*.json"))
for private in ("Sara", "\"sara\"", "sara ", "Omar", "omar", "Office", "Mum", "45454", "98765", "j-def"): assert private not in public.replace("Damansara", ""), private
to = [p["chat_id"] for m, p in calls if m == "sendMessage"]
assert to == ["98765", "45454", "111", "45454"], to  # guessing a name gets a refusal; the code signs Omar up; both then get the test message
hist = json.loads((L.DATA_DIR / "history.json").read_text()); assert hist[0]["people"] == {"k1": {"all": 1}} and set(hist[1]["people"]) == {"k1", "k2"}
updates[:] = [{"update_id": 7, "message": {"chat": {"id": 45454}, "text": "/stop"}}]; L.main()
assert json.loads(L.STATE_FILE.read_text())["subs"] == {}

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 412, "height": 915}); pg = ctx.new_page(); errors = []
    pg.on("pageerror", lambda e: errors.append(str(e))); pg.on("console", lambda m: errors.append(m.text) if "Content Security" in m.text else None)
    pg.route("**/api.open-meteo.com/**", lambda r: r.fulfill(json={"current": {"weather_code": 1, "temperature_2m": 30}}, headers={"access-control-allow-origin": "*"}))
    (site / "data" / "history.json").write_text(json.dumps(hist)); (site / "data" / "status.json").write_text(json.dumps(status(0)))
    # 2. A phone nobody set up sees no names, then the family link sets it up for good
    pg.goto(url); pg.wait_for_selector(".err"); assert "family link" in pg.inner_text("#app")
    pg.goto(url + "#family=" + SECRET[:50]); pg.reload(); pg.wait_for_selector(".err")  # a cut-off link does nothing
    pg.goto(url + "?p=omar#family=" + SECRET); pg.wait_for_selector(".route"); assert "Omar" in pg.inner_text("#title") and "#" not in pg.url
    assert pg.evaluate("document.documentElement.dataset.tint") == "teal"
    pg.goto(url); pg.wait_for_selector(".route"); assert "Omar" in pg.inner_text("#title")
    # 3. Phone and checker agree on 60 random days
    for seed in range(60):
        st = status(seed)
        mine = pg.evaluate("st => ridersFrom(saved('family', []), st)", st)
        for person, got in zip(FAMILY, mine):
            want = [L.assess_route(r, st["lines"]) for r in person["routes"]]
            for w, g in zip(want, got["routes"]):
                g = {k: g[k] for k in w}; assert json.loads(json.dumps(w)) == g, (seed, w, g)
            assert got["holiday_today"] == (now.strftime("%Y-%m-%d") in L.HOLIDAYS[person["holidays"]])
            assert datetime.fromisoformat(got["next_alert"]) == datetime.fromisoformat(L.next_alert(now, person)), (got["next_alert"], L.next_alert(now, person))
    # 4. A phone that already has TrenOk keeps working when the names disappear from the site
    ctx2 = b.new_context(viewport={"width": 412, "height": 915}); old = ctx2.new_page(); old.on("pageerror", lambda e: errors.append(str(e)))
    old.route("**/api.open-meteo.com/**", lambda r: r.abort())
    now_public = json.loads((ROOT / "docs/data/status.json").read_text())
    if now_public.get("people"):
        (site / "data" / "status.json").write_text(json.dumps(now_public)); who = now_public["people"][1]
        old.add_init_script(f"localStorage.getItem('person') || localStorage.setItem('person', '{who['id']}')")
        old.goto(url); old.wait_for_selector(".route"); first = old.inner_text("#app .routes"), old.inner_text("#title")
        now_public.pop("people"); (site / "data" / "status.json").write_text(json.dumps(now_public))
        old.reload(); old.wait_for_selector(".route"); assert (old.inner_text("#app .routes"), old.inner_text("#title")) == first and who["name"] in first[1]
        old.click("[data-add]"); old.fill("#find", "KLCC"); old.click("[data-pick]"); old.click(".save"); old.wait_for_selector("[data-drop]"); old.reload(); old.wait_for_selector("[data-drop]")
        assert old.locator("[data-drop]").count() == 1
    # 5. Text from a source or a link can't run as code
    bad = status(1); bad["lines"]["kjl"]["items"] = [L.item("<img src=x onerror=window.hacked=1>", "javascript:window.hacked=1", "X", now, 2, [], "kjl")]; bad["lines"]["kjl"]["level"] = 2
    assert bad["lines"]["kjl"]["items"][0]["url"] == ""
    (site / "data" / "status.json").write_text(json.dumps(bad)); evil = json.loads(json.dumps(FAMILY)); evil[0]["id"] = evil[0]["name"] = '"><img src=x onerror=window.hacked=1>'
    pg.goto(url + "#family=" + base64.b64encode(json.dumps(evil).encode()).decode()); pg.reload(); pg.wait_for_selector(".route"); pg.click("#who"); pg.wait_for_timeout(300)
    assert pg.evaluate("window.hacked") is None
    assert not errors, errors
    b.close()
print("family OK")
