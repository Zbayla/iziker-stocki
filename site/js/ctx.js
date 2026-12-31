/* What all screens share: the current data, what this person may do, and saving. */
import * as C from './core.js';
import { toast } from './ui.js';

export const acts = {}, inputs = {}, changes = {};      // data-act (click), data-in (typing), data-ch (change)
let cache = null, cacheKey = '';
export const app = {
  store: null, cloud: null, render() {}, version: 0,
  get state() { return this.store.state; },
  get me() { return this.store.me; },
  get by() { return this.me.name; },
  /** Recalculated only after a change, or when the day changes. */
  get ov() {
    const k = `${this.version}|${C.dayKey(Date.now())}`;
    if (k !== cacheKey) { cache = C.overview(this.state); cacheKey = k; }
    return cache;
  },
  get places() { return Object.values(this.state.locations).filter((l) => !l.off).sort((a, b) => a.name.localeCompare(b.name)); },
  get cats() { return [...new Set(Object.values(this.state.items).filter((i) => !i.off).map((i) => i.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b)); },
  can(what) { return C.can(this.me.role, what); },
  ctx() { return { proj: this.ov.proj, items: this.state.items, allowNegative: this.ov.settings.allowNegative, by: this.by }; },
  save(action) { return this.store.commit(action); },
  put(coll, data, held = {}) { return this.save({ docs: [{ coll, id: data.id, ...held, data }] }); },
  /** The version a form was opened with. Saving with it fails when somebody changed the same thing meanwhile. */
  hold(coll, id) { return id ? { coll, id, base: this.store.rev(coll, id) } : {}; },
  /** Records movements and offers to take them back. */
  record(entry, text) {
    const moves = C.record({ by: this.by, ...entry }, this.ctx());
    this.save({ moves }); this.saved(text, moves[0].ref);
    return moves;
  },
  saved(text, ref) { toast(text, this.can('undo') ? { action: 'Undo', run: () => this.undo(ref) } : {}); },
  undo(ref) {
    try {
      const group = this.state.moves.filter((m) => m.ref === ref), rev = C.undo(group, this.state.moves, { by: this.by });
      const po = rev[0].po && this.state.pos[rev[0].po];
      this.save({ moves: rev, docs: po ? [{ coll: 'pos', id: po.id, data: C.unreceive(po, rev) }] : [] });
      toast('Undone. Both entries stay in the activity list.');
    } catch (e) { toast(e.message, { tone: 'bad' }); }
  },
  item(id) { return this.state.items[id] || { id, name: 'Removed item', unit: '' }; },
  place(id) { return this.state.locations[id]?.name || 'Removed place'; },
  supplier(id) { return this.state.suppliers[id]?.name || 'No supplier'; },
};
export const go = (h) => { if (location.hash === h) app.render(); else location.hash = h; };
/** Finds items by name, code or barcode. An exact code comes first. */
export function findItems(text, { limit = 50 } = {}) {
  const t = text.trim().toLowerCase(), words = t.split(/\s+/);
  const all = app.ov.rows.filter(({ item: i }) => { const h = `${i.name} ${i.sku || ''} ${i.barcode || ''} ${i.cat || ''}`.toLowerCase(); return words.every((w) => h.includes(w)); });
  const exact = (r) => (r.item.barcode || '').toLowerCase() === t || (r.item.sku || '').toLowerCase() === t;
  return all.sort((a, b) => exact(b) - exact(a) || b.item.name.toLowerCase().startsWith(t) - a.item.name.toLowerCase().startsWith(t)).slice(0, limit);
}
export const isCode = (row, text) => [row.item.barcode, row.item.sku].some((c) => c && c.toLowerCase() === text.trim().toLowerCase());
