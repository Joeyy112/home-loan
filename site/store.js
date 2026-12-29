// ที่เก็บข้อมูล: ในเครื่องนี้ หรือ Supabase ถ้าตั้งค่าไว้ใน config.js
const C = window.LOAN_CONFIG || {}, U = (C.url || '').replace(/\/$/, ''), K = C.key || '';
export const cloud = !!(U && K);
const LK = 'loan-data-v1', SK = 'loan-lock-v1';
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
  const IDLE = 5 * 60000; let tok = null, cb = () => { }, ask = () => { }, on = false;
  const mark = () => { try { tok ? sessionStorage.setItem(SK, JSON.stringify({ t: tok, at: Date.now() })) : sessionStorage.removeItem(SK) } catch { } };
  try { const o = JSON.parse(sessionStorage.getItem(SK)); if (o && Date.now() - o.at < IDLE) tok = o.t } catch { }
  async function rpc(name, body = {}) {
    let r; try { r = await fetch(`${U}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: K, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }) } catch { throw fail('offline') }
    const j = await r.json().catch(() => null); if (r.ok) return j;
    if (j?.code === '28000') { tok = null; mark(); ask(); throw fail('signin') } throw fail(r.status >= 500 || r.status === 429 ? 'offline' : 'refused');
  }
  const call = (name, body) => { if (!tok) { ask(); throw fail('signin') } return rpc(name, { p_token: tok, ...body }) };
  const pull = async () => { const t = tok, L = await call('loan_get'); if (tok !== t) return; mark(); cb({ loan: L.find(x => x.col === 'loan')?.data || null, pays: L.filter(x => x.col === 'pays').map(x => ({ ...x.data, id: x.id })) }) };
  const beat = () => { if (tok && !document.hidden) pull().catch(() => { }) };
  const put = async (n, b) => { if (await call(n, b) !== true) throw fail('refused'); await pull().catch(() => { }) };
  const got = j => { if (j?.token) { tok = j.token; mark() } return j };
  let away = 0;
  return {
    start: async (f, lock) => {
      cb = f; ask = lock; if (!tok) { ask(); return } await pull(); if (on) return; on = true; setInterval(beat, 20000); addEventListener('online', beat);
      addEventListener('visibilitychange', () => { if (document.hidden) { away = Date.now(); if (tok) mark() } else if (tok && Date.now() - away > IDLE) store.lock(); else beat() });
    },
    pinState: () => rpc('pin_state'), pinSet: async p => got(await rpc('pin_set', { p_pin: p })), pinOpen: async p => got(await rpc('pin_open', { p_pin: p })),
    lock: () => { const t = tok; tok = null; mark(); if (t) rpc('pin_close', { p_token: t }).catch(() => { }); cb({ loan: null, pays: [] }); ask() },
    saveLoan: loan => put('loan_set', { p_col: 'loan', p_id: 'main', p_data: loan }),
    savePay: ({ id, ...d }) => put('loan_set', { p_col: 'pays', p_id: id, p_data: d }),
    delPay: id => put('loan_delete', { p_id: id }),
  };
}
export const store = cloud ? remote() : local();
