-- =====================================================================
-- บัญชีอาจารย์แบบ "ดูข้อมูลอย่างเดียว" + หน้าจัดการบัญชีเจ้าหน้าที่
-- รันไฟล์นี้ครั้งเดียวใน Supabase Dashboard > SQL Editor
-- =====================================================================

-- 1) บทบาทใหม่: อาจารย์ (ดูข้อมูลอย่างเดียว)
INSERT INTO public.staff_roles (id, role_name, role_title) VALUES
  ('f0000000-0000-0000-0000-000000000003', 'viewer', 'อาจารย์ (ดูข้อมูลอย่างเดียว)')
ON CONFLICT (id) DO UPDATE SET role_name = EXCLUDED.role_name, role_title = EXCLUDED.role_title;

-- 2) ให้หน้า "จัดการบัญชี" เพิ่มและลบบัญชีได้
--    (เดิมมีสิทธิ์แค่อ่านและแก้ไข: "Public select staff_users", "Public update staff_users")
--    หมายเหตุ: ระบบล็อกอินเจ้าหน้าที่ด้วยตาราง staff_users เอง (ไม่ใช่ Supabase Auth)
--    การจำกัดว่าใครเข้าหน้าจัดการบัญชีได้ทำที่หน้าเว็บ (เฉพาะผู้ดูแลระบบ)
DROP POLICY IF EXISTS "Public insert staff_users" ON public.staff_users;
DROP POLICY IF EXISTS "Public delete staff_users" ON public.staff_users;
CREATE POLICY "Public insert staff_users" ON public.staff_users FOR INSERT WITH CHECK (true);
CREATE POLICY "Public delete staff_users" ON public.staff_users FOR DELETE USING (true);

-- 3) ตัวอย่างเพิ่มบัญชีอาจารย์ด้วย SQL (ไม่จำเป็น ใช้หน้า "จัดการบัญชี" ในเว็บแทนได้)
-- INSERT INTO public.staff_users (password, name, email, role_id)
-- VALUES ('เปลี่ยนรหัสนี้', 'อ.ตัวอย่าง ใจดี', 'teacher@kmutnb.ac.th',
--         'f0000000-0000-0000-0000-000000000003');

-- ตรวจสอบ: ควรเห็น 3 บทบาท (admin, committee, viewer)
SELECT id, role_name, role_title FROM public.staff_roles ORDER BY id;
