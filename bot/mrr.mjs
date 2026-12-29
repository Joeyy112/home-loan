// ดึง MRR จากหน้าเว็บ LH Bank แล้วส่งเข้า Telegram วันละครั้ง
// ความลับอยู่ใน GitHub Secrets เท่านั้น และไม่พิมพ์ข้อมูลส่วนตัวลง log เพราะ log ของ repo สาธารณะใครก็เปิดดูได้
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { day, iso, today, addMonths, periodOf, rateOf, mrrOn, milestones, dueOf } from '../site/engine.js';

const env = process.env, FILE = env.MRR_FILE || fileURLToPath(new URL('../site/data/mrr.json', import.meta.url));
const TG = env.TELEGRAM_API || 'https://api.telegram.org', wait = ms => new Promise(r => setTimeout(r, ms));
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const thai = d => { const [y, m, q] = d.split('-').map(Number); return `${q} ${MON[m - 1]} ${y + 543}` };
const pct = x => x.toFixed(2) + '%';

export function parse(html) {
  const get = k => { const m = html.match(new RegExp(`<td[^>]*>\\s*${k}\\s*</td>\\s*<td[^>]*>\\s*([\\d.]+)\\s*%?\\s*</td>`, 'i')); const v = m ? Number(m[1]) : NaN; if (!(v > 2 && v < 20)) throw Error('อ่านค่า ' + k + ' จากหน้าเว็บไม่ได้'); return v };
  const i = html.indexOf('อัตราดอกเบี้ยสินเชื่อปัจจุบัน'), m = i < 0 ? null : html.slice(i, i + 1500).match(/วันที่มีผล\s*:\s*(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) throw Error('อ่านวันที่มีผลจากหน้าเว็บไม่ได้');
  return { mrr: get('MRR'), mlr: get('MLR'), mor: get('MOR'), from: `${m[3] - 543}-${m[2]}-${m[1]}` };
}
export async function fetchRate(url, tries = 4, gap = 15000) {
  let last;
  for (let k = 0; k < tries; k++) {
    if (k) await wait(gap);
    try { const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; mrr-daily/1.0)', 'accept-language': 'th' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error('HTTP ' + r.status); return parse(await r.text()) } catch (e) { last = e }
  }
  throw last;
}
// ใส่อัตราใหม่ลงประวัติ คืนค่าอัตราเดิมถ้ามีการเปลี่ยน
export function merge(old, now) {
  const same = old.history.at(-1), changed = now.mrr !== same.mrr;
  const history = changed ? [...old.history.filter(h => h.from < now.from), { from: now.from, mrr: now.mrr }] : old.history;
  return { next: { ...old, ...now, history }, before: changed ? same.mrr : null };
}
// เรื่องที่ต้องเตือนในช่วง (after, until] เผื่อวันไหนบอทไม่ได้ทำงาน
export function alerts(loan, mrr, after, until) {
  const m = milestones(loan), hit = d => day(d) > day(after) && day(d) <= day(until), free = day(m.free), L = [];
  if (hit(m.promo)) L.push(`📌 กู้ครบ 1 ปีแล้ว ยื่นขอลดดอกเบี้ย (รีเทนชัน) กับ LH Bank ตามโปรได้\n` + (mrr > loan.mrrAtSign ? 'MRR ตอนนี้สูงกว่าวันเซ็นสัญญา เข้าเงื่อนไขข้อนี้ของโปร' : `แต่โปรระบุว่า MRR ต้องสูงกว่าวันเซ็นสัญญา (${pct(loan.mrrAtSign)}) ตอนนี้ยังไม่เข้าเงื่อนไข ลองถามธนาคารดูได้`));
  for (const [k, t] of [[90, 'อีก 90 วัน'], [30, 'อีก 30 วัน']]) if (hit(iso(free - k))) L.push(`⏰ ${t} จะพ้นค่าปรับรีไฟแนนซ์ ${loan.feePct}% (${thai(m.free)})\nเริ่มขอข้อเสนอจากธนาคารอื่น และถามรีเทนชันกับ LH Bank ไว้เทียบกัน`);
  if (hit(m.free)) L.push(`🎉 ครบ ${loan.feeYears} ปีแล้ว รีไฟแนนซ์ได้โดยไม่เสียค่าปรับ ${loan.feePct}%\nหรือขอรีเทนชันกับ LH Bank ก็ได้ ถ้าไม่ทำอะไร ดอกเบี้ยจะขึ้นเป็นราว ${pct(rateOf(loan, loan.tiers.at(-1).from, mrr))}`);
  if (hit(addMonths(m.free, 1)) || hit(addMonths(m.free, 2))) L.push('🔔 ถ้ายังไม่ได้รีไฟแนนซ์หรือรีเทนชัน ตอนนี้ทำได้แล้วและไม่มีค่าปรับ');
  return L;
}
export function message({ rate, before, loan, date, error, known, list = [] }) {
  const L = [`🏦 MRR LH Bank · ${thai(date)}`];
  if (error) L.push(`วันนี้เปิดหน้าเว็บธนาคารไม่สำเร็จ`, `ค่าล่าสุดที่รู้ ${pct(known.mrr)} (ตรวจเมื่อ ${thai(known.checked)})`, known.source);
  else {
    L.push(`${pct(rate.mrr)} ต่อปี`);
    L.push(before == null ? `เท่าเดิม มีผลตั้งแต่ ${thai(rate.from)}` : `${rate.mrr > before ? '🔺 ขึ้น' : '🔻 ลง'}จาก ${pct(before)} มีผล ${thai(rate.from)}`);
  }
  if (loan) {
    const mrr = (rate || known).mrr, d = Math.max(day(date), day(loan.draw) + 1), n = periodOf(loan, d), now = rateOf(loan, n, mrr), t = loan.tiers.find(x => x.from > n && rateOf(loan, x.from, mrr) !== now);
    L.push('', `ดอกเบี้ยบ้านตอนนี้ ${pct(now)}`); if (t) L.push(`ตั้งแต่ ${thai(dueOf(loan, t.from - 1))} จะเป็น ${pct(rateOf(loan, t.from, mrr))}`);
  }
  for (const a of list) L.push('', a);
  return L.join('\n');
}
async function tg(method, body) {
  let r; try { r = await fetch(`${TG}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }) } catch { throw Error('ต่อ Telegram ไม่ได้') }
  const j = await r.json().catch(() => ({})); if (!j.ok) throw Error('Telegram ปฏิเสธ: ' + (j.description || r.status)); return j.result;
}
async function send(text) { for (let k = 0; ; k++) try { return await tg('sendMessage', { chat_id: env.TELEGRAM_CHAT_ID, text, link_preview_options: { is_disabled: true } }) } catch (e) { if (k >= 2 || /ปฏิเสธ/.test(e.message)) throw e; await wait(5000) } }

export async function main() {
  if (!env.TELEGRAM_BOT_TOKEN) { // ยังไม่ตั้งค่า: ลองอ่านหน้าเว็บธนาคารให้รู้ว่าเข้าได้ไหม
    try { console.log('อ่านหน้าเว็บธนาคารได้ MRR ' + (await fetchRate(JSON.parse(fs.readFileSync(FILE, 'utf8')).source, 2, 5000)).mrr) } catch (e) { console.log('อ่านหน้าเว็บธนาคารไม่ได้: ' + e.message) }
    throw Error('ยังไม่ได้ใส่ Secret ชื่อ TELEGRAM_BOT_TOKEN');
  }
  if (!env.TELEGRAM_CHAT_ID) { // ตั้งค่าครั้งแรก: ตอบเลขแชตกลับไปในแชตของคนที่ทักบอท
    const ids = [...new Set((await tg('getUpdates', {})).map(u => u.message?.chat).filter(c => c?.type === 'private').map(c => c.id))];
    for (const id of ids) await tg('sendMessage', { chat_id: id, text: `เลขแชตของคุณคือ ${id}\nนำไปใส่ใน GitHub Secret ชื่อ TELEGRAM_CHAT_ID` });
    console.log(ids.length ? 'ส่งเลขแชตเข้า Telegram แล้ว' : 'ยังไม่มีใครทักบอท ให้พิมพ์ /start หาบอทก่อนแล้วสั่งรันใหม่'); return;
  }
  const auto = env.GITHUB_EVENT_NAME === 'schedule', old = JSON.parse(fs.readFileSync(FILE, 'utf8')), date = env.TEST_DATE || today();
  if (auto && old.sent === date) { console.log('วันนี้ส่งไปแล้ว'); return }
  let loan = null; if (env.LOAN) try { loan = JSON.parse(env.LOAN) } catch { console.log('Secret ชื่อ LOAN อ่านไม่ได้ จะส่งเฉพาะ MRR') }
  let rate, error; try { rate = await fetchRate(old.source, 4, Number(env.RETRY_MS ?? 15000)) } catch (e) { error = e.message; console.log('ดึง MRR ไม่ได้: ' + error) }
  if (auto && !env.NO_WAIT) { const [h, m, s] = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok' }).split(':').map(Number), left = 7 * 3600 - (h * 3600 + m * 60 + s); if (left > 0 && left < 3600) await wait(left * 1000) }
  const { next, before } = rate ? merge(old, rate) : { next: { ...old }, before: null };
  const list = loan ? alerts(loan, next.mrr, old.sent || iso(day(date) - 1), date) : [];
  await send(message({ rate, before, loan, date, error, known: old, list }));
  if (rate) next.checked = date;
  if (auto) next.sent = date;
  fs.writeFileSync(FILE, JSON.stringify(next, null, 2) + '\n'); console.log('ส่งแล้ว ' + (rate ? 'MRR ' + rate.mrr : 'แบบแจ้งว่าดึงไม่ได้'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exit(1) });
