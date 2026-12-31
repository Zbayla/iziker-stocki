/* Runs before anything is drawn: tells the shared iziker layer which app this is, and sets the colours. */
window.IZ_APP = window.IZ_GATE_APP = 'stocki';
(function () {
  var t = null; try { t = localStorage.getItem('stocki-theme'); } catch (e) { /* default */ }
  document.documentElement.dataset.theme = t === 'light' || (t === 'auto' && matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
})();
/* Browsers do not load the app's files when index.html is opened straight from a folder. Say so instead of waiting forever. */
if (location.protocol === 'file:') {
  document.addEventListener('DOMContentLoaded', function () {
    var g = document.getElementById('iz-gate'); if (g) g.remove();
    document.documentElement.style.overflow = '';
    document.getElementById('app').innerHTML = '<main class="sign"><form><h1>Stocki</h1><h2>Open it another way</h2>'
      + '<p>Stocki cannot run straight from the folder. Go one folder up and double-click <b>Start Stocki.command</b>.</p>'
      + '<p class="mu">Or use it online:</p><a class="btn main" href="https://zbayla.github.io/iziker-stocki/">Open Stocki online</a></form></main>';
  });
}
