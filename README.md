# ผ่อนบ้าน

- **บอท** อ่าน MRR จากหน้าเว็บ LH Bank แล้วส่งเข้า Telegram ทุกวันราว 7:00 น.
- **แอพ** บันทึกค่างวดและการโปะ ดูดอกเบี้ย เงินต้น วันหมดหนี้ และช่วงที่ควรรีไฟแนนซ์หรือรีเทนชัน

repo นี้ไม่มีข้อมูลเงินกู้ของใคร ข้อมูลอยู่ในเครื่องของผู้ใช้และใน GitHub Secrets

## ตั้งค่า

1. ใน Telegram ทัก **@BotFather** พิมพ์ `/newbot` แล้วเก็บ token ไว้ จากนั้นเปิดบอทของตัวเองแล้วกด **Start**
2. ใน repo เปิด **Settings > Secrets and variables > Actions** แล้วเพิ่ม
   - `TELEGRAM_BOT_TOKEN` token จาก BotFather
   - `LOAN` (ไม่ใส่ก็ได้) เนื้อหาทั้งไฟล์ข้อมูลเงินกู้ ใส่แล้วบอทจะบอกดอกเบี้ยของคุณและเตือนวันรีไฟแนนซ์
3. เปิด **Settings > Pages** เลือก Source เป็น **GitHub Actions**
4. เปิด **Actions > MRR รายวัน > Run workflow** บอทจะตอบเลขแชตกลับมาใน Telegram ให้เพิ่มเป็น Secret ชื่อ `TELEGRAM_CHAT_ID`
5. กด **Run workflow** อีกครั้ง จะได้ข้อความ MRR ทันที
6. เปิดเว็บแอพตามลิงก์ใน **Settings > Pages** แล้วเลือกไฟล์ข้อมูลเงินกู้

## ใช้ร่วมกันหลายเครื่อง (ไม่บังคับ)

สร้างโปรเจกต์ Supabase รัน `supabase.sql` ปิดการสมัครสมาชิกเอง สร้างผู้ใช้ เพิ่มอีเมลในตาราง `members` แล้วใส่ URL กับ **publishable key** ใน `site/config.js`

## ทดสอบ

`npm test`
