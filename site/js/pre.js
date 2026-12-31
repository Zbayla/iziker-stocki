/* Runs before anything is drawn: tells the shared iziker layer which app this is, and sets the colours. */
window.IZ_APP = window.IZ_GATE_APP = 'stocki';
(function () {
  var t = null; try { t = localStorage.getItem('stocki-theme'); } catch (e) { /* default */ }
  document.documentElement.dataset.theme = t === 'light' || (t === 'auto' && matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
})();
