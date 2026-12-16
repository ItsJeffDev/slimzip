// Applies the saved theme before first paint to avoid a flash. Kept as a file so a strict CSP can forbid inline scripts.
try {
  var t = localStorage.getItem('slimzip:theme')
  var dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.classList.toggle('dark', dark)
} catch (e) {}
