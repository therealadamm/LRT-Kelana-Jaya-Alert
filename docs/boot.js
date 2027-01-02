// Apply the saved theme and colour before first paint so there's no flash
try {
  const t = localStorage.getItem("theme"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
  document.documentElement.dataset.tint = localStorage.getItem("tint") || "red";
} catch (e) {}
