// Routes people add on their own phone. They never leave the phone, so the checker doesn't know them
// (no Telegram for these); their status is worked out here the same way lrt_check.py does it.
const Routes = (() => {
  // Different stations joined by a walkway
  // Two stations that share one name. People choose between them by these names; the checker only knows the shared one
  const SPLIT = { "Ampang Park": { kjl: "Ampang Park LRT", pyl: "Ampang Park MRT" } };
  const named = (line, s) => SPLIT[s]?.[line] || s;
  const real = s => Object.keys(SPLIT).find(k => Object.values(SPLIT[k]).includes(s)) || s;
  const split = lines => Object.fromEntries(Object.entries(lines).map(([k, l]) => [k, { ...l, stations: l.stations.map(s => named(k, s)) }]));
  const WALK = [["Ampang Park LRT", "Ampang Park MRT"], ["Plaza Rakyat", "Merdeka"], ["KL Sentral", "Muzium Negara"]];
  const CHANGE = 7; // minutes to change trains, waiting included. A walkway adds 3 more

  // [[line, from, to], ...] with the stations filled in, or null if a station no longer exists
  function legs(lines, path) {
    const out = path.map(([line, from, to]) => {
      const st = lines[line]?.stations || [], i = st.indexOf(from), j = st.indexOf(to);
      if (i < 0 || j < 0) return null;
      const stations = i <= j ? st.slice(i, j + 1) : st.slice(j, i + 1).reverse();
      return { line, from, to, stations, codes: stations.map(s => lines[line].code ? lines[line].code + (st.indexOf(s) + 1) : "") };
    });
    return out.includes(null) ? null : out;
  }
  // Takes lines from split(). Every sensible way from one station to another, fastest first. Up to 2 changes, never the same station twice
  function options(lines, from, to) {
    const found = [];
    const go = (line, at, path, walks) => {
      const st = lines[line].stations;
      if (st.includes(to)) found.push({ path: [...path, [line, at, to]], walks });
      if (path.length === 2) return;
      for (const next of Object.keys(lines)) {
        if (next === line || path.some(p => p[0] === next)) continue;
        const on = lines[next].stations, joins = [...st.filter(s => on.includes(s)).map(s => [s, s, 0]),
          ...WALK.flatMap(([a, b]) => [[a, b, 1], [b, a, 1]]).filter(([a, b]) => st.includes(a) && on.includes(b))];
        for (const [off, board, walk] of joins) if (off !== at && off !== to && board !== to && board !== from) go(next, board, [...path, [line, at, off]], walks + walk);
      }
    };
    if (from !== to) for (const l of Object.keys(lines)) if (lines[l].stations.includes(from)) go(l, from, [], 0);
    const all = found.map(({ path, walks }) => {
      const ls = legs(lines, path), names = ls.flatMap((l, i) => i && real(l.from) === real(ls[i - 1].to) ? l.stations.slice(1) : l.stations).map(real);
      return { path, legs: ls, loops: new Set(names).size < names.length, stops: ls.reduce((n, l) => n + l.stations.length - 1, 0),
        mins: Math.round(ls.reduce((n, l) => n + Trip.ride(l.line, l.stations.map(real)), 0) + (ls.length - 1) * CHANGE + walks * 3) };
    }).filter(o => !o.loops).sort((a, b) => a.mins - b.mins);
    // No train goes there without doubling back: use the other station of the same name and walk across
    if (!all.length && real(from) !== real(to)) {
      const twin = s => Object.values(SPLIT[real(s)] || {}).find(x => x !== s);
      return (twin(to) ? options(lines, from, twin(to)) : twin(from) ? options(lines, twin(from), to) : []).map(o => ({ ...o, mins: o.mins + 3 }));
    }
    const near = all.filter(o => o.mins <= all[0].mins * 1.3 + 8), easy = near.filter(o => o.legs.length < 3);
    return (easy.length > 1 ? easy : near).slice(0, 4); // two changes only matter when there's little choice without them
  }

  // Same rules as assess_route in lrt_check.py
  function assess(lines, mine) {
    const way = mine.path || options(lines, mine.from, mine.to)[0]?.path, path = way && legs(lines, way.map(([l, a, b]) => [l, real(a), real(b)])); // routes saved before you could choose the way have no path
    if (!path?.length) return null;
    let level = 0, unknown = false, general = false;
    const hits = [], elsewhere = [];
    for (const { line, stations } of path) {
      const L = lines[line];
      if (L.level < 0) { unknown = true; continue; }
      const bad = L.items.filter(i => i.level >= 1), located = bad.some(i => i.stations.length);
      for (const i of bad) {
        if (!i.stations.length && located) continue;
        const on = i.stations.filter(s => stations.includes(s));
        if (on.length) { on.forEach(s => { if (!hits.some(h => h.line === line && h.station === s)) hits.push({ line, station: s }); }); level = Math.max(level, i.level); }
        else if (i.stations.length) { elsewhere.push(...i.stations.filter(s => !elsewhere.includes(s))); level = Math.max(level, 1); }
        else { general = true; level = Math.max(level, i.level); }
      }
    }
    if (unknown && !level) level = -1;
    const order = path.flatMap(l => l.stations.map(s => l.line + "|" + s));
    hits.sort((a, b) => order.indexOf(a.line + "|" + a.station) - order.indexOf(b.line + "|" + b.station));
    const note = hits.length ? `Affected: ${hits[0].station}${hits.length > 1 ? ` to ${hits.at(-1).station}` : ""} (${lines[hits[0].line].short})`
      : elsewhere.length && !general ? `Problem elsewhere on the line (${elsewhere.slice(0, 3).join(", ")}), not on your stretch` : "";
    return { id: mine.id, name: mine.name, mine: true, level, legs: path, hits, note, summary: `${mine.from} → ${mine.to}` };
  }
  return { WALK, named, real, split, options, assess };
})();
if (typeof module !== "undefined") module.exports = Routes;
