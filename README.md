# Spec Driven Development | BC Ai Account

![โรงงาน คลังสินค้า และร้านค้าบนหน้าหนังสือที่เปิดอยู่ พร้อมรายการตรวจรับงาน](assets/readme-cover.webp)

โปรเจกต์นี้เก็บสเปกของ BC Ai Account เป็นหัวข้อ HTML แต่ละหัวข้อระบุผลที่ผู้ใช้ควรได้ก่อนเริ่มพัฒนา และใช้เป็นเกณฑ์ตรวจรับงาน เช่น `flow/po.html#partial-example` ระบุว่ายอดค้างรับและสต็อกควรเปลี่ยนอย่างไรเมื่อรับสินค้าและยกเลิกบางส่วน

> **สำหรับ AI ทุกตัว** ใช้เฉพาะสเปกชุดนี้ ห้ามค้นข้อมูลภายนอกมาเติม ถ้าข้อมูลขาด ขัดกัน หรือสงสัย ให้[ส่ง Prompt ถามลุงจืด](overview/rules.html#ai-unclear) แล้วอ่านสเปกที่ลุงจืดแก้ก่อนทำส่วนนั้นต่อ

## เปิดสเปกในเครื่อง

รันคำสั่งนี้จากโฟลเดอร์หลักของโปรเจกต์ เครื่องมือทั้งหมดใช้ไลบรารีมาตรฐานของ Python และทดสอบด้วย Python 3.13 เปิดอ่านและตรวจสเปกได้โดยไม่ต้องเชื่อมต่อฐานข้อมูล

```powershell
python -B -X utf8 preview.py
```

เปิด [หน้าแรก](http://localhost:8765/) ด้วยชื่อ `localhost` เพราะเซิร์ฟเวอร์ตรวจชื่อโฮสต์ หากเปิดอยู่แล้วให้ใช้ตัวเดิม กด `Ctrl+C` เพื่อหยุดเฉพาะตัวที่เปิดเอง

| ต้องการทำอะไร | เปิดหลังเริ่มเซิร์ฟเวอร์ |
| --- | --- |
| หาขั้นตอนตามงาน | [สารบัญตามงาน](http://localhost:8765/#topics) |
| ดูขั้นตอนเอกสาร | [งานซื้อ](http://localhost:8765/flow/po.html) · [งานขาย](http://localhost:8765/flow/so.html) · [งานคลัง](http://localhost:8765/flow/inventory.html) |
| ตรวจยอดและต้นทุน | [ยอดสต็อก](http://localhost:8765/inventory/stock-balances.html) · [ค้นตัวอย่างต้นทุนทั้ง 6 วิธี](http://localhost:8765/costing/itemcalcusecases.html) |
| ดูตัวอย่างเกณฑ์ตรวจรับ | [รับสินค้าและยกเลิกบางส่วน](http://localhost:8765/flow/po.html#partial-example) |
| ทบทวนวิธีพัฒนา | [Spec Driven Development](http://localhost:8765/overview/rules.html#spec-driven) |

## อ่านเฉพาะหัวข้อจากบรรทัดคำสั่ง

ใช้ [read_docs.py](read_docs.py) เพื่อดูสารบัญ เปิดหัวข้อ หรือค้นคำได้โดยตรง โดยเฉพาะหน้าต้นทุนที่มีตัวอย่างจำนวนมาก

```powershell
python -B -X utf8 read_docs.py
python -B -X utf8 read_docs.py flow/po.html#receive
python -B -X utf8 read_docs.py --find "รับและยกเลิกบางส่วน"
```

## แก้และตรวจรับสเปก

อ่าน [กฎของโปรเจกต์](AGENTS.md) ก่อนแก้ หากใช้ Codex ให้ใช้ [สกิล BC Spec Kit](.agents/skills/bc-spec-kit/SKILL.md) เพื่อกำหนดหรือทบทวนสเปก เช่น `$bc-spec-kit analyze flow/po.html#partial-example` สำหรับตรวจความสอดคล้องโดยไม่แก้ไฟล์

```powershell
python -B -X utf8 check_docs.py
```

[check_docs.py](check_docs.py) ตรวจลิงก์ หัวข้อ รหัส ตัวอย่างตัวเลข และการเชื่อมโยงกับสกิล ผลที่ต้องได้คือ `PASS: ALL CHECKS PASSED (0 FAILURES)` ส่วนการตรวจโปรแกรมบัญชีจริงใช้หลักฐานจากการทดสอบโปรแกรมแยกต่างหาก
