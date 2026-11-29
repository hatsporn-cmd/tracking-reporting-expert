# เตรียม T-REX เชื่อม Supabase

## สถานะปัจจุบัน

- แอปยังใช้ `localStorage` (`trex-site-prototype-v1`) เป็นที่เก็บหลัก แต่ละ browser/device จึงมีชุดข้อมูลของตัวเอง
- ยังไม่มี Supabase client, Auth integration หรือการ sync จากแอปไปฐานข้อมูล
- ไฟล์ CSV บุคลากรและอุปกรณ์เป็น master data สำหรับรายงาน ไม่ใช่ฐานข้อมูลรายการตรวจ
- Migration นี้เตรียม schema, RLS และ private Storage bucket เท่านั้น ยังไม่ได้เชื่อมแอปเข้ากับฐานข้อมูลและยังไม่ได้ย้ายข้อมูลจริง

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
| `trex-project-files` | private bucket สำหรับ PDF, รูป และไฟล์แนบ (สูงสุด 5 MB/ไฟล์) |

ตารางมี `record_json` หรือ `metadata` เพื่อเก็บฟิลด์เดิมของแอปไว้ระหว่างทยอยย้ายเป็น column ปกติ

## ขั้นตอนเตรียมฐานข้อมูล

1. เปิด Supabase Project `gzfyncychexiahnxnaxe` และตรวจให้แน่ใจว่าเป็น project/organization ที่ต้องการ
2. เปิด **SQL Editor** แล้วรันไฟล์ [`../supabase/migrations/202611300001_trex_core.sql`](../supabase/migrations/202611300001_trex_core.sql)
3. ที่ **Authentication → Users** สร้าง/เชิญผู้ใช้ด้วยอีเมลองค์กรก่อน ระบบ role ในหน้าเว็บปัจจุบันยังเป็น mock login; ต้องเปลี่ยนเป็น Supabase Auth ก่อนเปิดใช้ข้อมูลจริง
4. กำหนดสิทธิ์รายโครงการ โดยใช้ UUID ของผู้ใช้จาก Auth:

```sql
insert into public.project_memberships (project_id, user_id, role)
values
  ('PJ00888', 'UUID-จาก-หน้า-Auth-Users', 'site_engineer'),
  ('PJ00888', 'UUID-ผู้ดูข้อมูล', 'viewer');
```

5. ใน Vercel Project Settings → Environment Variables เพิ่ม:
   - `VITE_SUPABASE_URL` = `https://gzfyncychexiahnxnaxe.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = publishable key (หรือ legacy anon key) จากหน้า API Keys
6. ห้ามใส่ `service_role` / secret key ใน Vercel `VITE_*`, React, Git หรือ browser เพราะ key นี้ข้าม RLS ได้ ถ้าต้องใช้เพื่อ import ให้ใช้เฉพาะสคริปต์บนเครื่องที่เชื่อถือได้และห้าม commit

## สำรองข้อมูลจากแอปก่อนย้าย

ในแอป เลือกเมนูโปรไฟล์ด้านขวาบน → **ดาวน์โหลดข้อมูลสำรอง / Download data backup** จะได้ไฟล์ `trex-local-backup-YYYY-MM-DD.json` ซึ่งเก็บข้อมูลจาก browser เครื่องนั้น รวมถึง requests, inspections, documents, drafts และหลักฐานที่ยังอยู่ใน localStorage

ต้องสำรองจากทุก browser/device ที่มีการบันทึกข้อมูล เพราะ localStorage ไม่ได้รวมข้อมูลข้ามเครื่อง ไฟล์สำรองอาจมีรูป Base64 และข้อมูลโครงการ ควรเก็บ/ส่งต่อในพื้นที่องค์กรที่จำกัดสิทธิ์

## แผนย้ายและเปิดใช้งานจริง

1. เก็บไฟล์ backup จากทุกอุปกรณ์ แล้วตรวจจำนวน requests, events, documents และไฟล์แนบก่อน/หลังย้าย
2. อัปโหลด binary ของหลักฐานเข้า private Storage โดยใช้ path `project_id/building/floor/room/filename` แล้วบันทึก path ลง `inspection_evidence`/`project_documents` ห้ามเก็บ Base64 รูปไว้ใน Postgres
3. นำเข้า records ตามลำดับ: projects → memberships → requests → events → evidence/documents → drafts → activity log
4. ทำ adapter ในแอปให้ Supabase Auth เป็นตัวล็อกอินจริง และใช้ Supabase CRUD/Storage แทนการเขียนข้อมูลหลักลง localStorage; localStorage ควรเหลือไว้เป็น cache/offline copy เท่านั้น
5. ทดสอบ user `viewer` อ่านได้แต่ insert/update/delete ไม่ได้ และ `site_engineer` ทำงานได้เฉพาะโครงการที่มี membership ก่อนเปิดใช้งานจริง

อย่าเปิดใช้แอปกับข้อมูลจริงจนกว่าจะเชื่อม Supabase Auth/CRUD และตรวจ RLS แล้ว Migration ใช้ RLS บังคับสิทธิ์ที่ฐานข้อมูล; publishable key ใช้ใน browser ได้เมื่อ RLS เปิดและ policy ถูกต้อง ส่วน secret/service-role key ต้องเก็บฝั่ง server เท่านั้น ตาม [Supabase security guidance](https://supabase.com/docs/guides/database/secure-data) และ [Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
