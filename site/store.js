// ที่เก็บข้อมูล: ในเครื่องนี้ หรือ Supabase ถ้าตั้งค่าไว้ใน config.js
const C = window.LOAN_CONFIG || {}, U = (C.url || '').replace(/\/$/, ''), K = C.key || '';
export const cloud = !!(U && K);
const LK = 'loan-data-v1', SK = 'loan-session-v1';
const fail = (code, m) => Object.assign(Error(m || code), { code });

function local() {
  let D = { loan: null, pays: [] }, cb = () => { };
  const read = () => { try { const j = JSON.parse(localStorage.getItem(LK)); if (j) D = { loan: j.loan || null, pays: j.pays || [] } } catch { } return D };
  const write = d => { try { localStorage.setItem(LK, JSON.stringify(d)) } catch { throw fail('full', 'เครื่องนี้ไม่ยอมให้บันทึกข้อมูล') } D = d };
  addEventListener('storage', e => { if (e.key === LK) cb(read()) });
  return {
    start: async f => { cb = f; navigator.storage?.persist?.().catch(() => { }); f(read()) },
    saveLoan: async loan => { read(); write({ ...D, loan }); cb(D) },
    savePay: async p => { read(); write({ ...D, pays: [...D.pays.filter(x => x.id !== p.id), p] }); cb(D) },
    delPay: async id => { read(); write({ ...D, pays: D.pays.filter(x => x.id !== id) }); cb(D) },
  };
}
function remote() {
  let ses = null, busy = null, cb = () => { }, ask = () => { }, on = false; try { ses = JSON.parse(localStorage.getItem(SK)) } catch { }
  const keep = s => { ses = s; s ? localStorage.setItem(SK, JSON.stringify(s)) : localStorage.removeItem(SK) };
  async function auth(type, body) {
    let r; try { r = await fetch(`${U}/auth/v1/token?grant_type=${type}`, { method: 'POST', headers: { apikey: K, 'content-type': 'application/json' }, body: JSON.stringify(body) }) } catch { throw fail('offline') }
    const j = await r.json().catch(() => ({})); if (!r.ok) throw fail(r.status >= 500 || r.status === 429 ? 'offline' : 'denied');
    keep({ a: j.access_token, r: j.refresh_token, x: Date.now() + (j.expires_in || 3600) * 1000 });
  }
  const token = async force => {
    if (!ses) { ask(); throw fail('signin') } if (!force && ses.x - Date.now() > 60000) return ses.a;
    return busy ??= (async () => { try { const o = JSON.parse(localStorage.getItem(SK) || 'null'); if (o && o.r !== ses.r && o.x - Date.now() > 60000) { ses = o; return ses.a } await auth('refresh_token', { refresh_token: ses.r }); return ses.a } catch (e) { if (e.code === 'denied') { keep(null); ask(); throw fail('signin') } throw e } finally { busy = null } })();
  };
  async function call(path, body, again) {
    const t = await token(again); let r; try { r = await fetch(U + path, { method: body ? 'POST' : 'GET', headers: { apikey: K, authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }) } catch { throw fail('offline') }
    if (r.status === 401 && !again) return call(path, body, true); if (!r.ok) throw fail(r.status >= 500 ? 'offline' : 'refused'); return r.json();
  }
  const pull = async () => { const L = await call('/rest/v1/docs?select=col,id,data&deleted=is.false&col=in.(loan,pays)&limit=1000'); cb({ loan: L.find(x => x.col === 'loan')?.data || null, pays: L.filter(x => x.col === 'pays').map(x => ({ ...x.data, id: x.id })) }) };
  const beat = () => { if (on && ses && !document.hidden) pull().catch(() => { }) };
  const put = async (n, b) => { const r = await call('/rest/v1/rpc/' + n, b); if (!(Array.isArray(r) ? r.length : r)) throw fail('refused'); await pull().catch(() => { }) };
  return {
    start: async (f, signin) => { cb = f; ask = signin; if (!ses) { ask(); return } await pull(); if (!on) { on = true; setInterval(beat, 20000); addEventListener('visibilitychange', beat); addEventListener('online', beat) } },
    signIn: async (email, password) => { await auth('password', { email, password }); if (await call('/rest/v1/rpc/is_member', {}) !== true) { keep(null); throw fail('member') } },
    signOut: async () => { try { await fetch(U + '/auth/v1/logout?scope=local', { method: 'POST', headers: { apikey: K, authorization: 'Bearer ' + ses?.a } }) } catch { } keep(null); location.reload() },
    saveLoan: loan => put('doc_set', { p_col: 'loan', p_id: 'main', p_data: loan }),
    savePay: ({ id, ...d }) => put('doc_set', { p_col: 'pays', p_id: id, p_data: d }),
    delPay: id => put('doc_delete', { p_col: 'pays', p_id: id }),
  };
}
export const store = cloud ? remote() : local();
