const LEVEL = {
  "-1": { c: "--none", word: "No data", title: "Couldn't check", advice: "Sources didn't respond. Use the links below to check yourself" },
  "0":  { c: "--ok",   word: "Normal", title: "Running normally", advice: "No problems on your routes right now" },
  "1":  { c: "--warn", word: "Slow", title: "Running slow", advice: "Delays or long waits reported. Allow extra time" },
  "2":  { c: "--bad",  word: "Down", title: "Service down", advice: "Trains aren't running normally. Pick another route or leave earlier" },
};
const style = l => `--c:var(${LEVEL[l].c});--c-soft:var(${LEVEL[l].c}-soft)`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const TZ = { timeZone: "Asia/Kuala_Lumpur" };
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };

function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} hr ago` : new Date(iso).toLocaleDateString("en-MY", { ...TZ, day: "numeric", month: "short" });
}
const clock = iso => new Date(iso).toLocaleString("en-MY", { ...TZ, weekday: "short", hour: "numeric", minute: "2-digit" });
const slotLabel = s => { const [h, m] = s.split(":").map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, "0")}${h < 12 ? "a" : "p"}`; };
const mytDate = iso => new Date(iso).toLocaleDateString("en-CA", TZ);
const CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';

/* ---------- theme switch: follows the phone until tapped, then each tap flips light/dark ---------- */
const THEME_ICON = {
  light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>',
};
let theme = store.get("theme") || "auto";
const isDark = () => theme === "dark" || (theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
function applyTheme() {
  const root = document.documentElement, dark = isDark();
  if (theme === "auto") delete root.dataset.theme; else root.dataset.theme = theme;
  const btn = document.getElementById("theme");
  btn.innerHTML = THEME_ICON[dark ? "light" : "dark"]; // icon shows where a tap takes you
  btn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.content = dark ? "#000000" : "#f5f5f7");
}
document.getElementById("theme").addEventListener("click", () => {
  theme = isDark() ? "light" : "dark"; store.set("theme", theme); applyTheme();
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
applyTheme();

/* ---------- route strip ---------- */
function strip(route, lines, lvl) {
  // Walk the legs; an interchange station is shared, so it's drawn once
  const pts = [];
  route.legs.forEach((leg, li) => leg.stations.forEach((s, si) => {
    if (li > 0 && si === 0) { pts[pts.length - 1].change = true; return; }
    pts.push({ s, line: leg.line, code: leg.codes[si], leg: li });
  }));
  const n = pts.length, W = 1000, pad = 8, x = i => pad + (i * (W - 2 * pad)) / Math.max(n - 1, 1);
  const hit = new Set(route.hits.map(h => h.line + "|" + h.station));
  let svg = `<svg viewBox="0 0 ${W} 36" preserveAspectRatio="none" aria-hidden="true">`;
  route.legs.forEach((leg, li) => {
    const idx = pts.map((p, i) => p.leg === li ? i : -1).filter(i => i >= 0);
    const a = li > 0 ? idx[0] - 1 : idx[0], b = idx[idx.length - 1];
    svg += `<line x1="${x(a)}" y1="18" x2="${x(b)}" y2="18" stroke="${lines[leg.line].color}" stroke-width="8" stroke-linecap="round"/>`;
  });
  const hits = pts.map((p, i) => hit.has(p.line + "|" + p.s) ? i : -1).filter(i => i >= 0);
  if (hits.length) {
    const lo = Math.min(...hits), hi = Math.max(...hits);
    svg += `<line x1="${x(lo)}" y1="18" x2="${x(hi)}" y2="18" stroke="var(--surface)" stroke-width="10"/>`;
    svg += `<line x1="${x(lo)}" y1="18" x2="${x(hi)}" y2="18" stroke="var(${LEVEL[lvl].c})" stroke-width="4" stroke-dasharray="12 10"/>`;
  }
  svg += "</svg>";
  const dots = pts.map((p, i) => {
    const on = hit.has(p.line + "|" + p.s), end = i === 0 || i === n - 1, big = on || end || p.change;
    const ring = on ? `var(${LEVEL[lvl].c})` : p.change ? "var(--text-2)" : lines[p.line].color;
    return `<i title="${esc(p.s)}" style="left:${(x(i) / W) * 100}%;width:${big ? 12 : 3}px;height:${big ? 12 : 3}px;box-shadow:0 0 0 ${big ? 2.5 : 0}px ${ring}"></i>`;
  }).join("");
  const a = pts[0], b = pts[n - 1];
  return `<div class="strip">${svg}${dots}<input type="range" min="0" max="${n - 1}" step="1" value="0" aria-label="Look along ${esc(route.name)}"></div>
    <div class="route-ends"><span>${esc(a.s)}<em>${a.code}</em></span><span>${esc(b.s)}<em>${b.code}</em></span></div>`;
}

function routeCard(r, lines) {
  const lvl = String(r.level);
  const legs = r.legs.length > 1
    ? `<div class="legs">${r.legs.map(l => `<span style="--lc:${lines[l.line].color}">${esc(lines[l.line].short)}: ${esc(l.from)} to ${esc(l.to)}</span>`).join("")}</div>` : "";
  return `<section class="card route" data-route="${esc(r.id)}" style="${style(lvl)}">
    <div class="route-top"><b>${esc(r.name)}</b><span class="state">${LEVEL[lvl].word}</span></div>
    <div class="route-sub">${esc(r.summary)}</div>
    ${strip(r, lines, lvl)}
    ${legs}
    ${r.mine ? `<button class="quiet-btn" data-drop="${esc(r.id)}">Remove route</button>` : ""}
    ${r.note ? `<p class="route-note${r.hits.length ? "" : " quiet"}">${esc(r.note)}</p>` : ""}
  </section>`;
}

/* ---------- week grid ---------- */
function personLevel(h, p, first) {
  const mine = h.people?.[p.key] || h.people?.[p.id]; // entries from before keys used the id
  if (mine) { const v = Object.values(mine); return v.length ? Math.max(...v) : null; }
  return first ? h.level : null; // older entries only knew the Kelana Jaya result for the first person
}
function weekGrid(history, slots, p, first) {
  const days = [], d = new Date();
  while (days.length < 5) {
    const wd = new Date(d.toLocaleString("en-US", TZ)).getDay();
    if (wd !== 0 && wd !== 6) days.push(new Date(d));
    d.setDate(d.getDate() - 1);
  }
  const byDay = {};
  for (const h of history) (byDay[mytDate(h.t)] ||= []).push(h);
  const today = mytDate(new Date().toISOString());
  const rows = days.reverse().map(day => {
    const key = mytDate(day.toISOString());
    const cells = slots.map(s => {
      // Owner: the run that sent the alert. Others: any check from 3 min before to 30 min after their time
      const [hh, mm] = s.split(":").map(Number), at = hh * 60 + mm;
      const mins = e => { const [a, b] = new Date(e.t).toLocaleTimeString("en-GB", { ...TZ, hour12: false }).split(":").map(Number); return a * 60 + b; };
      const lv = (byDay[key] || []).filter(e => first ? e.slot === s : mins(e) >= at - 3 && mins(e) < at + 30).map(e => personLevel(e, p, first)).filter(v => v !== null && v >= 0);
      return lv.length ? `<div class="cell l${Math.max(...lv)}"></div>` : '<div class="cell"></div>';
    }).join("");
    const label = day.toLocaleDateString("en-MY", { ...TZ, weekday: "short", day: "numeric" });
    return `<div class="wk"><span class="d"${key === today ? ' style="color:var(--text);font-weight:500"' : ""}>${label}</span>${cells}</div>`;
  }).join("");
  return `<div class="week"><div class="wk head"><span></span>${slots.map(s => `<span>${slotLabel(s)}</span>`).join("")}</div>${rows}
    <div class="legend"><span><i style="background:var(--ok-soft)"></i>Normal</span><span><i style="background:var(--warn)"></i>Slow</span><span><i style="background:var(--bad)"></i>Down</span><span><i style="background:var(--surface-2)"></i>No check</span></div></div>`;
}

const itemRow = (i, lines, info) => `
  <a class="row" href="${esc(i.url)}" target="_blank" rel="noopener" style="${style(info ? -1 : i.level)}">
    <span class="ind"></span>
    <div class="body"><div class="t">${esc(i.title)}</div>
      <div class="s"><span>${esc(lines[i.line]?.short || "")} · ${esc(i.source)}${info ? "" : " · " + ago(i.time)}</span>${(i.stations || []).slice(0, 6).map(s => `<span class="stn">${esc(s)}</span>`).join("")}</div>
    </div>${CHEV}
  </a>`;

/* ---------- the little train ---------- */
const car = (x, nose) => `<g transform="translate(${x} 0)"><path d="${nose ? "M0 3Q0 0 3 0H62Q74 0 80 12Q82 18 80 21H0Z" : "M0 3Q0 0 3 0H77Q80 0 80 3V21H0Z"}" fill="#fff"/>
  <path d="M5 5H${nose ? 58 : 75}V12H5Z" fill="#23262d"/>${nose ? '<path d="M62 4Q71 5 75 13H62Z" fill="#23262d"/><rect x="75" y="15" width="4" height="2.5" rx="1" fill="#ffd66b"/>' : ""}
  <path d="M0 15.5H${nose ? 72 : 80}V18.5H0Z" fill="var(--acc)"/><path d="M22 4V20M44 4V20" stroke="#aeb2ba" stroke-width="1"/><path d="M10 21H24V25H10ZM54 21H68V25H54Z" fill="#23262d"/></g>`;
const TRAIN = cls => `<svg class="${cls}" viewBox="0 0 248 26" aria-hidden="true">${car(0)}${car(83)}${car(166, true)}</svg>`;
const MINI = `<svg class="tr" viewBox="0 0 56 18" aria-hidden="true"><path d="M2 4Q2 1 5 1H43Q50 1 54 10Q55 15 52 15H5Q2 15 2 12Z" fill="#fff" stroke="var(--bg)" stroke-width="1.5"/><path d="M6 4.5H16V9H6ZM18.500 4.500H28.500V9H18.500ZM31 4.500H41V9H31ZM43.500 4.500Q47 5 49 9H43.500Z" fill="#23262d"/><path d="M3 11.500H52" stroke="var(--acc)" stroke-width="1.800"/></svg>`;
const towers = (w, seed, lo, hi) => { let x = 0, d = `M0 92`, r = seed; while (x < w) { r = (r * 73 + 41) % 997; const bw = 14 + r % 26, h = lo + (r * 7) % (hi - lo); d += `V${92 - h}h${bw}`; x += bw; if (r % 3 === 0) { d += `V${92 - lo * .6}h${6 + r % 9}`; x += 6 + r % 9; } } return d + "V92Z"; };
const TWIN = x => `M${x} 92V34l5-9 2-12 2 12 5 9V92ZM${x + 14} 58h12v3h-12ZM${x + 26} 92V34l5-9 2-12 2 12 5 9V92Z`;
const loop = (cls, w, inner) => `<svg class="${cls}" data-w="${w}" width="${w * 2}" viewBox="0 0 ${w * 2} 92" fill="#fff"><g>${inner}</g><g transform="translate(${w} 0)">${inner}</g></svg>`;
const deckArt = (() => { let s = '<path d="M0 71H600V77H0Z" fill="#fff" opacity=".5"/>'; for (let x = 20; x < 600; x += 120) s += `<path d="M${x} 77h26l-7 7v8h-12v-8Z" fill="#fff" opacity=".28"/>`; return s; })();
const RIDE = `<div class="ride" aria-hidden="true">${loop("far", 700, `<path d="${towers(690, 11, 18, 44)}"/><path d="${TWIN(300)}"/>`)}${loop("near", 600, `<path d="${towers(590, 57, 10, 28)}"/>`)}${loop("deck", 600, deckArt)}${TRAIN("cars")}</div>`;
// Normal glides, Slow crawls, Down stands still
let rideAnims = [];
function startRide(level) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, rate = calm || level === 2 || level < 0 ? 0 : level === 1 ? 0.22 : 1;
  rideAnims = [...document.querySelectorAll(".ride [data-w]")].map(el => {
    const w = +el.dataset.w, ms = { far: 60000, near: 24000, deck: 7000 }[el.classList[0]];
    const a = el.animate([{ transform: "translate3d(0,0,0)" }, { transform: `translate3d(${-w}px,0,0)` }], { duration: ms, iterations: Infinity });
    a.playbackRate = rate; if (!rate) a.pause();
    return a;
  });
}

/* ---------- page ---------- */
// ?p=<id> (from the Telegram "Open dashboard" button) opens that person and remembers it
let raw = null, data = null, hist = [], pid = new URLSearchParams(location.search).get("p") || store.get("person");
const saved = (k, d) => { try { return JSON.parse(store.get(k)) || d; } catch (e) { return d; } };
const hidden = () => saved("hidden", []);
const canAdd = () => Object.values(raw.lines).every(l => l.stations); // false until the checker has published station lists
const myRoutes = id => saved("routes-" + id, []);
if (new URLSearchParams(location.search).get("p")) { store.set("person", pid); store.set("hidden", JSON.stringify(hidden().filter(x => x !== pid))); history.replaceState(null, "", location.pathname + location.hash); }

/* ---------- who rides where ----------
   Kept on each phone, so names and routes don't have to be on this public site. They arrive either from status.json
   (a copy with its PEOPLE list in the code) or once from the family link, which ends in #family=... and never leaves the phone. */
function readFamilyLink() {
  const m = location.hash.match(/^#family=(.+)/); if (!m) return;
  try {
    const bytes = Uint8Array.from(atob(decodeURIComponent(m[1]).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    const list = JSON.parse(new TextDecoder().decode(bytes));
    if (list.length && list.every(p => p.id && p.name && p.routes[0].legs[0].length === 3)) store.set("family", JSON.stringify(list));
  } catch (e) {} // a cut-off link changes nothing
  history.replaceState(null, "", location.pathname);
}
const keepFamily = people => store.set("family", JSON.stringify(people.map(({ id, name, company, key, color, logo, holidays, alert_slots, routes }) =>
  ({ id, name, company, key, color, logo, holidays, alert_slots, routes: routes.map(r => ({ id: r.id, name: r.name, legs: r.legs.map(l => [l.line, l.from, l.to]) })) }))));
// The same details lrt_check.py would work out for each person
function ridersFrom(family, st) {
  return family.map(p => {
    const slots = p.alert_slots || (p.alerts || []).map(([h, m]) => [h, m].map(n => String(n).padStart(2, "0")).join(":")), off = st.holidays?.[p.holidays] || [];
    const routes = p.routes.map(r => Routes.assess(st.lines, { ...r, from: r.legs[0][1], to: r.legs.at(-1)[2], path: r.legs })).filter(Boolean).map(r => ({ ...r, mine: false }));
    let next = null;
    for (let d = 0; d < 10 && !next; d++) {
      const day = mytDate(Date.now() + d * 864e5), wd = new Date(day).getUTCDay();
      if (wd && wd < 6 && !off.includes(day)) next = (slots.length ? slots : st.alert_slots).map(s => `${day}T${s}:00+08:00`).find(t => new Date(t) > Date.now()) || null;
    }
    return { ...p, alert_slots: slots.length ? slots : st.alert_slots, routes, holiday_today: off.includes(mytDate(Date.now())), next_alert: next };
  }).filter(p => p.routes.length);
}

function shape() {
  const shown = raw.people.filter(p => !hidden().includes(p.id));
  data = { ...raw, people: (shown.length ? shown : raw.people).map(p => {
    const extra = myRoutes(p.id).map(r => canAdd() && Routes.assess(raw.lines, r)).filter(Boolean);
    const routes = [...p.routes, ...extra];
    return { ...p, routes, level: Math.max(...routes.map(r => r.level)) };
  }) };
}

function render() {
  const st = data, people = st.people;
  if (!people.find(p => p.id === pid)) pid = people[0].id;
  const p = people.find(x => x.id === pid), isFirst = p.id === raw.people[0].id;
  const lines = st.lines;
  const mine = [...new Set(p.routes.flatMap(r => r.legs.map(l => l.line)))];

  document.documentElement.dataset.tint = p.color || "red"; store.set("tint", p.color || "red");

  const logo = x => x.logo ? `<img class="logo" src="logo-${esc(x.logo)}.png" alt="${esc(x.company)}">` : "";
  document.getElementById("people").innerHTML = people.map(x =>
    `<div class="person" data-tint="${esc(x.color || "red")}"><button class="row pick" role="radio" aria-checked="${x.id === pid}" data-id="${esc(x.id)}">
      <span class="dot">${esc(x.name[0])}</span>
      <div class="body"><div class="t">${esc(x.name)}</div><div class="s">${[x.company, `${x.routes.length} route${x.routes.length > 1 ? "s" : ""}`].filter(Boolean).map(esc).join(" · ")}</div></div>
      <svg class="tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></button>
      ${x.id === pid ? "" : `<button class="quiet-btn" data-hide="${esc(x.id)}" aria-label="Remove ${esc(x.name)} from this phone">Remove</button>`}</div>`).join("");
  document.getElementById("restore").hidden = !hidden().length;
  const t = `${p.name}'s routes`;
  // Company logo next to the name (hidden if the file is missing); tapping the title opens the switcher
  document.getElementById("title").innerHTML = `<button class="who" id="who" aria-haspopup="dialog" aria-label="${esc(t)}, switch person">${logo(p)}${esc(t)}<svg class="down" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button>`;
  document.getElementById("bartitle").textContent = t;

  const lvl = String(p.level);
  const best = p.routes.slice().sort((a, b) => (a.level < 0 ? 9 : a.level) - (b.level < 0 ? 9 : b.level))[0];
  const nWorst = p.routes.filter(r => r.level === p.level).length;
  const title = p.level <= 0 ? LEVEL[lvl].title : `${LEVEL[lvl].title}${p.routes.length > 1 ? ` on ${nWorst} of ${p.routes.length} routes` : ""}`;
  const advice = p.level > 0 && best.level < p.level ? `Best option today: ${best.name}` : LEVEL[lvl].advice;
  const stale = Date.now() - new Date(st.checked_at) > 90 * 60000;
  const items = mine.flatMap(l => lines[l].items).sort((a, b) => b.time.localeCompare(a.time));
  const problems = items.filter(i => i.level >= 1), info = items.filter(i => i.level < 1);

  document.getElementById("app").innerHTML = `<div>
    <section class="card summary" style="${style(lvl)}">
      ${Sky.HTML}
      <span class="chip-status"><i></i>${LEVEL[lvl].word}</span>
      <h2>${title}</h2>
      <p class="advice">${esc(advice)}</p>
      <p class="weather" id="weather"></p>
      <div class="meta">
        <span class="${stale ? "stale" : ""}">Checked <b id="checked">${ago(st.checked_at)}</b>${stale ? " · may be out of date" : ""}</span>
        ${p.holiday_today ? `<span>Public holiday in ${esc(p.holidays)}</span>` : ((p.next_alert ?? (isFirst && st.next_alert)) ? `<span>Next alert <b>${clock(p.next_alert ?? st.next_alert)}</b></span>` : "")}
      </div>
      ${RIDE}
    </section>

    <div class="routes-head"><h3>Routes</h3>${canAdd() ? '<button class="add" data-add><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add route</button>' : ""}</div>
    <div class="routes">${p.routes.map(r => routeCard(r, lines)).join("")}</div>

    <div>
      <h3>Lines</h3>
      <div class="list">${mine.map(l => {
        const L = lines[l], sl = String(L.level);
        const lead = L.sources.find(s => s.ok && s.level >= 1) || L.sources.find(s => s.ok) || L.sources[0];
        return `<details><summary class="row" style="${style(sl)}"><span class="lbar" style="--lc:${L.color}"></span>
          <div class="body"><div class="t">${esc(L.name)}</div><div class="s">${esc(lead.summary)}</div></div>
          <span class="state">${LEVEL[sl].word}</span>${CHEV}</summary>
          <div class="sources">${L.sources.map(s => `<div><b>${esc(s.name)}${s.ok ? "" : " · offline"}</b>${esc(s.summary)}</div>`).join("")}</div></details>`;
      }).join("")}</div>

      <h3>Reports${problems.length ? `<small>${problems.length}</small>` : ""}</h3>
      <div class="list">${problems.length ? problems.map(i => itemRow(i, lines)).join("") : '<div class="empty">Nothing reported right now</div>'}</div>
      ${info.length ? `<h3>For info<small>not counted</small></h3><div class="list info">${info.map(i => itemRow(i, lines, true)).join("")}</div>` : ""}

      <h3>Live posts</h3>
      <div class="list links">${mine.map(l => `<div class="row"><span class="lbar" style="--lc:${lines[l].color}"></span>
        <div class="body"><div class="t">${esc(lines[l].short)}</div></div>
        <div class="pills"><a class="pill" href="${lines[l].links.x}" target="_blank" rel="noopener">X</a><a class="pill" href="${lines[l].links.threads}" target="_blank" rel="noopener">Threads</a><a class="pill" href="${lines[l].links.lrtdown}" target="_blank" rel="noopener">Riders</a></div></div>`).join("")}
        <a class="row" href="${st.myrapid_x}" target="_blank" rel="noopener"><div class="body"><div class="t">Rapid KL on X</div><div class="s">Official announcements</div></div>${CHEV}</a>
      </div>

      <h3>This week<small>at alert times</small></h3>
      ${weekGrid(hist, p.alert_slots || st.alert_slots, p, isFirst)}

    </div>
  </div>`;
  startRide(p.level); paintTrains(); paintSky();
}

// Weather is for where you're heading: the trip's end, else work before 2pm and home after
function paintSky() {
  const card = document.querySelector(".summary"); if (!card) return;
  const p = data.people.find(x => x.id === pid), r = p.routes.find(r => r.id === store.get("dest-" + pid)) || p.routes[0];
  const leg = Trip.hour(Date.now()) < 14 ? r.legs.at(-1) : r.legs[0];
  const name = trip ? trip.end.name : leg.stations[Trip.hour(Date.now()) < 14 ? leg.stations.length - 1 : 0];
  const spot = Object.values(GEO).flatMap(g => g.st).find(s => s[0] === name);
  Sky.paint(card, spot ? name : "Kuala Lumpur", spot ? spot[1] : 3.139, spot ? spot[2] : 101.6869);
}

const sheet = document.getElementById("sheet");
const openSheet = on => { sheet.classList.toggle("open", on); if (on) sheet.querySelector('[aria-checked="true"]')?.focus(); };
document.getElementById("title").addEventListener("click", e => { if (e.target.closest("#who")) openSheet(true); });
sheet.addEventListener("click", e => {
  if (e.target.closest("[data-close]")) return openSheet(false);
  const gone = e.target.closest("[data-hide]");
  if (gone) { store.set("hidden", JSON.stringify([...hidden(), gone.dataset.hide])); shape(); return render(); }
  if (e.target.closest("#restore")) { store.set("hidden", "[]"); shape(); return render(); }
  const b = e.target.closest("button[data-id]");
  if (!b) return;
  if (b.dataset.id !== pid) { pid = b.dataset.id; store.set("person", pid); clearTrip(); resume(); render(); scrollTo({ top: 0 }); }
  openSheet(false);
});
const adder = document.getElementById("adder"), form = document.getElementById("form");
const openAdder = on => adder.classList.toggle("open", on);
let ends = {}, end = "to", map = null, ways = [], way = 0, lines = {};
// Best first: the least trouble on the line right now, then the fastest
function findWays() {
  ways = ends.from && ends.to ? Routes.options(lines, ends.from, ends.to).map(o => ({ ...o, level: Routes.assess(raw.lines, { ...ends, path: o.path }).level })).sort((a, b) => Math.max(0, a.level) - Math.max(0, b.level) || a.mins - b.mins) : [];
  way = 0;
}
const changes = legs => legs[0].from !== ends.from ? `Walk to ${legs[0].from} first` : legs.at(-1).to !== ends.to ? `Get off at ${legs.at(-1).to}, then walk` : legs.length < 2 ? "No changes" : "Change at " + legs.slice(1).map((l, i) => legs[i].to === l.from ? l.from : `${legs[i].to} (walk to ${l.from})`).join(", then ");
function drawEnds() {
  form.querySelectorAll("[data-end]").forEach(b => {
    b.setAttribute("aria-checked", b.dataset.end === end);
    const t = b.querySelector("b"), v = ends[b.dataset.end]; t.textContent = v || "Choose station"; t.className = v ? "" : "none";
  });
  const legs = ways[way]?.legs || null, fastest = Math.min(...ways.map(w => w.mins)), box = document.getElementById("ways");
  map.mark(ends.from, ends.to, legs);
  document.getElementById("sum").textContent = ends.from && ends.to && !legs ? "These two are joined by a walkway, no train needed" : !legs ? `Where are you ${end === "from" ? "starting" : "going"}?` : ways.length > 1 ? `${ways.length} ways to go, rough times. Which one do you take?` : "";
  document.getElementById("sum").hidden = ways.length === 1;
  box.hidden = !legs; document.getElementById("onlyhere").hidden = !!legs;
  box.innerHTML = ways.map((w, i) => `<button type="button" role="radio" aria-checked="${i === way}" data-way="${i}" style="${style(Math.max(0, w.level))}"><b>${w.mins} min<em>${w.level > 0 ? LEVEL[w.level].word : ways.length > 1 && w.mins === fastest ? "Fastest" : ""}</em></b><span>${esc(changes(w.legs))}</span><small>${w.stops} stop${w.stops > 1 ? "s" : ""}</small></button>`).join("");
  document.getElementById("rname").hidden = !legs; form.querySelector(".save").disabled = !legs;
  return legs;
}
function pickStation(name) {
  const other = end === "from" ? "to" : "from";
  ends[end] = name; if (ends[other] === name) ends[other] = "";
  if (!ends[other]) end = other;
  document.getElementById("find").value = ""; document.getElementById("found").hidden = true;
  findWays(); const legs = drawEnds(); map.show(legs ? legs.flatMap(l => l.stations) : [name]);
}
form.addEventListener("click", e => {
  const b = e.target.closest("[data-end]"), z = e.target.closest("[data-z]"), w = e.target.closest("[data-way]"), s = e.target.closest("[data-pick]");
  if (b) { end = b.dataset.end; drawEnds(); if (ends[end]) map.show([ends[end]]); }
  if (z) map.zoom(+z.dataset.z);
  if (w) { way = +w.dataset.way; const box = document.getElementById("ways"), x = box.scrollLeft; map.show(drawEnds().flatMap(l => l.stations)); box.scrollLeft = x; box.children[way].focus({ preventScroll: true }); box.children[way].scrollIntoView({ block: "nearest", inline: "nearest" }); }
  if (s) { document.activeElement.blur(); pickStation(s.dataset.pick); }
});
document.getElementById("find").addEventListener("input", e => {
  const plain = s => s.toLowerCase().replace(/[^a-z0-9]/g, ""), q = plain(e.target.value), box = document.getElementById("found"), on = {};
  box.hidden = !q; if (!q) return;
  for (const l of Object.values(lines)) for (const s of l.stations) if (plain(s).includes(q)) (on[s] ||= []).push(l);
  const hits = Object.keys(on).sort((a, b) => plain(b).startsWith(q) - plain(a).startsWith(q) || a.localeCompare(b));
  box.innerHTML = hits.map(s => `<button type="button" class="row" data-pick="${esc(s)}"><i style="--lc:${on[s][0].color}"></i><div class="body"><div class="t">${esc(s)}</div><div class="s">${esc(on[s].map(l => l.short).join(", "))}</div></div></button>`).join("") || '<div class="empty">No station with that name</div>';
});
// Enter in the search box picks the top match instead of saving
document.getElementById("find").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); form.querySelector("[data-pick]")?.click(); } });
document.addEventListener("click", e => {
  if (e.target.closest("[data-add]")) {
    form.reset(); document.getElementById("found").hidden = true;
    lines = Routes.split(raw.lines); const home = person().routes[0].legs[0];
    ends = { from: Routes.named(home.line, home.from), to: "" }; end = "to"; ways = []; // most trips start at home
    openAdder(true); map = StationMap.mount(document.getElementById("map"), lines, pickStation);
    drawEnds(); return map.show([ends.from]);
  }
  const d = e.target.closest("[data-drop]");
  if (d && confirm("Remove this route from this phone?")) {
    store.set("routes-" + pid, JSON.stringify(myRoutes(pid).filter(r => r.id !== d.dataset.drop))); shape(); refreshTrip(); render();
  }
});
adder.addEventListener("click", e => { if (e.target.closest("[data-close]")) openAdder(false); });
form.addEventListener("submit", e => {
  e.preventDefault();
  const { from, to } = ends, id = "my-" + Date.now();
  const route = { id, from, to, path: ways[way]?.path, name: form.rname.value.trim() || to };
  if (!from || !to || !Routes.assess(raw.lines, route)) return;
  store.set("routes-" + pid, JSON.stringify([...myRoutes(pid), route]));
  shape(); if (trip) opts = Trip.options(person(), fix.lat, fix.lon); render(); openAdder(false);
  document.querySelector(`[data-route="${id}"]`)?.scrollIntoView({ block: "center" });
});
addEventListener("keydown", e => { if (e.key === "Escape") { openSheet(false); openAdder(false); closeAnswer(); } });

/* ---------- where am I / when will I arrive ----------
   One tap reads the location once. trip.js then moves the train by the timetable. */
const $ = id => document.getElementById(id), answer = $("answer");
let trip = null, mode = "eta", peek = null, opts = [], fix = null, busy = false, problem = null, stopKey = "";
const person = () => data.people.find(p => p.id === pid);
const levelOn = route => line => { const v = data.lines[line]?.level ?? 0; return v === 2 && !route.hits.length ? 1 : Math.max(0, v); };
const nowPos = () => Trip.posAt(trip, Date.now());
const arrived = () => Math.abs(nowPos() - trip.end.i) < 0.001;
const at = m => Trip.time(trip.t0 + m * 60000);
const big = t => { const [h, ap] = t.split(" "); return `${h}<small>${ap}</small>`; };

function choose(o, pos, now = Date.now()) {
  trip = { ...Trip.plan({ ...o, pos, now, level: levelOn(o.route) }), o, sig: signature(o.route) };
  peek = null;
}
// Changes when the line status on this route changes, so the times get worked out again
const signature = r => JSON.stringify([r.hits, r.legs.map(l => data.lines[l.line]?.level)]);
const save = () => store.set("trip", JSON.stringify({ pid, fix, to: trip.o.id, pos: trip.pos, t0: trip.t0 }));
function clearTrip() { trip = null; fix = null; opts = []; problem = null; store.set("trip", ""); }

function locate() {
  if (busy) return;
  if (!navigator.geolocation) { problem = ["Location not available", "This browser can't read GPS"]; return drawAnswer(); }
  busy = true; problem = null; drawAnswer();
  navigator.geolocation.getCurrentPosition(p => { busy = false; located(p.coords); }, err => {
    busy = false;
    problem = err.code === 1 ? ["Location is blocked", "Allow location for this page in your phone's settings, then try again"]
      : ["No GPS signal", trip ? `Still going by your last check at ${Trip.time(fix.t)}` : "GPS can't reach the underground stretch from Ampang Park to Masjid Jamek. Try again at the next open-air station"];
    drawAnswer();
  }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 });
}
function located(c) {
  const before = trip && fix && Date.now() - fix.t < 10 * 60000 ? { route: trip.route.id, pos: fix.pos, to: trip.o.id } : null;
  fix = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, t: Date.now(), pos: 0 };
  opts = Trip.options(person(), fix.lat, fix.lon);
  if (!opts.length) { trip = null; store.set("trip", ""); render(); drawAnswer(); return; }
  // Which way: the way you've moved since the last check, else to work before 2pm and home after
  const moved = before && opts.find(o => o.route.id === before.route), step = moved ? moved.pos - before.pos : 0;
  const out = Math.abs(step) > 0.15 ? step > 0 : before ? before.to !== "home" : Trip.hour(fix.t) < 14;
  const go = opts.filter(o => o.id !== "home"), home = opts.find(o => o.id === "home"), want = before?.to !== "home" && before?.to || store.get("dest-" + pid);
  const o = (out ? go.find(o => o.id === want) || go[0] : home) || opts[0];
  fix.pos = o.pos; choose(o, o.pos); save(); drawAnswer(); paintTrains(); paintSky();
}
// Reopening the page picks the trip up where it should be by now
function resume() {
  let s; try { s = JSON.parse(store.get("trip")); } catch (e) {}
  if (!s || s.pid !== pid || Date.now() - s.t0 > 3 * 3600e3) return;
  opts = Trip.options(person(), s.fix.lat, s.fix.lon); const o = opts.find(o => o.id === s.to); if (!o) return;
  fix = s.fix; choose(o, s.pos, s.t0); tidy();
}
// Forget a trip 15 minutes after it should have ended
function tidy() { if (trip && !trip.blocked && Date.now() > trip.t0 + (trip.hi + 15) * 60000) { clearTrip(); if (answer.classList.contains("open")) closeAnswer(); paintTrains(); } }

function openAnswer(m) {
  mode = m; const was = answer.classList.contains("open"); answer.classList.add("open");
  if (!trip && !busy) locate(); else drawAnswer();
  if (!was) answer.querySelector(`[role=tab][data-m=${m}]`).focus({ preventScroll: true });
}
function closeAnswer() { answer.classList.remove("open"); }
document.addEventListener("click", e => {
  const b = e.target.closest("[data-m]"); if (b) return data && openAnswer(b.dataset.m);
  if (e.target.closest("[data-again]")) return locate();
  const d = e.target.closest("[data-to]"); if (!d) return;
  const o = opts.find(x => x.id === d.dataset.to), p = nowPos();
  // Stay where the train is now when both trips share this stretch
  const same = Trip.points(o.route)[Math.floor(p)]?.name === trip.pts[Math.floor(p)]?.name;
  if (o.id !== "home") store.set("dest-" + pid, o.id);
  choose(o, same ? p : o.pos); save(); drawAnswer(); paintTrains(); paintSky();
});
answer.addEventListener("click", e => { if (e.target.closest("[data-close]")) closeAnswer(); });

const again = () => `<button class="again" data-again ${busy ? "disabled" : ""}>${busy ? "Finding you" : trip || problem || fix ? "Check my location again" : "Check my location"}</button>`;
const says = (q, p, s) => `<div class="ans"><p class="q">${q}</p><p class="place">${esc(p)}</p><p class="sub">${esc(s)}</p></div>${again()}`;
function drawAnswer() {
  answer.querySelectorAll("[role=tab]").forEach(b => b.setAttribute("aria-selected", b.dataset.m === mode));
  const box = $("ans"); stopKey = "";
  if (!trip) {
    if (busy) box.innerHTML = says("One moment", "Finding you", "Allow location if your phone asks");
    else if (problem) box.innerHTML = says("Couldn't find you", ...problem);
    else if (fix) { // on a line, just not one of this person's trips
      const l = Trip.anyLine(fix.lat, fix.lon), near = l.st[Math.round(l.pos)][0], p = Trip.place(l.st.map(s => ({ name: s[0] })), l.pos, 1);
      box.innerHTML = l.d > Trip.NEAR ? says("You're", "not near your train lines", `Nearest station ${near}, ${(l.d / 1000).toFixed(1)} km away`)
        : says(p.at ? "You're at" : "You're", p.title, `${GEO[l.line].name} line. None of ${person().name}'s routes pass here, so there's no arrival time`);
    } else box.innerHTML = again();
    paintTrains(); return;
  }
  const L = data.lines[trip.pts[Math.min(trip.pts.length - 1, Math.floor(trip.pos) + 1)].line], n = trip.pts.length;
  const chips = `<div class="to" role="radiogroup" aria-label="Going to"><p>Going to</p><div>${opts.map(o => `<button role="radio" aria-checked="${o.id === trip.o.id}" data-to="${esc(o.id)}">${esc(o.label)}</button>`).join("")}</div></div>`;
  const weak = fix.acc > 500 ? "GPS was weak, so this is a rough guess. " : "";
  const fine = `${problem ? `<p class="fine warn" style="--c:var(--warn)">${esc(problem.join(". "))}</p>` : ""}<p class="fine">${weak}Based on one location check at ${Trip.time(fix.t)}. The train moves by Rapid KL's timetable, not live tracking, so you can turn location off</p>`;
  if (mode === "eta") {
    const x = i => trip.dir > 0 ? i / (n - 1) : 1 - i / (n - 1), hit = p => trip.route.hits.some(h => h.station === p.name && h.line === p.line);
    box.innerHTML = `<div class="ans" style="${style(trip.blocked ? 2 : trip.route.level)}"><p class="q" id="eq"></p><p class="big" id="clock"></p><p class="sub" id="left"></p></div>
      <div class="track" id="track" style="--lc:${L.color};${style(trip.route.level)}"><div class="rail">${trip.pts.map((p, i) => `<b class="${hit(p) ? "x" : ""}" style="left:${x(i) * 100}%"></b>`).join("")}</div>${MINI}
        <input type="range" min="0" max="${n - 1}" step="1" aria-label="See the time at each station"><div class="ghost" hidden></div></div>
      <div class="ends"><span>${esc(trip.pts[trip.dir > 0 ? 0 : n - 1].name)}</span><span>Slide to see each station</span><span>${esc(trip.end.name)}</span></div>
      ${chips}${again()}${fine}`;
    box.querySelector("input").addEventListener("input", e => { peek = +e.target.value; paintTrains(); });
  } else {
    box.innerHTML = `<div class="ans"><p class="q" id="wq"></p><p class="place" id="wp"></p><p class="sub" id="ws"></p></div><ul class="stops" id="stops" style="--lc:${L.color}"></ul>${chips}${again()}${fine}`;
  }
  paintTrains();
}
// Write only what changed, so the page stays still between updates
const put = (el, html) => { if (el && el._h !== html) { el._h = html; el.innerHTML = html; } };
function paintTrains() {
  put($("golabel"), !trip ? "When will I arrive?" : trip.blocked ? "Trains stopped ahead" : arrived() ? "Arrived" : `Arriving ${at(trip.mid)}`);
  document.querySelectorAll(".strip .tr, .live").forEach(e => { if (!trip || e.closest("[data-route]").dataset.route !== trip.route.id) e.remove(); });
  if (!trip) return;
  const p = nowPos(), n = trip.pts.length, m = (Date.now() - trip.t0) / 60000, done = arrived();
  const card = [...document.querySelectorAll("[data-route]")].find(c => c.dataset.route === trip.route.id), st = card?.querySelector(".strip");
  if (st) {
    if (!st.querySelector(".tr")) { st.insertAdjacentHTML("beforeend", MINI); card.querySelector(".route-ends").insertAdjacentHTML("afterend", '<p class="live"></p>'); }
    const t = st.querySelector(".tr"); t.style.left = `${0.8 + p / (n - 1) * 98.4}%`; t.style.transform = trip.dir < 0 ? "scaleX(-1)" : "";
    put(card.querySelector(".live"), trip.blocked ? "Trains stopped ahead of you" : done ? `Arrived at ${esc(trip.end.name)}` : `You'll reach ${esc(trip.end.name)} at ${at(trip.mid)}`);
  }
  if (!answer.classList.contains("open")) return;
  const left = Math.max(0, Math.round(trip.mid - m)), tr = $("track");
  if (tr) {
    const x = i => trip.dir > 0 ? i / (n - 1) : 1 - i / (n - 1);
    tr.style.setProperty("--p", x(p) * 100 + "%");
    put($("eq"), `${trip.blocked ? "Can't give a time for" : done ? "You should be at" : "You'll arrive at"} ${esc(trip.end.name)}`);
    put($("clock"), trip.blocked ? '<span class="stopped">Trains stopped</span>' : big(at(trip.mid)));
    const alt = trip.blocked && trip.dir > 0 && person().routes.find(r => r.level < 2 && r.id !== trip.route.id);
    put($("left"), trip.blocked ? `<span class="warn">Stopped at ${esc(trip.blocked)}.</span> ${alt ? `Try ${esc(alt.name)}` : "Look for another way, or wait for the line to clear"}`
      : done ? "End of your trip" : `In ${left} min, most likely ${at(trip.lo).split(" ")[0]} to ${at(trip.hi)}${trip.route.level === 1 ? '. <span class="warn">Slower than usual</span>' : ""}`);
    const g = tr.querySelector(".ghost"); g.hidden = peek === null;
    if (peek !== null) {
      const i = trip.dir > 0 ? peek : n - 1 - peek, s = trip.stops.find(s => s.i === i);
      g.textContent = `${trip.pts[i].name}  ${!s || (trip.dir > 0 ? p > i : p < i) ? "passed" : s.blocked ? "no trains" : at(s.arr)}`;
      const w = tr.clientWidth, hw = g.offsetWidth / 2, want = x(i) * w, l = Math.max(hw, Math.min(w - hw, want));
      g.style.left = l + "px"; g.style.setProperty("--nib", (want - l) + "px");
    }
  }
  if ($("stops")) {
    const w = Trip.place(trip.pts, p, trip.dir), ahead = trip.stops.filter(s => (s.i - p) * trip.dir > (w.at ? 0.08 : 0)), nx = ahead[0];
    put($("wq"), w.at ? "You're at" : "You're"); put($("wp"), esc(w.title));
    put($("ws"), done || !nx ? "End of your trip" : nx.blocked ? `Trains are stopped at ${esc(nx.name)}` : `Next stop ${esc(nx.name)}, ${at(nx.arr)}`);
    const key = ahead.map(s => s.i).join() + trip.o.id + trip.t0;
    if (key !== stopKey) { stopKey = key;
      const prev = trip.pts[(nx ? nx.i : trip.end.i) - (nx ? trip.dir : 0)], show = ahead.slice(0, 4), rest = ahead.length - show.length;
      const li = (s, c = "") => `<li class="${c} ${s.blocked ? "x" : ""}"><span>${esc(s.name)}</span><span>${s.blocked ? "No trains" : at(s.arr)}</span></li>`;
      $("stops").innerHTML = `<li class="gone"><span>${esc(prev.name)}</span></li>` + show.map((s, i) => li(s, i === ahead.length - 1 ? "end" : "")).join("")
        + (rest > 1 ? `<li class="gap">${rest - 1} more stop${rest > 2 ? "s" : ""}</li>` : "") + (rest > 0 ? li(ahead.at(-1), "end") : "")
        + `<span class="me"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 14h.01M15 14h.01M8 17l-2 4M16 17l2 4"/></svg></span>`;
    }
    $("stops").querySelector(".me").style.transform = `translateY(${8 + (nx ? Math.max(0, 1 - Math.abs(nx.i - p)) : 0) * 48}px)`;
  }
}
// Slide a finger along a route card to read the stations
document.addEventListener("input", e => {
  const st = e.target.closest(".strip"); if (!st) return;
  const id = st.closest("[data-route]").dataset.route, r = person().routes.find(r => r.id === id), pts = Trip.points(r), i = +e.target.value;
  let tip = st.querySelector(".tip"); if (!tip) { st.insertAdjacentHTML("beforeend", '<div class="tip"></div>'); tip = st.querySelector(".tip"); }
  const s = trip?.route.id === id && trip.stops.find(s => s.i === i);
  tip.textContent = pts[i].name + (s && !s.blocked ? "  " + at(s.arr) : "");
  const w = st.clientWidth, h = tip.offsetWidth / 2; tip.style.left = Math.max(h, Math.min(w - h, i / (pts.length - 1) * w)) + "px";
  clearTimeout(st._t); st._t = setTimeout(() => tip.remove(), 2500);
});
setInterval(() => { if (trip && !document.hidden) { tidy(); paintTrains(); } }, 1000);
// New line status: same train, new times
function refreshTrip() {
  if (!person()) pid = data.people[0].id; // nobody picked yet
  if (!trip) return resume();
  const o = opts.map(o => ({ ...o, route: person().routes.find(r => r.id === o.route.id) })).filter(o => o.route), cur = o.find(x => x.id === trip.o.id);
  opts = o; if (!cur) return clearTrip();
  if (signature(cur.route) !== trip.sig) { const p = nowPos(); choose(cur, p); save(); if (answer.classList.contains("open")) drawAnswer(); }
}

async function load() {
  const btn = document.getElementById("refresh");
  btn.classList.add("loading");
  const started = Date.now();
  try {
    const bust = "?t=" + Date.now();
    const [st, h] = await Promise.all([
      fetch("data/status.json" + bust).then(r => r.json()),
      fetch("data/history.json" + bust).then(r => r.ok ? r.json() : []).catch(() => []),
    ]);
    if (st.people) keepFamily(st.people); else st.people = ridersFrom(saved("family", []), st);
    if (!st.people.length) {
      document.getElementById("app").innerHTML = '<div class="err">This phone doesn\'t have your routes yet. Open your family link once and they stay here. Ask whoever set up TrenOk to send it to you.</div>';
      return;
    }
    raw = st; shape(); hist = h; refreshTrip(); render();
  } catch (e) {
    if (!data) document.getElementById("app").innerHTML = '<div class="err">Waiting for the next check to publish new data. Try again in a few minutes.</div>';
  } finally {
    setTimeout(() => btn.classList.remove("loading"), Math.max(0, 400 - (Date.now() - started)));
  }
}

document.addEventListener("error", e => { if (e.target.matches?.("img.logo")) e.target.remove(); }, true); // no logo file, no logo
document.getElementById("refresh").addEventListener("click", load);
const bar = document.getElementById("bar");
addEventListener("scroll", () => bar.classList.toggle("scrolled", scrollY > 40), { passive: true });
setInterval(() => { const el = document.getElementById("checked"); if (el && data) el.textContent = ago(data.checked_at); }, 30000);
setInterval(load, 5 * 60000);
setInterval(() => { if (data && !document.hidden) paintSky(); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
addEventListener("hashchange", () => { readFamilyLink(); load(); });
readFamilyLink();
load();
