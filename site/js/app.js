/* Starts Stocki: demo or live, sign-in, the frame around the screens, and all clicks and typing. */
import { app, acts, inputs, changes, go } from './ctx.js';
import { createStore, openKv } from './store.js';
import { createCloud } from './cloud.js';
import { html, raw, icon, toast, field, values, setCurrency, dialog, onPage } from './ui.js';
import { drawCharts } from './charts.js';
import today, { tasks } from './views/today.js';
import { items, item } from './views/items.js';
import move, { findEnter, lineEnter } from './views/move.js';
import { orders, order, poLine } from './views/orders.js';
import { counts, count } from './views/counts.js';
import recipes from './views/recipes.js';
import { reports, activity } from './views/reports.js';
import setup, { saveSettings } from './views/setup.js';

const NAV = [['today', 'Today'], ['items', 'Items'], ['move', 'Record'], ['orders', 'Orders'], ['counts', 'Counts', 'w'], ['recipes', 'Recipes', 'w'], ['reports', 'Reports', 'w'], ['activity', 'Activity', 'w'], ['setup', 'Settings', 'w'], ['more', 'More', 'm']];
const more = { title: 'More', render: () => html`<ul class="more">${[['counts', 'Stock counts', 'Check the shelves against the book'], ['recipes', 'Recipes', 'Ingredients, cost, margin, sales'], ['reports', 'Reports', 'Value, use, waste, expiry, slow stock'], ['activity', 'Activity', 'Who moved what, and undo'], ['setup', 'Settings', 'Places, suppliers, team, data']].map(([k, t, s]) => html`<li><a href="#/${k}">${icon(k)}<span>${t}<small>${s}</small></span></a></li>`)}</ul>` };
const VIEWS = { today, items, item, move, orders, order, counts, count, recipes, reports, activity, setup, more };
const PARENT = { item: 'items', order: 'orders', count: 'counts' };
const root = document.getElementById('app'), cfg = window.IZIKER_CONFIG || {}, kv = openKv();
const tabs = 'BroadcastChannel' in window ? new BroadcastChannel('stocki') : null;
let shown = '';

const route = () => { const [path, qs = ''] = location.hash.replace(/^#\/?/, '').split('?'), [name, arg = ''] = path.split('/'); return { name: VIEWS[name] ? name : 'today', arg: decodeURIComponent(arg), qs: new URLSearchParams(qs) }; };
function syncPill() {
  if (!app.cloud) return html`<span class="sync wait" title="Saved only in this browser"><i></i>Demo</span>`;
  const n = app.store.waiting, s = app.store.status;
  return s === 'offline' ? html`<span class="sync off"><i></i>${n ? `Offline, ${n} waiting` : 'Offline'}</span>` : s === 'signedout' ? html`<button type="button" class="sync off" data-act="signin"><i></i>Sign in again</button>` : n || s === 'connecting' ? html`<span class="sync wait"><i></i>Saving</span>` : html`<span class="sync"><i></i>Saved</span>`;
}
/** What people typed and did not save yet, so a redraw caused by someone else's change does not take it away. */
function typed() {
  return [...root.querySelectorAll('main :is(input,textarea,select)[id], main input[type=checkbox][name]')].filter((e) => e.type === 'checkbox' ? e.checked !== e.defaultChecked : e.matches('select') ? e.selectedIndex !== Math.max(0, [...e.options].findIndex((o) => o.defaultSelected)) : e.value !== e.defaultValue)
    .map((e) => ({ at: e.id ? `#${CSS.escape(e.id)}` : `main input[name="${CSS.escape(e.name)}"]`, value: e.value, checked: e.checked, box: e.type === 'checkbox' }));
}
function retype(list) {
  for (const t of list) {
    const e = root.querySelector(t.at); if (!e) continue;
    if (t.box) e.checked = t.checked;
    else if (!e.matches('select') || [...e.options].some((o) => o.value === t.value)) { if (e.value !== t.value) { e.value = t.value; if (e.dataset.ch) e.dataset.half = '1'; } }
  }
}
/** Draws the current screen. Keeps the focus, the cursor and the scroll position when the screen stays the same.
    keep: also keeps half-typed fields, for redraws the person did not ask for. */
app.render = (keep = false) => {
  if (!app.store) return;
  setCurrency(app.ov.settings.currency);
  const r = route(), v = VIEWS[r.name], key = `${r.name}/${r.arg}`, same = key === shown, f = document.activeElement, id = f?.id, sel = same && id && 'selectionStart' in f ? (() => { try { return [f.selectionStart, f.selectionEnd]; } catch { return null; } })() : null, half = keep && same ? typed() : [];
  const title = typeof v.title === 'function' ? v.title(r.arg) : v.title, cur = PARENT[r.name] || r.name, side = document.querySelector('nav.main')?.scrollTop, todo = tasks().filter((t) => t.tone).length;
  let body; try { body = onPage(() => v.render(r.arg, r.qs)); } catch (e) { console.error(e); body = html`<div class="empty">${icon('warn')}<h2>This screen could not be shown</h2><p>Your data is safe. Load the page again.</p><button type="button" class="btn" data-act="reload">Load again</button></div>`; }
  root.innerHTML = String(html`<a class="skip" href="#main" data-act="skip">Skip to content</a>
    <nav class="main" aria-label="Main"><div class="brand">${raw(window.IZ.mark())}Stocki</div>${NAV.map(([k, t, w = '']) => html`<a class="${w}" href="#/${k}" ${raw(cur === k || (k === 'more' && NAV.some((n) => n[2] === 'w' && n[0] === cur)) ? 'aria-current="page"' : '')}>${icon(k)}<span>${t}</span>${k === 'today' && todo > 0 && html`<span class="cnt">${todo}<span class="sr"> need attention</span></span>`}</a>`)}<div class="foot"><b>${app.ov.settings.name}</b>${app.cloud ? app.me.name : 'Sample data'}</div></nav>
    <header class="top">${raw(window.IZ.mark())}<div class="izh"><h1 tabindex="-1">${title}</h1></div><span id="sync">${syncPill()}</span></header><main id="main" tabindex="-1">${body}</main>`);
  document.title = `${title} · Stocki`;
  const nav = document.querySelector('nav.main'); if (side) nav.scrollTop = side;
  drawCharts(root); retype(half);
  if (!same) { shown = key; scrollTo(0, 0); if (document.documentElement.dataset.moved) root.querySelector('h1').focus({ preventScroll: true }); }
  else if (id) { const el = document.getElementById(id); if (el && !el.closest('dialog')) { el.focus({ preventScroll: true }); if (sel?.[0] != null) try { el.setSelectionRange(...sel); } catch { /* not a text field */ } } }
};

/* ---------- clicks, typing, keys ---------- */
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]');
  if (a) { if (a.dataset.act === 'skip') e.preventDefault(); acts[a.dataset.act]?.(a, e); return; }
  const tr = e.target.closest('tr[data-href]');
  if (tr && !e.target.closest('a,button,input,select') && !String(getSelection())) location.hash = tr.dataset.href;
});
document.addEventListener('input', (e) => { const n = e.target.dataset?.in; if (n) inputs[n]?.(e.target); });
document.addEventListener('change', (e) => { const n = e.target.dataset?.ch; if (n) delete e.target.dataset.half; if (n === 'po-line') poLine(e.target); else if (n) changes[n]?.(e.target); });
// A field that was put back by a redraw does not report its change by itself.
document.addEventListener('focusout', (e) => { if (e.target.dataset?.half && e.target.isConnected) e.target.dispatchEvent(new Event('change', { bubbles: true })); });
document.addEventListener('submit', (e) => { const n = e.target.dataset?.form; if (!n) return; e.preventDefault(); if (n === 'settings') saveSettings(e.target); if (n === 'sign') sign(e.target); });
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.closest('input,textarea,select,dialog') && !e.ctrlKey && !e.metaKey) { const f = document.querySelector('[data-find]'); if (f) { e.preventDefault(); f.focus(); } else if (app.store) go('#/items'); }
  if (e.key === 'Enter' && e.target.id === 'm-find') { e.preventDefault(); findEnter(); }
  if (e.key === 'Enter' && e.target.dataset?.in === 'm-l' && e.target.dataset.f === 'qty') { e.preventDefault(); lineEnter(e.target); }
  // Enter in a count or an order moves on to the next field, like in a spreadsheet.
  if (e.key === 'Enter' && e.target.matches('.cl input,[data-ch=po-line]') && !e.target.closest('dialog')) { e.preventDefault(); const all = [...document.querySelectorAll('.cl input,[data-ch=po-line]')], next = all[all.indexOf(e.target) + 1], id = next?.id; e.target.blur(); setTimeout(() => { const n = id ? document.getElementById(id) : document.querySelectorAll('.cl input,[data-ch=po-line]')[all.indexOf(next)]; n?.focus(); n?.select(); }); }
});
addEventListener('hashchange', () => { document.documentElement.dataset.moved = '1'; document.querySelectorAll('dialog[open]').forEach((d) => d.close()); app.render(); });
let rz; const redraw = () => { clearTimeout(rz); rz = setTimeout(() => drawCharts(root), 120); };
addEventListener('resize', redraw); addEventListener('izview', () => { if (app.store) app.render(true); });
acts.skip = () => document.getElementById('main').focus();
acts.reload = () => location.reload();

/* ---------- sign-in ---------- */
let mode = 'in', note = '';
function signView() {
  const T = { in: ['Sign in', 'Sign in'], up: ['Create my account', 'Create account'], forgot: ['New password', 'Send the link'], set: ['Choose a new password', 'Save password'] }[mode];
  root.innerHTML = String(html`<main class="sign"><form data-form="sign" novalidate><div>${raw(window.IZ.mark())}</div><h1>Stocki</h1><h2>${T[0]}</h2>${note && html`<p role="status">${note}</p>`}
    ${mode === 'up' && html`<p class="mu">Use the email address the owner added for you.</p>`}${mode === 'forgot' && html`<p class="mu">We send you a link to choose a new one.</p>`}
    ${mode !== 'set' && field({ label: 'Email', name: 'email', type: 'email', required: true, attrs: 'autocomplete="username"' })}${mode !== 'forgot' && field({ label: 'Password', name: 'password', type: 'password', required: true, attrs: `autocomplete="${mode === 'in' ? 'current' : 'new'}-password"${mode === 'in' ? '' : ' minlength="10"'}`, hint: mode === 'in' ? '' : 'At least 10 characters.' })}
    <p class="err" role="alert" hidden></p><button class="btn main">${T[1]}</button>${mode === 'in' ? html`<button type="button" class="lk" data-act="s-mode" data-m="up">Create my account</button><button type="button" class="lk" data-act="s-mode" data-m="forgot">Forgot the password</button>` : mode !== 'set' && html`<button type="button" class="lk" data-act="s-mode" data-m="in">Back to sign in</button>`}</form></main>`);
  document.title = 'Sign in · Stocki';
}
acts['s-mode'] = (el) => { mode = el.dataset.m; note = ''; signView(); root.querySelector('input').focus(); };
async function sign(form) {
  const v = { ...values(form), password: form.elements.password?.value }, err = form.querySelector('.err'), btn = form.querySelector('.btn'), back = location.origin + location.pathname; err.hidden = true; btn.disabled = true;
  try {
    const bad = form.querySelector(':invalid'); if (bad) { bad.focus(); throw new Error(bad.name === 'email' ? 'Enter your email address.' : 'The password needs at least 10 characters.'); }
    if (mode === 'forgot') { await app.cloud.recover(v.email, back); mode = 'in'; note = 'If this address has an account, a link is on its way.'; signView(); return; }
    if (mode === 'set') { await app.cloud.setPassword(v.password); mode = 'in'; await enter(); return; }
    if (mode === 'up' && !await app.cloud.signUp(v.email, v.password, back)) { mode = 'in'; note = 'Check your email and open the link to confirm your address. Then sign in.'; signView(); return; }
    if (mode === 'in') await app.cloud.signIn(v.email, v.password);
    await enter();
  } catch (e) { err.textContent = e.code === 'invalid_credentials' ? 'Email or password is wrong.' : e.code === 'email_not_confirmed' ? 'Open the link in the confirmation email first.' : e.message; err.hidden = false; btn.disabled = false; }
}
acts.signin = () => { leave(); mode = 'in'; note = 'Sign in again. Unsent changes are kept on this device.'; signView(); };
acts.signout = () => {
  const out = async () => { await app.store.wipe(); await kv.del(`me:${app.cloud.email}`); await app.cloud.signOut(); location.hash = ''; location.reload(); };
  if (app.store.waiting) dialog({ title: 'Sign out?', body: html`<p>Some changes were not sent yet. They are lost if you sign out now.</p>`, ok: 'Sign out anyway', danger: true, submit: out }); else out();
};
async function enter() {
  let me = null; const mail = app.cloud.email;
  try { me = await app.cloud.me(); await kv.set(`me:${mail}`, me); } catch (e) {
    if (e.status === 401) { note = 'Your sign-in expired.'; signView(); return; }
    me = await kv.get(`me:${mail}`);                    // no connection: carry on with what this device knows
    if (!me) { note = e.message; signView(); return; }
  }
  if (!me) { await app.cloud.signOut(); note = `${mail} is not on a team yet. Ask the owner to add this address, then sign in.`; signView(); return; }
  await claim(`stocki:${mail}`);
  await open(createStore({ kv, cloud: app.cloud, key: `live:${mail}`, me, onChange, onNotice }));
  app.store.sync();
}
function leave() { app.store?.stop(); app.store = null; document.querySelectorAll('dialog[open]').forEach((d) => d.close()); }
/** One tab at a time works with the live data. Two would overwrite each other's unsent changes. */
let free = null, claimed = '';
function elsewhere() {
  root.innerHTML = String(html`<main class="sign"><form><div>${raw(window.IZ.mark())}</div><h1>Stocki</h1><h2>Open in another tab</h2><p class="mu">Stocki works in one tab at a time, so that nothing gets lost.</p><button type="button" class="btn main" data-act="here">Use it here</button></form></main>`);
  document.title = 'Stocki';
}
function claim(name) {
  if (free && claimed === name || !navigator.locks) return Promise.resolve();
  free?.(); free = null; claimed = name;
  return new Promise((ok) => {
    let mine = false; const stop = new AbortController();
    const hold = () => { mine = true; clearTimeout(wait); return new Promise((r) => { free = r; ok(); }); };
    const lost = () => { if (!mine) return; free = null; leave(); elsewhere(); };       // taken over by a tab that got no answer
    const wait = setTimeout(elsewhere, 400);
    navigator.locks.request(name, { signal: stop.signal }, hold).catch(lost);
    acts.here = () => {
      if (mine) { enter(); return; }
      tabs?.postMessage('release');
      setTimeout(() => { if (!mine) { stop.abort(); navigator.locks.request(name, { steal: true }, hold).catch(lost); } }, 3000);
    };
  });
}
const release = () => { if (!free) return; leave(); elsewhere(); acts.here = () => { enter(); tabs?.postMessage('release'); }; const f = free; free = null; setTimeout(f, 200); };

/* ---------- start ---------- */
let pend = 0;
function onChange(kind) {
  if (kind === 'status') { const s = document.getElementById('sync'); if (s) s.innerHTML = String(syncPill()); return; }
  app.version++; later();
}
/** Redraws soon, but never between pressing and releasing the mouse: the button under it would be replaced and the click lost. */
let down = false;
function later() { if (!pend && !down) pend = requestAnimationFrame(() => { pend = 0; if (down) return; drawn = app.version; app.render(true); }); }
let drawn = 0;
addEventListener('pointerdown', () => { down = true; }, true);
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { setTimeout(() => { down = false; if (app.store && drawn !== app.version) later(); }, 30); }, true);
const onNotice = (t, tone) => toast(t, { tone });
async function open(store) { await store.load(); app.store = store; app.version++; app.render(); }
async function start() {
  if (cfg.url && cfg.anonKey) {
    app.cloud = createCloud(cfg);
    if (tabs) tabs.onmessage = (e) => { if (e.data === 'release') release(); };
    let link = null; try { link = await app.cloud.fromLink(location.hash); } catch { link = { error: 'This link no longer works. Ask for a new one.' }; }
    if (link) history.replaceState(null, '', location.pathname);
    if (link?.type === 'recovery') { mode = 'set'; signView(); } else if (link?.error) { note = link.error; signView(); } else if (app.cloud.signedIn) await enter(); else signView();
    const soon = () => { if (document.visibilityState === 'visible') app.store?.sync(); };
    setInterval(soon, 15000); addEventListener('online', soon); document.addEventListener('visibilitychange', soon);
  } else {
    const store = createStore({ kv, key: 'demo', me: { name: 'You', email: '', role: 'owner' }, onChange: (k) => { onChange(k); }, onNotice });
    if (!await store.load()) await store.replace((await import('./demo.js')).demo());
    const commit = store.commit; store.commit = (a) => { const p = commit(a); p.then(() => tabs?.postMessage('saved')); return p; };
    if (tabs) tabs.onmessage = async (e) => { if (e.data === 'saved') { await store.load(); onChange('data'); } };
    app.store = store; app.version++; app.render();
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
start().catch((e) => { console.error(e); root.innerHTML = '<p class="boot">Stocki could not start. Load the page again.</p>'; });
