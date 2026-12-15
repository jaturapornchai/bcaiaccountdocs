(function () {
  "use strict";

  var glDocs = {
    PU: {
      code: "PU",
      flag: "12",
      title: "ซื้อสินค้าและค่าบริการ (trans_flag = 12 · glRule43)",
      note: "เมื่อสลับเป็น Periodic (inventory_gl_post = 0) ระบบสลับขาซื้อ Action 1 เป็น ซื้อสินค้า และข้าม Action 104/105 (PL) ทันที",
      rows: [
        { seq: 1, act: "1", mode: "both", namePerp: "สินค้าคงเหลือ", namePer: "ซื้อสินค้า", dr: "total_before_vat (VAT2 ใช้ total_value)", cr: "", ref: "gl_template_rules_ic.go:161" },
        { seq: 2, act: "2", mode: "both", name: "ภาษีซื้อ / ภาษีซื้อยังไม่ถึงกำหนด (23)", dr: "total_vat_value / vat_next_amount", cr: "", ref: "gl_template_rules_ic.go:227,356" },
        { seq: 3, act: "16/17/31", mode: "both", name: "ส่วนลดรับจากการซื้อ / ส่วนลดชำระเงิน", dr: "", cr: "total_discount / discount_payment", indent: true, ref: "gl_template_rules_ic.go:302-323" },
        { seq: 4, act: "18", mode: "both", name: "เจ้าหนี้การค้า (หรือ เงินสด/ธนาคาร 5/6/7)", dr: "", cr: "total_amount (ยอดสุทธิรวม VAT)", indent: true, ref: "gl_template_rules_ic.go:348" },
        { seq: 5, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL · ผู้ใช้กำหนดเอง)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL (stock_cost_engine.go:575)" },
        { seq: 6, act: "105", mode: "pl_new", name: "สินค้าคงเหลือ (คู่ปรับยอดจาก PL)", dr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL (หักล้างให้ตรงสต็อกการ์ด)" }
      ]
    },
    PI: {
      code: "PI",
      flag: "310",
      title: "ซื้อ พาเชียล รับสินค้าเข้าคลัง (trans_flag = 310 · glRule46)",
      note: "ใช้หลักเดียวกับ PU แต่ตั้งหนี้พักเข้าบัญชีเจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้ และภาษีซื้อยังไม่ถึงกำหนด",
      rows: [
        { seq: 1, act: "1", mode: "both", namePerp: "สินค้าคงเหลือ", namePer: "ซื้อสินค้า", dr: "total_before_vat + advance + discount", cr: "", ref: "gl_template_rules_ic.go:706" },
        { seq: 2, act: "2", mode: "both", name: "ภาษีซื้อยังไม่ถึงกำหนด", dr: "total_vat_value", cr: "", ref: "gl_template_rules_ic.go:745" },
        { seq: 3, act: "18", mode: "both", name: "เจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้", dr: "", cr: "total_amount", indent: true, ref: "gl_template_rules_ic.go:767" },
        { seq: 4, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL (รับเข้า 310 ปิดติดลบ)" },
        { seq: 5, act: "105", mode: "pl_new", name: "สินค้าคงเหลือ (คู่ปรับยอดจาก PL)", dr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL" }
      ]
    },
    PA: {
      code: "PA",
      flag: "14",
      title: "ซื้อ เพิ่มหนี้ซื้อหรือราคาผิด (trans_flag = 14 · glRule45)",
      note: "เมื่อ inquiry_type IN (1, 3) ให้ qty = 0 เพื่อปรับมูลค่า ถ้าจำนวนคงเหลือเป็นศูนย์หรือติดลบให้พักยอด วิธีมาตรฐานใช้ผลต่างราคา 104 ส่วน PL ปิดติดลบใช้เมื่อรับสินค้ามีจำนวน",
      rows: [
        { seq: 1, act: "1", mode: "both", namePerp: "สินค้าคงเหลือ", namePer: "ซื้อสินค้า / เพิ่มหนี้ซื้อ", dr: "total_before_vat (VAT2 ใช้ total_value)", cr: "", ref: "gl_template_rules_ic.go:637" },
        { seq: 2, act: "2", mode: "both", name: "ภาษีซื้อ", dr: "total_vat_value", cr: "", ref: "gl_template_rules_ic.go:652" },
        { seq: 3, act: "18", mode: "both", name: "เจ้าหนี้การค้า", dr: "", cr: "total_amount", indent: true, ref: "gl_template_rules_ic.go:658" },
        { seq: 4, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL (เมื่อมี qty > 0)" },
        { seq: 5, act: "105", mode: "pl_new", name: "สินค้าคงเหลือ (คู่ปรับยอดจาก PL)", dr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL" }
      ]
    },
    PT: {
      code: "PT",
      flag: "16",
      title: "ส่งคืนสินค้า / ลดหนี้ซื้อราคาผิด (trans_flag = 16 · glRule44)",
      note: "Dr.1 ตามยอดใบคืนรวม VAT แม้ยอดบิลเป็นศูนย์ · Cr.18 แยกตามระบบ Periodic ดึงราคาตามใบลดหนี้ (sum_amount_exclude_vat), Perpetual ดึงต้นทุนจริง (SUM(sum_of_cost)) และใช้ 1802 เก็บผลต่างก่อน VAT · มาตรฐานปรับราคาอย่างเดียว (CN) เข้า 104 แทนการลดสต็อก",
      rows: [
        { seq: 1, act: "1", mode: "both", name: "เจ้าหนี้การค้า / เงินสดรับคืน (5/6/7)", dr: "total_amount", cr: "", ref: "gl_template_rules_ic.go:420" },
        { seq: 2, act: "18", mode: "both", namePer: "ส่งคืนสินค้า / ลดหนี้ซื้อ (ไม่รวม VAT)", namePerp: "สินค้าคงเหลือ (ตัดต้นทุนที่ส่งคืน)", dr: "", crPer: "sum_amount_exclude_vat (หักส่วนลด)", crPerp: "SUM(sum_of_cost) WHERE item_type IN (0, 4, 6)", indent: true, ref: "gl_template_rules_ic.go:516" },
        { seq: 3, act: "2", mode: "both", name: "ภาษีซื้อ", dr: "", cr: "total_vat_value", indent: true, ref: "gl_template_rules_ic.go:434" },
        { seq: 4, act: "1802", mode: "perp", name: "ผลต่างราคาส่งคืน vs ต้นทุนจริง (เมื่อ sum_of_cost ≠ ใบลดหนี้)", dr: "ถ้า diff < 0: |sum_amount_exclude_vat − SUM(sum_of_cost)|", cr: "ถ้า diff > 0: sum_amount_exclude_vat − SUM(sum_of_cost)", ref: "gl_template_rules_ic.go:556" },
        { seq: 5, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุน (PL · กรณี clamp 0)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0 (clamp 0): |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL (stock_cost_engine.go:681)" },
        { seq: 6, act: "105", mode: "pl_new", name: "สินค้าคงเหลือ (คู่ปรับยอดจาก PL / clamp 0)", dr: "ถ้า PL < 0 (clamp 0): |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL" }
      ]
    },
    PIA: {
      code: "PIA",
      flag: "311",
      title: "ซื้อ พาเชียล ส่งคืนสินค้าหรือราคาผิด (trans_flag = 311 · glRule48)",
      note: "ลดเจ้าหนี้ตามบิลจริงรวม VAT แม้ยอดเป็นศูนย์ · Perpetual แยกผลต่างจากทุนผ่าน 1802 และใช้ 104/105 เฉพาะเมื่อมี PL ปรับสต็อกจริง",
      rows: [
        { seq: 1, act: "18", mode: "both", name: "เจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้", dr: "total_amount", cr: "", ref: "gl_template_rules_ic.go:1038" },
        { seq: 2, act: "1", mode: "both", namePerp: "สินค้าคงเหลือ", namePer: "ส่งคืนสินค้า / ลดมูลค่า", dr: "", crPer: "total_value", crPerp: "SUM(sum_of_cost) WHERE item_type IN (0, 4, 6)", indent: true, ref: "gl_template_rules_ic.go:1009" },
        { seq: 3, act: "2", mode: "both", name: "ภาษีซื้อยังไม่ถึงกำหนด", dr: "", cr: "total_vat_value", indent: true, ref: "gl_template_rules_ic.go:1016" },
        { seq: 4, act: "1802", mode: "perp", name: "ผลต่างราคาส่งคืน vs ต้นทุนจริง (เมื่อ ยอดบิลก่อน VAT ต่างจากทุน)", dr: "ถ้า diff < 0: |total_value − SUM(sum_of_cost)|", cr: "ถ้า diff > 0: total_value − SUM(sum_of_cost)", ref: "PIA · Perpetual" },
        { seq: 5, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุน (PL · ลดเกินสต็อก / clamp 0)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0 (clamp 0): |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL (stock_cost_engine.go:681)" },
        { seq: 6, act: "105", mode: "pl_new", name: "สินค้าคงเหลือ (คู่ปรับยอดจาก PL / clamp 0)", dr: "ถ้า PL < 0 (clamp 0): |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL" }
      ]
    },
    SI: {
      code: "SI",
      flag: "44",
      title: "ขายสินค้าและบริการ (trans_flag = 44 · glRule55)",
      note: "gl_template.go:284-286 ข้าม Action 101 และ 103 โดยอัตโนมัติเมื่อ inventory_gl_post = 0 (Periodic) และเมื่อ Perpetual จะตัดด้วย SUM(sum_of_cost) เฉพาะรายการสต็อก (item_type IN (0, 4, 6)) · บริการ (1) ไม่ตัดสต็อก · สินค้าชุด (3) ตัดเฉพาะสินค้าลูกตามสูตร · ล็อกทุนที่มีผลต่างใช้ 104/105",
      rows: [
        { seq: 1, act: "18", mode: "both", name: "ลูกหนี้การค้า (หรือ เงินสด/โอน/บัตร 5/6/7/9)", dr: "total_amount (รวม VAT)", cr: "", ref: "gl_template_rules_ic.go:1475+" },
        { seq: 2, act: "1 / 1001", mode: "both", name: "รายได้จากการขายสินค้า (ไม่รวม VAT)", dr: "", cr: "total_before_vat + total_except_vat", indent: true, ref: "gl_template_rules_ic.go:1416" },
        { seq: 3, act: "2", mode: "both", name: "ภาษีขาย (มูลค่าเพิ่ม)", dr: "", cr: "total_vat_value", indent: true, ref: "gl_template_rules_ic.go:1475+" },
        { seq: 4, act: "101", mode: "perp", name: "ต้นทุนขาย (COGS · ข้ามเมื่อ Periodic)", dr: "SUM(ic_trans_detail.sum_of_cost)", cr: "", ref: "gl_template_rules_ic.go:1843" },
        { seq: 5, act: "103", mode: "perp", name: "สินค้าคงเหลือ (ข้ามเมื่อ Periodic)", dr: "", cr: "SUM(ic_trans_detail.sum_of_cost)", indent: true, ref: "gl_template_rules_ic.go:1850" },
        { seq: 6, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างล็อกต้นทุน (PL)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL · ล็อกทุน" },
        { seq: 7, act: "105", mode: "pl_new", name: "สินค้าคงเหลือ (คู่ปรับยอดจาก PL)", dr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL · ล็อกทุน" }
      ]
    },
    SA: {
      code: "SA",
      flag: "46",
      title: "เพิ่มหนี้ขาย (trans_flag = 46 · glRule57)",
      note: "Action 101/103 ตัดสต็อกเฉพาะกรณี inquiry_type = 0 (เพิ่มหนี้พร้อมส่งสินค้าเพิ่ม); กรณีแก้ราคาอย่างเดียว sum_of_cost = 0 จึงไม่ลงบรรทัดต้นทุน",
      rows: [
        { seq: 1, act: "18", mode: "both", name: "ลูกหนี้การค้า", dr: "total_amount", cr: "", ref: "gl_template_rules_ic.go:2113" },
        { seq: 2, act: "1", mode: "both", name: "รายได้เพิ่มหนี้ขาย", dr: "", cr: "total_before_vat", indent: true, ref: "gl_template_rules_ic.go:2092" },
        { seq: 3, act: "2", mode: "both", name: "ภาษีขาย", dr: "", cr: "total_vat_value", indent: true, ref: "gl_template_rules_ic.go:2099" },
        { seq: 4, act: "101", mode: "perp", name: "ต้นทุนขายเพิ่ม (เฉพาะ inquiry_type = 0)", dr: "SUM(sum_of_cost)", cr: "", ref: "gl_template_rules_ic.go:2170" },
        { seq: 5, act: "103", mode: "perp", name: "สินค้าคงเหลือ", dr: "", cr: "SUM(sum_of_cost)", indent: true, ref: "gl_template_rules_ic.go:2177" }
      ]
    },
    ST: {
      code: "ST",
      flag: "48",
      title: "รับคืนสินค้าจากการขายและลดหนี้ (trans_flag = 48 · glRule56)",
      note: "glRule56 รองรับ 101/103 (รับกลับสินค้าคงเหลือ / ลดต้นทุนขาย) และถ้าในฐานข้อมูลเดิมยังไม่มี 101/103 ใน template ST ให้เพิ่มใน erp_doc_format_gl สำหรับ Perpetual",
      rows: [
        { seq: 1, act: "1", mode: "both", name: "รับคืนสินค้าจากการขาย (ไม่รวม VAT)", dr: "total_before_vat + total_except_vat", cr: "", ref: "gl_template_rules_ic.go:1868" },
        { seq: 2, act: "2", mode: "both", name: "ภาษีขาย", dr: "total_vat_value", cr: "", ref: "gl_template_rules_ic.go:1883" },
        { seq: 3, act: "18", mode: "both", name: "ลูกหนี้การค้า (หรือ เงินสด/ธนาคาร คืนเงิน)", dr: "", cr: "total_amount", indent: true, ref: "gl_template_rules_ic.go:1950+" },
        { seq: 4, act: "103", mode: "perp", name: "สินค้าคงเหลือ (รับกลับเข้าสต็อก)", dr: "SUM(sum_of_cost) (อ้างทุนขาย 44 หรือใช้ยอดรับคืนสุทธิเมื่อไม่อ้าง · มาตรฐานใช้ราคาตามวันที่)", cr: "", ref: "gl_template_rules_ic.go:2067" },
        { seq: 5, act: "101", mode: "perp", name: "ต้นทุนขาย (ลดยอดต้นทุนขาย)", dr: "", cr: "SUM(sum_of_cost)", indent: true, ref: "gl_template_rules_ic.go:2074" },
        { seq: 6, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL · รับคืน)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL" },
        { seq: 7, act: "105", mode: "pl_new", name: "สินค้าคงเหลือ (คู่ปรับยอดจาก PL)", dr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL" }
      ]
    },
    IO: {
      code: "IO",
      flag: "56",
      title: "เบิกสินค้า / วัตถุดิบ (trans_flag = 56 · glRule33)",
      note: "เอนจินต้นทุนตัดตามวิธีต้นทุนของสินค้า แล้วซิงก์ total_amount/price ในใบเบิกให้ตรงต้นทุนจริง (Periodic ข้ามไม่ลงรายวัน)",
      rows: [
        { seq: 1, act: "1", mode: "perp", name: "งานระหว่างทำ (WIP)", dr: "total_amount (= SUM(sum_of_cost))", cr: "", ref: "gl_template_rules_ic.go:20" },
        { seq: 2, act: "2", mode: "perp", name: "วัตถุดิบคงเหลือ", dr: "", cr: "total_amount (= SUM(sum_of_cost))", indent: true, ref: "gl_template_rules_ic.go:27" }
      ]
    },
    IR: {
      code: "IR",
      flag: "58",
      title: "รับคืนสินค้า / วัตถุดิบจากการเบิก (trans_flag = 58 · glRule35)",
      note: "คืนเบิก (56) ตาม issue_return_real_cost หรือทุนที่ระบุ · มาตรฐานใช้ราคาตามวันที่ · Periodic ข้ามไม่ลงรายวัน · หากรับคืนเข้าคลังที่กำลังติดลบและเกิด PL สามารถผูก 104/105 เพิ่มได้",
      rows: [
        { seq: 1, act: "2", mode: "perp", name: "วัตถุดิบคงเหลือ", dr: "total_amount (= SUM(sum_of_cost))", cr: "", ref: "gl_template_rules_ic.go:70" },
        { seq: 2, act: "1", mode: "perp", name: "งานระหว่างทำ (WIP)", dr: "", cr: "total_amount (= SUM(sum_of_cost))", indent: true, ref: "gl_template_rules_ic.go:63" },
        { seq: 3, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL · คืนเบิก)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL" },
        { seq: 4, act: "105", mode: "pl_new", name: "วัตถุดิบคงเหลือ (คู่ปรับยอดจาก PL)", dr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL" }
      ]
    },
    IF: {
      code: "IF",
      flag: "60",
      title: "รับสินค้าสำเร็จรูป (trans_flag = 60 · glRule38)",
      note: "รับสินค้าสำเร็จรูปจากงานระหว่างทำ; Periodic ข้ามไม่ลงรายวัน · หากคลังปลายทางติดลบและเกิด PL สามารถผูก 104/105 เพิ่มได้",
      rows: [
        { seq: 1, act: "1", mode: "perp", name: "สินค้าสำเร็จรูปคงเหลือ", dr: "total_amount (= SUM(sum_of_cost))", cr: "", ref: "gl_template_rules_ic.go:132" },
        { seq: 2, act: "2", mode: "perp", name: "งานระหว่างทำ (WIP)", dr: "", cr: "total_amount (= SUM(sum_of_cost))", indent: true, ref: "gl_template_rules_ic.go:139" },
        { seq: 3, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL · รับผลิต)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL" },
        { seq: 4, act: "105", mode: "pl_new", name: "สินค้าสำเร็จรูปคงเหลือ (คู่ปรับยอดจาก PL)", dr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL" }
      ]
    },
    IA: {
      code: "IA",
      flag: "66",
      title: "ปรับปรุงสต็อกเพิ่ม (trans_flag = 66 · glRule36)",
      note: "Periodic ไม่ปรับบัญชีสินค้าคงเหลือระหว่างงวด (รอตรวจนับปลายงวด); Perpetual ปรับเข้าสินค้าคงเหลือด้วย SUM(sum_of_cost)",
      rows: [
        { seq: 1, act: "1", mode: "perp", name: "สินค้าคงเหลือ / วัตถุดิบ", dr: "SUM(sum_of_cost)", cr: "", ref: "gl_template_rules_ic.go:86" },
        { seq: 2, act: "2", mode: "perp", name: "รายได้อื่น / กำไรจากการปรับสต็อก", dr: "", cr: "SUM(sum_of_cost)", indent: true, ref: "gl_template_rules_ic.go:93" },
        { seq: 3, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL · ปรับเพิ่ม)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL" },
        { seq: 4, act: "105", mode: "pl_new", name: "สินค้าคงเหลือ (คู่ปรับยอดจาก PL)", dr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL" }
      ]
    },
    IS: {
      code: "IS",
      flag: "68",
      title: "ปรับปรุงสต็อกขาด (trans_flag = 68 · glRule37)",
      note: "Perpetual ตัดสินค้าขาดออกจากสินค้าคงเหลือด้วย SUM(sum_of_cost) · ปรับมูลค่าเมื่อจำนวนคงเหลือเป็นศูนย์ให้พักยอด แสดง clamp เฉพาะเมื่อมี PL จริง",
      rows: [
        { seq: 1, act: "1", mode: "perp", name: "ขาดทุนจากสินค้าขาด / ค่าใช้จ่ายปรับปรุง", dr: "SUM(sum_of_cost)", cr: "", ref: "gl_template_rules_ic.go:109" },
        { seq: 2, act: "2", mode: "perp", name: "สินค้าคงเหลือ / วัตถุดิบ", dr: "", cr: "SUM(sum_of_cost)", indent: true, ref: "gl_template_rules_ic.go:116" },
        { seq: 3, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุน (PL · ลดเกินสต็อก / clamp 0)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0 (clamp 0): |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL (stock_cost_engine.go:681)" },
        { seq: 4, act: "105", mode: "pl_new", name: "สินค้าคงเหลือ (คู่ปรับยอดจาก PL / clamp 0)", dr: "ถ้า PL < 0 (clamp 0): |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL" }
      ]
    },
    IM: {
      code: "IM",
      flag: "72→70",
      title: "โอนสินค้าระหว่างคลัง (trans_flag = 72 ออก → 70 เข้า · glRule34)",
      note: "ถ้าใช้ cost_by_wh = true และคลังปลายทาง (70) กำลังติดลบ stock_cost_engine.go:419-433 จะคำนวณ PL ที่ฝั่งรับโอน 70 ด้วย",
      rows: [
        { seq: 1, act: "1", mode: "perp", name: "สินค้าคงเหลือ คลังปลายทาง (รับโอน 70)", dr: "total_amount (= sum_of_cost จาก 72)", cr: "", ref: "gl_template_rules_ic.go:43" },
        { seq: 2, act: "2", mode: "perp", name: "สินค้าคงเหลือ คลังต้นทาง (โอนออก 72)", dr: "", cr: "total_amount (= sum_of_cost จาก 72)", indent: true, ref: "gl_template_rules_ic.go:50" },
        { seq: 3, act: "104", mode: "pl_new", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL · รับโอน cost_by_wh)", dr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", cr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", ref: "Perpetual PL (stock_cost_engine.go:424)" },
        { seq: 4, act: "105", mode: "pl_new", name: "สินค้าคงเหลือ คลังปลายทาง (คู่ปรับยอดจาก PL)", dr: "ถ้า PL < 0: |SUM(profit_lost_cost_amount)|", cr: "ถ้า PL > 0: SUM(profit_lost_cost_amount)", indent: true, ref: "Perpetual PL" }
      ]
    },
    SB: {
      code: "SB",
      flag: "54",
      title: "ยอดยกมาสินค้าคงเหลือต้นงวด (trans_flag = 54)",
      note: "เอกสารยอดยกมา (SB) เป็นฐานต้นงวด ไม่ได้อยู่ใน glRuleByScreen (gl_template_rules_apar.go) เพราะยอดบัญชีตั้งต้นยกมาจากงบทดลองต้นงวด",
      rows: [
        { seq: 1, act: "-", mode: "both", name: "สินค้าคงเหลือต้นงวด", dr: "sum_of_cost ของสินค้าคงเหลือยกมา", cr: "", ref: "ไม่มี glRule รายวัน (ตั้งผ่านงบทดลอง)" },
        { seq: 2, act: "-", mode: "both", name: "ยอดยกมาทุน / หนี้สิน (งบทดลอง)", dr: "", cr: "sum_of_cost ของสินค้าคงเหลือยกมา", indent: true, ref: "งบทดลองต้นงวด" }
      ]
    }
  };

  var mockSys = "perpetual";
  var mockDoc = "PU";

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function renderMockup() {
    var doc = glDocs[mockDoc] || glDocs.PU;
    var isPer = mockSys === "periodic";
    document.getElementById("gl-mock-code").textContent = doc.code;
    document.getElementById("gl-mock-title").textContent = doc.title;
    document.getElementById("gl-mock-flag-pill").textContent = "trans_flag = " + doc.flag;
    var modePill = document.getElementById("gl-mock-mode-pill");
    modePill.textContent = isPer ? "Periodic (inventory_gl_post = 0)" : "Perpetual (inventory_gl_post = 1)";
    modePill.className = "gl-pill " + (isPer ? "skip" : "perp");
    document.getElementById("gl-mock-note").textContent = doc.note;

    var html = "";
    for (var i = 0; i < doc.rows.length; i++) {
      var r = doc.rows[i];
      var skip = isPer && (r.mode === "perp" || r.mode === "pl_new");
      var rowCls = skip ? "gl-row-skip" : (r.mode === "pl_new" ? "gl-row-pl" : "");
      var actCls = r.mode === "pl_new" ? "gl-act pl-new" : (r.mode === "perp" ? "gl-act perp" : "gl-act");
      var modeBadge = "";
      if (skip) {
        modeBadge = '<span class="gl-pill skip">ข้ามเมื่อ Periodic</span>';
      } else if (r.mode === "pl_new") {
        modeBadge = '<span class="gl-pill pl-new">Perpetual (PL · 104/105)</span>';
      } else if (r.mode === "perp") {
        modeBadge = '<span class="gl-pill perp">Perpetual Only</span>';
      } else {
        modeBadge = '<span class="gl-pill">ทั้ง 2 ระบบ</span>';
      }
      var acctName = isPer ? (r.namePer || r.name) : (r.namePerp || r.name);
      var drVal = isPer ? (r.drPer !== undefined ? r.drPer : (r.dr || "")) : (r.drPerp !== undefined ? r.drPerp : (r.dr || ""));
      var crVal = isPer ? (r.crPer !== undefined ? r.crPer : (r.cr || "")) : (r.crPerp !== undefined ? r.crPerp : (r.cr || ""));
      var nameCls = "gl-acct-name gl-strike" + (r.indent ? " gl-cr-indent" : "");
      html += '<tr class="' + rowCls + '">' +
        '<td class="center">' + r.seq + '</td>' +
        '<td class="center"><span class="' + actCls + '">' + esc(r.act) + '</span></td>' +
        '<td class="center">' + modeBadge + '</td>' +
        '<td class="' + nameCls + '">' + esc(acctName) + '</td>' +
        '<td class="gl-strike">' + (drVal ? '<code>' + esc(drVal) + '</code>' : "") + '</td>' +
        '<td class="gl-strike">' + (crVal ? '<code>' + esc(crVal) + '</code>' : "") + '</td>' +
        '<td><code>' + esc(r.ref) + '</code></td>' +
        '</tr>';
    }
    document.getElementById("gl-mock-tbody").innerHTML = html;
  }

  // ตารางเดินบัญชีทั้งสี่แบบอ้างยอดเดียวกับแถวหลักในข้อ 32
  function exerciseSale(seq, date, doc, code, balance) {
    var row = document.querySelector('#ex-32 tr[data-gl-exercise^="' + code + ' "]');
    var net = row ? parseMoney(row.getAttribute("data-gl-bill")) : null;
    return salesEntries("IV", net, 0n).map(function (entry, i) {
      return {
        seq: i ? "" : seq, dt: i ? "" : date, doc: i ? "" : doc, act: entry.act,
        name: entry.name + (i ? "" : " (แบบฝึกหัด " + code + ")"),
        dr: entry.dr, cr: entry.cr, bal: i ? balance : "", indent: i > 0, cls: "row-out"
      };
    });
  }

  var ex12Data = {
    perp_104: {
      recon: [
        { lbl: "ยอดซื้อรวมปี 70 (4 ใบ)", val: "2,925.00", sub: "480 + 900 + 675 + 870" },
        { lbl: "ต้นทุนขาย + ผลต่างปิดติดลบ (∑PL)", val: "2,345.00", sub: "COGS 675.00 + ∑PL 1,670.00 (480+900+270+20)" },
        { lbl: "สินค้าคงเหลือปลายงวด", val: "580.00", sub: "4 ชิ้น @ 145.00 · ตรง Stock Card 100%" }
      ],
      rows: [
        ...exerciseSale("1", "30/12/69", "IV6912-099", "B101", "0.00"),
        { seq: "2", dt: "2/1/70", doc: "PU7001-001", act: "1", name: "สินค้าคงเหลือ (ซื้อ 4 @ 120)", dr: "480.00", cr: "", bal: "", cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: "480.00", bal: "", indent: true, cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: "480.00", cr: "", bal: "", cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "105", name: "สินค้าคงเหลือ (หักปิดติดลบ)", dr: "", cr: "480.00", bal: "0.00", indent: true, cls: "row-in" },
        { seq: "3", dt: "2/1/70", doc: "PU7001-002", act: "1", name: "สินค้าคงเหลือ (ซื้อ 6 @ 150)", dr: "900.00", cr: "", bal: "", cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: "900.00", bal: "", indent: true, cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: "900.00", cr: "", bal: "", cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "105", name: "สินค้าคงเหลือ (หักปิดติดลบ)", dr: "", cr: "900.00", bal: "0.00", indent: true, cls: "row-in" },
        { seq: "4", dt: "4/1/70", doc: "PU7001-004", act: "1", name: "สินค้าคงเหลือ (ซื้อ 5 @ 135)", dr: "675.00", cr: "", bal: "", cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: "675.00", bal: "", indent: true, cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL 2 ชิ้น)", dr: "270.00", cr: "", bal: "", cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "105", name: "สินค้าคงเหลือ (หักปิดติดลบ)", dr: "", cr: "270.00", bal: "+405.00", indent: true, cls: "row-in" },
        ...exerciseSale("5", "5/1/70", "IV7001-007", "B102", ""),
        { seq: "", dt: "", doc: "", act: "101", name: "ต้นทุนขาย (ขาย 5 ชิ้น · ตัด 3 + เกิน 2)", dr: "675.00", cr: "", bal: "", cls: "row-out" },
        { seq: "", dt: "", doc: "", act: "103", name: "สินค้าคงเหลือ", dr: "", cr: "675.00", bal: "-270.00", indent: true, cls: "row-out" },
        { seq: "6", dt: "7/1/70", doc: "PU7001-010", act: "1", name: "สินค้าคงเหลือ (ซื้อ 6 @ 145)", dr: "870.00", cr: "", bal: "", cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: "870.00", bal: "", indent: true, cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL = 2×(145−135))", dr: "20.00", cr: "", bal: "", cls: "row-in" },
        { seq: "", dt: "", doc: "", act: "105", name: "สินค้าคงเหลือ (หักปิดติดลบ)", dr: "", cr: "20.00", bal: "+580.00", indent: true, cls: "row-in" }
      ]
    },
    perp_jv: {
      recon: [
        { lbl: "ยอดซื้อเข้าสินค้าคงเหลือเต็มระหว่างงวด", val: "2,925.00", sub: "ตรง glRule43 ปัจจุบันทุกใบ" },
        { lbl: "ต้นทุนขาย (675) + JV ปรับปรุง ∑PL (1,670)", val: "2,345.00", sub: "ปิดยอด PL สิ้นงวดเข้าต้นทุนขาย 1,670.00" },
        { lbl: "สินค้าคงเหลือปลายงวดหลัง JV", val: "580.00", sub: "2,925 − 675 − 1,670 = 580.00 เป๊ะ" }
      ],
      rows: [
        ...exerciseSale("1", "30/12/69", "IV6912-099", "B101", "0.00"),
        { seq: "2", dt: "2/1/70", doc: "PU7001-001", act: "1 / 18", name: "สินค้าคงเหลือ / เจ้าหนี้การค้า", dr: "480.00", cr: "480.00", bal: "+480.00", cls: "row-in" },
        { seq: "3", dt: "2/1/70", doc: "PU7001-002", act: "1 / 18", name: "สินค้าคงเหลือ / เจ้าหนี้การค้า", dr: "900.00", cr: "900.00", bal: "+1,380.00", cls: "row-in" },
        { seq: "4", dt: "4/1/70", doc: "PU7001-004", act: "1 / 18", name: "สินค้าคงเหลือ / เจ้าหนี้การค้า", dr: "675.00", cr: "675.00", bal: "+2,055.00", cls: "row-in" },
        ...exerciseSale("5", "5/1/70", "IV7001-007", "B102", ""),
        { seq: "", dt: "", doc: "", act: "101", name: "ต้นทุนขาย", dr: "675.00", cr: "", bal: "", cls: "row-out" },
        { seq: "", dt: "", doc: "", act: "103", name: "สินค้าคงเหลือ", dr: "", cr: "675.00", bal: "+1,380.00", indent: true, cls: "row-out" },
        { seq: "6", dt: "7/1/70", doc: "PU7001-010", act: "1 / 18", name: "สินค้าคงเหลือ / เจ้าหนี้การค้า", dr: "870.00", cr: "870.00", bal: "+2,250.00", cls: "row-in" },
        { seq: "JV", dt: "31/1/70", doc: "JV7001-ADJ", act: "JV ปรับปรุง", name: "ต้นทุนขาย (ปรับปรุง ∑PL สิ้นเดือน)", dr: "1,670.00", cr: "", bal: "", cls: "row-adj" },
        { seq: "", dt: "", doc: "", act: "-", name: "สินค้าคงเหลือ", dr: "", cr: "1,670.00", bal: "+580.00", indent: true, cls: "row-adj" }
      ]
    },
    perp_pull: {
      recon: [
        { lbl: "ยอดซื้อเข้าสินค้าคงเหลือเต็ม (PL = 0)", val: "2,925.00", sub: "480 + 900 + 675 + 870" },
        { lbl: "ต้นทุนขายรวม 2 บิล (ดึงซื้อมาเฉลี่ยก่อน)", val: "2,355.65", sub: "ปี 69: 1,644.00 (12×137) + ปี 70: 711.65 (5×142.33)" },
        { lbl: "สินค้าคงเหลือปลายงวด", val: "569.35", sub: "4 ชิ้น @ 142.34 · ต้อง Re-post ปี 69 ได้" }
      ],
      rows: [
        ...exerciseSale("1", "30/12/69", "IV6912-099", "B101", ""),
        { seq: "", dt: "", doc: "", act: "101", name: "ต้นทุนขาย (ดึง PU#1-3 เฉลี่ย 137.00)", dr: "1,644.00", cr: "", bal: "", cls: "row-out" },
        { seq: "", dt: "", doc: "", act: "103", name: "สินค้าคงเหลือ", dr: "", cr: "1,644.00", bal: "-1,644.00", indent: true, cls: "row-out" },
        { seq: "2", dt: "2/1/70", doc: "PU7001-001", act: "1 / 18", name: "สินค้าคงเหลือ / เจ้าหนี้การค้า", dr: "480.00", cr: "480.00", bal: "-1,164.00", cls: "row-in" },
        { seq: "3", dt: "2/1/70", doc: "PU7001-002", act: "1 / 18", name: "สินค้าคงเหลือ / เจ้าหนี้การค้า", dr: "900.00", cr: "900.00", bal: "-264.00", cls: "row-in" },
        { seq: "4", dt: "4/1/70", doc: "PU7001-004", act: "1 / 18", name: "สินค้าคงเหลือ / เจ้าหนี้การค้า", dr: "675.00", cr: "675.00", bal: "+411.00", cls: "row-in" },
        ...exerciseSale("5", "5/1/70", "IV7001-007", "B102", ""),
        { seq: "", dt: "", doc: "", act: "101", name: "ต้นทุนขาย (ดึง PU#4 เฉลี่ย 142.33)", dr: "711.65", cr: "", bal: "", cls: "row-out" },
        { seq: "", dt: "", doc: "", act: "103", name: "สินค้าคงเหลือ", dr: "", cr: "711.65", bal: "-300.65", indent: true, cls: "row-out" },
        { seq: "6", dt: "7/1/70", doc: "PU7001-010", act: "1 / 18", name: "สินค้าคงเหลือ / เจ้าหนี้การค้า", dr: "870.00", cr: "870.00", bal: "+569.35", cls: "row-in" }
      ]
    },
    periodic: {
      recon: [
        { lbl: "บัญชีซื้อสินค้าระหว่างงวด", val: "2,925.00", sub: "480 + 900 + 675 + 870" },
        { lbl: "ต้นทุนขายปี 69 (0) + ปี 70 (2,345.00)", val: "2,345.00", sub: "ต้นงวด 0 + ซื้อ 2,925 − ปลายงวด 580 = 2,345" },
        { lbl: "สินค้าคงเหลือปลายงวดหลังปิด", val: "580.00", sub: "นับจริง 4 ชิ้น @ 145.00 = 580.00" }
      ],
      rows: [
        ...exerciseSale("1", "30/12/69", "IV6912-099", "B101", "0.00"),
        { seq: "ปิด 69", dt: "31/12/69", doc: "ปิดสิ้นปี 69", act: "-", name: "สต็อกปลายปี -12 มูลค่า 0.00 (ไม่เกิดปิดสต็อก)", dr: "0.00", cr: "0.00", bal: "0.00", cls: "row-adj" },
        { seq: "2", dt: "2/1/70", doc: "PU7001-001", act: "1 / 18", name: "ซื้อสินค้า / เจ้าหนี้การค้า", dr: "480.00", cr: "480.00", bal: "0.00", cls: "row-in" },
        { seq: "3", dt: "2/1/70", doc: "PU7001-002", act: "1 / 18", name: "ซื้อสินค้า / เจ้าหนี้การค้า", dr: "900.00", cr: "900.00", bal: "0.00", cls: "row-in" },
        { seq: "4", dt: "4/1/70", doc: "PU7001-004", act: "1 / 18", name: "ซื้อสินค้า / เจ้าหนี้การค้า", dr: "675.00", cr: "675.00", bal: "0.00", cls: "row-in" },
        ...exerciseSale("5", "5/1/70", "IV7001-007", "B102", "0.00"),
        { seq: "6", dt: "7/1/70", doc: "PU7001-010", act: "1 / 18", name: "ซื้อสินค้า / เจ้าหนี้การค้า", dr: "870.00", cr: "870.00", bal: "0.00", cls: "row-in" },
        { seq: "ปิด 70", dt: "31/1/70", doc: "ปิดสิ้นงวดปี 70", act: "ปิดงวด", name: "สินค้าคงเหลือ (นับจริง 4 ชิ้น @ 145)", dr: "580.00", cr: "", bal: "", cls: "row-adj" },
        { seq: "", dt: "", doc: "", act: "-", name: "ต้นทุนขาย (ปิดงวด)", dr: "2,345.00", cr: "", bal: "", cls: "row-adj" },
        { seq: "", dt: "", doc: "", act: "-", name: "ซื้อสินค้า (ปิดเข้าต้นทุนขาย)", dr: "", cr: "2,925.00", bal: "+580.00", indent: true, cls: "row-adj" }
      ]
    }
  };

  var ex12Mode = "perp_104";

  function renderEx12() {
    var data = ex12Data[ex12Mode] || ex12Data.perp_104;
    var html = "";
    for (var i = 0; i < data.rows.length; i++) {
      var r = data.rows[i];
      var nameCls = "gl-acct-name" + (r.indent ? " gl-cr-indent" : "");
      html += '<tr class="' + r.cls + '">' +
        '<td class="center">' + esc(r.seq) + '</td>' +
        '<td class="center">' + esc(r.dt) + '</td>' +
        '<td class="center">' + (r.doc ? '<code>' + esc(r.doc) + '</code>' : "") + '</td>' +
        '<td class="center">' + (r.act && r.act !== "-" ? '<code>' + esc(r.act) + '</code>' : esc(r.act)) + '</td>' +
        '<td class="' + nameCls + '">' + esc(r.name) + '</td>' +
        '<td class="num">' + (r.dr ? '<strong>' + esc(r.dr) + '</strong>' : "") + '</td>' +
        '<td class="num">' + (r.cr ? '<strong>' + esc(r.cr) + '</strong>' : "") + '</td>' +
        '<td class="num">' + (r.bal ? '<strong>' + esc(r.bal) + '</strong>' : "") + '</td>' +
        '</tr>';
    }
    document.getElementById("gl-ex12-tbody").innerHTML = html;

    var rHtml = "";
    for (var j = 0; j < data.recon.length; j++) {
      var b = data.recon[j];
      rHtml += '<div class="gl-recon-box">' +
        '<div class="gl-recon-lbl">' + esc(b.lbl) + '</div>' +
        '<div class="gl-recon-val">' + esc(b.val) + '</div>' +
        '<div class="gl-recon-sub">' + esc(b.sub) + '</div>' +
        '</div>';
    }
    document.getElementById("gl-ex12-recon").innerHTML = rHtml;
  }

  function bindGroup(selector, onPick) {
    var btns = document.querySelectorAll(selector);
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        for (var j = 0; j < btns.length; j++) btns[j].classList.remove("active");
        this.classList.add("active");
        onPick(this);
      });
    }
  }

  if (document.getElementById("gl-mock-tbody")) {
  bindGroup("[data-gl-sys]", function (btn) {
    mockSys = btn.getAttribute("data-gl-sys");
    renderMockup();
  });
  bindGroup("[data-gl-doc]", function (btn) {
    mockDoc = btn.getAttribute("data-gl-doc");
    renderMockup();
  });
  bindGroup("[data-gl-grp]", function (btn) {
    var grp = btn.getAttribute("data-gl-grp");
    var rows = document.querySelectorAll("#gl-matrix-table tbody tr");
    for (var i = 0; i < rows.length; i++) {
      var show = grp === "all" || rows[i].getAttribute("data-gl-group") === grp;
      rows[i].classList.toggle("gl-hidden", !show);
    }
  });
  bindGroup("[data-gl-ex12]", function (btn) {
    ex12Mode = btn.getAttribute("data-gl-ex12");
    renderEx12();
  });

  renderMockup();
  renderEx12();
  }

  function readDecimal(txt) {
    if (txt == null) return null;
    var match = String(txt).replace(/,/g, "").replace(/−/g, "-").match(/[-+]?\d+(?:\.\d+)?/);
    if (!match) return null;
    return /^[-+]?0+(?:\.0+)?$/.test(match[0]) ? "0" : match[0];
  }

  // อ่านเฉพาะยอดเงินที่ตารางปัดเป็นสตางค์แล้ว ไม่ปัดต้นทุนต่อหน่วยซ้ำ
  function parseMoney(txt) {
    var value = readDecimal(txt);
    if (value === null) return null;
    var parts = value.replace(/^[-+]/, "").split(".");
    var cents = BigInt(parts[0]) * 100n + BigInt(((parts[1] || "") + "00").slice(0, 2));
    return value.startsWith("-") ? -cents : cents;
  }

  function absMoney(n) {
    return n < 0n ? -n : n;
  }

  function fmtMoney(n) {
    if (n == null) return "-";
    var cents = absMoney(n);
    return (n < 0n ? "-" : "") + (cents / 100n).toLocaleString("en-US") +
      "." + String(cents % 100n).padStart(2, "0");
  }

  function cellMainText(td) {
    if (!td) return "";
    var bt = td.querySelector(".bal-total");
    if (bt) {
      var clone = bt.cloneNode(true);
      var deltas = clone.querySelectorAll(".bal-delta");
      for (var i = 0; i < deltas.length; i++) deltas[i].remove();
      return clone.textContent.trim();
    }
    return td.textContent.trim();
  }

  function buildEntryTable(rows, note) {
    var html = '<div class="gl-side-table-wrap"><table class="gl-side-table"><thead><tr>' +
      '<th class="center">Action</th><th>ชื่อรายการบัญชี</th><th class="num">เดบิต (Dr.)</th><th class="num">เครดิต (Cr.)</th><th>สูตร / Field</th>' +
      '</tr></thead><tbody>';
    if (!rows.length) {
      html += '<tr><td colspan="5" class="center" style="color:var(--text-muted);white-space:normal;padding:6px">ไม่มีรายการบันทึกบัญชีรายวัน</td></tr>';
    } else {
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var cls = r.skip ? "gl-row-skip" : (r.pl ? "gl-row-pl" : "");
        var actCls = r.pl ? "gl-act pl-new" : (r.perp ? "gl-act perp" : "gl-act");
        var isCreditLine = !r.dr && r.cr;
        var nameCls = "gl-acct-name gl-strike" + (isCreditLine ? " gl-cr-indent" : "");
        html += '<tr class="' + cls + '">' +
          '<td class="center"><span class="' + actCls + '">' + esc(r.act) + '</span></td>' +
          '<td class="' + nameCls + '">' + esc(r.name) + '</td>' +
          '<td class="num gl-strike">' + (r.dr ? '<strong>' + esc(r.dr) + '</strong>' : "") + '</td>' +
          '<td class="num gl-strike">' + (r.cr ? '<strong>' + esc(r.cr) + '</strong>' : "") + '</td>' +
          '<td style="white-space:normal">' + esc(r.field) + '</td>' +
          '</tr>';
      }
    }
    html += '</tbody></table></div>';
    if (note) {
      html += '<div class="gl-side-note">' + esc(note) + '</div>';
    }
    return html;
  }

  function salesEntries(pfx, net, vat) {
    var isReturn = pfx === "SR";
    var isCash = pfx === "POS";
    var total = net == null ? "ไม่ระบุยอด" : fmtMoney(net + vat);
    var price = net == null ? "ไม่ระบุยอด" : fmtMoney(net);
    var customer = { act: isCash ? "5" : "18", name: isCash ? "เงินสด" : "ลูกหนี้การค้า",
      dr: isReturn ? "" : total, cr: isReturn ? total : "", field: "total_amount" };
    var revenue = { act: "1", name: isReturn ? "รับคืนสินค้าจากการขาย" : pfx === "SA" ? "รายได้เพิ่มหนี้ขาย" : "รายได้จากการขายสินค้า",
      dr: isReturn ? price : "", cr: isReturn ? "" : price,
      field: pfx === "SA" ? "total_before_vat" : "total_before_vat + total_except_vat" };
    var rows = isReturn ? [revenue] : [customer, revenue];
    if (vat) rows.push({ act: "2", name: "ภาษีขาย", dr: isReturn ? fmtMoney(vat) : "", cr: isReturn ? "" : fmtMoney(vat), field: "total_vat_value" });
    if (isReturn) rows.push(customer);
    return rows;
  }

  function purchaseTax(rows, vat) {
    if (vat) rows.push({ act: "2", name: "ภาษีซื้อ", dr: fmtMoney(vat), cr: "", field: "total_vat_value" });
  }

  function buildDocGlModel(ctx) {
    var doc = ctx.doc;
    var pfxMatch = doc.match(/^\+?([A-Z]+)/i);
    var pfx = pfxMatch ? pfxMatch[1].toUpperCase() : "";
    var desc = ctx.desc || "";
    var soc = ctx.soc ?? 0n;
    var absSoc = absMoney(soc);
    var hid = ctx.hid ?? 0n;
    var pl = ctx.pl ?? 0n;
    var valueOnly = ctx.inQty === "0" || ctx.outQty === "0";
    var carryValue = valueOnly && !pl && (ctx.balQty === "0" || ctx.balQty?.startsWith("-"));
    var vat = ctx.vat ?? 0n;
    var costType = ctx.costType || "avg";
    var sumAmt = ctx.sumAmt == null ? null : absMoney(ctx.sumAmt);
    var isCancelOrCopy = pfx === "TAX" || desc.indexOf("ยกเลิก") !== -1 || desc.indexOf("last_status = 1") !== -1 || desc.indexOf("is_doc_copy = 1") !== -1 || (ctx.status && ctx.status.indexOf("ข้าม") !== -1);

    var screen = "-";
    var flag = "-";
    var rule = "-";
    var perRows = [];
    var perpRows = [];
    var perNote = "";
    var perpNote = "";

    if (isCancelOrCopy) {
      screen = pfx === "TAX" ? "TAX (แทน POS)" : pfx;
      flag = pfx === "TAX" ? "144 (is_doc_copy=1)" : "last_status=1";
      rule = "ข้ามไม่ลง GL/สต็อก";
      perNote = "เอกสารถูกยกเลิก (last_status=1) หรือใบกำกับแทน POS (is_doc_copy=1) ระบบข้ามทั้งสต็อกและบัญชี ไม่บันทึกซ้ำ";
      perpNote = perNote;
    } else if (pfx === "SB") {
      screen = "SB";
      flag = "54";
      rule = "ยอดยกมา (งบทดลอง)";
      perRows.push({ act: "-", name: "สินค้าคงเหลือต้นงวด", dr: fmtMoney(absSoc), cr: "", field: "sum_of_cost (ตั้งงบทดลอง)" });
      perRows.push({ act: "-", name: "ยอดยกมาทุน / หนี้สิน", dr: "", cr: fmtMoney(absSoc), field: "งบทดลองต้นงวด" });
      perpRows = perRows.slice();
      perNote = "ตั้งยอดยกมาต้นงวดผ่านงบทดลอง (ไม่มี glRule รายวัน)";
      perpNote = "ตั้งยอดยกมาต้นงวดผ่านงบทดลอง ตรงกับสต็อกการ์ด";
    } else if (pfx === "PU" && costType === "std") {
      screen = "PU"; flag = "12 (Std)"; rule = "glRule43 + PPV";
      var sBill = sumAmt ?? (absSoc + pl);
      var sTotalAp = sBill + vat;
      var ppv = sBill - absSoc;
      var hidNoteStd = hid > 0n ? (" · ต้นทุนแฝง " + fmtMoney(hid) + " เป็นต้นทุนภายใน ไม่บันทึกบัญชีในบิลซื้อ") : "";
      perRows.push({ act: "1", name: "ซื้อสินค้า", dr: fmtMoney(sBill), cr: "", field: "sum_amount_exclude_vat (ฐานซื้อสุทธิ)" });
      purchaseTax(perRows, vat);
      perRows.push({ act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: fmtMoney(sTotalAp), field: "total_amount (รวม VAT)" });
      if (absMoney(ppv) > 0n) perRows.push({ act: "104", name: "ผลต่างราคาซื้อ (PPV)", dr: ppv > 0n ? fmtMoney(ppv) : "", cr: ppv < 0n ? fmtMoney(absMoney(ppv)) : "", field: "ข้ามเมื่อ Periodic", skip: true });
      perNote = "Periodic ลงบัญชีซื้อตามราคาซื้อจริง " + fmtMoney(sBill) + " (ยังไม่แยก PPV)" + hidNoteStd;
      if (ctx.revalue) {
        perpRows.push({ act: "JV", name: "สินค้าคงเหลือ (ปรับต้นงวดก่อนซื้อ)", dr: fmtMoney(ctx.revalue), cr: "", field: "จำนวนยกมา × ส่วนต่างมาตรฐาน", perp: true });
        perpRows.push({ act: "JV", name: "ผลต่างปรับปรุงต้นทุนมาตรฐาน", dr: "", cr: fmtMoney(ctx.revalue), field: "Revaluation · แยกจาก PPV ใบซื้อ", perp: true });
      }
      perpRows.push({ act: "1", name: "สินค้าคงเหลือ (ตามต้นทุนมาตรฐาน)", dr: fmtMoney(absSoc), cr: "", field: "qty × standard_cost", perp: true });
      if (ppv > 0n) perpRows.push({ act: "104", name: "ผลต่างราคาซื้อ (Unfavorable PPV)", dr: fmtMoney(ppv), cr: "", field: "ซื้อแพงกว่ามาตรฐาน", pl: true });
      else if (ppv < 0n) perpRows.push({ act: "104", name: "ผลต่างราคาซื้อ (Favorable PPV)", dr: "", cr: fmtMoney(absMoney(ppv)), field: "ซื้อถูกกว่ามาตรฐาน", pl: true });
      purchaseTax(perpRows, vat);
      perpRows.push({ act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: fmtMoney(sTotalAp), field: "total_amount (รวม VAT)" });
      perpNote = (absMoney(ppv) > 0n ? ("เข้าสินค้าคงเหลือตามมาตรฐาน " + fmtMoney(absSoc) + " · ผลต่าง PPV = " + (ppv > 0n ? "+" : "") + fmtMoney(ppv)) : ("ซื้อตรงมาตรฐาน " + fmtMoney(absSoc) + " (PPV = 0.00)")) + hidNoteStd;
      if (ctx.revalue) perpNote = "JV ปรับยอดยกมาก่อนซื้อ +" + fmtMoney(ctx.revalue) + " · " + perpNote;
    } else if (pfx === "PU") {
      screen = "PU";
      flag = "12";
      rule = "glRule43";
      var billAmt = sumAmt !== null ? sumAmt : absSoc;
      var totalAp = billAmt + vat;
      var hidNote = hid > 0n ? (" · ต้นทุนแฝง " + fmtMoney(hid) + " เป็นต้นทุนภายในเท่านั้น ไม่บันทึกบัญชีในบิลซื้อ (หากต้องการเพิ่มค่าขนส่งเข้าบัญชี ให้ทำที่เมนูดึงค่าใช้จ่ายมาเฉลี่ยตามสินค้า)") : "";
      if (billAmt === 0n && pl === 0n) {
        perRows.push({ act: "1/18", name: "ของแถม 0.00 บาท (ไม่ตั้งเจ้าหนี้ / ไม่เพิ่มทุน)", dr: "0.00", cr: "0.00", field: "TAS 2: บันทึกตามจ่ายจริง", skip: true });
        perNote = "ของแถมฟรี (0.00 บาท) เพิ่มจำนวนเข้าคลังโดยไม่ตั้งเจ้าหนี้และไม่เพิ่มมูลค่าซื้อสินค้า";
        perpRows.push({ act: "1/18", name: "ของแถม 0.00 บาท (ไม่ตั้งเจ้าหนี้ / ไม่เพิ่มสินค้าคงเหลือ)", dr: "0.00", cr: "0.00", field: "TAS 2: sum_of_cost = 0.00", skip: true });
        perpNote = "ของแถมฟรี (0.00 บาท) ฉุดต้นทุนเฉลี่ย/หน่วยลงโดยมูลค่ารวมสินค้าคงเหลือไม่เปลี่ยน" + hidNote;
      } else {
        perRows.push({ act: "1", name: "ซื้อสินค้า", dr: fmtMoney(billAmt), cr: "", field: "total_before_vat" });
        purchaseTax(perRows, vat);
        perRows.push({ act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: fmtMoney(totalAp), field: "total_amount (รวม VAT)" });
        if (pl !== 0n) {
          perRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: pl > 0n ? fmtMoney(pl) : "", cr: pl < 0n ? fmtMoney(absMoney(pl)) : "", field: "ข้ามเมื่อ Periodic", skip: true });
          perRows.push({ act: "105", name: "สินค้าคงเหลือ (คู่ปรับ PL)", dr: pl < 0n ? fmtMoney(absMoney(pl)) : "", cr: pl > 0n ? fmtMoney(pl) : "", field: "ข้ามเมื่อ Periodic", skip: true });
        }
        perNote = "บันทึกเข้าบัญชีซื้อสินค้า ยังไม่เข้าสินค้าคงเหลือจนกว่าจะตรวจนับปิดงวด" + hidNote;

        perpRows.push({ act: "1", name: "สินค้าคงเหลือ", dr: fmtMoney(billAmt), cr: "", field: "total_before_vat", perp: true });
        purchaseTax(perpRows, vat);
        perpRows.push({ act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: fmtMoney(totalAp), field: "total_amount (รวม VAT)" });
        if (pl > 0n) {
          perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: fmtMoney(pl), cr: "", field: "profit_lost_cost_amount > 0", pl: true });
          perpRows.push({ act: "105", name: "สินค้าคงเหลือ (หักปิดติดลบ)", dr: "", cr: fmtMoney(pl), field: "หักล้างให้ตรงสต็อกการ์ด", pl: true });
        } else if (pl < 0n) {
          perpRows.push({ act: "105", name: "สินค้าคงเหลือ (ปรับเพิ่มจาก PL)", dr: fmtMoney(absMoney(pl)), cr: "", field: "profit_lost_cost_amount < 0", pl: true });
          perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: "", cr: fmtMoney(absMoney(pl)), field: "ประหยัดต้นทุน (ลด COGS)", pl: true });
        }
        perpNote = (pl !== 0n
          ? ("เข้าสินค้าคงเหลือสุทธิ = " + fmtMoney(billAmt - pl))
          : "เข้าสินค้าคงเหลือเต็มจำนวน ตรงตามยอดซื้อจริง") + hidNote;
      }
    } else if (pfx === "IV" || pfx === "POS") {
      screen = pfx === "POS" ? "POS (SI)" : "SI";
      flag = "44";
      rule = "glRule55";
      var isNegSoc = soc < 0n;
      // แถวแตกตัดใช้รายได้ของบิลหลัก ยอดขายที่ระบุเป็นศูนย์ในแถวของแถมยังคงแสดงตามบิล
      var splitSale = pfx === "IV" && doc.startsWith("+") && sumAmt === null;
      perRows = splitSale ? [] : salesEntries(pfx, sumAmt, vat);
      perpRows = perRows.slice();
      if (isNegSoc) {
        perRows.push({ act: "103", name: "สินค้าคงเหลือ", dr: fmtMoney(absSoc), cr: "", field: "ข้ามเมื่อ Periodic (sum_of_cost < 0 กลับด้าน)", skip: true });
        perRows.push({ act: "101", name: "ต้นทุนขาย", dr: "", cr: fmtMoney(absSoc), field: "ข้ามเมื่อ Periodic (sum_of_cost < 0 กลับด้าน)", skip: true });
      } else {
        perRows.push({ act: "101", name: "ต้นทุนขาย", dr: fmtMoney(absSoc), cr: "", field: "ข้ามเมื่อ Periodic", skip: true });
        perRows.push({ act: "103", name: "สินค้าคงเหลือ", dr: "", cr: fmtMoney(absSoc), field: "ข้ามเมื่อ Periodic", skip: true });
      }
      perNote = "gl_template.go:284-286 ข้าม Action 101/103 อัตโนมัติ รอคำนวณต้นทุนขายตอนสิ้นงวด";

      if (isNegSoc) {
        perpRows.push({ act: "103", name: "สินค้าคงเหลือ", dr: fmtMoney(absSoc), cr: "", field: "SUM(sum_of_cost) < 0 (กลับด้าน)", perp: true });
        perpRows.push({ act: "101", name: "ต้นทุนขาย", dr: "", cr: fmtMoney(absSoc), field: "SUM(sum_of_cost) < 0 (กลับด้าน)", perp: true });
        perpNote = "sum_of_cost ติดลบ (" + fmtMoney(soc) + ") สลับด้าน Dr. สินค้าคงเหลือ / Cr. ต้นทุนขาย " + fmtMoney(absSoc);
      } else if (absSoc > 0n) {
        perpRows.push({ act: "101", name: "ต้นทุนขาย", dr: fmtMoney(absSoc), cr: "", field: "SUM(sum_of_cost)", perp: true });
        perpRows.push({ act: "103", name: "สินค้าคงเหลือ", dr: "", cr: fmtMoney(absSoc), field: "SUM(sum_of_cost)", perp: true });
        if (pl > 0n) {
          perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างล็อกต้นทุน (PL)", dr: fmtMoney(pl), cr: "", field: "profit_lost_cost_amount > 0 (ล็อกทุนต่ำกว่าจริง)", pl: true });
          perpRows.push({ act: "105", name: "สินค้าคงเหลือ (ปรับผลต่างล็อกทุน)", dr: "", cr: fmtMoney(pl), field: "หักล้างตรงสต็อกการ์ด", pl: true });
        } else if (pl < 0n) {
          perpRows.push({ act: "105", name: "สินค้าคงเหลือ (ปรับผลต่างล็อกทุน)", dr: fmtMoney(absMoney(pl)), cr: "", field: "profit_lost_cost_amount < 0 (ล็อกทุนสูงกว่าจริง)", pl: true });
          perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างล็อกต้นทุน (PL)", dr: "", cr: fmtMoney(absMoney(pl)), field: "หักล้างตรงสต็อกการ์ด", pl: true });
        }
        perpNote = "ตัดต้นทุนขายและลดสินค้าคงเหลือทันที " + fmtMoney(absSoc + pl) + (pl !== 0n ? (" · ปรับผลต่างล็อกต้นทุน PL = " + (pl > 0n ? "+" : "") + fmtMoney(pl)) : "");
      } else {
        perpRows.push({ act: "101/103", name: "ต้นทุนขาย / สินค้าคงเหลือ", dr: "0.00", cr: "0.00", field: "gl_template.go:310 ข้ามยอด 0", skip: true });
        perpNote = "sum_of_cost = 0.00 หลังคำนวณและปัดยอดแล้ว จึงข้ามคู่บัญชีต้นทุนศูนย์";
      }
      if (splitSale) {
        var sourceNote = "แถวแตกตัดต้นทุน อ้างยอดขายที่บิลหลัก " + doc.slice(1) + " · ";
        perNote = sourceNote + "รอคำนวณต้นทุนขายสิ้นงวด";
        perpNote = sourceNote + perpNote;
      }
    } else if (pfx === "SR") {
      screen = "ST";
      flag = "48";
      rule = "glRule56";
      perRows = salesEntries(pfx, sumAmt, vat);
      perpRows = perRows.slice();
      perRows.push({ act: "103", name: "สินค้าคงเหลือ", dr: fmtMoney(absSoc), cr: "", field: "ข้ามเมื่อ Periodic", skip: true });
      perRows.push({ act: "101", name: "ต้นทุนขาย", dr: "", cr: fmtMoney(absSoc), field: "ข้ามเมื่อ Periodic", skip: true });
      perNote = "ลดรายได้ขายและลูกหนี้เท่านั้น (ไม่ปรับสินค้าคงเหลือระหว่างงวด)";

      perpRows.push({ act: "103", name: "สินค้าคงเหลือ", dr: fmtMoney(absSoc), cr: "", field: "SUM(sum_of_cost)", perp: true });
      perpRows.push({ act: "101", name: "ต้นทุนขาย", dr: "", cr: fmtMoney(absSoc), field: "SUM(sum_of_cost)", perp: true });
      if (pl > 0n) {
        perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: fmtMoney(pl), cr: "", field: "profit_lost_cost_amount > 0", pl: true });
        perpRows.push({ act: "105", name: "สินค้าคงเหลือ (หักปิดติดลบ)", dr: "", cr: fmtMoney(pl), field: "หักล้างตรงสต็อกการ์ด", pl: true });
      } else if (pl < 0n) {
        perpRows.push({ act: "105", name: "สินค้าคงเหลือ (ปรับเพิ่มจาก PL)", dr: fmtMoney(absMoney(pl)), cr: "", field: "profit_lost_cost_amount < 0", pl: true });
        perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: "", cr: fmtMoney(absMoney(pl)), field: "ประหยัดต้นทุน (ลด COGS)", pl: true });
      }
      perpNote = "รับสินค้ากลับเข้าสินค้าคงเหลือและลดต้นทุนขายทันที " + fmtMoney(absSoc) + (pl !== 0n ? (" · ปรับ PL ปิดติดลบ = " + (pl > 0n ? "+" : "") + fmtMoney(pl)) : "");
    } else if (pfx === "PI" && costType === "std") {
      screen = "PI"; flag = "310 (Std)"; rule = "glRule46 + PPV";
      var piBill = sumAmt ?? (absSoc + pl);
      var piPpv = piBill - absSoc;
      perRows.push({ act: "1", name: "ซื้อสินค้า", dr: fmtMoney(piBill), cr: "", field: "sum_amount_exclude_vat (ฐานซื้อสุทธิ)" });
      perRows.push({ act: "18", name: "เจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้", dr: "", cr: fmtMoney(piBill), field: "total_amount (รวม VAT)" });
      if (absMoney(piPpv) > 0n) perRows.push({ act: "104", name: "ผลต่างราคาซื้อ (PPV)", dr: piPpv > 0n ? fmtMoney(piPpv) : "", cr: piPpv < 0n ? fmtMoney(absMoney(piPpv)) : "", field: "ข้ามเมื่อ Periodic", skip: true });
      perNote = "Periodic ลงบัญชีซื้อตามราคาซื้อจริง " + fmtMoney(piBill);
      perpRows.push({ act: "1", name: "สินค้าคงเหลือ (ตามต้นทุนมาตรฐาน)", dr: fmtMoney(absSoc), cr: "", field: "qty × standard_cost", perp: true });
      if (piPpv > 0n) perpRows.push({ act: "104", name: "ผลต่างราคาซื้อ (Unfavorable PPV)", dr: fmtMoney(piPpv), cr: "", field: "ซื้อแพงกว่ามาตรฐาน", pl: true });
      else if (piPpv < 0n) perpRows.push({ act: "104", name: "ผลต่างราคาซื้อ (Favorable PPV)", dr: "", cr: fmtMoney(absMoney(piPpv)), field: "ซื้อถูกกว่ามาตรฐาน", pl: true });
      perpRows.push({ act: "18", name: "เจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้", dr: "", cr: fmtMoney(piBill), field: "total_amount (รวม VAT)" });
      perpNote = "เข้าสินค้าคงเหลือตามมาตรฐาน " + fmtMoney(absSoc) + (absMoney(piPpv) > 0n ? " · PPV = " + (piPpv > 0n ? "+" : "") + fmtMoney(piPpv) : "");
    } else if (pfx === "CN" && costType === "std") {
      screen = "PT";
      flag = "16 (Std)";
      rule = "glRule44 + PPV";
      var cnStdAmt = sumAmt !== null ? sumAmt : absMoney(pl || absSoc);
      perRows.push({ act: "1", name: "เจ้าหนี้การค้า", dr: fmtMoney(cnStdAmt), cr: "", field: "total_amount" });
      perRows.push({ act: "18", name: "ส่งคืนสินค้า / ลดหนี้ซื้อ", dr: "", cr: fmtMoney(cnStdAmt), field: "sum_amount_exclude_vat" });
      perNote = "ลดยอดเจ้าหนี้และเครดิตบัญชีส่งคืนซื้อ/ส่วนลดรับ";

      perpRows.push({ act: "1", name: "เจ้าหนี้การค้า", dr: fmtMoney(cnStdAmt), cr: "", field: "total_amount" });
      perpRows.push({ act: "104", name: "ผลต่างราคาซื้อ (PPV · ลดหนี้)", dr: "", cr: fmtMoney(cnStdAmt), field: "profit_lost_cost_amount", pl: true });
      perpNote = "ต้นทุนมาตรฐานคงที่ จึงบันทึกลดหนี้ปรับราคาลงเข้าผลต่างราคาซื้อ (PPV)";
    } else if (pfx === "PR" || pfx === "CN" || pfx === "PIA") {
      var partial = pfx === "PIA";
      screen = partial ? "PIA" : "PT";
      flag = (partial ? "311" : "16") + (costType === "std" ? " (Std)" : "");
      rule = partial ? "glRule48" : "glRule44";
      var retBill = pfx === "CN" ? (sumAmt ?? absSoc) : sumAmt;
      var diff = retBill == null ? null : retBill - absSoc;
      var stockAct = partial ? "1" : "18";
      var supplier = { act: partial ? "18" : "1", name: partial ? "เจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้" : "เจ้าหนี้การค้า",
        dr: retBill == null ? "ไม่ระบุยอด" : fmtMoney(retBill + vat), cr: "", field: "total_amount" };
      perRows.push(supplier);
      perRows.push({ act: stockAct, name: "ส่งคืนสินค้า / ลดหนี้ซื้อ", dr: "", cr: retBill == null ? "ไม่ระบุยอด" : fmtMoney(retBill), field: partial ? "total_value" : "sum_amount_exclude_vat" });
      perNote = "ลดเจ้าหนี้ตามใบคืนและแยกภาษีซื้อตามบิล";
      perpRows.push(supplier);
      if (diff !== null && diff < 0n) perpRows.push({ act: "1802", name: "ผลต่างราคาส่งคืน", dr: fmtMoney(-diff), cr: "", field: "ทุนสูงกว่ายอดคืนก่อน VAT", perp: true });
      perpRows.push({ act: stockAct, name: "สินค้าคงเหลือ", dr: "", cr: fmtMoney(absSoc), field: "SUM(sum_of_cost)", perp: true });
      if (diff !== null && diff > 0n) perpRows.push({ act: "1802", name: "ผลต่างราคาส่งคืน", dr: "", cr: fmtMoney(diff), field: "ยอดคืนก่อน VAT สูงกว่าทุน", perp: true });
      if (vat) {
        var tax = { act: "2", name: partial ? "ภาษีซื้อยังไม่ถึงกำหนด" : "ภาษีซื้อ", dr: "", cr: fmtMoney(vat), field: "total_vat_value" };
        perRows.push(tax);
        perpRows.push(tax);
      }
      if (costType !== "std" && pl) {
        perpRows.push({ act: "104", name: "ผลต่างต้นทุน (PL)", dr: pl > 0n ? fmtMoney(pl) : "", cr: pl < 0n ? fmtMoney(-pl) : "", field: "profit_lost_cost_amount", pl: true });
        perpRows.push({ act: "105", name: "สินค้าคงเหลือ (คู่ปรับ PL)", dr: pl < 0n ? fmtMoney(-pl) : "", cr: pl > 0n ? fmtMoney(pl) : "", field: "ปรับตาม PL จริง", pl: true });
      }
      perpNote = "Dr." + supplier.act + " ลดเจ้าหนี้ตามบิล · Cr." + stockAct + " ลดสินค้าคงเหลือตามทุน " + fmtMoney(absSoc);
      if (diff == null) {
        perNote = "ตัวอย่างไม่ระบุยอดใบคืน";
        perpNote += " · ไม่ระบุยอดใบคืน จึงคำนวณผลต่าง 1802 ไม่ได้";
      } else if (diff) {
        perpNote += " · ยอดคืนก่อน VAT ลบทุน = " + fmtMoney(diff) + (diff > 0n ? " (Cr.1802)" : " (Dr.1802)");
      }
      if (costType !== "std" && carryValue) {
        perpNote += " · พักยอดปรับลดไว้หักต้นทุนเมื่อรับเข้าครั้งถัดไป";
      }
    } else if (pfx === "DN" && costType === "std") {
        screen = "PA"; flag = "14 (Std)"; rule = "glRule45 + PPV";
        var dnAmt = sumAmt !== null ? sumAmt : absMoney(pl || absSoc);
        perRows.push({ act: "1", name: "ซื้อสินค้า / เพิ่มหนี้ซื้อ", dr: fmtMoney(dnAmt), cr: "", field: "total_before_vat" });
        perRows.push({ act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: fmtMoney(dnAmt), field: "total_amount" });
        perNote = "Periodic บันทึกเพิ่มหนี้ซื้อ";
        perpRows.push({ act: "104", name: "ผลต่างราคาซื้อ (PPV · เพิ่มหนี้)", dr: fmtMoney(dnAmt), cr: "", field: "profit_lost_cost_amount", pl: true });
        perpRows.push({ act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: fmtMoney(dnAmt), field: "total_amount" });
        perpNote = "ต้นทุนมาตรฐานคงที่ จึงบันทึกเพิ่มหนี้เข้าผลต่างราคาซื้อ (PPV)";
      } else if (pfx === "DN") {
      screen = "PA";
      flag = "14";
      rule = "glRule45";
      var dnValAmt = sumAmt !== null ? sumAmt : (pl > 0n ? pl : absSoc);
      perRows.push({ act: "1", name: "ซื้อสินค้า / เพิ่มหนี้ซื้อ", dr: fmtMoney(dnValAmt), cr: "", field: "total_before_vat" });
      perRows.push({ act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: fmtMoney(dnValAmt), field: "total_amount" });
      perNote = "เพิ่มต้นทุนซื้อและยอดเจ้าหนี้ในงวด";

      perpRows.push({ act: "1", name: "สินค้าคงเหลือ", dr: fmtMoney(dnValAmt), cr: "", field: "total_before_vat", perp: true });
      perpRows.push({ act: "18", name: "เจ้าหนี้การค้า", dr: "", cr: fmtMoney(dnValAmt), field: "total_amount" });
      perpNote = carryValue
        ? ("บิลเพิ่มหนี้ปรับราคา (qty = 0) ค้างมูลค่า +" + fmtMoney(dnValAmt) + " ในบัญชีสินค้าคงเหลือ รวมยอดพักครั้งเดียวเมื่อมีรายการรับเข้าถัดไป")
        : "ปรับเพิ่มมูลค่าสินค้าคงเหลือตามใบเพิ่มหนี้";
    } else if (pfx === "TR") {
      screen = "IM";
      var isTransferReceipt = ctx.inQty !== null && ctx.outQty === null;
      flag = isTransferReceipt ? "70 (รับโอน)" : "72→70";
      rule = "glRule34";
      perRows.push({ act: "1/2", name: "โอนระหว่างคลัง (ไม่ลงรายวัน / หักล้าง)", dr: "", cr: "", field: "Periodic ไม่แยกคลังในบัญชี", skip: true });
      perNote = "โหมด Periodic มักไม่ลงบัญชีโอนระหว่างคลังรายวัน (นับรวมปลายงวด)";

      if (isTransferReceipt) {
        perpRows.push({ act: "1/2", name: "รับโอนเข้าคลังปลายทาง (ลงบัญชีคู่เดียวกับ " + doc.replace(/^\+/, "") + " แล้ว)", dr: fmtMoney(absSoc), cr: fmtMoney(absSoc), field: "ไม่ลงซ้ำฝั่งรับ", skip: true });
      } else {
        perpRows.push({ act: "1", name: "สินค้าคงเหลือ คลังปลายทาง (70)", dr: fmtMoney(absSoc), cr: "", field: "sum_of_cost (จาก 72)", perp: true });
        perpRows.push({ act: "2", name: "สินค้าคงเหลือ คลังต้นทาง (72)", dr: "", cr: fmtMoney(absSoc), field: "sum_of_cost", perp: true });
      }
      if (pl !== 0n) {
        perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL · รับโอน)", dr: pl > 0n ? fmtMoney(pl) : "", cr: pl < 0n ? fmtMoney(absMoney(pl)) : "", field: "profit_lost_cost_amount (cost_by_wh)", pl: true });
        perpRows.push({ act: "105", name: "สินค้าคงเหลือ คลังปลายทาง (ปรับ PL)", dr: pl < 0n ? fmtMoney(absMoney(pl)) : "", cr: pl > 0n ? fmtMoney(pl) : "", field: "ปรับยอดคลังปลายทาง", pl: true });
      }
      perpNote = (isTransferReceipt ? ("บันทึกคู่บัญชีครบในแถว " + doc.replace(/^\+/, "") + " แล้ว (แสดงยอดเคลื่อนไหวฝั่งรับ 70)") : ("คู่ 72→70 บันทึกโอนระหว่างคลังด้วยต้นทุนคลังต้นทาง " + fmtMoney(absSoc))) + (hid > 0n ? (" · ต้นทุนแฝง " + fmtMoney(hid) + " เป็นต้นทุนภายใน ไม่บันทึกบัญชี") : "");
    } else if (pfx === "BM") {
      var isOutBm = ctx.outQty !== null;
      screen = isOutBm ? "IO" : "IF";
      flag = isOutBm ? "56" : "60";
      rule = isOutBm ? "glRule33" : "glRule38";
      perRows.push({ act: "1/2", name: "รอปิดงวดผลิต (ไม่ลงรายวัน)", dr: "", cr: "", field: "Periodic รอนับสต็อกปลายงวด", skip: true });
      perNote = "Periodic ไม่ปรับบัญชีสินค้า/วัตถุดิบ/WIP รายวันระหว่างงวด";

      if (isOutBm) {
        perpRows.push({ act: "1", name: "งานระหว่างทำ (WIP)", dr: fmtMoney(absSoc), cr: "", field: "SUM(sum_of_cost)", perp: true });
        perpRows.push({ act: "2", name: "วัตถุดิบคงเหลือ", dr: "", cr: fmtMoney(absSoc), field: "SUM(sum_of_cost)", perp: true });
        perpNote = "เบิกวัตถุดิบเข้า WIP ตามวิธีต้นทุนของสินค้า";
      } else {
        perpRows.push({ act: "1", name: "สินค้าสำเร็จรูปคงเหลือ", dr: fmtMoney(absSoc), cr: "", field: "SUM(sum_of_cost)", perp: true });
        perpRows.push({ act: "2", name: "งานระหว่างทำ (WIP)", dr: "", cr: fmtMoney(absSoc), field: "SUM(sum_of_cost)", perp: true });
        perpNote = "รับสินค้าชุดเข้าสินค้าคงเหลือเท่ากับยอดเบิกประกอบ";
      }
    } else if (pfx === "AD" || pfx === "AJ" || pfx === "WO") {
      var isWo = pfx === "WO";
      var isShort = isWo || ctx.outQty !== null;
      screen = isWo ? "IS (ทำลาย)" : (isShort ? "IS" : "IA");
      flag = isShort ? "68" : "66";
      rule = isShort ? "glRule37" : "glRule36";
      perRows.push({ act: "1/2", name: "ไม่ลงบัญชีปรับปรุงระหว่างงวด", dr: "", cr: "", field: "รวมในตรวจนับปลายงวด", skip: true });
      perNote = "Periodic ปรับปรุงสต็อกเฉพาะยอดตรวจนับปลายงวด";

      if (isShort) {
        var shortLabel = isWo ? "ขาดทุนจากการทำลายสินค้าหมดอายุ (ป.79/2541)" : "ขาดทุนจากสินค้าขาด / ค่าใช้จ่ายปรับปรุง";
        perpRows.push({ act: "1", name: shortLabel, dr: fmtMoney(absSoc), cr: "", field: "SUM(sum_of_cost)", perp: true });
        perpRows.push({ act: "2", name: "สินค้าคงเหลือ", dr: "", cr: fmtMoney(absSoc), field: "SUM(sum_of_cost)", perp: true });
        if (pl > 0n) {
          perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุน (PL)", dr: fmtMoney(pl), cr: "", field: "profit_lost_cost_amount > 0", pl: true });
          perpRows.push({ act: "105", name: "สินค้าคงเหลือ (หักล้าง PL)", dr: "", cr: fmtMoney(pl), field: "หักล้างตรงสต็อกการ์ด", pl: true });
        } else if (pl < 0n) {
          perpRows.push({ act: "105", name: "สินค้าคงเหลือ (คู่ปรับ clamp 0)", dr: fmtMoney(absMoney(pl)), cr: "", field: "profit_lost_cost_amount < 0 (clamp 0)", pl: true });
          perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุน (PL · clamp 0)", dr: "", cr: fmtMoney(absMoney(pl)), field: "ล้างยอดสต็อกติดลบกลับเป็น 0.00", pl: true });
        }
        perpNote = (isWo ? "ตัดทำลายสินค้าหมดอายุออกจากสินค้าคงเหลือทันที " : "ตัดมูลค่าสินค้าขาดออกจากสินค้าคงเหลือทันที ") + fmtMoney(absSoc);
      } else {
        perpRows.push({ act: "1", name: "สินค้าคงเหลือ", dr: fmtMoney(absSoc), cr: "", field: "SUM(sum_of_cost)", perp: true });
        perpRows.push({ act: "2", name: "รายได้อื่น / กำไรจากการปรับสต็อก", dr: "", cr: fmtMoney(absSoc), field: "SUM(sum_of_cost)", perp: true });
        if (pl > 0n) {
          perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: fmtMoney(pl), cr: "", field: "profit_lost_cost_amount > 0", pl: true });
          perpRows.push({ act: "105", name: "สินค้าคงเหลือ (หักปิดติดลบ)", dr: "", cr: fmtMoney(pl), field: "หักล้างตรงสต็อกการ์ด", pl: true });
        } else if (pl < 0n) {
          perpRows.push({ act: "105", name: "สินค้าคงเหลือ (ปรับเพิ่มจาก PL)", dr: fmtMoney(absMoney(pl)), cr: "", field: "profit_lost_cost_amount < 0", pl: true });
          perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: "", cr: fmtMoney(absMoney(pl)), field: "ประหยัดต้นทุน (ลด COGS)", pl: true });
        }
        perpNote = "ปรับเพิ่มมูลค่าเข้าสินค้าคงเหลือทันที " + fmtMoney(absSoc) + (pl !== 0n ? (" · ปรับ PL = " + (pl > 0n ? "+" : "") + fmtMoney(pl)) : "");
      }
      if (valueOnly && costType === "std") {
        perpNote = "ปรับเฉพาะมูลค่าโดยไม่เปลี่ยนจำนวนหรือทุนมาตรฐาน";
      } else if (carryValue) {
        perpNote = "พักยอดปรับ" + (isShort ? "ลด " : "เพิ่ม ") + fmtMoney(absSoc) +
          " โดยไม่เปลี่ยนจำนวนและไม่ลง PL รวมยอดพักครั้งเดียวเมื่อรับเข้าถัดไป";
      }
    } else if (pfx === "PI") {
      screen = "PI";
      flag = "310";
      rule = "glRule46";
      var piAmt = sumAmt !== null ? sumAmt : absSoc;
      perRows.push({ act: "1", name: "ซื้อสินค้า", dr: fmtMoney(piAmt), cr: "", field: "total_before_vat" });
      perRows.push({ act: "18", name: "เจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้", dr: "", cr: fmtMoney(piAmt), field: "total_amount (รวม VAT)" });
      if (pl !== 0n) {
        perRows.push({ act: "104/105", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: fmtMoney(absMoney(pl)), cr: fmtMoney(absMoney(pl)), field: "ข้ามเมื่อ Periodic", skip: true });
      }
      perNote = "บันทึกรับสินค้าเข้าบัญชีซื้อและตั้งเจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้";

      perpRows.push({ act: "1", name: "สินค้าคงเหลือ", dr: fmtMoney(piAmt), cr: "", field: "total_before_vat", perp: true });
      perpRows.push({ act: "18", name: "เจ้าหนี้ยังไม่ถึงกำหนดตั้งหนี้", dr: "", cr: fmtMoney(piAmt), field: "total_amount (รวม VAT)" });
      if (pl !== 0n) {
        perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: pl > 0n ? fmtMoney(pl) : "", cr: pl < 0n ? fmtMoney(absMoney(pl)) : "", field: "profit_lost_cost_amount", pl: true });
        perpRows.push({ act: "105", name: "สินค้าคงเหลือ (คู่ปรับ PL)", dr: pl < 0n ? fmtMoney(absMoney(pl)) : "", cr: pl > 0n ? fmtMoney(pl) : "", field: "หักล้างตรงสต็อกการ์ด", pl: true });
      }
      perpNote = "บันทึกรับสินค้าเข้าสินค้าคงเหลือทันที " + fmtMoney(piAmt);
    } else if (pfx === "SA") {
      screen = "SA";
      flag = "46";
      rule = "glRule57";
      perRows = salesEntries(pfx, sumAmt, vat);
      perpRows = perRows.slice();
      perRows.push({ act: "101/103", name: "ต้นทุนขาย / สินค้าคงเหลือ", dr: fmtMoney(absSoc), cr: fmtMoney(absSoc), field: "ข้ามเมื่อ Periodic", skip: true });
      perNote = "บันทึกเพิ่มหนี้ลูกหนี้และรายได้เพิ่มหนี้ขาย (ไม่ตัดต้นทุนรายวัน)";

      if (absSoc > 0n) {
        perpRows.push({ act: "101", name: "ต้นทุนขาย (inquiry_type = 0)", dr: fmtMoney(absSoc), cr: "", field: "SUM(sum_of_cost)", perp: true });
        perpRows.push({ act: "103", name: "สินค้าคงเหลือ", dr: "", cr: fmtMoney(absSoc), field: "SUM(sum_of_cost)", perp: true });
        perpNote = "เพิ่มหนี้ขายมีจำนวนสินค้า: ตัดต้นทุนขายและลดสินค้าคงเหลือ " + fmtMoney(absSoc);
      } else {
        perpRows.push({ act: "101/103", name: "ต้นทุนขาย / สินค้าคงเหลือ (แก้ราคาอย่างเดียว)", dr: "0.00", cr: "0.00", field: "inquiry_type = 1 (ไม่ตัดสต็อก)", skip: true });
        perpNote = "เพิ่มหนี้ขายเฉพาะราคา (qty = 0) จึงไม่ตัดสต็อกและไม่ลงต้นทุนขาย";
      }
    } else if (pfx === "IO" || (pfx === "IS" && (desc.indexOf("56") !== -1 || desc.indexOf("เบิก") !== -1))) {
      screen = "IO";
      flag = "56";
      rule = "glRule33";
      perRows.push({ act: "1/2", name: "รอปิดงวดผลิต (ไม่ลงรายวัน)", dr: "", cr: "", field: "Periodic รอนับสต็อกปลายงวด", skip: true });
      perNote = "Periodic ไม่ปรับบัญชีวัตถุดิบ/งานระหว่างทำรายวันระหว่างงวด";

      perpRows.push({ act: "1", name: "งานระหว่างทำ (WIP)", dr: fmtMoney(absSoc), cr: "", field: "total_amount (= SUM(sum_of_cost))", perp: true });
      perpRows.push({ act: "2", name: "วัตถุดิบคงเหลือ", dr: "", cr: fmtMoney(absSoc), field: "total_amount (= SUM(sum_of_cost))", perp: true });
      perpNote = "เบิกวัตถุดิบเข้างานระหว่างทำตามมูลค่าตัดเบิก " + fmtMoney(absSoc);
    } else if (pfx === "IR") {
      screen = "IR";
      flag = "58";
      rule = "glRule35";
      perRows.push({ act: "1/2", name: "รอปิดงวดผลิต (ไม่ลงรายวัน)", dr: "", cr: "", field: "Periodic รอนับสต็อกปลายงวด", skip: true });
      perNote = "Periodic ไม่ปรับบัญชีวัตถุดิบ/งานระหว่างทำรายวันระหว่างงวด";

      perpRows.push({ act: "2", name: "วัตถุดิบคงเหลือ", dr: fmtMoney(absSoc), cr: "", field: "total_amount (= SUM(sum_of_cost))", perp: true });
      perpRows.push({ act: "1", name: "งานระหว่างทำ (WIP)", dr: "", cr: fmtMoney(absSoc), field: "total_amount (= SUM(sum_of_cost))", perp: true });
      if (pl > 0n) {
        perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: fmtMoney(pl), cr: "", field: "profit_lost_cost_amount > 0", pl: true });
        perpRows.push({ act: "105", name: "วัตถุดิบคงเหลือ (หักปิดติดลบ)", dr: "", cr: fmtMoney(pl), field: "หักล้างตรงสต็อกการ์ด", pl: true });
      } else if (pl < 0n) {
        perpRows.push({ act: "105", name: "วัตถุดิบคงเหลือ (ปรับเพิ่มจาก PL)", dr: fmtMoney(absMoney(pl)), cr: "", field: "profit_lost_cost_amount < 0", pl: true });
        perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: "", cr: fmtMoney(absMoney(pl)), field: "ประหยัดต้นทุน (ลด COGS)", pl: true });
      }
      perpNote = (costType === "std" ? "รับคืนตามต้นทุนมาตรฐาน ณ วันที่รับ " : "รับคืนตาม issue_return_real_cost (เปิดใช้ทุนใบเบิก ปิดและไม่กรอกทุนใช้ค่าเฉลี่ยก่อนรับคืน) ") + fmtMoney(absSoc) + (pl !== 0n ? (" · ปรับ PL = " + (pl > 0n ? "+" : "") + fmtMoney(pl)) : "");
    } else if (pfx === "FG" || pfx === "IF") {
      screen = "IF";
      flag = costType === "std" ? "60 (Std)" : "60";
      rule = costType === "std" ? "glRule38 + ผลต่างทุนผลิต" : "glRule38";
      if (absSoc === 0n && pl === 0n) {
        perRows.push({ act: "1/2", name: "ไม่ลงบัญชี — รับสินค้าไม่กรอกทุน 0.00 บาท", dr: "0.00", cr: "0.00", field: "Periodic ไม่มีมูลค่าทุน", skip: true });
        perNote = "ตัวอย่างปิด finishgoods_cost_auto และไม่กรอกทุน จึงรับสินค้า (60) ด้วยมูลค่า 0.00 บาท";
        perpRows.push({ act: "1/2", name: "ไม่เพิ่มมูลค่าสินค้าคงเหลือ — รับสินค้าไม่กรอกทุน 0.00 บาท", dr: "0.00", cr: "0.00", field: "sum_of_cost = 0.00 (ไม่ดึง avg)", skip: true });
        perpNote = "ตัวอย่างปิด finishgoods_cost_auto รับสินค้าโดยไม่กรอกทุน จึงเพิ่มจำนวนโดยไม่เพิ่มมูลค่าคงเหลือ";
      } else if (costType === "std") {
        var fgActual = sumAmt ?? (absSoc + pl);
        var fgVar = fgActual - absSoc;
        perRows.push({ act: "1/2", name: "รอปิดงวดผลิต (ไม่ลงรายวัน)", dr: "", cr: "", field: "Periodic รอนับสต็อกปลายงวด", skip: true });
        perNote = "Periodic ไม่ปรับบัญชีสินค้าสำเร็จรูป/งานระหว่างทำรายวัน";

        perpRows.push({ act: "1", name: "สินค้าสำเร็จรูปคงเหลือ (ตามต้นทุนมาตรฐาน)", dr: fmtMoney(absSoc), cr: "", field: "qty × standard_cost", perp: true });
        if (fgVar > 0n) {
          perpRows.push({ act: "104", name: "ผลต่างต้นทุนผลิต (Unfavorable)", dr: fmtMoney(fgVar), cr: "", field: "ทุนผลิตจริงสูงกว่ามาตรฐาน", pl: true });
        } else if (fgVar < 0n) {
          perpRows.push({ act: "104", name: "ผลต่างต้นทุนผลิต (Favorable)", dr: "", cr: fmtMoney(absMoney(fgVar)), field: "ทุนผลิตจริงต่ำกว่ามาตรฐาน", pl: true });
        }
        perpRows.push({ act: "2", name: "งานระหว่างทำ (WIP)", dr: "", cr: fmtMoney(fgActual), field: "ต้นทุนผลิตสุทธิ", perp: true });
        perpNote = "รับสินค้าสำเร็จรูปเข้าคลังตามมาตรฐาน " + fmtMoney(absSoc) + (absMoney(fgVar) > 0n ? (" · ผลต่างทุนผลิต = " + (fgVar > 0n ? "+" : "") + fmtMoney(fgVar)) : "");
      } else {
        perRows.push({ act: "1/2", name: "รอปิดงวดผลิต (ไม่ลงรายวัน)", dr: "", cr: "", field: "Periodic รอนับสต็อกปลายงวด", skip: true });
        perNote = "Periodic ไม่ปรับบัญชีสินค้าสำเร็จรูป/งานระหว่างทำรายวัน";

        perpRows.push({ act: "1", name: "สินค้าสำเร็จรูปคงเหลือ", dr: fmtMoney(absSoc), cr: "", field: "total_amount (= SUM(sum_of_cost))", perp: true });
        perpRows.push({ act: "2", name: "งานระหว่างทำ (WIP)", dr: "", cr: fmtMoney(absSoc), field: "total_amount (= SUM(sum_of_cost))", perp: true });
        if (pl > 0n) {
          perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: fmtMoney(pl), cr: "", field: "profit_lost_cost_amount > 0", pl: true });
          perpRows.push({ act: "105", name: "สินค้าสำเร็จรูปคงเหลือ (หักปิดติดลบ)", dr: "", cr: fmtMoney(pl), field: "หักล้างตรงสต็อกการ์ด", pl: true });
        } else if (pl < 0n) {
          perpRows.push({ act: "105", name: "สินค้าสำเร็จรูปคงเหลือ (ปรับเพิ่มจาก PL)", dr: fmtMoney(absMoney(pl)), cr: "", field: "profit_lost_cost_amount < 0", pl: true });
          perpRows.push({ act: "104", name: "ต้นทุนขาย/ผลต่างต้นทุนปิดติดลบ (PL)", dr: "", cr: fmtMoney(absMoney(pl)), field: "ประหยัดต้นทุน (ลด COGS)", pl: true });
        }
        perpNote = "รับสินค้าสำเร็จรูปเข้าคลังจากงานระหว่างทำ " + fmtMoney(absSoc) + (pl !== 0n ? (" · ปรับ PL = " + (pl > 0n ? "+" : "") + fmtMoney(pl)) : "");
      }
    } else if (pfx === "PV") {
      screen = "DE";
      flag = "19";
      rule = "glRule29";
      var payAmt = sumAmt;
      var fx = ctx.fx;
      if (payAmt !== null && fx != null) {
        var apAmt = payAmt - fx;
        var cash = { act: "", name: "เงินสด", dr: "", cr: fmtMoney(payAmt), field: "ยอดชำระเงินสดจริง" };
        perRows.push({ act: "1", name: "เจ้าหนี้การค้า", dr: fmtMoney(apAmt), cr: "", field: "ยอดหนี้วันรับของ" });
        if (fx > 0n) perRows.push({ act: "22", name: "ขาดทุนจากอัตราแลกเปลี่ยน", dr: fmtMoney(fx), cr: "", field: "lost_profit_exchange" });
        perRows.push(cash);
        if (fx < 0n) perRows.push({ act: "22", name: "กำไรจากอัตราแลกเปลี่ยน", dr: "", cr: fmtMoney(-fx), field: "lost_profit_exchange" });
        perNote = "ผลต่างอัตราแลกเปลี่ยนวันจ่ายไม่เปลี่ยนต้นทุนสต็อก";
      } else {
        perNote = "ข้อมูลยอดชำระหรือผลต่างอัตราแลกเปลี่ยนไม่ครบ";
      }
      perpRows = perRows.slice();
      perpNote = perNote;
    }

    return {
      screen: screen,
      flag: flag,
      rule: rule,
      perRows: perRows,
      perpRows: perpRows,
      perNote: perNote,
      perpNote: perpNote
    };
  }

  function createDropRow(tr, ctx) {
    var model = buildDocGlModel(ctx);
    var colSpan = tr.children.length;
    var dropTr = document.createElement("tr");
    dropTr.className = "gl-drop-row";
    var td = document.createElement("td");
    td.colSpan = colSpan;

    var chips = '<span class="gl-pill">' + esc(model.screen) + ' · flag ' + esc(model.flag) + '</span>' +
      '<span class="gl-pill">' + esc(model.rule) + '</span>';
    if (ctx.exercise) {
      chips += '<span class="gl-pill">แบบฝึกหัด ' + esc(ctx.exercise) + ' · ยอดก่อน VAT ' +
        esc(fmtMoney(ctx.sumAmt)) + ' บาท</span>';
    }
    if (ctx.soc !== null) chips += '<span class="gl-pill perp">sum_of_cost = ' + esc(fmtMoney(ctx.soc)) + '</span>';
    if (ctx.hid) chips += '<span class="gl-pill">hidden_cost_amount = ' + esc(fmtMoney(ctx.hid)) + ' (ต้นทุนภายใน · ไม่ลง GL)</span>';
    if (ctx.pl) {
      var isStdPrice = ctx.costType === "std" && /^(?:PU|PI|PR|CN|DN)/.test(ctx.doc);
      var label = isStdPrice ? "PPV (profit_lost_cost_amount)" : "PL (profit_lost_cost_amount)";
      chips += '<span class="gl-pill pl-new">' + label + ' = ' + esc((ctx.pl > 0n ? "+" : "") + fmtMoney(ctx.pl)) + '</span>';
    }

    td.innerHTML =
      '<div class="gl-drop-panel">' +
        '<div class="gl-drop-head">' +
          '<div class="gl-drop-head-left">' +
            '<span class="gl-badge-code">' + esc(ctx.doc) + '</span>' +
            '<span>' + esc(ctx.date) + '</span>' +
            '<span style="font-weight:600;color:var(--text-muted)">' + esc(ctx.desc) + '</span>' +
          '</div>' +
          '<div class="gl-drop-head-right">' +
            chips +
            '<button type="button" class="gl-drop-close">✕ ปิด</button>' +
          '</div>' +
        '</div>' +
        '<div class="gl-split">' +
          '<div class="gl-side periodic">' +
            '<div class="gl-side-head"><span>1. แบบ Periodic (inventory_gl_post = 0)</span><span class="gl-pill skip">ฝั่งซ้าย</span></div>' +
            buildEntryTable(model.perRows, model.perNote) +
          '</div>' +
          '<div class="gl-side perpetual">' +
            '<div class="gl-side-head"><span>2. แบบ Perpetual (inventory_gl_post = 1)</span><span class="gl-pill perp">ฝั่งขวา</span></div>' +
            buildEntryTable(model.perpRows, model.perpNote) +
          '</div>' +
        '</div>' +
      '</div>';

    dropTr.appendChild(td);
    return dropTr;
  }

  function toggleDocRow(tr, btn, ctx, forceState, onAfter) {
    var next = tr.nextElementSibling;
    var isOpen = next && next.classList.contains("gl-drop-row");
    var wantOpen = forceState !== undefined ? forceState : !isOpen;

    if (wantOpen && !isOpen) {
      var dropTr = createDropRow(tr, ctx);
      tr.parentNode.insertBefore(dropTr, tr.nextSibling);
      tr.classList.add("gl-row-expanded");
      btn.classList.add("is-open");
      var c = btn.querySelector(".gl-caret");
      if (c) c.textContent = "▾";
      dropTr.querySelector(".gl-drop-close").addEventListener("click", function () {
        toggleDocRow(tr, btn, ctx, false, onAfter);
      });
    } else if (!wantOpen && isOpen) {
      next.remove();
      tr.classList.remove("gl-row-expanded");
      btn.classList.remove("is-open");
      var c2 = btn.querySelector(".gl-caret");
      if (c2) c2.textContent = "▸";
    }
    if (onAfter) onAfter();
  }

  function enhanceMovementTables() {
    var articles = document.querySelectorAll('article[id^="ex-"]');
    for (var a = 0; a < articles.length; a++) {
      (function (article) {
        var caseItems = [];
        var tblControls = [];
        var caseAllBtn = null;

        function syncAllControls() {
          for (var x = 0; x < tblControls.length; x++) {
            var tc = tblControls[x];
            var allTblOpen = tc.items.length > 0;
            for (var y = 0; y < tc.items.length; y++) {
              if (!tc.items[y].btn.classList.contains("is-open")) {
                allTblOpen = false;
                break;
              }
            }
            tc.btn.classList.toggle("is-open", allTblOpen);
            tc.btn.textContent = (allTblOpen ? "▴ ปิดทั้งหมดในตารางนี้ (" : "▾ เปิดทั้งหมดในตารางนี้ (") + tc.items.length + " แถว)";
          }
          if (caseAllBtn) {
            var allCaseOpen = caseItems.length > 0;
            for (var z = 0; z < caseItems.length; z++) {
              if (!caseItems[z].btn.classList.contains("is-open")) {
                allCaseOpen = false;
                break;
              }
            }
            caseAllBtn.classList.toggle("is-open", allCaseOpen);
            caseAllBtn.textContent = (allCaseOpen ? "▴ ปิดทั้งหมดในตัวอย่างนี้ (" : "▾ เปิดทั้งหมดในตัวอย่างนี้ (") + caseItems.length + " แถว)";
          }
        }

        var tables = article.querySelectorAll("table");
        for (var t = 0; t < tables.length; t++) {
          var tbl = tables[t];
          if (tbl.closest(".gl-drop-panel") || tbl.classList.contains("gl-entry-tbl")) continue;
          var ths = tbl.querySelectorAll("thead th");
          var costType = article.getAttribute("data-cost-type") || "avg";
          if (tbl.dataset.glEnhanced === "1") continue;
          tbl.dataset.glEnhanced = "1";
          var idx = { doc: -1, date: -1, desc: -1, inQ: -1, outQ: -1, qty: -1, soc: -1, sumAmt: -1, hid: -1, pl: -1, balQty: -1, status: -1 };
          for (var h = 0; h < ths.length; h++) {
            var ht = ths[h].textContent.replace(/\s+/g, " ").trim();
            if (ht.indexOf("เลขที่เอกสาร") !== -1) idx.doc = h;
            else if (ht === "วันที่" || ht === "วันเวลา") idx.date = h;
            else if (ht === "รายการ" || ht.indexOf("รายการ") === 0) idx.desc = h;
            else if (ht.indexOf("เข้า") === 0) idx.inQ = h;
            else if (ht.indexOf("ออก") === 0) idx.outQ = h;
            else if (ht.indexOf("จำนวน") === 0 && ht.indexOf("คงเหลือ") === -1) idx.qty = h;
            else if (ht.indexOf("sum_of_cost") !== -1 && ht.indexOf("sum_of_cost_1") === -1) idx.soc = h;
            else if (ht.indexOf("sum_amount") !== -1) idx.sumAmt = h;
            else if (ht.indexOf("hidden_cost_amount") !== -1) idx.hid = h;
            else if (ht.indexOf("profit_lost_cost_amount") !== -1) idx.pl = h;
            else if (ht.indexOf("balance_qty") !== -1 || ht.indexOf("จำนวนคงเหลือ") !== -1) idx.balQty = h;
            else if (ht.indexOf("สถานะตัวกรอง") !== -1) idx.status = h;
          }
          if (idx.doc < 0 || idx.soc < 0) continue;

          var tblItems = [];
          var rows = tbl.querySelectorAll("tbody tr");
          for (var r = 0; r < rows.length; r++) {
            (function (tr) {
              var tds = tr.children;
              if (idx.doc >= tds.length) return;
              var docTd = tds[idx.doc];
              var docText = docTd.textContent.trim();
              if (!docText || docText === "-") return;

              var inQ = idx.inQ >= 0 ? readDecimal(cellMainText(tds[idx.inQ])) : null;
              var outQ = idx.outQ >= 0 ? readDecimal(cellMainText(tds[idx.outQ])) : null;
              if (inQ === null && outQ === null && idx.qty >= 0) {
                var qRaw = cellMainText(tds[idx.qty]);
                var qVal = readDecimal(qRaw);
                if (qVal !== null) {
                  if (qVal.startsWith("-") || (qVal === "0" && tr.classList.contains("row-out"))) outQ = qVal.replace(/^-/, "");
                  else inQ = qVal.replace(/^\+/, "");
                }
              }
              var soc = idx.soc >= 0 ? parseMoney(cellMainText(tds[idx.soc])) : null;
              var sumAmt = idx.sumAmt >= 0 ? parseMoney(cellMainText(tds[idx.sumAmt])) : null;
              var hid = idx.hid >= 0 ? parseMoney(cellMainText(tds[idx.hid])) : null;
              var pl = idx.pl >= 0 ? parseMoney(cellMainText(tds[idx.pl])) : null;
              var balQty = idx.balQty >= 0 ? readDecimal(cellMainText(tds[idx.balQty])) : null;
              // data-gl-bill เป็นยอดก่อน VAT หรือยอดเงินสดที่จ่ายจริงสำหรับ PV ใช้เมื่อไม่มีคอลัมน์ยอดบิล
              if (sumAmt === null) sumAmt = parseMoney(tr.getAttribute("data-gl-bill"));
              var stockCut = parseMoney(tr.getAttribute("data-gl-stock"));
              if (stockCut !== null && soc !== null) pl = stockCut - absMoney(soc);

              var ctx = {
                costType: costType,
                doc: docText,
                date: idx.date >= 0 ? tds[idx.date].textContent.trim() : "",
                desc: idx.desc >= 0 ? tds[idx.desc].textContent.replace(/\s+/g, " ").trim() : "",
                inQty: inQ,
                outQty: outQ,
                soc: soc,
                sumAmt: sumAmt,
                exercise: tr.getAttribute("data-gl-exercise"),
                hid: hid,
                pl: pl,
                balQty: balQty,
                vat: parseMoney(tr.getAttribute("data-gl-vat")),
                revalue: parseMoney(tr.getAttribute("data-gl-revalue")),
                fx: parseMoney(tr.getAttribute("data-gl-fx")),
                status: idx.status >= 0 ? tds[idx.status].textContent.trim() : ""
              };

              var btn = document.createElement("button");
              btn.type = "button";
              btn.className = "gl-doc-btn";
              btn.title = "คลิกดูการบันทึกบัญชี Periodic (ซ้าย) | Perpetual (ขวา)";
              btn.innerHTML = '<span class="gl-caret">▸</span><span>' + esc(docText) + '</span>';
              docTd.innerHTML = "";
              docTd.appendChild(btn);
              if (ctx.exercise && idx.desc >= 0) {
                var price = document.createElement("small");
                price.className = "gl-exercise";
                var label = ctx.exercise.split(" · ");
                price.innerHTML = '<a href="itemcalcindex.html#exercise-prices">แบบฝึกหัด ' +
                  esc(label.shift()) + '</a> · ' + esc(label.join(" · ")) +
                  ' · ก่อน VAT <strong>' + esc(fmtMoney(ctx.sumAmt)) + ' บาท</strong>';
                tds[idx.desc].appendChild(price);
              }

              btn.addEventListener("click", function () {
                toggleDocRow(tr, btn, ctx, undefined, syncAllControls);
              });
              var item = { tr: tr, btn: btn, ctx: ctx };
              tblItems.push(item);
              caseItems.push(item);
            })(rows[r]);
          }

          if (tblItems.length > 0) {
            var bar = document.createElement("div");
            bar.className = "gl-tbl-bar";
            var hint = document.createElement("span");
            hint.className = "gl-tbl-hint";
            hint.textContent = "คลิกเลขที่เอกสารแต่ละแถว หรือกดปุ่มด้านขวาเพื่อเปิดดูการบันทึกบัญชี Periodic (ซ้าย) / Perpetual (ขวา)";
            var tblBtn = document.createElement("button");
            tblBtn.type = "button";
            tblBtn.className = "gl-open-all-btn";
            tblBtn.textContent = "▾ เปิดทั้งหมดในตารางนี้ (" + tblItems.length + " แถว)";
            bar.appendChild(hint);
            bar.appendChild(tblBtn);
            var insertTarget = tbl;
            if (tbl.parentNode && tbl.parentNode.classList && tbl.parentNode.classList.contains("bc-ref-table-wrap")) {
              insertTarget = tbl.parentNode;
            }
            insertTarget.parentNode.insertBefore(bar, insertTarget);

            (function (itemsRef, btnRef) {
              btnRef.addEventListener("click", function () {
                var wantOpen = !btnRef.classList.contains("is-open");
                for (var k = 0; k < itemsRef.length; k++) {
                  toggleDocRow(itemsRef[k].tr, itemsRef[k].btn, itemsRef[k].ctx, wantOpen);
                }
                syncAllControls();
              });
              tblControls.push({ btn: btnRef, items: itemsRef });
            })(tblItems, tblBtn);
          }
        }

        if (caseItems.length > 0) {
          var tagBar = article.querySelector(".case-tags");
          if (tagBar) {
            caseAllBtn = document.createElement("button");
            caseAllBtn.type = "button";
            caseAllBtn.className = "gl-case-toggle";
            caseAllBtn.textContent = "▾ เปิดทั้งหมดในตัวอย่างนี้ (" + caseItems.length + " แถว)";
            var backLink = tagBar.querySelector(".case-back-link");
            if (backLink) tagBar.insertBefore(caseAllBtn, backLink);
            else tagBar.appendChild(caseAllBtn);

            caseAllBtn.addEventListener("click", function () {
              var wantOpen = !caseAllBtn.classList.contains("is-open");
              for (var k = 0; k < caseItems.length; k++) {
                toggleDocRow(caseItems[k].tr, caseItems[k].btn, caseItems[k].ctx, wantOpen);
              }
              syncAllControls();
            });
          }
        }
      })(articles[a]);
    }
  }

  window.bcEnhanceGlTables = enhanceMovementTables;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", enhanceMovementTables);
  } else {
    enhanceMovementTables();
  }
})();

