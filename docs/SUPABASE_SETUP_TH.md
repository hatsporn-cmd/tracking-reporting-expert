# เตรียม T-REX เชื่อม Supabase

## สถานะปัจจุบัน

- แอปใช้ Supabase Auth, Postgres และ private Storage เมื่อกำหนด `VITE_SUPABASE_URL` กับ `VITE_SUPABASE_PUBLISHABLE_KEY`; `localStorage` (`trex-site-prototype-v1`) ใช้เป็น cache และ fallback
- เมื่อไม่มี environment variables แอปจะใช้ mock login และ local data ตามเดิม เพื่อให้ preview ในเครื่องทำงานได้
- การเขียนข้อมูลจะ sync อัตโนมัติหลังบันทึก; ปุ่ม **Sync** โหลดข้อมูลล่าสุดจาก Supabase และลองส่งการเปลี่ยนแปลงที่ค้างอีกครั้ง
- ไฟล์ CSV บุคลากรและอุปกรณ์เป็น master data สำหรับรายงาน ไม่ใช่ฐานข้อมูลรายการตรวจ
- ต้องรัน migration และกำหนด Auth user + membership ก่อน จึงจะใช้งานข้อมูลจริงได้

## โครงสร้างที่เตรียมไว้

| ตาราง / bucket | ใช้เก็บ |
| --- | --- |
| `projects` | Master data ของโครงการ (seed 4 โครงการที่มีในแอป) |
| `project_memberships` | ผู้ใช้ Supabase Auth และ role `site_engineer` / `viewer` รายโครงการ |
| `inspection_requests` | คำขอตรวจ วันนัด ห้อง รายการงาน และไฟล์อ้างอิง |
| `inspection_events` | ผลตรวจ checklist ผู้ตรวจ หมายเหตุ และสถานะ |
| `inspection_evidence` | metadata ของรูป/หลักฐานที่อยู่ใน Storage |
| `project_documents` | เอกสาร RI/แบบ/รายงาน พร้อมตำแหน่ง Building/Floor/Room/Trade |
| `inspection_drafts` | ฉบับร่างงานตรวจ |
| `project_activity_log` | log การเปลี่ยนแปลงสำหรับ audit |
| `project_auxiliary_records` | metadata ของ evidence pack และรายงานที่บันทึกไว้ |
| `trex-project-files` | private bucket สำหรับ PDF, รูป และไฟล์แนบ (สูงสุด 5 MB/ไฟล์) |

ตารางมี `record_json` หรือ `metadata` เพื่อเก็บฟิลด์เดิมของแอปไว้ระหว่างทยอยย้ายเป็น column ปกติ

## ขั้นตอนเตรียมฐานข้อมูล

1. เปิด Supabase Project `gzfyncychexiahnxnaxe` และตรวจให้แน่ใจว่าเป็น project/organization ที่ต้องการ
2. เปิด **SQL Editor** แล้วรัน migration ตามลำดับ: [`202611300001_trex_core.sql`](../supabase/migrations/202611300001_trex_core.sql), [`202611300002_switch_project_to_baie_river_bangpo.sql`](../supabase/migrations/202611300002_switch_project_to_baie_river_bangpo.sql), และ [`202611300003_standardize_project_locations.sql`](../supabase/migrations/202611300003_standardize_project_locations.sql) (migration 002 ย้ายข้อมูล PJ00440 ไป PJ00459 และ migration 003 ปรับที่ตั้งโครงการให้เป็นภาษาอังกฤษมาตรฐาน)
3. ที่ **Authentication → Users** สร้าง/เชิญผู้ใช้ด้วยอีเมลองค์กร และยืนยันอีเมลตามการตั้งค่า Auth
4. กำหนดสิทธิ์รายโครงการ โดยใช้ UUID ของผู้ใช้จาก Auth:

```sql
insert into public.project_memberships (project_id, user_id, role)
values
  ('PJ00888', 'UUID-จาก-หน้า-Auth-Users', 'site_engineer'),
  ('PJ00888', 'UUID-ผู้ดูข้อมูล', 'viewer');
```

5. ใน Vercel Project Settings → Environment Variables เพิ่ม (Production, Preview และ Development ตามที่ใช้):
   - `VITE_SUPABASE_URL` = `https://gzfyncychexiahnxnaxe.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = publishable key (หรือ legacy anon key) จากหน้า API Keys
6. ห้ามใส่ `service_role` / secret key ใน Vercel `VITE_*`, React, Git หรือ browser เพราะ key นี้ข้าม RLS ได้ ถ้าต้องใช้เพื่อ import ให้ใช้เฉพาะสคริปต์บนเครื่องที่เชื่อถือได้และห้าม commit

## สำรองข้อมูลจากแอปก่อนย้าย

ในแอป เลือกเมนูโปรไฟล์ด้านขวาบน → **ดาวน์โหลดข้อมูลสำรอง / Download data backup** จะได้ไฟล์ `trex-local-backup-YYYY-MM-DD.json` ซึ่งเก็บข้อมูลจาก browser เครื่องนั้น รวมถึง requests, inspections, documents, drafts และหลักฐานที่ยังอยู่ใน localStorage

ต้องสำรองจากทุก browser/device ที่มีการบันทึกข้อมูล เพราะ localStorage ไม่ได้รวมข้อมูลข้ามเครื่อง ไฟล์สำรองอาจมีรูป Base64 และข้อมูลโครงการ ควรเก็บ/ส่งต่อในพื้นที่องค์กรที่จำกัดสิทธิ์

## นำข้อมูล backup เข้า database

หลังรัน migration แล้ว ใช้สคริปต์ [`../scripts/import-trex-backup.mjs`](../scripts/import-trex-backup.mjs) นำเข้าไฟล์ JSON ที่ดาวน์โหลดจากแอป สคริปต์ใช้ Node.js 18+ และทำ upsert ตาม ID เพื่อให้รันซ้ำได้ โดยส่งข้อมูลคำขอ/ผลตรวจ/เอกสาร/ฉบับร่าง/ชุดหลักฐานไปยังตาราง และอัปโหลด Base64 รูป/เอกสารที่อยู่ใน backup ไปยัง private Storage

ใน PowerShell เปิด terminal ที่ root ของ repository แล้วกำหนด secret ชั่วคราวใน session (คำสั่ง `Read-Host` จะไม่แสดงค่าขณะพิมพ์):

```powershell
$env:SUPABASE_URL = 'https://gzfyncychexiahnxnaxe.supabase.co'
$env:SUPABASE_SERVICE_ROLE_KEY = Read-Host 'Paste the Supabase service_role/secret key locally'
node scripts/import-trex-backup.mjs 'C:\path\to\trex-local-backup-YYYY-MM-DD.json'
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
```

ใช้ service-role/secret key จาก Supabase API Keys เฉพาะใน terminal เครื่องที่เชื่อถือได้เพื่อ import ครั้งเดียวเท่านั้น สคริปต์จะไม่พิมพ์ key และไม่บันทึก key ลงไฟล์; อย่าใส่ key ในคำสั่งที่ commit, `.env.example`, React หรือ Vercel `VITE_*` ควรยืนยันชื่อ project/ref ก่อนรัน และเก็บไฟล์ backup ในพื้นที่องค์กรที่จำกัดสิทธิ์

ข้อจำกัดของข้อมูลเดิม: `Reference File Attachment` ในคำขอตรวจรุ่นปัจจุบันเก็บเพียงชื่อไฟล์ ไม่ได้เก็บ binary; สคริปต์จึงย้ายชื่อเข้า `reference_files` แต่ไม่สามารถสร้างไฟล์จริงใน Storage ได้ ต้องเลือกไฟล์ต้นฉบับอัปโหลดใหม่หลังเชื่อมแอป ส่วนรูป/เอกสารที่มี `dataUrl` ใน backup จะถูกอัปโหลดให้ และไฟล์ที่เกิน 5 MB จะทำให้สคริปต์หยุดพร้อมแจ้งไฟล์ที่ต้องจัดการก่อน

หลัง import ตรวจจำนวน record ในตารางและไฟล์ใน bucket เทียบกับข้อความสรุปของสคริปต์ก่อนใช้จริง แล้วค่อยสร้าง Auth users และ membership ตามขั้นตอนด้านบน

## เปิดใช้และย้ายข้อมูลเดิม

1. เก็บไฟล์ backup จากทุกอุปกรณ์ แล้วตรวจจำนวน requests, events, documents และไฟล์แนบก่อน/หลังย้าย
2. รัน import script ตามขั้นตอนข้างต้น
3. ใส่ URL และ publishable/anon key ใน Vercel แล้ว redeploy; ห้ามใส่ service-role key ใน frontend
4. เข้าเว็บด้วยอีเมล/รหัสผ่าน Supabase Auth; หากพบข้อความว่าไม่มี project membership ให้เพิ่ม UUID ของผู้ใช้ใน `project_memberships`
5. ตรวจว่า `viewer` อ่าน/ดาวน์โหลดได้ แต่แก้ไขไม่ได้ และ `site_engineer` เขียนได้เฉพาะโครงการที่มี membership; ตรวจการเปิดไฟล์จากอีก browser/device และสถานะ Sync
6. สำรอง localStorage จากทุกอุปกรณ์ก่อน import ข้อมูลเดิม แล้วตรวจจำนวน records และไฟล์หลัง import เทียบกับสรุปของสคริปต์

อย่าเปิดใช้แอปกับข้อมูลจริงจนกว่าจะเชื่อม Supabase Auth/CRUD และตรวจ RLS แล้ว Migration ใช้ RLS บังคับสิทธิ์ที่ฐานข้อมูล; publishable key ใช้ใน browser ได้เมื่อ RLS เปิดและ policy ถูกต้อง ส่วน secret/service-role key ต้องเก็บฝั่ง server เท่านั้น ตาม [Supabase security guidance](https://supabase.com/docs/guides/database/secure-data) และ [Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
