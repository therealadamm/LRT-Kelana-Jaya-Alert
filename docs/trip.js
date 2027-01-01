// Where people are on the line, and when they'll arrive. Used by index.html
// Stations in line order, [name, lat, lon] (Wikipedia; underground ones are approximate)
const GEO = {
  kjl: { name: "Kelana Jaya", color: "#e0115f", st: [["Gombak",3.23245,101.72436],["Taman Melati",3.21944,101.72167],["Wangsa Maju",3.20556,101.73139],["Sri Rampai",3.19889,101.73694],
    ["Setiawangsa",3.17571,101.73586],["Jelatek",3.1673,101.7353],["Dato' Keramat",3.165,101.73167],["Damai",3.16444,101.72417],
    ["Ampang Park",3.16004,101.71882],["KLCC",3.15894,101.71349],["Kampung Baru",3.16111,101.70639],["Dang Wangi",3.15667,101.70167],
    ["Masjid Jamek",3.14967,101.69642],["Pasar Seni",3.1425,101.69528],["KL Sentral",3.1343,101.6864],["Bangsar",3.1275,101.67903],
    ["Abdullah Hukum",3.11861,101.67278],["Kerinchi",3.11528,101.66806],["Universiti",3.11444,101.66167],["Taman Jaya",3.10389,101.645],
    ["Asia Jaya",3.10417,101.63778],["Taman Paramount",3.10444,101.62306],["Taman Bahagia",3.11056,101.6125],["Kelana Jaya",3.11274,101.60201],
    ["Lembah Subang",3.1121,101.5912],["Ara Damansara",3.10836,101.58647],["Glenmarie",3.0958,101.5905],["Subang Jaya",3.08472,101.58806],
    ["SS 15",3.0758,101.5861],["SS 18",3.06711,101.58609],["USJ 7",3.05489,101.59188],["Taipan",3.04784,101.59014],
    ["Wawasan",3.03507,101.58807],["USJ 21",3.03,101.58222],["Alam Megah",3.02336,101.57211],["Subang Alam",3.00972,101.57222],["Putra Heights",2.99606,101.57556]] },
  spl: { name: "Sri Petaling", color: "#a3313f", st: [["Sentul Timur",3.18583,101.69528],["Sentul",3.17833,101.69528],["Titiwangsa",3.17306,101.69528],["PWTC",3.16639,101.69333],
    ["Sultan Ismail",3.16111,101.69389],["Bandaraya",3.15556,101.69417],["Masjid Jamek",3.14967,101.69642],["Plaza Rakyat",3.14444,101.70139],
    ["Hang Tuah",3.14,101.70583],["Pudu",3.13494,101.712],["Chan Sow Lin",3.12778,101.71528],["Cheras",3.1125,101.71417],
    ["Salak Selatan",3.10194,101.70611],["Bandar Tun Razak",3.08972,101.71222],["Bandar Tasik Selatan",3.07611,101.71056],["Sungai Besi",3.06394,101.708],
    ["Bukit Jalil",3.05806,101.69194],["Sri Petaling",3.06139,101.68694],["Awan Besar",3.0621,101.6706],["Muhibbah",3.06206,101.6625],
    ["Alam Sutera",3.05478,101.65644],["Kinrara BK5",3.05056,101.64422],["IOI Puchong Jaya",3.04808,101.62089],["Pusat Bandar Puchong",3.03328,101.61603],
    ["Taman Perindustrian Puchong",3.02286,101.6135],["Bandar Puteri",3.01706,101.61283],["Puchong Perdana",3.00778,101.60497],["Puchong Prima",2.99994,101.59669],
    ["Putra Heights",2.99606,101.57556]] },
  // Only the MRT stretches that people here ride
  pyl: { name: "Putrajaya", color: "#FFCD00", st: [["Sungai Besi",3.0639,101.708],["Taman Naga Emas",3.0777,101.6998],["Kuchai",3.0895,101.6942],["Chan Sow Lin",3.128,101.7155],["Tun Razak Exchange",3.1424,101.7202],["Conlay",3.1512,101.7181],["Persiaran KLCC",3.1571,101.7186],["Ampang Park",3.16,101.7188]] },
  sbk: { name: "Kajang", color: "#047940", st: [["Pasar Seni",3.1425,101.6953],["Muzium Negara",3.1374,101.6875],["Semantan",3.15113,101.66549]] },
};


// Minutes along each line, from Rapid KL's own last-train timetable (myrapid.com.my).
// Stations it leaves out are filled in by distance. If trains run faster or slower one day, change these.
const MINUTES = {
  kjl: { "Putra Heights": 0, "Subang Alam": 2, "Alam Megah": 4, "USJ 21": 7, "USJ 7": 13, "SS 18": 17, "SS 15": 19, "Subang Jaya": 22, "Ara Damansara": 27, "Lembah Subang": 29, "Kelana Jaya": 32,
    "Taman Bahagia": 35, "Taman Paramount": 37, "Asia Jaya": 39, "Taman Jaya": 41, "Abdullah Hukum": 48, "KL Sentral": 52, "Pasar Seni": 55, "Masjid Jamek": 57, "Dang Wangi": 59, "Kampung Baru": 61,
    "Ampang Park": 65, "Dato' Keramat": 69, "Sri Rampai": 77, "Wangsa Maju": 79, "Taman Melati": 82, "Gombak": 85 },
  spl: { "Putra Heights": 0, "Puchong Prima": 3, "Puchong Perdana": 6, "Bandar Puteri": 9, "Taman Perindustrian Puchong": 10, "Pusat Bandar Puchong": 12, "IOI Puchong Jaya": 14, "Kinrara BK5": 18, "Alam Sutera": 20,
    "Awan Besar": 24, "Sri Petaling": 27, "Bukit Jalil": 29, "Sungai Besi": 35, "Bandar Tasik Selatan": 39, "Bandar Tun Razak": 41, "Salak Selatan": 43, "Chan Sow Lin": 48, "Hang Tuah": 53, "Plaza Rakyat": 55,
    "Masjid Jamek": 58, "Sultan Ismail": 63, "Sentul Timur": 69 },
  pyl: { "Sungai Besi": 0, "Taman Naga Emas": 2.5, "Kuchai": 5, "Chan Sow Lin": 11, "Tun Razak Exchange": 14, "Conlay": 15.5, "Persiaran KLCC": 17, "Ampang Park": 19 },
  sbk: { "Pasar Seni": 0, "Muzium Negara": 2, "Semantan": 6.5 },
};

/* One location check gives a starting point. From there the train is moved along the line by
   those minutes, so nobody has to leave GPS on, and it keeps going underground. */
const Trip = (() => {
  const NEAR = 1500;        // metres from the track that still counts as "on the line"
  const xy = (lat, lon, s) => [(s[2] - lon) * 111320 * Math.cos(lat * Math.PI / 180), (s[1] - lat) * 110540]; // metres from you
  const dist = (a, b) => Math.hypot(...xy(a[1], a[2], b));
  const find = (line, n) => GEO[line]?.st.find(s => s[0] === n);

  // Fill in the stations the timetable leaves out
  const mins = {};
  for (const [line, { st }] of Object.entries(GEO)) {
    const known = st.map((s, i) => MINUTES[line][s[0]] === undefined ? -1 : i).filter(i => i >= 0), out = mins[line] = {};
    known.forEach((a, k) => {
      const b = known[k + 1]; out[st[a][0]] = MINUTES[line][st[a][0]]; if (b === undefined) return;
      let all = 0, run = 0; for (let i = a; i < b; i++) all += dist(st[i], st[i + 1]);
      for (let i = a + 1; i < b; i++) { run += dist(st[i - 1], st[i]); out[st[i][0]] = MINUTES[line][st[a][0]] + (MINUTES[line][st[b][0]] - MINUTES[line][st[a][0]]) * run / all; }
    });
  }

  // A route's stations in order; an interchange appears once, with change = true
  function points(route) {
    const pts = [];
    route.legs.forEach((leg, li) => leg.stations.forEach((name, si) => {
      if (li && !si) { pts[pts.length - 1].change = true; return; }
      pts.push({ name, line: leg.line, code: leg.codes[si] });
    }));
    return pts;
  }
  const segMin = (pts, i) => { const m = mins[pts[i + 1].line] || {}, a = m[pts[i].name], b = m[pts[i + 1].name]; return a === undefined || b === undefined ? 2.5 : Math.abs(a - b); };
  // Minutes on the train along these stations
  const ride = (line, st) => st.slice(1).reduce((n, _, i) => n + segMin(st.map(name => ({ name, line })), i), 0);
  const hour = ms => { const d = new Date(ms + 8 * 3600e3); return d.getUTCHours() + d.getUTCMinutes() / 60; };
  const peak = ms => { const h = hour(ms); return (h >= 7 && h < 9.5) || (h >= 17 && h < 19.5); };

  // Nearest spot on a list of stations: pos 12.5 = halfway between the 13th and 14th. Within 200 m of a station counts as at it
  function nearest(lat, lon, list) {
    let best = { d: Infinity, pos: 0 };
    for (let i = 0; i < list.length - 1; i++) {
      if (!list[i] || !list[i + 1]) continue;
      const [ax, ay] = xy(lat, lon, list[i]), [bx, by] = xy(lat, lon, list[i + 1]), dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (len * len))), d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best.d) best = { d, pos: t * len < 200 ? i : (1 - t) * len < 200 ? i + 1 : i + t };
    }
    return best;
  }
  function anyLine(lat, lon) {
    return Object.entries(GEO).map(([line, g]) => ({ line, st: g.st, ...nearest(lat, lon, g.st) })).sort((a, b) => a.d - b.d)[0];
  }

  // This person's trips that pass through here, in both directions
  function options(person, lat, lon) {
    const seen = person.routes.map(route => {
      const pts = points(route);
      return { route, pts, ...nearest(lat, lon, pts.map(p => find(p.line, p.name))) };
    });
    const closest = Math.min(...seen.map(s => s.d)), out = [];
    let home = null;
    for (const { route, pts, pos, d } of seen) {
      if (d > NEAR || d > closest + 250) continue;
      if (pos < pts.length - 1) out.push({ id: route.id, label: route.name, route, pos, dir: 1 });
      if (pos > 0 && !home) home = { id: "home", label: "Home", route, pos, dir: -1 };
    }
    return home ? [...out, home] : out;
  }

  // Everything still ahead: minutes from now to each stop, plus the honest range at the end
  function plan({ route, pos, dir, now, level }) {
    const pts = points(route), hits = new Set(route.hits.map(h => h.line + "|" + h.station)), gap = peak(now) ? 6 : 10;
    // You board at the start of a trip or at an interchange; at any other station you're already on the train
    const at = Math.abs(pos - Math.round(pos)) < 0.02 ? Math.round(pos) : -1;
    const waiting = at >= 0 && (at === (dir > 0 ? 0 : pts.length - 1) || pts[at].change);
    let t = waiting ? gap / 2 : 0, lo = 0, hi = waiting ? gap : 0, cur = pos, blocked = null;
    const stops = [], wait = t;
    for (let k = dir > 0 ? Math.floor(pos + 0.02) + 1 : Math.ceil(pos - 0.02) - 1; k >= 0 && k < pts.length; k += dir) {
      const i = Math.min(k, k - dir), line = pts[i + 1].line, lv = level(line);
      if (!blocked && lv === 2 && hits.has(line + "|" + pts[k].name)) blocked = pts[k].name;
      const m = segMin(pts, i) * Math.abs(k - cur), f = lv >= 1 ? [1.15, 1.35, 1.7] : [0.97, 1, 1.12];
      lo += m * f[0]; hi += m * f[2]; t += m * f[1]; cur = k;
      const s = { i: k, name: pts[k].name, arr: t, dep: t, blocked: !!blocked };
      if (pts[k].change && k + dir >= 0 && k + dir < pts.length) { t += 3 + gap / 2; lo += 3; hi += 4 + gap; s.dep = t; }
      stops.push(s);
    }
    return { route, pts, dir, pos, t0: now, wait, stops, lo: Math.max(0, lo - 0.5), mid: t, hi: hi + 0.5, blocked, end: stops.at(-1) };
  }
  // Where the train should be by now
  function posAt(p, ms) {
    const m = (ms - p.t0) / 60000;
    let from = p.pos, t0 = p.wait;
    if (m <= t0) return from;
    for (const s of p.stops) {
      if (s.blocked) return from;   // held before the closed stretch
      if (m < s.arr) return from + (s.i - from) * (m - t0) / (s.arr - t0);
      from = s.i; t0 = s.dep;
      if (m < t0) return from;
    }
    return from;
  }
  function place(pts, pos, dir) {
    const r = Math.round(pos);
    if (Math.abs(pos - r) < 0.08) return { at: true, title: pts[r].name };
    const a = Math.floor(pos);
    return { at: false, title: dir > 0 ? `between ${pts[a].name} and ${pts[a + 1].name}` : `between ${pts[a + 1].name} and ${pts[a].name}` };
  }
  const time = ms => new Date(ms).toLocaleTimeString("en-MY", { timeZone: "Asia/Kuala_Lumpur", hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase().replace(/\u202f/g, " ");
  return { NEAR, ride, points, plan, posAt, place, options, anyLine, time, hour };
})();
