// The scene behind the little train: time of day in Malaysia, plus weather from Open-Meteo (free, no key).
// Preview any look with ?sky=night,rain (dawn day dusk night / clear cloudy drizzle rain storm)
const Sky = (() => {
  const HTML = '<div class="sky" aria-hidden="true"><i class="stars"></i><i class="orb"></i><i class="clouds"></i><i class="veil"></i><i class="drops"></i></div>';
  const preview = (typeof location === "undefined" ? "" : new URLSearchParams(location.search).get("sky") || "").split(",");
  const time = h => h >= 6 && h < 10 ? "dawn" : h >= 10 && h < 17.5 ? "day" : h >= 17.5 && h < 20 ? "dusk" : "night";
  // WMO weather codes
  const kind = c => c >= 95 ? "storm" : (c >= 61 && c <= 67) || (c >= 80 && c <= 82) ? "rain" : c >= 51 && c <= 57 ? "drizzle" : c >= 2 ? "cloudy" : "clear";
  const WORDS = { storm: "Thunderstorm", rain: "Raining", drizzle: "Drizzling", cloudy: "Cloudy", clear: "Clear" };
  const cache = {};
  function paint(card, name, lat, lon) {
    const now = new Date(Date.now() + 8 * 3600e3), when = preview[0] || time(now.getUTCHours() + now.getUTCMinutes() / 60);
    const show = w => {
      if (!card.isConnected) return;
      card.classList.remove("dawn", "day", "dusk", "night", "clear", "cloudy", "drizzle", "rain", "storm");
      const k = preview[1] || (w && kind(w.weather_code));
      card.classList.add(when, k || "clear");
      card.querySelector("#weather").textContent = k ? `${WORDS[k]} at ${name}${w ? `, ${Math.round(w.temperature_2m)}°C` : ""}` : "";
    };
    const hit = cache[name];
    show(hit?.w);
    if (hit && Date.now() - hit.t < 15 * 60000) return;
    cache[name] = { t: Date.now(), w: hit?.w };
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code,temperature_2m`)
      .then(r => r.ok ? r.json() : Promise.reject()).then(j => { cache[name].w = j.current; show(j.current); }).catch(() => {});  // no weather: the sky still shows the time
  }
  return { HTML, paint, time, kind };
})();
if (typeof module !== "undefined") module.exports = Sky;
