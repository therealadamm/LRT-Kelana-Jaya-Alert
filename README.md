<p align="center"><img src="docs/icon-192.png" width="88" alt="TrenOk app icon"></p>

<h1 align="center">TrenOk</h1>

<p align="center">Tells you if your LRT or MRT is down before you leave the house. Free, and runs entirely on GitHub.</p>

<p align="center">
  <img src="screenshots/dashboard.png" width="150" alt="Dashboard showing one slow route and one normal route">
  <img src="screenshots/arrive.png" width="150" alt="When will I arrive, with the expected time and a train on the line">
  <img src="screenshots/where.png" width="150" alt="Where am I, with the next stops and their times">
  <img src="screenshots/people.png" width="150" alt="Choosing who is riding">
  <img src="screenshots/week.png" width="150" alt="This week at alert times">
</p>

<p align="center"><sub>The people, routes and train problems in these screenshots are made up.</sub></p>

## What it does

- Sends a Telegram message at your own weekday times saying whether your routes are Normal, Slow or Down. You also get one the moment a route goes Down, and another when it clears.
- Shows a phone dashboard with everyone's routes, the latest reports and how the week went. Tap the name at the top to pick who's riding, and it opens on that person from then on.
- **When will I arrive?** checks your location once and gives the expected arrival time for where you're heading, with a likely range. It assumes work before 2pm and home after, and you can switch with a tap.
- **Where am I?** says which station you're at or between, and when you'll reach the next ones. It's for when you wake up on a packed train.
- The little train keeps moving after that one check, so you can turn location off, go underground or close the page. Tap "Check my location again" to correct it.
- When the line is Down ahead of you, it says trains are stopped and suggests another of your routes, instead of guessing a time.
- **Add route**, just above your route cards, saves your own trip on your phone: tap two stations on the map, or search for them, and it lists the ways to get there with a rough time for each. Pick the one you take. Tap **Remove route** to take it off again.
- The scene behind the train follows Malaysian time (sunrise, day, sunset, night) and the weather where you're heading (cloudy, drizzle, rain, storm).
- Tap **Remove** next to someone in the "Who's riding?" list to hide them on your phone only. You can bring them back from the same list.
- Stays quiet on public holidays in KL and Selangor.

It covers LRT Kelana Jaya, LRT Sri Petaling, MRT Putrajaya and MRT Kajang.

| Status | Meaning |
|---|---|
| Down | Rapid KL confirms a stoppage, or 8 or more riders report problems on LRTDown.my within an hour |
| Slow | Delays or long waits: Rapid KL says "delay", 2 or more rider reports, or news of delays |
| Unconfirmed | One rider report. Shown on the dashboard, never alerted on |
| Normal | Nothing reported |

It checks every 5 minutes in rush hour (6 to 9:30am, 4:30 to 8pm) and every 30 minutes otherwise, weekdays 6am to 10pm. This is a helper and not an official service. If Rapid KL says something different, trust Rapid KL.

## How it works

```
GitHub Actions (on a timer)
        |  runs lrt_check.py
        v
 checks LRTDown.my, Rapid KL, Google News
        |
        |--> sends a Telegram message (at alert times)
        '--> saves docs/data/status.json --> GitHub Pages shows the dashboard
```

## Make your own copy

You need a GitHub account and Telegram. Everything can be done in the browser, with no coding.

### 1. Copy the repo

Tap **Fork** at the top of this page. In your copy, open **Settings > Pages**, set **Source** to *Deploy from a branch*, choose branch `main` and folder `/docs`, and save. Your dashboard will be at `https://<your-username>.github.io/LRT-Kelana-Jaya-Alert/`.

### 2. Clear out my data

Delete these three files. The first run makes them again.

- `data/state.json`
- `docs/data/status.json` and `docs/data/history.json`

Delete the `docs/logo-*.png` files too.

### 3. Put in your own people and routes

Open `lrt_check.py`, tap the pencil, and replace the `PEOPLE` list near the top:

```python
PEOPLE = [
    {"id": "sara", "key": "k1", "name": "Sara", "color": "teal", "company": "My office", "holidays": "KL", "telegram": True, "routes": [
        {"id": "klcc", "name": "KLCC", "legs": [("kjl", "Taman Jaya", "KLCC")]},
    ]},
]
```

- `id` is short, lowercase and has no spaces. `key` is any short code, different for each person. The public data files use it in place of the name.
- `color` is `red`, `indigo` or `teal`.
- `telegram: True` is for you, the owner. Give everyone else `False`. To let them get alerts too, add `"join": "<a long random code>"` to their entry, and send them `t.me/<your bot>?start=<that code>`. They tap Start and they're in. `/stop` turns it off.
- `holidays` is `"KL"` or `"Selangor"`, depending on where they work.
- Each leg is `(line, from, to)`. The line is `kjl`, `spl`, `pyl` or `sbk` (MRT Kajang). Spell stations exactly as in the `LINES` list in the same file, so `"SS 15"` and not `"SS15"`. A route with a transfer has several legs.

To show a logo next to someone's name, add `docs/logo-<name>.png` and put `"logo": "<name>"` in their entry.

### Keep names and routes private

This repo and the dashboard are public, so anything in that list can be read by anyone. To keep it to yourselves, leave the example in the file and do this instead:

1. Write your list as JSON in a file called `family.json` outside the repo, with `[...]` in place of `(...)` and `true` in place of `True`.
2. Run `base64 -w0 family.json` and save the result as a repo secret called `FAMILY`, the same way as the secrets in step 5.
3. Open `https://<your-username>.github.io/LRT-Kelana-Jaya-Alert/#family=<the same text>` once on each phone. The routes are then saved on that phone. The part after `#` is never sent to GitHub.

Treat that link like a password. When a route changes, update the secret and open the new link on each phone.

### 4. Make a Telegram bot

1. In Telegram, message **@BotFather**, send `/newbot` and follow the steps. Copy the token it gives you.
2. Send any message to your new bot.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and find `"chat":{"id": ...}`. That number is your chat ID.

### 5. Add the secrets

In your repo, go to **Settings > Secrets and variables > Actions > New repository secret** and add:

| Name | Value |
|---|---|
| `TELEGRAM_BOT_TOKEN` | The token from step 4 |
| `TELEGRAM_CHAT_ID` | The number from step 4 |

Never put the token in a file in the repo.

### 6. Turn it on and test

Open the **Actions** tab and enable workflows. Open **LRT Kelana Jaya check**, enable it if GitHub says it's off, then tap **Run workflow**, tick **Send a test message now** and run it. You should get a Telegram message within a minute or so, and the dashboard fills in.

### 7. On-time alerts (optional)

GitHub's timer can be 5 to 15 minutes late. For on-time alerts, make free jobs on [cron-job.org](https://cron-job.org) that call GitHub's "run workflow" API at your alert times. Use a GitHub fine-grained token with **Actions: read and write** on this repo only.

## Common changes

| To change | Edit |
|---|---|
| Your alert times | `ALERT_SLOTS` in `lrt_check.py`. Outside rush hour, also add a matching `cron:` line in `.github/workflows/lrt.yml` (UTC is Malaysia time minus 8 hours) |
| Someone else's alert times | Their `"alerts"` list in `PEOPLE`, e.g. `[(8, 0, 30), (18, 0, 45)]` |
| Instant Down alerts | `URGENT_ALERTS_BETWEEN_SLOTS` in `lrt_check.py` |
| How strict "Down" is | `LRTDOWN_DOWN` and `DOWN_WORDS` in `lrt_check.py` |
| Next year's holidays | `HOLIDAYS` in `lrt_check.py` |
| The app name | `id="brand"` and `<title>` in `docs/index.html`, plus `docs/manifest.webmanifest` |
| Minutes between stations | `MINUTES` in `docs/trip.js`. Stations missing from the list are filled in by distance |
| A person's colour | `color` in their entry. The colours are the `[data-tint="..."]` lines near the top of `docs/index.html` |
| When the sky changes | `time` in `docs/sky.js`. Add `?sky=night,rain` to the dashboard link to preview a look |

Older designs are kept on the `design-before-station-map`, `design-before-scenery` and `design-before-arrival-time` branches.

If something breaks after an edit, open the file on GitHub, tap **History**, and go back to the last working version.

## Files

| File or folder | What it is |
|---|---|
| `lrt_check.py` | The checker. Its settings block at the top is the part to edit |
| `docs/index.html` | The dashboard's layout and styles |
| `docs/app.js` | What the dashboard does. `docs/boot.js` only sets the theme early |
| `tests/family.py` | Checks the private list, and that phones and the checker agree |
| `docs/trip.js` | Station locations, minutes between stations, and the arrival time sums |
| `docs/routes.js` | Works out the lines and status for routes people add themselves |
| `docs/map.js` | The station map, drawn for this app. `PATHS` holds the corners of each line |
| `docs/sky.js` | Time of day and weather, from [Open-Meteo](https://open-meteo.com) (free, no key) |
| `docs/data/`, `data/` | Written by the checker on every run, so don't edit them |
| `.github/workflows/lrt.yml` | The timer |

## Limits

- The minutes shown when choosing a way allow 7 minutes for each change of train. They don't include waiting for the first train.
- Routes people add live in that phone's browser. Clearing its data removes them, and Telegram alerts don't cover them.
- Ampang Park's LRT and MRT stations are listed separately. Reports only say "Ampang Park", so they count for both.
- On MRT stretches without timings, added routes assume 2.5 minutes a stop and "Where am I?" can't find you. The weather shown there is for Kuala Lumpur.
- It only knows what riders, the news and Rapid KL post publicly. A quiet problem nobody reports won't show up.
- Arrival times are estimates. They use Rapid KL's last-train timetable (on [myrapid.com.my](https://myrapid.com.my/bus-train/rapid-kl/lrt/)) plus an average wait when you're boarding or changing trains. Live LRT and MRT positions aren't published, so the moving train isn't tracking a real one.
- GPS can't reach the underground stretch from Ampang Park to Masjid Jamek, so check your location before you go under.
- On the MRT lines it only knows Pasar Seni to Semantan and Sungai Besi to Ampang Park. To add more, put the stations in `GEO` and `MINUTES` in `docs/trip.js`.
- The Sri Petaling and Ampang lines share track from Sentul Timur to Chan Sow Lin, so "Where am I?" may call that stretch the Sri Petaling line.
