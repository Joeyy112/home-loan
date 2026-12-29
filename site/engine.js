// คำนวณเงินกู้แบบลดต้นลดดอก คิดดอกเบี้ยรายวัน (365 วัน) ตามวิธีในเอกสารแนบท้ายสัญญา
// ใช้ร่วมกันทั้งหน้าเว็บและบอท ไม่มีข้อมูลส่วนตัวในไฟล์นี้
export const day = iso => { const t = Date.parse(iso + 'T00:00:00Z'); if (Number.isNaN(t)) throw Error('วันที่ไม่ถูกต้อง: ' + iso); return t / 864e5 };
export const iso = d => new Date(d * 864e5).toISOString().slice(0, 10);
export const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
export const today = (tz = 'Asia/Bangkok') => new Date().toLocaleDateString('en-CA', { timeZone: tz });
export function addMonths(isoDate, k) {
  const [y, m, d] = isoDate.split('-').map(Number), t = y * 12 + m - 1 + k, Y = Math.floor(t / 12), M = t % 12;
  const last = new Date(Date.UTC(Y, M + 1, 0)).getUTCDate();
  return `${Y}-${String(M + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
export const dueOf = (loan, n) => n <= 0 ? loan.draw : addMonths(loan.firstDue, n - 1);
export const tierOf = (loan, n) => loan.tiers.find(t => n >= t.from && (t.to == null || n <= t.to)) || loan.tiers.at(-1);
export const minOf = (loan, n) => tierOf(loan, n).min;
export const maxN = loan => loan.years * 12;
// งวดแรกที่วันครบกำหนดยังไม่ผ่านวัน d (วันครบกำหนดพอดีนับเป็นงวดนั้น)
export function periodOf(loan, d) {
  const [y, m] = iso(d).split('-').map(Number), [fy, fm] = loan.firstDue.split('-').map(Number);
  let n = Math.max(1, (y - fy) * 12 + m - fm + 1);
  while (n > 1 && day(dueOf(loan, n - 1)) >= d) n--;
  while (day(dueOf(loan, n)) < d) n++;
  return n;
}
const sorted = hist => [...hist].sort((a, b) => a.from < b.from ? -1 : 1);
export const mrrOn = (hist, d) => { const h = sorted(hist); let v = h[0].mrr; for (const x of h) if (day(x.from) <= d) v = x.mrr; return v };
export const rateOf = (loan, n, mrr) => { const t = tierOf(loan, n); return t.fixed ?? Math.round((mrr + t.spread) * 1e6) / 1e6 };

export const open = loan => ({ d: day(loan.draw), bal: loan.principal, owed: 0, interest: 0, paid: 0 });
// ดอกเบี้ยที่เกิดจากวัน s.d ถึงวัน d แบ่งช่วงเมื่อขึ้นงวดใหม่หรือ MRR เปลี่ยน
function accrue(loan, hist, s, d) {
  if (d <= s.d) return 0;
  let a = s.d, sum = 0;
  while (a < d) {
    const n = periodOf(loan, a + 1);
    let b = Math.min(d, day(dueOf(loan, n)));
    for (const h of hist) { const c = day(h.from); if (c > a && c < b) b = c }
    sum += s.bal * rateOf(loan, n, mrrOn(hist, a)) / 100 * (b - a) / 365;
    a = b;
  }
  const i = r2(sum); s.d = d; s.owed = r2(s.owed + i); s.interest = r2(s.interest + i);
  return i;
}
// ตัดดอกเบี้ยก่อน ที่เหลือตัดเงินต้น
function pay(s, amount) {
  const toI = r2(Math.min(amount, s.owed)), toP = r2(Math.min(amount - toI, s.bal));
  s.owed = r2(s.owed - toI); s.bal = r2(s.bal - toP); s.paid = r2(s.paid + toI + toP);
  return { toI, toP, over: r2(amount - toI - toP) };
}
const byDate = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || 0) - (b.at || 0);
// เดินบัญชีจากรายการที่จ่ายจริง
export function run(loan, hist, payments, until) {
  const s = open(loan), rows = [], paidN = {};
  for (const p of [...payments].sort(byDate)) {
    const before = s.bal, i = accrue(loan, hist, s, day(p.date)), c = pay(s, p.amount), n = p.n || periodOf(loan, day(p.date));
    paidN[n] = r2((paidN[n] || 0) + p.amount);
    rows.push({ ...p, n, before, accrued: i, ...c, bal: s.bal, owed: s.owed });
  }
  if (until != null) accrue(loan, hist, s, until);
  return { s, rows, paidN };
}
// คาดการณ์ต่อจากสถานะ s โดยจ่าย payFn(n) ทุกวันครบกำหนด ใช้ MRR ล่าสุดไปตลอด
export function project(loan, hist, s0, paidN, payFn, limit = maxN(loan)) {
  const s = { ...s0 }, rows = [];
  // วันครบกำหนดตรงกับวันนี้และยังจ่ายไม่ครบ ให้นับงวดนั้นด้วย
  let n = periodOf(loan, s.d); if (day(dueOf(loan, n)) <= s.d && (s0.bal === loan.principal && day(loan.draw) === s.d || (paidN[n] || 0) >= payFn(n))) n++;
  const start = n;
  for (; n <= limit && s.bal + s.owed > 0; n++) {
    const date = dueOf(loan, n), i = accrue(loan, hist, s, day(date));
    const want = Math.max(0, r2(payFn(n) - (paidN[n] || 0)));
    const c = pay(s, Math.min(want, r2(s.bal + s.owed)));
    rows.push({ n, date, amount: r2(c.toI + c.toP), accrued: i, ...c, bal: s.bal, owed: s.owed });
  }
  const done = s.bal + s.owed <= 0;
  return { s, rows, done, endN: done ? (rows.at(-1)?.n ?? start - 1) : null, endDate: done ? (rows.at(-1)?.date ?? iso(s0.d)) : null };
}
export const planMin = (loan, hist) => project(loan, hist, open(loan), {}, n => minOf(loan, n));
// ยอดเงินต้นของแผนหนึ่ง ณ วัน d
export const balAt = (loan, rows, d) => { let b = loan.principal; for (const r of rows) { if (day(r.date) > d) break; b = r.bal } return b };

// วันสำคัญเรื่องลดดอกเบี้ย
export function milestones(loan) {
  return {
    promo: addMonths(loan.draw, 12),                 // ยื่นขอรีเทนชันตามโปร "อยู่ครบ 1 ปี"
    free: addMonths(loan.signed, 12 * loan.feeYears), // พ้นค่าปรับรีไฟแนนซ์
    jump: dueOf(loan, tierLast(loan).from - 1),      // ดอกเบี้ยเริ่มขึ้น
  };
}
const tierLast = loan => loan.tiers.at(-1);
// เทียบข้อเสนอใหม่กับอยู่แบบเดิม ช่วง months เดือนข้างหน้า จ่ายเท่ากันทุกเดือน
export function compareOffer(loan, hist, s0, { rate, cost = 0, months = 36, from }) {
  const s = { ...s0 }; if (from != null && from > s.d) accrue(loan, hist, s, from);
  const a = { ...s, interest: 0, owed: 0 }, b = { ...s, interest: 0, owed: 0 }; let n = periodOf(loan, s.d); if (day(dueOf(loan, n)) <= s.d) n++;
  const alt = { ...loan, tiers: [{ from: 1, to: null, fixed: rate, min: 0 }] };
  for (let k = 0; k < months; k++, n++) {
    const d = day(dueOf(loan, n)), m = minOf(loan, n);
    accrue(loan, hist, a, d); pay(a, Math.min(m, a.bal + a.owed)); accrue(alt, hist, b, d); pay(b, Math.min(m, b.bal + b.owed));
  }
  return { stay: a.interest, move: b.interest, cost, save: r2(a.interest - b.interest - cost) };
}
