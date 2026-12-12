# TrenOk 🚆

A small, free, personal train-status app for Klang Valley commuters.

TrenOk checks public sources for breakdowns, delays and long waits on the lines you ride, sends you a Telegram message before you leave the house, and gives you a phone dashboard for your family's routes. It runs entirely on GitHub (Actions + Pages), so it costs RM0 and needs no server.

**Live dashboard:** https://therealadamm.github.io/LRT-Kelana-Jaya-Alert/

---

## What it does

| Feature | What you get |
|---|---|
| **Telegram alerts** | A message at each person's own weekday times saying whether their routes are **Normal**, **Slow** or **Down**, plus an instant message the moment a route goes Down and another when it clears. Each message has 👍 / 👎 buttons so you can tell it when it got things wrong. |
| **Sign up in one tap** | Family members don't set anything up: send them their link (`t.me/<bot>?start=<their id>`), they tap **Start**, done. `/stop` turns it off. |
| **Phone dashboard** | A web page you add to your home screen like an app. Shows each person's routes, a status colour per route, and the latest reports with links. Tap the name at the top ("Adam's routes ⌄") to pick who's riding; the app then always opens on that person on that phone. |
| **Where am I?** | The arrow button at the top. Uses your phone's GPS to tell you which station you're at or between, and the next stop. Works on the Kelana Jaya and Sri Petaling lines. Handy when you wake up on a packed train. (No GPS underground: Ampang Park to Masjid Jamek.) |
| **Holiday aware** | No alerts on public holidays (KL and Selangor lists). |
| **Light / dark mode** | Follows your phone, or tap the sun/moon button. |

**Lines covered:** LRT Kelana Jaya, LRT Sri Petaling, MRT Putrajaya, MRT Kajang.

**People on it now:** Adam (Huawei), Firdaus (WEBQLO), Imran (MNRB).

**What the labels mean:**
- **Down**: Rapid KL confirms a stoppage, or 8+ riders report problems on LRTDown.my within an hour.
- **Slow**: delays or long waits (Rapid KL says "delay", or 2+ rider reports, or news of delays).
- **Unconfirmed**: a single rider report. Shown on the dashboard, never alerted on.
- **Normal**: nothing reported.

**How fast:** every 5 minutes in rush hour (6–9:30am, 4:30–8pm), every 30 minutes otherwise, weekdays 6am–10pm.

**Where the status comes from:** [LRTDown.my](https://lrtdown.my), Rapid KL's own notices, and Google News headlines. The alerts also link to live X and Threads searches so you can see what riders are posting.

> It's a helper, not an official service. If Rapid KL says something different, trust Rapid KL.

---

## How it works (the 30-second version)

```
GitHub Actions (on a timer)
        │  runs lrt_check.py
        ▼
 checks LRTDown.my, Rapid KL, Google News
        │
        ├──► sends a Telegram message (at alert times)
        └──► saves docs/data/status.json ──► GitHub Pages shows the dashboard
```

GitHub's own timer can run a few minutes late, so the repo is also poked on time by [cron-job.org](https://cron-job.org) (free).

---

## What's in this repo

| File / folder | What it is | Edit it? |
|---|---|---|
| `lrt_check.py` | The checker. **The SETTINGS block at the top** holds alert times, people, routes and holidays. | ✅ Settings block only |
| `docs/index.html` | The dashboard page (design, Where-am-I button, app name). | ✅ Text only, careful with `<script>` |
| `docs/manifest.webmanifest` | App name and icon when added to the home screen. | ✅ |
| `docs/logo-<id>.png` | Company logo shown next to each person's name (`<id>` = the person's id, e.g. `logo-adam.png`). | ✅ Swap the image |
| `docs/icon-*.png` | App icons. | Optional |
| `docs/data/` | Status and history the checker writes. **Don't edit**, it's overwritten every run. | ❌ |
| `data/` | The checker's memory (last alerts, 👍/👎 feedback). | ❌ |
| `.github/workflows/lrt.yml` | The timer that runs the checker. | Only to change times |

---

## Make your own copy

You need a GitHub account and Telegram. No coding needed, everything can be done in the browser.

### 1. Copy the repo
Tap **Fork** at the top of this page. In your copy, open **Settings → Pages**, set **Source** to *Deploy from a branch*, branch `main`, folder `/docs`, and save. Your dashboard will be at `https://<your-username>.github.io/LRT-Kelana-Jaya-Alert/`.

### 2. Clear out Adam's data
Delete these so you start fresh (they'll be recreated on the first run):
- `data/state.json` and `data/feedback.json`
- `docs/data/status.json` and `docs/data/history.json`

### 3. Put in your own people and routes
Open `lrt_check.py`, tap the pencil, and edit `PEOPLE` near the top:

```python
PEOPLE = [
    {"id": "firdaus", "name": "Firdaus", "company": "WEBQLO", "holidays": "Selangor", "telegram": True, "routes": [
        {"id": "ara", "name": "Ara Damansara", "legs": [("kjl", "Alam Megah", "Ara Damansara")]},
    ]},
]
```

- `id`: short, lowercase, no spaces. Also used for the logo file name.
- `telegram: True` for the one person who gets the Telegram messages. Everyone else only shows on the dashboard.
- `holidays`: `"KL"` or `"Selangor"`, depending on where they work.
- Each leg is `(line, from, to)`. Line is `kjl`, `spl`, `pyl` or `sbk` (MRT Kajang). **Station names must be spelled exactly as in the `LINES` list** in the same file (e.g. `"SS 15"`, not `"SS15"`). A route with a transfer has several legs.

Then add a logo for each person as `docs/logo-<id>.png` (transparent PNG is best), or skip it and no logo is shown.

### 4. Make a Telegram bot
1. In Telegram, message **@BotFather**, send `/newbot`, and follow the steps. Copy the **token** it gives you.
2. Send any message to your new bot.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and find `"chat":{"id": ...}`. That number is your **chat ID**.

### 5. Add the secrets
In your repo: **Settings → Secrets and variables → Actions → New repository secret**. Add:
- `TELEGRAM_BOT_TOKEN`: the token from step 4
- `TELEGRAM_CHAT_ID`: the number from step 4

### 6. Turn it on and test
Go to the **Actions** tab and enable workflows if GitHub asks. Open **LRT Kelana Jaya check → Run workflow**, tick **Send a test message now**, and run it. You should get a Telegram message within a minute, and the dashboard fills in.

### 7. (Optional) On-time alerts with cron-job.org
GitHub's timer can be 5 to 15 minutes late. For on-time alerts, make free jobs on [cron-job.org](https://cron-job.org) that call GitHub's "run workflow" API at your alert times, using a GitHub fine-grained token with **Actions: read and write** on this repo only.

---

## Common tweaks

| I want to… | Change this |
|---|---|
| Change your alert times | `ALERT_SLOTS` in `lrt_check.py`. Inside rush hour that's all; outside it, also add a matching `cron:` line in `.github/workflows/lrt.yml` (UTC = Malaysia time minus 8 hours) |
| Change someone else's alert times | Their `"alerts"` list in `PEOPLE`, e.g. `[(8, 0, 30), (18, 0, 45)]` |
| Sign someone up for alerts | Send them `t.me/<your bot>?start=<their id>` and ask them to tap Start |
| Turn off instant Down alerts | `URGENT_ALERTS_BETWEEN_SLOTS = False` in `lrt_check.py` |
| Make "Down" stricter or looser | `LRTDOWN_DOWN` (rider reports per hour) and `DOWN_WORDS` in `lrt_check.py` |
| Add next year's holidays | `HOLIDAYS` in `lrt_check.py` |
| Rename the app | `id="brand"` and `<title>` in `docs/index.html`, plus `docs/manifest.webmanifest` |
| Change the word above the name ("Commute") | `id="eyebrow"` in `docs/index.html` |
| Change a person's colour | The `[data-person="..."]` lines near the top of `docs/index.html`. `adam` is red, `firdaus` purple, `imran` teal; a new id uses red until you add a line for it. |
| Go back to the old design (Adam/Firdaus tabs) | The old version is saved on the `old-design` branch |

If something breaks after an edit, open the file on GitHub, tap **History**, and go back to the last working version.

---

## Limits worth knowing

- It only knows what people and Rapid KL post publicly. A quiet problem nobody reports won't show up.
- Where-am-I only works with the page open (phones stop GPS for web pages when locked), and not on the MRT Putrajaya line yet.
- The Sri Petaling and Ampang lines share track from Sentul Timur to Chan Sow Lin, so Where-am-I calls that stretch "Sri Petaling line".
