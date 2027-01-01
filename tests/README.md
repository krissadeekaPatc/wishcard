# ทดสอบ SendJoy · ต้นทุนและกำไร

ทุกชุดรันในเครื่อง ใช้ Firestore emulator (โปรเจกต์ `demo-sendjoy`) ไม่แตะข้อมูลจริง

```bash
cd tests
npm install            # ครั้งแรกครั้งเดียว (ต้องมี Java และ firebase CLI สำหรับ emulator)
npx playwright install chromium   # ครั้งแรกครั้งเดียว สำหรับ npm run ui
npm run calc           # สูตรเงิน: ต้นทุน กำไร มาร์จิน คืนเงิน ช่วงวันที่ CSV
npm run rules          # firestore.rules: ร้านเห็นได้เฉพาะข้อมูลตัวเอง + กฎเดิมยังทำงาน
npm run ui             # เปิดหน้าจอจริง: สร้างสินค้า → ขาย → แดชบอร์ด → แก้สินค้า → คืนเงิน
npm run retry          # เน็ตหลุด คำตอบหาย กดซ้ำ ข้อมูลชนกัน: ไม่ซ้ำ ไม่เขียนทับ ยอดตรงกับ Firestore
```

ดูหน้าจอเองโดยไม่ต้องล็อกอิน: `python3 -m http.server 8765` ในโฟลเดอร์หลัก แล้วเปิด
`http://127.0.0.1:8765/profit.html?demo` (ข้อมูลตัวอย่างในหน่วยความจำ ไม่ถูกบันทึก)
