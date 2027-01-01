// The station map for "Add route". Our own drawing, with each line running where riders are used to seeing it.
// A line is a path through corner points, and stations between two named points are spaced out evenly.
// 1 unit = 1 pixel at normal zoom. A point is [x, y, label side for the stations after it, station name if one sits here]
const StationMap = (() => {
  const W = 1450, H = 2090, TOP = 70, LEFT = 45; // room around the edge for names
  const PATHS = {
    kjl: [[860, 0, "r", "Gombak"], [860, 343, "r", "Damai"], [860, 455, "r", "Ampang Park LRT"], [860, 620, "r", "Dang Wangi"], [860, 700, "b"], [620, 700, "b", "Masjid Jamek"], [560, 760, "r"], [560, 880, "r", "Pasar Seni"],
      [560, 1090, "r", "Abdullah Hukum"], [560, 1140, "r"], [480, 1140, "l"], [480, 1070, "l", "Kerinchi"], [480, 1000, "t"], [415, 1000, "t", "Universiti"], [55, 1000, "t", "Kelana Jaya"], [0, 1000, "r"],
      [0, 1060, "r", "Lembah Subang"], [0, 1690, "r", "USJ 21"], [0, 1800, "b"], [80, 1800, "b", "Alam Megah"], [250, 1800, "b", "Putra Heights"]],
    spl: [[620, 250, "r", "Sentul Timur"], [620, 400, "r", "Titiwangsa"], [620, 700, "r", "Masjid Jamek"], [620, 840, "b"], [740, 840, "t", "Plaza Rakyat"], [840, 840, "b", "Hang Tuah"], [1010, 840, "b", "Chan Sow Lin"], [1090, 840, "l"],
      [1090, 920, "l", "Cheras"], [1090, 1100, "l", "Bandar Tasik Selatan"], [1090, 1165, "l"], [930, 1165, "l"], [930, 1270, "r", "Sungai Besi"], [860, 1340, "b"], [770, 1340, "b", "Bukit Jalil"], [590, 1340, "b", "Awan Besar"], [520, 1340, "r"],
      [520, 1400, "r", "Muhibbah"], [520, 1736, "r", "Bandar Puteri"], [520, 1800, "b"], [440, 1800, "b", "Puchong Perdana"], [250, 1800, "b", "Putra Heights"]],
    pyl: [[120, 400, "r", "Kwasa Damansara"], [120, 176, "r", "Sri Damansara Barat"], [120, 110, "t"], [190, 110, "t", "Sri Damansara Sentral"], [285, 110, "t", "Sri Damansara Timur"], [485, 110, "t", "Jinjang"], [540, 110, "l"], [540, 170, "l", "Sri Delima"],
      [540, 350, "l", "Sentul Barat"], [540, 400, "b"], [620, 400, "t", "Titiwangsa"], [957, 400, "r", "Ampang Park MRT"], [1010, 400, "r"], [1010, 520, "r", "Persiaran KLCC"], [1010, 760, "r", "Tun Razak Exchange"],
      [1010, 840, "r", "Chan Sow Lin"], [1010, 900, "l"], [850, 1060, "l"], [850, 1090, "l", "Kuchai"], [850, 1150, "l", "Taman Naga Emas"], [850, 1190, "l"], [930, 1270, "r", "Sungai Besi"], [930, 1850, "r", "Putrajaya Sentral"]],
    sbk: [[120, 400, "r", "Kwasa Damansara"], [120, 792, "r", "Phileo Damansara"], [120, 880, "t"], [230, 880, "t", "Pusat Bandar Damansara"], [450, 880, "t", "Muzium Negara"], [560, 880, "b", "Pasar Seni"], [740, 880, "b", "Merdeka"],
      [790, 880, "t"], [790, 760, "t"], [880, 760, "t", "Bukit Bintang"], [1010, 760, "b", "Tun Razak Exchange"], [1150, 760, "b", "Maluri"], [1210, 760, "r"], [1210, 830, "r", "Taman Pertama"], [1210, 1512, "r", "Kajang"]],
  };
  const SIDE = { "Titiwangsa": "br", "Ampang Park LRT": "l", "Ampang Park MRT": "t", "Masjid Jamek": "br", "Pasar Seni": "br", "Tun Razak Exchange": "tr", "Chan Sow Lin": "tr", "Sungai Besi": "r", "Kwasa Damansara": "r", "Putra Heights": "b" };
  const TAGS = { kjl: [860, -46], spl: [620, 204], pyl: [930, 1888], sbk: [1210, 1552] }; // line names at the end of each line

  // Where every station sits: { name: { x, y, side, lines } }, and how far along its line it is
  function layout(lines) {
    const at = {}, along = {}, paths = {};
    for (const line of Object.keys(lines).filter(l => PATHS[l])) {
      const pts = PATHS[line], st = lines[line].stations, d = [0];
      for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      paths[line] = { pts, d }; along[line] = {};
      const named = pts.map((p, i) => p[3] ? [st.indexOf(p[3]), d[i]] : null).filter(Boolean);
      named.forEach(([i, di], k) => {
        const [j, dj] = named[k + 1] || [i + 1, di];
        for (let s = i; s < j; s++) {
          const m = di + (dj - di) * (s - i) / (j - i), [x, y, side] = spot(paths[line], m), name = st[s];
          along[line][name] = m;
          (at[name] ||= { x, y, side: SIDE[name] || side, lines: [] }).lines.push(line);
        }
      });
    }
    return { at, along, paths };
  }
  function spot({ pts, d }, m) {
    let i = 0; while (i < d.length - 2 && d[i + 1] <= m) i++;
    const t = (m - d[i]) / (d[i + 1] - d[i]);
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t, pts[i][2]];
  }
  // Through these points, with the corners rounded off
  function curve(p) {
    let d = `M${p[0][0]} ${p[0][1]}`;
    for (let i = 1; i < p.length - 1; i++) {
      const [x, y] = p[i]; if (p[i][3]) { d += `L${x} ${y}`; continue; } // pass straight through stations
      const cut = q => { const l = Math.hypot(q[0] - x, q[1] - y) || 1, r = Math.min(26, l / 2) / l; return `${x + (q[0] - x) * r} ${y + (q[1] - y) * r}`; };
      d += `L${cut(p[i - 1])}Q${x} ${y} ${cut(p[i + 1])}`;
    }
    return d + `L${p.at(-1)[0]} ${p.at(-1)[1]}`;
  }
  // Part of a line, corners included
  function slice(path, a, b) {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    return curve([spot(path, lo), ...path.pts.filter((p, i) => path.d[i] > lo && path.d[i] < hi), spot(path, hi)]);
  }
  // Names above or below a station wrap, one word a line
  function label(name, { x, y, side }, big) {
    const g = big ? 18 : 14, mid = side === "t" || side === "b", rows = mid ? name.split(" ") : [name];
    const [lx, ly, a] = { r: [x + g, y + 5], l: [x - g, y + 5, "end"], t: [x, y - g, "middle"], b: [x, y + g + 12, "middle"], tr: [x + 14, y - 14], br: [x + 14, y + 25] }[side];
    return `<text x="${lx}" y="${ly}" text-anchor="${a || "start"}">${rows.map((r, i) => `<tspan x="${lx}" dy="${i ? 1.1 : side === "t" ? -1.1 * (rows.length - 1) : 0}em">${r.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</tspan>`).join("")}</text>`;
  }

  /* box: the scrolling element. pick(name) is called when a station is tapped */
  function mount(box, lines, pick) {
    const L = layout(lines), esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;"), ends = new Set(Object.values(lines).flatMap(l => [l.stations[0], l.stations.at(-1)]));
    const col = l => `style="--lc:${GEO[l].color}"`; // brighter than the official ones, which vanish on black
    box.innerHTML = `<svg viewBox="${-LEFT} ${-TOP} ${W} ${H}" aria-hidden="true">
      <g class="base">${Object.keys(L.paths).map(l => `<path class="ln" ${col(l)} d="${curve(L.paths[l].pts)}"/>`).join("")}
        ${Object.keys(TAGS).filter(l => L.paths[l]).map(l => { const w = lines[l].short.length * 9.5 + 28; return `<g class="tag" ${col(l)}><rect x="${TAGS[l][0] - w / 2}" y="${TAGS[l][1] - 15}" width="${w}" height="30" rx="15"/><text x="${TAGS[l][0]}" y="${TAGS[l][1] + 5.5}" text-anchor="middle">${esc(lines[l].short)}</text></g>`; }).join("")}
        ${Routes.WALK.map(([a, b]) => [L.at[a], L.at[b]]).filter(([a, b]) => a && b).map(([a, b]) => `<path class="walk" d="M${a.x} ${a.y}L${b.x} ${b.y}"/>`).join("")}</g><g class="on"></g>
      ${Object.entries(L.at).map(([name, s]) => { const pair = Routes.real(name) !== name, big = s.lines.length > 1 || pair;
        return `<g class="st${big ? " x" : ""}${(big && !pair) || ends.has(name) ? " major" : ""} ${s.side}" data-s="${esc(name)}" ${col(s.lines[0])}><circle cx="${s.x}" cy="${s.y}" r="${big ? 10 : 6}"/>${label(name, s, big)}</g>`; }).join("")}</svg>`;
    const svg = box.firstChild, groups = [...svg.querySelectorAll(".st")];
    let z = 1;
    const fit = () => Math.max(0.16, Math.min(box.clientWidth / W, box.clientHeight / H));
    // Zoom, keeping the spot under (px, py) where it is
    function zoom(next, px = box.clientWidth / 2, py = box.clientHeight / 2) {
      next = Math.max(fit(), Math.min(1.6, next));
      const ux = (box.scrollLeft + px) / z, uy = (box.scrollTop + py) / z;
      z = next; svg.style.width = W * z + "px"; svg.style.height = H * z + "px"; svg.classList.toggle("far", z < 0.6);
      box.scrollLeft = ux * z - px; box.scrollTop = uy * z - py;
    }
    function show(names) {   // bring these stations into view
      const p = names.map(n => L.at[n]).filter(Boolean); if (!p.length) return;
      const xs = p.map(s => s.x + LEFT), ys = p.map(s => s.y + TOP), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      zoom(p.length < 2 ? 1 : Math.min(1, box.clientWidth / (x1 - x0 + 200), box.clientHeight / (y1 - y0 + 470)));
      box.scrollLeft = (x0 + x1) / 2 * z - box.clientWidth / 2; box.scrollTop = ((y0 + y1) / 2 + (z < 0.6 ? 10 : 0)) * z - box.clientHeight / 2; // leave room for names under the lowest station
    }
    function mark(from, to, legs) {
      svg.classList.toggle("routed", !!legs);
      const on = new Set(legs ? legs.flatMap(l => l.stations) : []);
      svg.querySelector(".on").innerHTML = (legs || []).map(l => `<path class="ln" ${col(l.line)} d="${slice(L.paths[l.line], L.along[l.line][l.from], L.along[l.line][l.to])}"/>`).join("");
      groups.forEach(g => { const s = g.dataset.s; g.classList.toggle("on", on.has(s)); g.classList.toggle("end", s === from || s === to); });
    }
    svg.addEventListener("click", e => {
      const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / z - LEFT, y = (e.clientY - r.top) / z - TOP;
      if (z < 0.6) return zoom(1, e.clientX - box.getBoundingClientRect().left, e.clientY - box.getBoundingClientRect().top); // too small to aim at: go closer first
      const g = e.target.closest(".st");
      const near = Object.entries(L.at).map(([n, s]) => [Math.hypot(s.x - x, s.y - y), n]).sort((a, b) => a[0] - b[0])[0];
      if (near[0] * z < 26) pick(near[1]); else if (g) pick(g.dataset.s);
    });
    let pinch = null;
    const two = e => { const [a, b] = e.touches, r = box.getBoundingClientRect(); return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top }; };
    box.addEventListener("touchstart", e => { pinch = e.touches.length === 2 ? { ...two(e), z } : null; }, { passive: true });
    box.addEventListener("touchmove", e => { if (!pinch || e.touches.length !== 2) return; e.preventDefault(); const t = two(e); zoom(pinch.z * t.d / pinch.d, t.x, t.y); }, { passive: false });
    return { mark, show, zoom: f => zoom(z * f) };
  }
  return { layout, mount };
})();
if (typeof module !== "undefined") module.exports = StationMap;
