// Routes people add on their own phone. They never leave the phone, so the checker doesn't know them
// (no Telegram for these); their status is worked out here the same way lrt_check.py does it.
const Routes = (() => {
  // Fewest stops, with a change of line counted as 5 stops. Stations with the same name are interchanges
  function legs(lines, from, to) {
    const todo = Object.keys(lines).filter(l => lines[l].stations.includes(from)).map(l => ({ cost: 0, at: [l, from], path: [[l, from]] }));
    const done = new Set();
    while (todo.length) {
      todo.sort((a, b) => a.cost - b.cost);
      const { cost, at: [line, name], path } = todo.shift(), key = line + "|" + name;
      if (name === to) return toLegs(lines, path);
      if (done.has(key)) continue;
      done.add(key);
      const st = lines[line].stations, i = st.indexOf(name);
      for (const n of [st[i - 1], st[i + 1]]) if (n) todo.push({ cost: cost + 1, at: [line, n], path: [...path, [line, n]] });
      for (const l in lines) if (l !== line && lines[l].stations.includes(name)) todo.push({ cost: cost + 5, at: [l, name], path: [...path, [l, name]] });
    }
    return null;
  }
  function toLegs(lines, path) {
    const out = [];
    for (const [line, name] of path) {
      if (out.at(-1)?.line === line) out.at(-1).stations.push(name);
      else out.push({ line, stations: [name] });
    }
    return out.filter(l => l.stations.length > 1).map(l => ({ ...l, from: l.stations[0], to: l.stations.at(-1),
      codes: l.stations.map(s => lines[l.line].code ? lines[l.line].code + (lines[l.line].stations.indexOf(s) + 1) : "") }));
  }

  // Same rules as assess_route in lrt_check.py
  function assess(lines, mine) {
    const path = legs(lines, mine.from, mine.to);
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
  return { legs, assess };
})();
if (typeof module !== "undefined") module.exports = Routes;
