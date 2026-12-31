/* Supabase over plain HTTPS: sign-in, sending actions, fetching what is new. No library needed. */
export class CloudError extends Error {
  constructor(message, { status = 0, code = '', network = false } = {}) { super(message); Object.assign(this, { status, code, network }); }
}
const PAGE = 1000;

export function createCloud({ url, anonKey }, { fetch = globalThis.fetch.bind(globalThis), storage = globalThis.localStorage } = {}) {
  const base = url.replace(/\/+$/, ''), KEY = `sb-${new URL(base).hostname.split('.')[0]}-auth-token`;   // same name as Bookings and Restobar use
  const stored = () => { try { return JSON.parse(storage.getItem(KEY) || 'null'); } catch { return null; } };
  let session = stored(), refreshing = null;

  function keep(s) {
    session = s && s.access_token ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600), user: s.user || session?.user || null } : null;
    try { session ? storage.setItem(KEY, JSON.stringify(session)) : storage.removeItem(KEY); } catch { /* private window: signed in until it closes */ }
  }
  async function http(path, { method = 'GET', body, token, headers = {} } = {}) {
    let res, text;
    try {
      res = await fetch(base + path, { method, cache: 'no-store', signal: AbortSignal.timeout(20000),
        headers: { apikey: anonKey, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body) });
      text = await res.text();                         // a connection lost halfway through the answer is still "no connection"
    } catch { throw new CloudError('No connection.', { network: true }); }
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) throw new CloudError(data?.msg || data?.message || data?.error_description || `The server answered with an error (${res.status}).`,
      { status: res.status, code: data?.code || data?.error_code || '', network: res.status >= 500 || res.status === 429 });
    return data;
  }
  async function token() {
    if (!session) throw new CloudError('Sign in again.', { status: 401 });
    if (session.expires_at * 1000 > Date.now() + 60000) return session.access_token;
    // One refresh at a time: the refresh token works once. Another tab or iziker app may have used it already.
    refreshing ||= (async () => {
      const newer = () => { const s = stored(); if (!s?.access_token || s.access_token === session.access_token || s.user?.email !== session.user?.email || s.expires_at * 1000 < Date.now() + 60000) return false; session = s; return true; };
      if (newer()) return;
      try { keep(await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } })); } catch (e) {
        if (e.network) throw e; if (newer()) return;
        keep(null); throw new CloudError('Your sign-in expired.', { status: 401 });
      }
    })().finally(() => { refreshing = null; });
    await refreshing;
    return session.access_token;
  }
  const api = async (path, o = {}) => http('/rest/v1/' + path, { ...o, token: await token() });

  async function pages(table, since, onPage) {
    let seq = since, id = '';
    for (;;) {
      const after = id ? `or=(seq.gt.${seq},and(seq.eq.${seq},id.gt.${encodeURIComponent(`"${id}"`)}))` : `seq=gt.${seq}`;
      const rows = await api(`${table}?select=*&${after}&order=seq.asc,id.asc&limit=${PAGE}`);
      if (!rows.length) return seq;
      onPage(rows); ({ seq, id } = rows[rows.length - 1]);
    }
  }
  return {
    get email() { return session?.user?.email?.toLowerCase() || ''; },
    get signedIn() { return !!session; },
    async signIn(email, password) { keep(await http('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } })); },
    /** Returns true when the person can start at once, false when they must confirm by email first. */
    async signUp(email, password, back) {
      const r = await http(`/auth/v1/signup?redirect_to=${encodeURIComponent(back)}`, { method: 'POST', body: { email, password } });
      if (r?.access_token) { keep(r); return true; } return false;
    },
    recover: (email, back) => http(`/auth/v1/recover?redirect_to=${encodeURIComponent(back)}`, { method: 'POST', body: { email } }),
    /** Links in Supabase emails come back with the session in the address. */
    async fromLink(hash) {
      const p = new URLSearchParams(hash.replace(/^#/, ''));
      if (!p.get('access_token')) return p.get('error_description') ? { error: p.get('error_description') } : null;
      const user = await http('/auth/v1/user', { token: p.get('access_token') });
      keep({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: +p.get('expires_in') || 3600, user });
      return { type: p.get('type') };
    },
    setPassword: async (password) => http('/auth/v1/user', { method: 'PUT', body: { password }, token: await token() }),
    async signOut() { const t = session?.access_token; keep(null); if (t) await http('/auth/v1/logout?scope=local', { method: 'POST', token: t }).catch(() => {}); },
    async me() {
      const mail = session?.user?.email?.toLowerCase();
      const [members, orgs] = await Promise.all([api('stk_members?select=email,name,role&order=created_at'), api('stk_orgs?select=id,name')]);
      const me = members.find((m) => m.email === mail);
      return me ? { ...me, name: me.name || mail, org: orgs[0], members } : null;
    },
    setMember: (email, name, role) => api('rpc/stk_member_set', { method: 'POST', body: { p_email: email, p_name: name, p_role: role } }),
    push: (op) => api('rpc/stk_push', { method: 'POST', body: { p: { docs: op.docs, moves: op.moves.map(toRow) } } }),
    pullDocs: (since, cb) => pages('stk_docs', since, cb),
    pullMoves: (since, cb) => pages('stk_moves', since, (rows) => cb(rows.map(fromRow))),
  };
}
const toRow = (m) => ({ ...m, ts: new Date(m.ts).toISOString() });
export const fromRow = (r) => ({ id: r.id, ts: Date.parse(r.ts), type: r.type, item: r.item, loc: r.loc, qty: +r.qty, cost: r.cost == null ? null : +r.cost, lot: r.lot, exp: r.exp || '',
  ref: r.ref, reason: r.reason, note: r.note, by: r.by_name, ...(r.rev ? { rev: r.rev } : {}), ...(r.po ? { po: r.po } : {}), ...(r.line != null ? { line: r.line } : {}) });
