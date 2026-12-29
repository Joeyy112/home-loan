// ว่างไว้ = เก็บข้อมูลในเครื่องที่เปิดเท่านั้น
// ใส่ URL และ publishable key ของ Supabase = ใช้ร่วมกันหลายเครื่อง (ห้ามใส่ secret key เด็ดขาด)
// mrr = ค่าล่าสุดที่บอทบันทึกไว้ใน GitHub เว็บจึงไม่ต้อง deploy ใหม่ทุกวัน
window.LOAN_CONFIG = {
  mrr: 'https://raw.githubusercontent.com/Joeyy112/home-loan/main/site/data/mrr.json',
  url: 'https://yddnkczihrdqacaeozlf.supabase.co', key: 'sb_publishable_G_BED_YBkywxRaNuchQfHw_w_PZJoUc',
};
