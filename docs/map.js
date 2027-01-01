// The station map for "Add route". Our own drawing: each line is a path through corner points, and the
// stations between two named points are spaced out evenly. 1 unit = 1 pixel at normal zoom.
// A point is [x, y, label side for the stations after it, station name if one sits here]
const StationMap = (() => {
  const W = 1210, H = 1830, TOP = 110, LEFT = 60; // room around the edge for names
  const PATHS = {
    kjl: [[920, 80, "r", "Gombak"], [920, 320, "r"], [800, 440, "t", "Ampang Park"], [680, 440, "r"], [560, 560, "r", "Masjid Jamek"], [480, 640, "r", "Pasar Seni"],
      [480, 740, "r"], [400, 820, "d"], [160, 820, "r"], [100, 880, "r"], [100, 1400, "r"], [180, 1480, "bl", "Putra Heights"]],
    spl: [[560, 190, "r", "Sentul Timur"], [560, 300, "l", "Titiwangsa"], [560, 560, "r", "Masjid Jamek"], [560, 680, "l"], [740, 860, "r", "Chan Sow Lin"], [740, 1120, "l", "Sungai Besi"],
      [600, 1260, "l"], [600, 1300, "r"], [420, 1480, "d"], [180, 1480, "bl", "Putra Heights"]],
    pyl: [[100, 300, "r", "Kwasa Damansara"], [100, 140, "r"], [180, 60, "u"], [320, 60, "r"], [440, 180, "l"], [440, 240, "l"], [500, 300, "b"], [560, 300, "tr", "Titiwangsa"],
      [660, 300, "r"], [800, 440, "r", "Ampang Park"], [800, 700, "r", "Tun Razak Exchange"], [800, 800, "r"], [740, 860, "l", "Chan Sow Lin"], [660, 940, "l"], [660, 1040, "l"],
      [740, 1120, "r", "Sungai Besi"], [740, 1640, "r", "Putrajaya Sentral"]],
    sbk: [[100, 300, "r", "Kwasa Damansara"], [100, 560, "r"], [180, 640, "u"], [480, 640, "t", "Pasar Seni"], [540, 700, "t"], [640, 700, "t", "Merdeka"], [800, 700, "r", "Tun Razak Exchange"],
      [860, 700, "r"], [920, 760, "r"], [920, 1440, "r", "Kajang"]],
  };
  const SIDE = { "Titiwangsa": "tr", "Ampang Park": "br", "Masjid Jamek": "r", "Pasar Seni": "tl", "Tun Razak Exchange": "tr", "Chan Sow Lin": "r", "Sungai Besi": "r", "Kwasa Damansara": "r",
    "Muzium Negara": "b", "Merdeka": "t", "Bukit Bintang": "b", "Putra Heights": "b", "KL Sentral": "l", "Bangsar": "l", "TTDI": "bl", "Taman Bahagia": "tl", "Sri Damansara Sentral": "u", "Gombak": "r", "Sentul Timur": "r" };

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
  // Part of a line, corners included
  function slice(path, a, b) {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    return [spot(path, lo), ...path.pts.filter((p, i) => path.d[i] > lo && path.d[i] < hi), spot(path, hi)].map(p => `${p[0]} ${p[1]}`).join("L");
  }
  const label = ({ x, y, side }, big) => {
    const g = big ? 18 : 14, n = {
      r: [x + g, y + 5], l: [x - g, y + 5, "end"], t: [x, y - g, "middle"], b: [x, y + g + 12, "middle"],
      tr: [x + 12, y - 14], br: [x + 12, y + 24], tl: [x - 12, y - 14, "end"], bl: [x - 12, y + 26, "end"],
      u: [x + 4, y - g, "start", -45], d: [x + 4, y + g + 6, "start", 45] }[side];
    return `x="${n[0]}" y="${n[1]}" text-anchor="${n[2] || "start"}"${n[3] ? ` transform="rotate(${n[3]} ${n[0]} ${n[1]})"` : ""}`;
  };

  /* box: the scrolling element. pick(name) is called when a station is tapped */
  function mount(box, lines, pick) {
    const L = layout(lines), esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;"), ends = new Set(Object.values(lines).flatMap(l => [l.stations[0], l.stations.at(-1)]));
    const col = l => `style="--lc:${GEO[l].color}"`; // brighter than the official ones, which vanish on black
    box.innerHTML = `<svg viewBox="${-LEFT} ${-TOP} ${W} ${H}" aria-hidden="true">
      <g class="base">${Object.keys(L.paths).map(l => `<path class="ln" ${col(l)} d="M${L.paths[l].pts.map(p => `${p[0]} ${p[1]}`).join("L")}"/>`).join("")}</g><g class="on"></g>
      ${Object.entries(L.at).map(([name, s]) => { const big = s.lines.length > 1;
        return `<g class="st${big ? " x" : ""}${big || ends.has(name) ? " major" : ""}" data-s="${esc(name)}" ${col(s.lines[0])}><circle cx="${s.x}" cy="${s.y}" r="${big ? 10 : 6}"/><text ${label(s, big)}>${esc(name)}</text></g>`; }).join("")}</svg>`;
    const svg = box.firstChild, groups = [...svg.querySelectorAll(".st")];
    let z = 1;
    const fit = () => box.clientWidth / W;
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
      zoom(p.length < 2 ? 1 : Math.min(1, box.clientWidth / (x1 - x0 + 200), box.clientHeight / (y1 - y0 + 300)));
      box.scrollLeft = (x0 + x1) / 2 * z - box.clientWidth / 2; box.scrollTop = (y0 + y1) / 2 * z - box.clientHeight / 2;
    }
    function mark(from, to, legs) {
      svg.classList.toggle("routed", !!legs);
      const on = new Set(legs ? legs.flatMap(l => l.stations) : []);
      svg.querySelector(".on").innerHTML = (legs || []).map(l => `<path class="ln" ${col(l.line)} d="M${slice(L.paths[l.line], L.along[l.line][l.from], L.along[l.line][l.to])}"/>`).join("");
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
