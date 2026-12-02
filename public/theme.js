// Applies the saved theme before first paint to avoid a flash. Kept external for the CSP.
try {
  var t = localStorage.getItem('paperos.theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) document.documentElement.dataset.theme = 'light';
} catch (e) {
  /* storage unavailable: keep default */
}
