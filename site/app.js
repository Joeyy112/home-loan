import * as E from './engine.js';
import { store, cloud } from './store.js';
const $ = s => document.querySelector(s), MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const f0 = x => Math.round(x).toLocaleString('en-US'), f2 = x => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), pct = x => x.toFixed(2) + '%';
const thai = d => { const [y, m, q] = d.split('-').map(Number); return `${q} ${MON[m - 1]} ${y + 543}` }, my = d => { const [y, m] = d.split('-').map(Number); return `${MON[m - 1]} ${y + 543}` };
const num = v => { const s = String(v).replace(/[,\s]/g, ''); return /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : NaN };
let M = null, D = { loan: null, pays: [] }, S = null, edit = null, touched = false, more = false;
const L = () => D.loan, H = () => M.history, now = () => E.today(), minP = n => E.minOf(L(), n);
const dur = k => { const y = Math.floor(k / 12), m = k % 12; return [y && `${y} ปี`, m && `${m} เดือน`].filter(Boolean).join(' ') || '0 เดือน' };
function toast(t) { $('#toast').textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').textContent = '', 3500) }
const why = e => ({ offline: 'ต่ออินเทอร์เน็ตไม่ได้ ยังไม่ได้บันทึก ลองอีกครั้ง', signin: 'แอพล็อกแล้ว ใส่รหัสอีกครั้ง', refused: 'ที่เก็บข้อมูลไม่ยอมให้บันทึก' })[e.code] || e.message;

// ---------- คำนวณสถานะ ----------
function scene(pays, until) {
  const r = E.run(L(), H(), pays, until), q = E.project(L(), H(), r.s, r.paidN, minP);
  return { ...r, q };
}
function calc() {
  const t = E.day(now()), start = E.day(L().draw), cur = scene(D.pays.filter(p => E.day(p.date) <= t), t > start ? t : undefined), plan = E.planMin(L(), H());
  const next = (() => { let n = 1; while (n < E.maxN(L()) && (cur.paidN[n] || 0) >= minP(n)) n++; return n })();
  const miss = []; for (let n = 1; n <= E.maxN(L()) && E.day(E.dueOf(L(), n)) < t; n++) if ((cur.paidN[n] || 0) < minP(n)) miss.push(n);
  S = { t, cur, plan, next, miss, closed: cur.s.bal <= 0 };
}
const endText = q => q.endDate ? my(q.endDate) : `ไม่หมดใน ${L().years} ปี`;
const faster = (a, b) => (a.endN ?? E.maxN(L())) - (b.endN ?? E.maxN(L()));

// ---------- หน้าจอ ----------
function draw() {
  const has = !!L(); $('#app').hidden = $('#nav').hidden = !has; $('#empty').hidden = has; $('#lock').hidden = true; if (!has) return;
  calc(); const { cur, plan, next } = S, s = cur.s, paidP = L().principal - s.bal, rate = E.rateOf(L(), E.periodOf(L(), Math.max(S.t, s.d) + 1), M.mrr);
  $('#asof').textContent = 'ณ ' + thai(now()); [$('#bal').textContent, $('#balS').textContent] = [f2(s.bal).slice(0, -3), f2(s.bal).slice(-3) + ' บาท']; $('#prog').style.width = paidP / L().principal * 100 + '%';
  $('#progT').textContent = `จ่ายเงินต้นแล้ว ${f0(paidP)} (${(paidP / L().principal * 100).toFixed(2)}%) · ดอกเบี้ย ${f0(E.r2(s.paid - paidP))}`;
  const due = E.dueOf(L(), next), dd = E.day(due) - S.t; $('#goPay').hidden = S.closed;
  $('#nextT').innerHTML = S.closed ? '<p class="amtN">ปิดหนี้แล้ว</p>' : `<p class="lab">งวดที่ ${next} · ${thai(due)} <b>${dd > 0 ? `อีก ${dd} วัน` : dd === 0 ? 'วันนี้' : `เลยมา ${-dd} วัน`}</b></p><p class="amtN">${f0(minP(next))} <small>บาท ขั้นต่ำ</small></p>`;
  const k = faster(plan, cur.q), save = plan.s.interest - cur.q.s.interest;
  $('#stats').innerHTML = [
    ['ดอกเบี้ยตอนนี้', pct(rate) + ' ต่อปี', `ดอกเบี้ยที่เดินอยู่ถึงวันนี้ ${f2(s.owed)} บาท`],
    ['ถ้าจากนี้จ่ายขั้นต่ำ จะหมด', endText(cur.q), k > 0 ? `เร็วกว่าเดิม ${k} งวด` : `งวดที่ ${cur.q.endN ?? '-'}`],
    ['ประหยัดดอกเบี้ยจากการโปะ', f0(Math.max(0, save)) + ' บาท', 'เทียบกับจ่ายขั้นต่ำทุกงวด'],
  ].map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}<span>${c}</span></dd></div>`).join('');
  notes(); if (!edit) form(); split(); chart(); years(); hist(); what(); refi(); offer(); mins();
  $('#foot').innerHTML = `<p>คิดดอกเบี้ยรายวันตามวิธีในสัญญา อนาคตใช้ MRR ล่าสุด ${pct(M.mrr)} ไปตลอด ยอดจริงให้ยึดใบแจ้งยอดของธนาคาร</p><p>ยังไม่รวมดอกเบี้ยผิดนัดเมื่อจ่ายช้าเกิน 30 วัน และค่าเบี้ยประกัน</p>`;
}
function notes() {
  const N = [], t = S.t, ms = E.milestones(L()), free = E.day(ms.free), promo = E.day(ms.promo);
  if (S.miss.length) { const n = S.miss[0], a = (S.cur.paidN[n] || 0); N.push(`<div class="note"><p>${a ? `งวด ${thai(E.dueOf(L(), n))} บันทึกไว้ ${f0(a)} บาท ยังไม่ถึงขั้นต่ำ ${f0(minP(n))}` : `ยังไม่ได้บันทึกงวด ${thai(E.dueOf(L(), n))}`}${S.miss.length > 1 ? ` และอีก ${S.miss.length - 1} งวด` : ''} ตัวเลขด้านล่างจึงยังไม่ตรง</p>${a ? '' : `<button data-min="${n}">จ่ายขั้นต่ำ ${f0(minP(n))} บาท ตรงวันแล้ว</button>`}</div>`) }
  if (!S.closed) {
    if (t >= free) N.push(`<div class="note good"><p><b>ครบ ${L().feeYears} ปีแล้ว</b> รีไฟแนนซ์ได้โดยไม่เสียค่าปรับ หรือขอรีเทนชันกับ LH Bank <a href="#/refi">เทียบข้อเสนอ</a></p></div>`);
    else if (t >= free - 90) N.push(`<div class="note"><p><b>อีก ${free - t} วันจะพ้นค่าปรับรีไฟแนนซ์</b> เริ่มขอข้อเสนอได้แล้ว <a href="#/refi">เทียบข้อเสนอ</a></p></div>`);
    else if (t >= promo && t < promo + 60) N.push(`<div class="note info"><p>กู้ครบ 1 ปีแล้ว ยื่นขอรีเทนชันตามโปรได้ <a href="#/refi">ดูเงื่อนไข</a></p></div>`);
  }
  const age = t - E.day(M.checked); if (age > 3) N.push(`<div class="note"><p>MRR ไม่ได้อัปเดตมา ${age} วัน บอทอาจหยุดทำงาน</p></div>`);
  $('#notes').innerHTML = N.join('');
}
function periods(sel) { let h = ''; const a = Math.max(1, Math.min(sel, S.next, ...S.miss) - 2), b = Math.min(E.maxN(L()), Math.max(sel, S.next) + 3); for (let n = a; n <= b; n++) h += `<option value="${n}"${n === sel ? ' selected' : ''}>${n} · ${my(E.dueOf(L(), n))}</option>`; return h }
function form(force) {
  const f = $('#pay'); if (touched && !force) { const v = +f.n.value; f.n.innerHTML = periods(v); return }
  const n = S.next; f.amount.value = f0(minP(n)); f.date.value = E.dueOf(L(), n); f.n.innerHTML = periods(n); chips(n);
}
function chips(n) { const m = minP(n), L1 = [...new Set([m, 30000, 40000, 50000].filter(x => x >= m))]; $('#chips').innerHTML = L1.map(x => `<button type="button" data-a="${x}">${x === m ? 'ขั้นต่ำ ' : ''}${f0(x)}</button>`).join('') + '<button type="button" data-d="1">จ่ายวันนี้</button>' }
const cand = () => { const f = $('#pay'); return { id: edit || '_new', date: f.date.value, amount: num(f.amount.value), n: +f.n.value, at: D.pays.find(p => p.id === edit)?.at || Date.now() } };
function split() {
  const c = cand(), out = $('#split'), b = $('#saveBtn'), e = $('#payErr'); e.textContent = ''; e.classList.remove('calm'); b.disabled = true; out.innerHTML = '';
  $('#payH').textContent = edit ? 'แก้รายการที่จ่ายแล้ว' : 'งวดนี้จะจ่ายเท่าไหร่'; $('#cancelEdit').hidden = !edit; b.textContent = edit ? 'บันทึกที่แก้' : 'บันทึกว่าจ่ายแล้ว';
  if (!(c.amount > 0)) { e.textContent = 'ใส่จำนวนเงินเป็นตัวเลข'; return } if (!c.date) { e.textContent = 'เลือกวันที่จ่าย'; return } if (c.date < L().draw) { e.textContent = 'วันที่จ่ายต้องไม่ก่อนวันรับเงินกู้ ' + thai(L().draw); return }
  const others = D.pays.filter(p => p.id !== edit), had = others.filter(p => p.n === c.n).reduce((a, p) => a + p.amount, 0), least = Math.max(0, minP(c.n) - had);
  const A = scene([...others, c]), B = scene(least > 0 ? [...others, { ...c, amount: least }] : others), r = A.rows.find(x => x.id === c.id); if (!r) return;
  const k = faster(B.q, A.q), sv = B.q.s.interest - A.q.s.interest, tot = r.toI + r.toP || 1, extra = E.r2(c.amount - least);
  out.innerHTML = `<div class="bar" aria-hidden="true"><i class="bi" style="flex:${r.toI / tot}"></i>${r.toP > 0 ? `<i class="bp" style="flex:${r.toP / tot}"></i>` : ''}</div><p class="ln"><span><i class="bi"></i>ดอกเบี้ย</span><b>${f2(r.toI)}</b></p><p class="ln"><span><i class="bp"></i>ตัดเงินต้น</span><b>${f2(r.toP)}</b></p><p class="ln"><span>เงินต้นเหลือ</span><b>${f2(r.bal)}</b></p>`
    + (r.owed > 0 ? `<p class="sub">ยังไม่พอดอกเบี้ย เหลือค้างไปงวดหน้า ${f2(r.owed)} บาท</p>` : '') + (r.over > 0 ? `<p class="sub">เกินยอดหนี้ ${f2(r.over)} บาท</p>` : '')
    + (extra > 0 ? `<hr><p class="ln"><span>โปะเกินขั้นต่ำ</span><b>${f2(extra)}</b></p><p class="ln"><span>ประหยัดดอกเบี้ยได้</span><b>${f0(sv)}</b></p><p class="ln"><span>หนี้หมดเร็วขึ้น</span><b>${k > 0 ? k + ' งวด' : 'ไม่ถึง 1 งวด'}</b></p>` : extra < 0 ? `<p class="sub">ต่ำกว่าขั้นต่ำของงวดนี้ ${f2(-extra)} บาท</p>` : '');
  if (c.date > now()) { e.classList.add('calm'); e.textContent = `ยังไม่ถึงวันที่ ${thai(c.date)} ดูผลก่อนได้ ถ้าจ่ายแล้วกด "จ่ายวันนี้"`; return } b.disabled = r.over > 0;
}
function hist() {
  const all = [...S.cur.rows].reverse(), R = more ? all : all.slice(0, 6); $('#hist').innerHTML = R.length ? R.map(r => `<div class="hrow"><b>${thai(r.date)}</b><b class="r">${f2(r.amount)}</b><span class="s">งวดที่ ${r.n} · ดอกเบี้ย ${f2(r.toI)} · เงินต้น ${f2(r.toP)}</span><span class="s r">เหลือ ${f2(r.bal)}</span><div class="act"><button class="plain" data-edit="${r.id}">แก้</button><button class="plain" data-del="${r.id}">ลบ</button></div></div>`).join('') + (all.length > R.length ? `<button class="plain" data-more="1">ดูทั้งหมด ${all.length} รายการ</button>` : '') : `<p class="sub">ยังไม่มีรายการ งวดแรกครบกำหนด ${thai(L().firstDue)}</p>`;
}
function series() { const a = [{ d: E.day(L().draw), bal: L().principal }]; for (const r of S.cur.rows) a.push({ d: E.day(r.date), bal: r.bal }); if (S.t > a.at(-1).d) a.push({ d: S.t, bal: S.cur.s.bal }); for (const r of S.cur.q.rows) a.push({ d: E.day(r.date), bal: r.bal }); return a }
const at = (a, d) => { let b = a[0].bal; for (const x of a) { if (x.d > d) break; b = x.bal } return b };
const LAYER = ['#5b4534', '#6d533e', '#80624a', '#947457', '#a88766', '#bc9b78', '#cfb08c', '#dfc5a3'];
function chart() {
  const box = $('#chart'), W = box.clientWidth; if (!W || !S) return;
  const you = series(), pl = [{ d: E.day(L().draw), bal: L().principal }, ...S.plan.rows.map(r => ({ d: E.day(r.date), bal: r.bal }))], Ht = W < 520 ? 230 : 320, l = 34, r = 8, tp = 30, bt = 26, x0 = pl[0].d, x1 = Math.max(you.at(-1).d, pl.at(-1).d), top = Math.ceil(L().principal / 1e6), X = d => l + (d - x0) / (x1 - x0) * (W - l - r), Y = b => tp + (1 - b / top / 1e6) * (Ht - tp - bt);
  const path = a => a.map((p, i) => (i ? 'L' : 'M') + X(p.d).toFixed(1) + ' ' + Y(p.bal).toFixed(1)).join(''), y0 = +L().draw.slice(0, 4) + 1, y1 = +E.iso(x1).slice(0, 4), step = W < 420 ? 10 : 5, free = E.day(E.milestones(L()).free); let g = '';
  for (let m = 0; m < top; m++) g += `<rect clip-path="url(#land)" x="${l}" width="${W - l - r}" y="${Y((m + 1) * 1e6)}" height="${Y(m * 1e6) - Y((m + 1) * 1e6) - 1}" fill="${LAYER[Math.min(m, LAYER.length - 1)]}"/>`;
  for (let m = 0; m <= top; m += top > 5 ? 2 : 1) g += `<text x="${l - 8}" y="${Y(m * 1e6) + 4}" text-anchor="end">${m ? m + ' ล.' : 0}</text>`;
  for (let y = y0; y <= y1; y += step) g += `<text x="${X(E.day(y + '-01-01'))}" y="${Ht - 6}" text-anchor="${y === y0 ? 'start' : 'middle'}">${y + 543}</text>`;
  if (free > S.t && free < x1) g += `<path d="M${X(free)} 8V${Y(0)}" stroke="#f3e6d0" stroke-dasharray="2 4"/><text class="flag" x="${X(free) + 7}" y="17">ครบ ${L().feeYears} ปี รีไฟแนนซ์ได้</text>`;
  box.innerHTML = `<svg width="${W}" height="${Ht}" role="img" aria-label="เงินต้นคงเหลือ แบบที่คุณจ่ายหมด ${endText(S.cur.q)} จ่ายขั้นต่ำหมด ${endText(S.plan)}"><clipPath id="land"><path d="${path(you)}L${X(you.at(-1).d)} ${Y(0)}L${l} ${Y(0)}Z"/></clipPath>${g}<path d="${path(pl)}" fill="none" stroke="#b9a68e" stroke-width="1.5" stroke-dasharray="5 4"/><path d="${path(you)}" fill="none" stroke="#f3e6d0" stroke-width="2"/><circle cx="${X(S.t)}" cy="${Y(S.cur.s.bal)}" r="5" fill="#e59a5f" stroke="#241d17" stroke-width="2"/><g id="hov" visibility="hidden"><line y1="${tp}" y2="${Ht - bt}" stroke="#f3e6d0"/><circle r="5" fill="#f3e6d0" stroke="#241d17" stroke-width="2"/></g></svg><div class="tip" hidden></div>`;
  const tip = box.querySelector('.tip'), hv = box.querySelector('#hov');
  box.onpointermove = box.onpointerdown = e => { const b = box.getBoundingClientRect(), d = Math.round(x0 + Math.min(1, Math.max(0, ((e.clientX - b.left) / b.width * W - l) / (W - l - r))) * (x1 - x0)), v = at(you, d), px = X(d); hv.setAttribute('visibility', 'visible'); hv.querySelector('line').setAttribute('x1', px); hv.querySelector('line').setAttribute('x2', px); const c = hv.querySelector('circle'); c.setAttribute('cx', px); c.setAttribute('cy', Y(v)); tip.hidden = false; tip.innerHTML = `${my(E.iso(d))}<br>คุณ ${f0(v)}<br>ขั้นต่ำ ${f0(at(pl, d))}`; tip.style.left = Math.min(b.width - tip.offsetWidth, Math.max(0, px / W * b.width + 10)) + 'px' };
  box.onpointerleave = () => { tip.hidden = true; hv.setAttribute('visibility', 'hidden') };
}
new ResizeObserver(() => { const w = $('#chart').clientWidth; if (L() && w && w !== chart.w) { chart.w = w; chart() } }).observe($('#chart'));
function years() {
  const Yr = {}; for (const q of [...S.cur.rows, ...S.cur.q.rows]) { const y = +q.date.slice(0, 4) + 543, o = Yr[y] ??= { a: 0, i: 0, p: 0 }; o.a += q.toI + q.toP; o.i += q.toI; o.p += q.toP; o.b = q.bal }
  $('#years').innerHTML = `<table><tr><th>ปี</th><th>จ่ายรวม</th><th>ดอกเบี้ย</th><th>เงินต้น</th><th>คงเหลือ</th></tr>${Object.entries(Yr).map(([y, o]) => `<tr><td>${y}</td><td>${f0(o.a)}</td><td>${f0(o.i)}</td><td>${f0(o.p)}</td><td>${f0(o.b)}</td></tr>`).join('')}</table>`;
}
function what() {
  const f = $('#what'), a = num(f.amount.value), o = $('#whatOut'); if (!(a > 0)) { o.innerHTML = '<p class="err">ใส่จำนวนเงินเป็นตัวเลข</p>'; return }
  const { s, paidN, q } = S.cur, n0 = S.next, last = f.until.value === 'all' ? E.maxN(L()) : f.until.value === 'tier' ? Math.max(n0, L().tiers.at(-1).from - 1) : n0 + 11, w = E.project(L(), H(), s, paidN, n => n >= n0 && n <= last ? Math.max(a, minP(n)) : minP(n)), z = w.rows.find(r => r.n === last), k = faster(q, w);
  const was = q.s.interest, will = w.s.interest, bar = (t, v, c) => `<div class="cmp"><p><span>${t}</span><b>${f0(v)}</b></p><i class="${c}" style="width:${v / Math.max(was, will, 1) * 100}%"></i></div>`;
  o.innerHTML = `<p class="lab">หนี้หมดเร็วขึ้น</p><p class="win">${k > 0 ? dur(k) : 'ไม่ถึง 1 งวด'}</p><p class="lab">ประหยัดดอกเบี้ย</p><p class="win">${f0(Math.max(0, was - will))} <small>บาท</small></p><h3>ดอกเบี้ยรวมทั้งหมด (บาท)</h3>${bar('ถ้าจ่ายขั้นต่ำต่อไป', was, 'c0')}${bar(`ถ้าจ่ายเดือนละ ${f0(a)}`, will, 'c1')}<div class="out"><p class="ln"><span>หนี้จะหมด</span><b>${endText(w)}</b></p>` + (z ? `<p class="ln"><span>เงินต้นหลังงวดที่ ${last} (${my(z.date)})</span><b>${f0(z.bal)}</b></p>` : '') + '</div>' + (a < minP(Math.min(last, E.maxN(L()))) ? `<p class="sub">งวดที่ขั้นต่ำสูงกว่า ${f0(a)} คิดตามขั้นต่ำ</p>` : '');
}
function refi() {
  const ms = E.milestones(L()), left = E.day(ms.free) - S.t, tl = L().tiers.at(-1), up = E.rateOf(L(), tl.from, M.mrr), ok = M.mrr > L().mrrAtSign;
  const a0 = E.day(L().draw), span = E.day(ms.free) - a0, pos = d => Math.min(100, Math.max(0, (d - a0) / span * 100)), pr = E.day(ms.promo);
  $('#refiHead').innerHTML = (left > 0 ? `<p class="lab">รีไฟแนนซ์ได้โดยไม่เสียค่าปรับในอีก</p><p class="big">${f0(left)} <small>วัน (${thai(ms.free)})</small></p>` : `<p class="lab">ครบ ${L().feeYears} ปีแล้ว</p><p class="big">รีไฟแนนซ์ได้เลย</p>`)
    + `<div class="road"><i style="width:${pos(S.t)}%"></i><b style="left:${pos(S.t)}%"></b><u style="left:${pos(pr)}%"></u></div><div class="marks"><span>รับเงินกู้<br>${my(L().draw)}</span><span style="left:${pos(pr)}%">ขอรีเทนชันได้<br>${my(ms.promo)}</span><span>พ้นค่าปรับ<br>${my(ms.free)}</span></div>`;
  $('#refiTop').innerHTML = (left > 0 ? `<p class="ln"><span>ค่าปรับถ้าทำวันนี้ (${L().feePct}%)</span><b>${f0(S.cur.s.bal * L().feePct / 100)}</b></p>` : `<p class="ln"><span>ค่าปรับรีไฟแนนซ์</span><b>ไม่มีแล้ว</b></p>`)
    + `<p class="ln"><span>ดอกเบี้ยจะเป็น ${pct(up)} ตั้งแต่</span><b>${thai(ms.jump)}</b></p><p class="ln"><span>ค่างวดขั้นต่ำตอนนั้น</span><b>${f0(tl.min)}</b></p><p class="sub">โปร "อยู่ครบ 1 ปี" ยื่นรีเทนชันได้ตั้งแต่ ${thai(ms.promo)} โดย MRR ต้องสูงกว่าวันเซ็น (${pct(L().mrrAtSign)}) ตอนนี้ ${pct(M.mrr)} ${ok ? 'เข้าเงื่อนไขข้อนี้' : 'ยังไม่เข้าเงื่อนไข'}</p>`;
}
function offer() {
  const f = $('#offer'), o = $('#offerOut'), free = E.day(E.milestones(L()).free), from = Math.max(free, S.t); let base = S.cur.s;
  if (free > S.t) { const rows = S.cur.q.rows.filter(r => E.day(r.date) <= free); base = rows.length ? { ...S.cur.s, d: E.day(rows.at(-1).date), bal: rows.at(-1).bal, owed: 0 } : S.cur.s }
  const X = [['รีไฟแนนซ์', 'r1', 'c1'], ['รีเทนชัน', 'r2', 'c2']].map(([t, r, c]) => { const v = Number(f[r].value), k = f[c].value.trim() ? num(f[c].value) : 0; return f[r].value.trim() && v > 0 && v < 20 && k >= 0 ? { t, ...E.compareOffer(L(), H(), base, { rate: v, cost: k, from }) } : null }).filter(Boolean);
  o.innerHTML = X.length ? `<p class="ln"><span>อยู่แบบเดิม ดอกเบี้ย 3 ปี</span><b>${f0(X[0].stay)}</b></p>` + X.map(x => `<p class="ln"><span>${x.t} ดอกเบี้ยรวมค่าใช้จ่าย</span><b>${f0(x.move + x.cost)}<br>${x.save >= 0 ? 'ประหยัด ' : 'แพงกว่า '}${f0(Math.abs(x.save))}</b></p>`).join('') + `<p class="sub">คิดจาก ${thai(E.iso(from))} จ่ายค่างวดเท่ากันทุกแบบ</p>` : '';
}
function mins() { const f = $('#mins'); if (f.contains(document.activeElement)) return; f.innerHTML = L().tiers.map((t, i) => `<label>งวด ${t.from}${t.to ? '–' + t.to : ' เป็นต้นไป'}<input name="m${i}" inputmode="decimal" value="${f0(t.min)}"></label>`).join('') + '<div class="row"><button class="plain box">บันทึกค่างวด</button></div>' }

// ---------- การใช้งาน ----------
$('#pay').addEventListener('input', e => { touched = true; if (e.target.name === 'n') chips(+e.target.value); split() });
$('#chips').onclick = e => { const b = e.target.closest('button'); if (!b) return; touched = true; const f = $('#pay'); if (b.dataset.d) f.date.value = now(); else f.amount.value = f0(+b.dataset.a); split() };
const uid = () => 'p' + [...crypto.getRandomValues(new Uint8Array(10))].map(x => x.toString(16).padStart(2, '0')).join('');
async function guard(btn, fn, box) { if (btn) btn.disabled = true; try { await fn(); return true } catch (e) { if (box) box.textContent = why(e); else toast(why(e)); return false } finally { if (btn) btn.disabled = false } }
$('#pay').onsubmit = async e => { e.preventDefault(); if ($('#saveBtn').disabled) return; const c = cand(); if (c.id === '_new') c.id = uid(); const was = edit; if (await guard($('#saveBtn'), async () => { touched = false; edit = null; try { await store.savePay(c) } catch (x) { touched = true; edit = was; throw x } }, $('#payErr'))) { toast('บันทึกแล้ว'); form(true); split() } };
$('#cancelEdit').onclick = () => { edit = null; touched = false; form(true); split() };
$('#hist').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.more) { more = true; hist(); return } const p = D.pays.find(x => x.id === (b.dataset.edit || b.dataset.del)); if (!p) return;
  if (b.dataset.edit) { edit = p.id; const f = $('#pay'); f.amount.value = p.amount.toLocaleString('en-US'); f.date.value = p.date; f.n.innerHTML = periods(p.n); chips(p.n); split(); scrollTo(0, 0); f.amount.focus({ preventScroll: true }) }
  else if (confirm(`ลบรายการ ${thai(p.date)} จำนวน ${f2(p.amount)} บาท ใช่ไหม`)) { if (edit === p.id) { edit = null; touched = false } if (await guard(b, () => store.delPay(p.id))) toast('ลบแล้ว') }
};
$('#notes').onclick = e => { const n = +e.target.dataset?.min; if (n) guard(e.target, () => store.savePay({ id: uid(), date: E.dueOf(L(), n), amount: minP(n), n, at: Date.now() })) };
$('#what').oninput = e => { const f = $('#what'); if (e.target.name === 'r') f.amount.value = f0(+f.r.value); else if (e.target.name === 'amount' && num(f.amount.value) > 0) f.r.value = num(f.amount.value); what() }; $('#what').onsubmit = e => e.preventDefault(); $('#offer').oninput = offer; $('#offer').onsubmit = e => e.preventDefault();
$('#mins').onsubmit = async e => { e.preventDefault(); const v = L().tiers.map((_, i) => num(e.target['m' + i].value)), m = $('#setMsg'); if (v.some(x => !(x > 0))) { m.textContent = 'ใส่ค่างวดเป็นตัวเลขทุกช่อง'; return } m.textContent = ''; document.activeElement.blur(); if (await guard(null, () => store.saveLoan({ ...L(), tiers: L().tiers.map((t, i) => ({ ...t, min: v[i] })) }), m)) toast('บันทึกค่างวดแล้ว') };
$('#openSet').onclick = () => { $('#where').textContent = cloud ? 'ข้อมูลเก็บในฐานข้อมูลของคุณ เปิดได้จากทุกเครื่องด้วยรหัสเดียวกัน แอพจะล็อกเองเมื่อไม่ได้ใช้เกิน 5 นาที' : 'ข้อมูลเก็บในเครื่องนี้เท่านั้น ล้างข้อมูลเบราว์เซอร์แล้วจะหาย ควรบันทึกไฟล์สำรองทุกเดือน'; $('#out').hidden = !cloud; $('#backup').disabled = !L(); $('#set').showModal() };
$('#backup').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'home-loan-backup', saved: now(), loan: L(), pays: D.pays }, null, 2)], { type: 'application/json' })); a.download = `ผ่อนบ้าน-สำรอง-${now()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000) };
$('#out').onclick = () => { $('#set').close(); store.lock() }; $('#pick').onclick = $('#restore').onclick = () => $('#file').click();
const isD = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)), isN = x => Number.isFinite(x) && x > 0;
function checkFile(j) {
  const l = j.kind === 'home-loan-backup' ? j.loan : j, P = j.kind === 'home-loan-backup' ? j.pays : [];
  if (l?.kind !== 'home-loan' || !isN(l.principal) || !isN(l.years) || !isN(l.mrrAtSign) || !isN(l.feePct) || !isN(l.feeYears) || ![l.signed, l.draw, l.firstDue].every(isD) || !Array.isArray(l.tiers) || !l.tiers.length || !l.tiers.every(t => isN(t.from) && isN(t.min) && (t.to == null || isN(t.to)) && (Number.isFinite(t.fixed) || Number.isFinite(t.spread)))) throw Error('ไฟล์นี้ไม่ใช่ข้อมูลเงินกู้ที่แอพรู้จัก');
  if (!Array.isArray(P) || !P.every(p => /^[\w-]{1,80}$/.test(p.id) && isD(p.date) && isN(p.amount) && isN(p.n))) throw Error('รายการจ่ายในไฟล์ไม่ครบ');
  const tiers = l.tiers.map(({ from, to, fixed, spread, min }) => ({ from, to: to ?? null, ...(fixed != null ? { fixed } : { spread }), min })), { kind, principal, signed, draw, firstDue, years, mrrAtSign, feePct, feeYears } = l;
  return { loan: { kind, principal, signed, draw, firstDue, years, mrrAtSign, feePct, feeYears, tiers }, pays: P.map(({ id, date, amount, n, at }) => ({ id, date, amount, n, at: at || 0 })) };
}
$('#file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; const box = L() ? $('#setMsg') : $('#emptyErr'); box.textContent = ''; let x; try { x = checkFile(JSON.parse(await f.text())) } catch (r) { box.textContent = r instanceof SyntaxError ? 'เปิดไฟล์นี้ไม่ได้' : r.message; return }
  if (L() && !confirm(`ใช้ข้อมูลเงินกู้จากไฟล์นี้แทนของเดิม${x.pays.length ? ` และเพิ่มรายการจ่าย ${x.pays.length} รายการ` : ''} รายการที่บันทึกไว้แล้วยังอยู่ ใช่ไหม`)) return;
  if (await guard(null, async () => { await store.saveLoan(x.loan); for (const p of x.pays) await store.savePay(p) }, box)) { $('#set').close(); toast('เปิดข้อมูลแล้ว') }
};
// ---------- หน้าล็อก ----------
let pin = '', first = '', mode = '', busy = false;
const title = { open: 'ใส่รหัส', set: 'ตั้งรหัส 6 หลัก', again: 'ใส่รหัสอีกครั้งเพื่อยืนยัน' };
function dots() { [...$('#dots').children].forEach((x, i) => x.classList.toggle('on', i < pin.length)); $('#dots').setAttribute('aria-label', `ใส่แล้ว ${pin.length} จาก 6 หลัก`) }
function stage(m, msg = '') { mode = m; pin = ''; dots(); $('#lockT').textContent = title[m] || 'กำลังเชื่อมต่อ'; $('#lockM').textContent = msg }
function wrong(m, msg) { stage(m, msg); const d = $('#dots'); d.classList.remove('no'); void d.offsetWidth; d.classList.add('no'); navigator.vibrate?.(200) }
const hold = on => { busy = on; $('#lock').classList.toggle('busy', on) };
async function ask() {
  $('#app').hidden = $('#nav').hidden = $('#empty').hidden = true; if ($('#set').open) $('#set').close(); $('#lock').hidden = false; first = ''; stage(''); hold(true);
  try { stage(await store.pinState() === 'new' ? 'set' : 'open') } catch { stage('', 'ต่ออินเทอร์เน็ตไม่ได้ แตะตัวเลขเพื่อลองใหม่') } hold(false);
}
async function press(k) {
  if (busy) return; if (!mode) return ask(); if (k === 'x') { pin = pin.slice(0, -1); return dots() }
  if (pin.length > 5) return; pin += k; $('#lockM').textContent = ''; dots(); if (pin.length < 6) return;
  if (mode === 'set') { first = pin; hold(true); setTimeout(() => { stage('again'); hold(false) }, 180); return }
  if (mode === 'again' && pin !== first) { first = ''; return wrong('set', 'รหัสไม่ตรงกัน ตั้งใหม่อีกครั้ง') }
  hold(true);
  try {
    const j = mode === 'again' ? await store.pinSet(pin) : await store.pinOpen(pin);
    if (j.token) { stage('open'); first = ''; await begin() } else if (j.wait) wrong('open', `ใส่ผิดหลายครั้ง ลองใหม่ใน ${j.wait} นาที`); else if (j.state === 'ready') wrong('open', 'มีรหัสตั้งไว้แล้ว ใส่รหัสนั้น'); else if (j.state === 'new') stage('set'); else wrong('open', `รหัสไม่ถูกต้อง ลองได้อีก ${j.left} ครั้ง`);
  } catch (e) { stage(mode === 'again' ? 'again' : 'open', e.code === 'offline' ? 'ต่ออินเทอร์เน็ตไม่ได้ ลองอีกครั้ง' : 'เปิดไม่ได้ ลองอีกครั้ง') }
  hold(false);
}
$('#pad').onclick = e => { const b = e.target.closest('button'); if (b) press(b.dataset.k) };
addEventListener('keydown', e => { if ($('#lock').hidden || e.metaKey || e.ctrlKey || e.altKey) return; const k = /^\d$/.test(e.key) ? e.key : e.key === 'Backspace' ? 'x' : ''; if (!k) return; e.preventDefault(); press(k); const b = $(`#pad [data-k="${k}"]`); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 120) });
const go = () => {
  const v = ['home', 'pay', 'plan', 'refi'].find(x => location.hash === '#/' + x) || 'home';
  document.querySelectorAll('[data-view]').forEach(x => x.hidden = x.dataset.view !== v);
  document.querySelectorAll('[data-go]').forEach(x => x.dataset.go === v ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')); scrollTo(0, 0);
};
addEventListener('hashchange', go); go();
async function mrr() {
  const get = async u => (await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(8000) })).json(), far = window.LOAN_CONFIG?.mrr;
  const [a, b] = await Promise.all([get('data/mrr.json').catch(() => null), far ? get(far).catch(() => null) : null]);
  const m = b?.mrr > 0 && (!a || b.checked >= a.checked) ? b : a; if (!m) throw Error('mrr'); return m;
}
const begin = () => store.start(d => { D = d; draw() }, ask);
let shown = now(); addEventListener('visibilitychange', () => { if (!document.hidden && now() !== shown) location.reload() });
(async () => {
  try { M = await mrr(); $('#mrr').innerHTML = `MRR LH Bank <b>${pct(M.mrr)}</b><br>ตรวจ ${thai(M.checked)}`; await begin() }
  catch (e) { if (e.code !== 'signin') { $('#empty').hidden = false; $('#pick').hidden = true; $('#empty p').textContent = 'เปิดข้อมูลไม่ได้ ตรวจอินเทอร์เน็ตแล้วโหลดหน้าใหม่'; console.error(e) } }
})();
