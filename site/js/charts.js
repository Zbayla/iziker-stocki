/* Two chart forms, drawn at the real width of their box so the text never shrinks. Hover or arrow keys read out values. */
import { html, raw } from './ui.js';
const store = new Map(); let n = 0;
/** kind: 'bars' | 'line'. data: [{ label, value, tip }]. ref: { value, label } draws a dashed line. */
export function chart(spec) {
  const id = `c${++n}`; store.set(id, spec);
  return html`<figure class="chart"><div class="plot" data-chart="${id}" tabindex="0" role="img" aria-label="${spec.title}. ${spec.summary || ''}"></div>
    <details><summary>Show as table</summary><table class="mini"><thead><tr><th scope="col">${spec.head[0]}</th><th scope="col" class="r">${spec.head[1]}</th></tr></thead>
    <tbody>${spec.data.map((d) => html`<tr><td>${d.label}</td><td class="r">${spec.fmt(d.value)}</td></tr>`)}</tbody></table></details></figure>`;
}
function ticks(max) {
  if (!(max > 0)) return [0, 1];
  const p = 10 ** Math.floor(Math.log10(max / 3)), s = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => max / x <= 4);
  return Array.from({ length: Math.ceil(max / s - 1e-9) + 1 }, (_, i) => +(i * s).toPrecision(6));
}
export function drawCharts(root = document) {
  const live = new Set([...document.querySelectorAll('[data-chart]')].map((e) => e.dataset.chart));
  for (const k of store.keys()) if (!live.has(k)) store.delete(k);
  root.querySelectorAll('[data-chart]').forEach(draw);
}
function draw(el) {
  const s = store.get(el.dataset.chart), W = el.clientWidth, H = s.height || 190;
  if (!s || !W) return;
  const ts = ticks(Math.max(...s.data.map((d) => d.value), s.ref?.value || 0)), top = ts.at(-1), min = Math.min(0, ...s.data.map((d) => d.value));
  const L = 14 + Math.max(...ts.map((t) => s.axis(t).length)) * 7, R = 8, T = 14, B = 24, w = W - L - R, h = H - T - B;
  const y = (v) => T + h - (v - min) / (top - min) * h, step = w / s.data.length, x = (i) => L + step * (i + .5);
  const every = Math.ceil(s.data.length / Math.max(2, Math.floor(w / 64)));
  let g = ts.map((t) => `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="tx" x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${s.axis(t)}</text>`).join('');
  s.data.forEach((d, i) => { if ((s.data.length - 1 - i) % every === 0) g += `<text class="tx" x="${Math.min(x(i), W - 22)}" y="${H - 6}" text-anchor="middle">${d.short || d.label}</text>`; });
  if (s.kind === 'bars') {
    const bw = Math.min(24, Math.max(3, step - 2));
    s.data.forEach((d, i) => { const a = y(d.value), r = Math.min(4, y(0) - a, bw / 2), X = x(i) - bw / 2; if (d.value > 0) g += `<path class="bar" data-i="${i}" d="M${X} ${y(0)}V${a + r}Q${X} ${a} ${X + r} ${a}H${X + bw - r}Q${X + bw} ${a} ${X + bw} ${a + r}V${y(0)}Z"/>`; });
  } else {
    // Stock changes in jumps, so the line has steps.
    const pts = s.data.map((d, i) => `${i ? `H${x(i)}V` : `M${x(0)} `}${y(d.value)}`).join('');
    g += `<path class="wash" d="${pts}V${y(Math.max(0, min))}H${x(0)}Z"/><path class="ln" d="${pts}"/><circle class="end" cx="${x(s.data.length - 1)}" cy="${y(s.data.at(-1).value)}" r="4.5"/>`;
  }
  if (s.ref?.value > 0) g += `<line class="ref" x1="${L}" x2="${W - R}" y1="${y(s.ref.value)}" y2="${y(s.ref.value)}"/><text class="tx rf" x="${L + 4}" y="${y(s.ref.value) + (h + T - y(s.ref.value) > 20 ? 15 : -6)}">${s.ref.label}</text>`;
  g += `<line class="cur" y1="${T}" y2="${T + h}" hidden/>`;
  el.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true">${g}</svg><div class="tip" hidden></div>`;
  const tip = el.querySelector('.tip'), cur = el.querySelector('.cur'); let at = s.data.length;
  const show = (i) => {
    at = Math.max(0, Math.min(s.data.length - 1, i)); const d = s.data[at];
    tip.innerHTML = String(html`<b>${s.fmt(d.value)}</b><span>${d.tip || d.label}</span>`); tip.hidden = false;
    if (s.kind === 'line') { cur.removeAttribute('hidden'); cur.setAttribute('x1', x(at)); cur.setAttribute('x2', x(at)); }
    el.querySelectorAll('.bar').forEach((b) => b.classList.toggle('on', +b.dataset.i === at));
    tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, x(at) - tip.offsetWidth / 2))}px`; tip.style.top = `${Math.max(0, y(d.value) - tip.offsetHeight - 10)}px`;
  };
  const hide = () => { tip.hidden = true; cur.setAttribute('hidden', ''); el.querySelectorAll('.bar.on').forEach((b) => b.classList.remove('on')); };
  el.onpointermove = (e) => show(Math.floor((e.clientX - el.getBoundingClientRect().left - L) / step)); el.onpointerleave = hide; el.onblur = hide;
  el.onkeydown = (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(at + (e.key === 'ArrowLeft' ? -1 : 1)); el.setAttribute('aria-label', `${s.data[at].label}: ${s.fmt(s.data[at].value)}`); } };
}
/** Ranked list with bars, for "which ones the most". rows: [{ name, value, sub, href }] */
export function ranked(rows, fmt) {
  const top = Math.max(...rows.map((r) => r.value), 1e-9);
  return html`<ol class="rank">${rows.map((r) => html`<li><span class="nm">${r.href ? html`<a href="${r.href}">${r.name}</a>` : r.name}${r.sub && html`<small>${r.sub}</small>`}</span><b>${fmt(r.value)}</b><i aria-hidden="true"><u style="width:${raw((Math.max(0, r.value) / top * 100).toFixed(1))}%"></u></i></li>`)}</ol>`;
}
