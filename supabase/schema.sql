-- ===================================================================
-- KMUTNB Mathematics Scholarship Portal Database Schema
-- ปรับจูนตามโครงสร้างตารางใน SQL.md ให้ทำงานได้ 100% พร้อม RLS และ Seed Data
-- ใช้ไฟล์นี้ไฟล์เดียวกับ Supabase โปรเจกต์ใหม่ และรันเพียงครั้งเดียว
-- รวมส่วนเสริมที่จำเป็นจาก migration files แล้ว ไม่ใช้กับฐานข้อมูลที่มีข้อมูลอยู่
-- ไม่รวมงานตั้งเวลาอีเมล (daily_application_digest.sql) เพราะต้อง deploy function
-- และใส่ URL/secret ของแต่ละโปรเจกต์แยกต่างหาก
-- ===================================================================

-- เปิดใช้งานส่วนขยายสร้าง UUID (สำหรับ PostgreSQL บน Supabase)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ===================================================================
-- หมวดที่ 1: ตารางหลัก / หมวดหมู่ (Master & Category Tables)
-- ===================================================================

-- 1.1 สิทธิ์และบทบาทเจ้าหน้าที่
CREATE TABLE IF NOT EXISTS public.staff_roles (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  role_name CHARACTER VARYING NOT NULL UNIQUE,
  role_title CHARACTER VARYING,
  CONSTRAINT staff_roles_pkey PRIMARY KEY (id)
);

-- 1.2 ข้อมูลนักศึกษา
CREATE TABLE IF NOT EXISTS public.students (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  student_code CHARACTER VARYING UNIQUE,
  first_name CHARACTER VARYING NOT NULL,
  last_name CHARACTER VARYING NOT NULL,
  nickname CHARACTER VARYING,
  year INTEGER,
  phone CHARACTER VARYING,
  email CHARACTER VARYING,
  address_line1 TEXT,
  sub_district CHARACTER VARYING,
  district CHARACTER VARYING,
  province CHARACTER VARYING,
  postal_code CHARACTER VARYING,
  major CHARACTER VARYING,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT students_pkey PRIMARY KEY (id)
);

-- 1.3 หมวดหมู่ทุนการศึกษา
CREATE TABLE IF NOT EXISTS public.scholarship_categories (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  name CHARACTER VARYING NOT NULL UNIQUE,
  CONSTRAINT scholarship_categories_pkey PRIMARY KEY (id)
);

-- 1.4 หมวดหมู่ข่าวสาร
CREATE TABLE IF NOT EXISTS public.news_categories (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  name CHARACTER VARYING NOT NULL UNIQUE,
  CONSTRAINT news_categories_pkey PRIMARY KEY (id)
);

-- 1.5 หมวดหมู่เอกสารดาวน์โหลด
CREATE TABLE IF NOT EXISTS public.pdf_document_categories (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  name CHARACTER VARYING NOT NULL UNIQUE,
  CONSTRAINT pdf_document_categories_pkey PRIMARY KEY (id)
);

-- 1.6 หมวดหมู่ข้อเสนอแนะ / ติดต่อสอบถาม
CREATE TABLE IF NOT EXISTS public.feedbacks_categories (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  name CHARACTER VARYING NOT NULL UNIQUE,
  CONSTRAINT feedbacks_categories_pkey PRIMARY KEY (id)
);

-- ===================================================================
-- หมวดที่ 2: ตารางข้อมูลผู้ใช้และโครงการทุน (Level 1 Entities)
-- ===================================================================

-- 2.1 ข้อมูลเจ้าหน้าที่ / กรรมการพิจารณาทุน
CREATE TABLE IF NOT EXISTS public.staff_users (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  password TEXT NOT NULL,
  name CHARACTER VARYING NOT NULL,
  email CHARACTER VARYING NOT NULL UNIQUE,
  department CHARACTER VARYING,
  position CHARACTER VARYING,
  role_id UUID NOT NULL,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT staff_users_pkey PRIMARY KEY (id),
  CONSTRAINT staff_users_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.staff_roles(id) ON DELETE RESTRICT
);

-- 2.2 โครงการทุนการศึกษา (Scholarship Programs)
CREATE TABLE IF NOT EXISTS public.scholarship_programs (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  name CHARACTER VARYING NOT NULL,
  category_id UUID,
  amount NUMERIC CHECK (amount IS NULL OR amount >= 0::numeric),
  quota INTEGER CHECK (quota IS NULL OR quota >= 0),
  is_open BOOLEAN NOT NULL DEFAULT true,
  scholarship_type CHARACTER VARYING DEFAULT 'internal',
  description TEXT,
  
  -- เพิ่มฟิลด์ให้เข้ากับ Website (Scholarship Model) โดยยังคงโครงสร้างเดิม
  badge_color CHARACTER VARYING,
  academic_year CHARACTER VARYING,
  term CHARACTER VARYING,
  application_start_date DATE,
  deadline TIMESTAMP WITH TIME ZONE,
  min_gpax NUMERIC,
  max_family_income NUMERIC,
  min_volunteer_hours INTEGER,
  target_years TEXT[],
  target_majors TEXT[],
  requirements TEXT[],
  documents TEXT[],
  funding_source CHARACTER VARYING,
  pdf_url TEXT,
  pdf_name TEXT,

  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT scholarship_programs_pkey PRIMARY KEY (id),
  CONSTRAINT scholarship_programs_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.scholarship_categories(id) ON DELETE SET NULL
);


-- 2.3 ข่าวสารและประกาศทุน
CREATE TABLE IF NOT EXISTS public.news (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (length(TRIM(BOTH FROM title)) > 0),
  category_id UUID,
  content TEXT,
  image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT news_pkey PRIMARY KEY (id),
  CONSTRAINT news_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.news_categories(id) ON DELETE SET NULL
);

-- 2.4 เอกสารและแบบฟอร์มดาวน์โหลด (PDF)
CREATE TABLE IF NOT EXISTS public.pdf_documents (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (length(TRIM(BOTH FROM name)) > 0),
  description TEXT,
  doc_type TEXT DEFAULT 'PDF',
  category_id UUID,
  size TEXT,
  url TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT pdf_documents_pkey PRIMARY KEY (id),
  CONSTRAINT pdf_documents_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.pdf_document_categories(id) ON DELETE SET NULL
);

-- 2.5 ข้อเสนอแนะ / ติดต่อสอบถาม
CREATE TABLE IF NOT EXISTS public.feedbacks (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  category_id UUID,
  message TEXT,
  comments TEXT,
  rating INTEGER CHECK (rating >= 1 AND rating <= 5),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT feedbacks_pkey PRIMARY KEY (id),
  CONSTRAINT feedbacks_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.feedbacks_categories(id) ON DELETE SET NULL
);

-- ===================================================================
-- หมวดที่ 3: ตารางใบสมัครทุนการศึกษา (Application Main Table)
-- ===================================================================

CREATE TABLE IF NOT EXISTS public.scholarship_applications (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL,
  student_id UUID NOT NULL,
  gpa NUMERIC,
  scholarship_type CHARACTER VARYING,
  status CHARACTER VARYING NOT NULL DEFAULT 'pending'::character varying 
    CHECK (status::text = ANY (ARRAY['pending'::character varying, 'submitted'::character varying, 'doc_verified'::character varying, 'interview_scheduled'::character varying, 'approved'::character varying, 'rejected'::character varying, 'cancelled'::character varying]::text[])),
  note TEXT,
  reason TEXT,
  form_data JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT scholarship_applications_pkey PRIMARY KEY (id),
  CONSTRAINT scholarship_applications_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.scholarship_programs(id) ON DELETE CASCADE,
  CONSTRAINT scholarship_applications_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE
);

-- Atomic application tracking IDs: YY + TT + student year + sequence (3 digits).
CREATE TABLE IF NOT EXISTS public.application_tracking_counters (
  tracking_prefix TEXT PRIMARY KEY,
  last_sequence INTEGER NOT NULL CHECK (last_sequence BETWEEN 0 AND 999)
);

REVOKE ALL ON TABLE public.application_tracking_counters FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.allocate_application_tracking_id(
  p_academic_year TEXT,
  p_term TEXT,
  p_student_year TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_year_digits TEXT;
  v_term_digits TEXT;
  v_student_year_digits TEXT;
  v_prefix TEXT;
  v_existing_max INTEGER;
  v_sequence INTEGER;
BEGIN
  v_year_digits := regexp_replace(COALESCE(p_academic_year, ''), '[^0-9]', '', 'g');
  v_term_digits := regexp_replace(COALESCE(p_term, ''), '[^0-9]', '', 'g');
  v_student_year_digits := regexp_replace(COALESCE(p_student_year, ''), '[^0-9]', '', 'g');

  IF length(v_year_digits) <> 4
    OR length(v_term_digits) NOT BETWEEN 1 AND 2
    OR v_term_digits::INTEGER NOT BETWEEN 1 AND 99
    OR length(v_student_year_digits) <> 1
    OR v_student_year_digits::INTEGER NOT BETWEEN 1 AND 9 THEN
    RAISE EXCEPTION 'Invalid application year, term, or student year';
  END IF;

  v_prefix := right(v_year_digits, 2) || lpad(v_term_digits, 2, '0') || v_student_year_digits;

  SELECT COALESCE(MAX(substring(form_data->>'trackingId' FROM 6 FOR 3)::INTEGER), 0)
  INTO v_existing_max
  FROM public.scholarship_applications
  WHERE form_data->>'trackingId' ~ ('^' || v_prefix || '[0-9]{3}$');

  INSERT INTO public.application_tracking_counters (tracking_prefix, last_sequence)
  VALUES (v_prefix, v_existing_max + 1)
  ON CONFLICT (tracking_prefix) DO UPDATE
    SET last_sequence = GREATEST(
      public.application_tracking_counters.last_sequence,
      v_existing_max
    ) + 1
  RETURNING last_sequence INTO v_sequence;

  RETURN v_prefix || lpad(v_sequence::TEXT, 3, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.allocate_application_tracking_id(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.allocate_application_tracking_id(TEXT, TEXT, TEXT) TO anon, authenticated;

-- ===================================================================
-- หมวดที่ 4: ตารางรายละเอียดประกอบใบสมัคร (Application Child Tables)
-- ===================================================================

-- 4.1 ข้อมูลผู้ปกครอง / บิดา-มารดา
CREATE TABLE IF NOT EXISTS public.application_guardians (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL,
  relation CHARACTER VARYING NOT NULL,
  name CHARACTER VARYING,
  age INTEGER,
  vital_status CHARACTER VARYING,
  occupation CHARACTER VARYING,
  income NUMERIC CHECK (income IS NULL OR income >= 0::numeric),
  phone CHARACTER VARYING,
  is_sponsor BOOLEAN DEFAULT false,
  sponsor_details TEXT,
  CONSTRAINT application_guardians_pkey PRIMARY KEY (id),
  CONSTRAINT application_guardians_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.scholarship_applications(id) ON DELETE CASCADE
);

-- 4.2 เอกสารแนบการสมัคร
CREATE TABLE IF NOT EXISTS public.application_documents (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL,
  doc_type CHARACTER VARYING NOT NULL,
  url TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT application_documents_pkey PRIMARY KEY (id),
  CONSTRAINT application_documents_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.scholarship_applications(id) ON DELETE CASCADE
);

-- 4.3 กิจกรรม / ผลงานของนักศึกษา
CREATE TABLE IF NOT EXISTS public.application_activities (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL,
  activity_name CHARACTER VARYING NOT NULL,
  activity_description TEXT,
  image_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT application_activities_pkey PRIMARY KEY (id),
  CONSTRAINT application_activities_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.scholarship_applications(id) ON DELETE CASCADE
);

-- 4.4 ข้อมูลทุนที่เคยได้รับ
CREATE TABLE IF NOT EXISTS public.application_previous_scholarships (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL UNIQUE,
  has_previous_scholarship BOOLEAN NOT NULL DEFAULT false,
  details TEXT,
  amount NUMERIC CHECK (amount IS NULL OR amount >= 0::numeric),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT application_previous_scholarships_pkey PRIMARY KEY (id),
  CONSTRAINT application_previous_scholarships_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.scholarship_applications(id) ON DELETE CASCADE
);

-- 4.5 ข้อมูลเงินกู้ยืมเพื่อการศึกษา (กยศ./กรอ.)
CREATE TABLE IF NOT EXISTS public.application_loans (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL UNIQUE,
  has_student_loan BOOLEAN NOT NULL DEFAULT false,
  details TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT application_loans_pkey PRIMARY KEY (id),
  CONSTRAINT application_loans_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.scholarship_applications(id) ON DELETE CASCADE
);

-- 4.6 ข้อมูลการทำงานพิเศษ (Part-time)
CREATE TABLE IF NOT EXISTS public.application_part_time_jobs (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL UNIQUE,
  has_part_time_job BOOLEAN NOT NULL DEFAULT false,
  details TEXT,
  income NUMERIC CHECK (income IS NULL OR income >= 0::numeric),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT application_part_time_jobs_pkey PRIMARY KEY (id),
  CONSTRAINT application_part_time_jobs_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.scholarship_applications(id) ON DELETE CASCADE
);

-- ===================================================================
-- หมวดที่ 5: การสร้าง Indexes เพื่อความรวดเร็วในการค้นหา
-- ===================================================================

CREATE INDEX IF NOT EXISTS idx_students_student_code ON public.students(student_code);
CREATE INDEX IF NOT EXISTS idx_scholarship_programs_is_open ON public.scholarship_programs(is_open);
CREATE INDEX IF NOT EXISTS idx_scholarship_programs_category_id ON public.scholarship_programs(category_id);
CREATE INDEX IF NOT EXISTS idx_scholarship_applications_student_id ON public.scholarship_applications(student_id);
CREATE INDEX IF NOT EXISTS idx_scholarship_applications_program_id ON public.scholarship_applications(program_id);
CREATE INDEX IF NOT EXISTS idx_scholarship_applications_status ON public.scholarship_applications(status);
CREATE INDEX IF NOT EXISTS idx_news_is_published ON public.news(is_published);
CREATE INDEX IF NOT EXISTS idx_pdf_documents_category_id ON public.pdf_documents(category_id);

-- ===================================================================
-- หมวดที่ 6: Row Level Security (RLS) Policies
-- ===================================================================

-- เปิดใช้งาน RLS
ALTER TABLE public.staff_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scholarship_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_previous_scholarships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_part_time_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdf_document_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdf_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedbacks_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedbacks ENABLE ROW LEVEL SECURITY;

-- 6.1 นโยบายสำหรับ Public Read (ทุกคนดูทุน ข่าวสาร และเอกสารได้)
CREATE POLICY "Public read scholarship_categories" ON public.scholarship_categories FOR SELECT USING (true);
CREATE POLICY "Public read scholarship_programs" ON public.scholarship_programs FOR SELECT USING (true);
CREATE POLICY "Public read news_categories" ON public.news_categories FOR SELECT USING (true);
CREATE POLICY "Public read news" ON public.news FOR SELECT USING (true);
CREATE POLICY "Public read pdf_document_categories" ON public.pdf_document_categories FOR SELECT USING (true);
CREATE POLICY "Public read pdf_documents" ON public.pdf_documents FOR SELECT USING (true);
CREATE POLICY "Public insert pdf_documents" ON public.pdf_documents FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update pdf_documents" ON public.pdf_documents FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Public delete pdf_documents" ON public.pdf_documents FOR DELETE USING (true);
CREATE POLICY "Public read staff_roles" ON public.staff_roles FOR SELECT USING (true);
CREATE POLICY "Public select staff_users" ON public.staff_users FOR SELECT USING (true);
CREATE POLICY "Public update staff_users" ON public.staff_users FOR UPDATE USING (true) WITH CHECK (true);

-- 6.2 นโยบายสำหรับนักศึกษา (Public Insert & Select สำหรับยื่นและตรวจสอบสถานะ)
CREATE POLICY "Public insert students" ON public.students FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update students" ON public.students FOR UPDATE USING (true);
CREATE POLICY "Public select students" ON public.students FOR SELECT USING (true);

CREATE POLICY "Public insert applications" ON public.scholarship_applications FOR INSERT WITH CHECK (true);
CREATE POLICY "Public select applications" ON public.scholarship_applications FOR SELECT USING (true);
CREATE POLICY "Public update applications" ON public.scholarship_applications FOR UPDATE USING (true);

CREATE POLICY "Public insert guardians" ON public.application_guardians FOR INSERT WITH CHECK (true);
CREATE POLICY "Public select guardians" ON public.application_guardians FOR SELECT USING (true);

CREATE POLICY "Public insert documents" ON public.application_documents FOR INSERT WITH CHECK (true);
CREATE POLICY "Public select documents" ON public.application_documents FOR SELECT USING (true);

CREATE POLICY "Public insert activities" ON public.application_activities FOR INSERT WITH CHECK (true);
CREATE POLICY "Public select activities" ON public.application_activities FOR SELECT USING (true);

CREATE POLICY "Public insert loans" ON public.application_loans FOR INSERT WITH CHECK (true);
CREATE POLICY "Public select loans" ON public.application_loans FOR SELECT USING (true);

CREATE POLICY "Public insert part_time_jobs" ON public.application_part_time_jobs FOR INSERT WITH CHECK (true);
CREATE POLICY "Public select part_time_jobs" ON public.application_part_time_jobs FOR SELECT USING (true);

CREATE POLICY "Public insert previous_scholarships" ON public.application_previous_scholarships FOR INSERT WITH CHECK (true);
CREATE POLICY "Public select previous_scholarships" ON public.application_previous_scholarships FOR SELECT USING (true);

CREATE POLICY "Public insert feedbacks" ON public.feedbacks FOR INSERT WITH CHECK (true);

-- ===================================================================
-- หมวดที่ 7: Seed Data เริ่มต้นสำหรับภาควิชาคณิตศาสตร์ มจพ.
-- ===================================================================

-- 7.1 หมวดหมู่ทุนการศึกษา
INSERT INTO public.scholarship_categories (id, name) VALUES
  ('a0000000-0000-0000-0000-000000000001', 'ทุนเรียนดี / วิชาการ'),
  ('a0000000-0000-0000-0000-000000000002', 'ทุนขาดแคลนทุนทรัพย์'),
  ('a0000000-0000-0000-0000-000000000003', 'ทุนทำงาน / ผู้ช่วยสอน-วิจัย (TA)'),
  ('a0000000-0000-0000-0000-000000000004', 'ทุนศิษย์เก่าและผู้มีจิตศรัทธา'),
  ('a0000000-0000-0000-0000-000000000005', 'ทุนกิจกรรมและจิตสาธารณะ')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

-- 7.2 โครงการทุนการศึกษา ภาควิชาคณิตศาสตร์ (ทุนภายใน และ ทุนภายนอก)
INSERT INTO public.scholarship_programs (id, name, category_id, amount, quota, is_open, scholarship_type, description) VALUES
(
  'b0000000-0000-0000-0000-000000000001',
  'ทุนเรียนดีเด่นและสร้างชื่อเสียงทางคณิตศาสตร์',
  'a0000000-0000-0000-0000-000000000001',
  35000,
  10,
  true,
  'internal',
  'ทุนสนับสนุนนักศึกษาที่มีผลการเรียนยอดเยี่ยม หรือสร้างชื่อเสียงทางวิชาการและงานวิจัยให้แก่ภาควิชาคณิตศาสตร์ คณะวิทยาศาสตร์ประยุกต์ มจพ. เกรดเฉลี่ยสะสมไม่ต่ำกว่า 3.25'
),
(
  'b0000000-0000-0000-0000-000000000002',
  'ทุนช่วยเหลือนักศึกษาขาดแคลนทุนทรัพย์',
  'a0000000-0000-0000-0000-000000000002',
  25000,
  25,
  true,
  'internal',
  'ทุนสนับสนุนค่าครองชีพและค่าอุปกรณ์การศึกษาแก่นักศึกษาที่ครอบครัวประสบปัญหาทางเศรษฐกิจ รายได้ครอบครัวไม่เกิน 300,000 บาท/ปี เกรดเฉลี่ยสะสมไม่ต่ำกว่า 2.00'
),
(
  'b0000000-0000-0000-0000-000000000003',
  'ทุนผู้ช่วยสอนประจำรายวิชาพื้นฐาน Teaching Assistant - TA',
  'a0000000-0000-0000-0000-000000000003',
  20000,
  15,
  true,
  'internal',
  'เปิดรับนักศึกษาชั้นปีที่ 3-4 ช่วยสอน ตรวจแบบฝึกหัด ในรายวิชา Calculus I, II และ Linear Algebra'
),
(
  'b0000000-0000-0000-0000-000000000004',
  'ทุนศิษย์เก่าคณิตศาสตร์ มจพ. เพื่อการพัฒนาศักยภาพ',
  'a0000000-0000-0000-0000-000000000004',
  20000,
  12,
  true,
  'external',
  'ทุนสนับสนุนจากชมรมศิษย์เก่าภาควิชาคณิตศาสตร์ มจพ. สำหรับนักศึกษาที่มุ่งมั่นพัฒนาทักษะ Data Science, Coding หรือสอบ Certificate วิชาชีพ'
),
(
  'b0000000-0000-0000-0000-000000000005',
  'ทุนจิตสาธารณะและส่งเสริมกิจกรรมนักศึกษา',
  'a0000000-0000-0000-0000-000000000005',
  15000,
  8,
  true,
  'internal',
  'มอบแก่นักศึกษาผู้มีจิตอาสา เสียสละเพื่อส่วนรวม และเป็นแกนนำในการจัดกิจกรรมค่ายคณิตศาสตร์สัญจรหรือกิจกรรมของมหาวิทยาลัย'
),
(
  'b0000000-0000-0000-0000-000000000006',
  'ทุนส่งเสริมการแข่งขันและการวิจัยคณิตศาสตร์ระดับชาติ/นานาชาติ',
  'a0000000-0000-0000-0000-000000000001',
  30000,
  6,
  true,
  'external',
  'ทุนสนับสนุนค่าเดินทาง ค่าลงทะเบียนสำหรับการแข่งขัน Hackathon, Data Competition หรืองานประชุมวิชาการ'
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category_id = EXCLUDED.category_id,
  amount = EXCLUDED.amount,
  quota = EXCLUDED.quota,
  is_open = EXCLUDED.is_open,
  scholarship_type = EXCLUDED.scholarship_type,
  description = EXCLUDED.description,
  updated_at = now();

-- 7.3 หมวดหมู่ข่าวสาร
INSERT INTO public.news_categories (id, name) VALUES
  ('c0000000-0000-0000-0000-000000000001', 'ประกาศรับสมัครทุน'),
  ('c0000000-0000-0000-0000-000000000002', 'ประกาศผลการคัดเลือก'),
  ('c0000000-0000-0000-0000-000000000003', 'กิจกรรมและข่าวสารภาควิชา')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

-- 7.4 ข่าวสารประชาสัมพันธ์
INSERT INTO public.news (id, title, category_id, content, is_published) VALUES
(
  'd0000000-0000-0000-0000-000000000001',
  'เปิดรับสมัครทุนการศึกษาภาควิชาคณิตศาสตร์ ประจำปีการศึกษา 2567',
  'c0000000-0000-0000-0000-000000000001',
  'ภาควิชาคณิตศาสตร์ คณะวิทยาศาสตร์ประยุกต์ มจพ. เปิดรับสมัครทุนการศึกษาทุกประเภท ยื่นผ่านระบบออนไลน์ได้แล้ววันนี้ถึง 30 ตุลาคม 2567',
  true
),
(
  'd0000000-0000-0000-0000-000000000002',
  'กำหนดการสัมภาษณ์ทุนผู้ช่วยสอน (TA) ภาคเรียนที่ 1/2567',
  'c0000000-0000-0000-0000-000000000002',
  'ขอให้นักศึกษาที่ผ่านการคัดเลือกเอกสารเข้าสัมภาษณ์ ณ ห้องประชุม 704 อาคาร 78 หรือตรวจสอบผ่านระบบ Tracking',
  true
)
ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, is_published = EXCLUDED.is_published;

-- 7.5 หมวดหมู่เอกสารและแบบฟอร์ม
INSERT INTO public.pdf_document_categories (id, name) VALUES
  ('e0000000-0000-0000-0000-000000000001', 'แบบฟอร์มการสมัคร'),
  ('e0000000-0000-0000-0000-000000000002', 'ประกาศและหลักเกณฑ์')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

INSERT INTO public.pdf_documents (name, category_id, size, url) VALUES
  ('แบบฟอร์มรับรองรายได้ครอบครัว.pdf', 'e0000000-0000-0000-0000-000000000001', '245 KB', '/documents/income_cert.pdf'),
  ('เกณฑ์การให้คะแนนและการพิจารณาทุน_2567.pdf', 'e0000000-0000-0000-0000-000000000002', '512 KB', '/documents/scholarship_criteria_2567.pdf')
ON CONFLICT DO NOTHING;

-- 7.6 บทบาทเจ้าหน้าที่
INSERT INTO public.staff_roles (id, role_name, role_title) VALUES
  ('f0000000-0000-0000-0000-000000000001', 'admin', 'ผู้ดูแลระบบสูงสุด'),
  ('f0000000-0000-0000-0000-000000000002', 'committee', 'กรรมการพิจารณาทุนภาควิชา')
ON CONFLICT (id) DO UPDATE SET role_name = EXCLUDED.role_name, role_title = EXCLUDED.role_title;

-- ===================================================================
-- หมวดที่ 8: บัญชีนักศึกษา (Student Accounts) สำหรับระบบ Login
-- ===================================================================
CREATE TABLE IF NOT EXISTS public.student_accounts (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  student_code CHARACTER VARYING NOT NULL UNIQUE,
  name CHARACTER VARYING NOT NULL,
  email CHARACTER VARYING NOT NULL UNIQUE,
  phone CHARACTER VARYING,
  faculty CHARACTER VARYING DEFAULT 'คณะวิทยาศาสตร์ประยุกต์',
  major CHARACTER VARYING,
  year CHARACTER VARYING,
  gpax NUMERIC CHECK (gpax IS NULL OR (gpax >= 0::numeric AND gpax <= 4::numeric)),
  personal_info JSONB,
  password_hash CHARACTER VARYING NOT NULL,
  password_salt CHARACTER VARYING NOT NULL,
  avatar_url TEXT,
  last_login_at TIMESTAMP WITH TIME ZONE,
  login_count INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT student_accounts_pkey PRIMARY KEY (id)
);

-- 9.0 ข้อมูลส่วนตัวเชิงลึก (ที่อยู่ ครอบครัว เงินทุน กิจกรรม) ที่ย้ายมาจากใบสมัครทุน
--     คำสั่งนี้ใช้กับฐานข้อมูลเดิมที่สร้างตารางไปแล้ว
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS personal_info JSONB;
COMMENT ON COLUMN public.student_accounts.personal_info IS 'ข้อมูลส่วนตัวเพิ่มเติมของผู้สมัคร (ที่อยู่ ครอบครัว แหล่งเงินทุน กิจกรรม) เก็บเป็น JSONB';

-- 9.1 ประวัติการเข้าสู่ระบบ/ออกจากระบบของนักศึกษา
CREATE TABLE IF NOT EXISTS public.student_login_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  student_account_id UUID,
  student_code CHARACTER VARYING NOT NULL,
  student_name CHARACTER VARYING,
  action CHARACTER VARYING NOT NULL DEFAULT 'login'::character varying
    CHECK (action::text = ANY (ARRAY['login'::character varying, 'logout'::character varying, 'register'::character varying, 'password_change'::character varying]::text[])),
  success BOOLEAN NOT NULL DEFAULT true,
  failure_reason TEXT,
  user_agent TEXT,
  device_type CHARACTER VARYING,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT student_login_logs_pkey PRIMARY KEY (id),
  CONSTRAINT student_login_logs_account_fkey FOREIGN KEY (student_account_id)
    REFERENCES public.student_accounts(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_student_accounts_student_code ON public.student_accounts(student_code);
CREATE INDEX IF NOT EXISTS idx_student_accounts_email ON public.student_accounts(email);
CREATE INDEX IF NOT EXISTS idx_student_login_logs_student_code ON public.student_login_logs(student_code);
CREATE INDEX IF NOT EXISTS idx_student_login_logs_created_at ON public.student_login_logs(created_at DESC);

ALTER TABLE public.student_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_login_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public select student_accounts" ON public.student_accounts FOR SELECT USING (true);
CREATE POLICY "Public insert student_accounts" ON public.student_accounts FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update student_accounts" ON public.student_accounts FOR UPDATE USING (true);
CREATE POLICY "Public select student_login_logs" ON public.student_login_logs FOR SELECT USING (true);
CREATE POLICY "Public insert student_login_logs" ON public.student_login_logs FOR INSERT WITH CHECK (true);

-- 9.2 บัญชีนักศึกษาทดสอบ (รหัสผ่าน: student123)
INSERT INTO public.student_accounts (
  student_code, name, email, phone, faculty, major, year, gpax, password_hash, password_salt, created_at
) VALUES (
  '6604062610099',
  'นายสมคิด มุ่งมั่นวิทยา',
  's6604062610099@email.kmutnb.ac.th',
  '089-123-4567',
  'คณะวิทยาศาสตร์ประยุกต์',
  'ภาควิชาคณิตศาสตร์ (คณิตศาสตร์ประยุกต์)',
  'ปี 2',
  3.45,
  '0868c0b2cc7537d69f6853bd13f7a43996902c426b1378a9683b463e91ff6309',
  'kmutnb_math_demo_salt',
  '2026-09-01T00:00:00.000Z'
) ON CONFLICT (student_code) DO NOTHING;

-- ===================================================================
-- หมวดที่ 9: ตั้งค่าอีเมลสรุปใบสมัครรายวัน
-- ===================================================================
CREATE TABLE IF NOT EXISTS public.email_digest_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled BOOLEAN NOT NULL DEFAULT false,
  send_time CHARACTER VARYING(5) NOT NULL DEFAULT '18:00'
    CHECK (send_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  recipients TEXT[] NOT NULL DEFAULT '{}',
  test_requested_at TIMESTAMP WITH TIME ZONE,
  last_window_end TIMESTAMP WITH TIME ZONE,
  last_digest_date DATE,
  last_run_at TIMESTAMP WITH TIME ZONE,
  last_sent_at TIMESTAMP WITH TIME ZONE,
  last_sent_count INTEGER,
  last_status TEXT,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

INSERT INTO public.email_digest_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.email_digest_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ran_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  kind CHARACTER VARYING(10) NOT NULL CHECK (kind IN ('daily', 'test')),
  sent BOOLEAN NOT NULL DEFAULT false,
  application_count INTEGER NOT NULL DEFAULT 0,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  message TEXT
);

CREATE INDEX IF NOT EXISTS email_digest_logs_ran_at_idx
  ON public.email_digest_logs (ran_at DESC);

ALTER TABLE public.email_digest_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_digest_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public select email_digest_settings"
  ON public.email_digest_settings FOR SELECT USING (true);
CREATE POLICY "Public update email_digest_settings"
  ON public.email_digest_settings FOR UPDATE USING (id = 1) WITH CHECK (id = 1);
CREATE POLICY "Public select email_digest_logs"
  ON public.email_digest_logs FOR SELECT USING (true);
CREATE POLICY "Public insert email_digest_logs"
  ON public.email_digest_logs FOR INSERT WITH CHECK (true);

-- ===================================================================
-- หมวดที่ 10: จัดเก็บ OTP สำหรับรีเซ็ตรหัสผ่าน
-- ===================================================================
CREATE TABLE IF NOT EXISTS public.password_reset_otps (
  scope TEXT NOT NULL CHECK (scope IN ('student', 'staff')),
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  sent_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  window_started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  send_count INTEGER NOT NULL DEFAULT 1 CHECK (send_count >= 1),
  CONSTRAINT password_reset_otps_pkey PRIMARY KEY (scope, email)
);

ALTER TABLE public.password_reset_otps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.password_reset_otps FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.password_reset_otps TO service_role;

CREATE OR REPLACE FUNCTION public.request_password_reset_otp(
  p_scope TEXT,
  p_email TEXT,
  p_code_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_record public.password_reset_otps%ROWTYPE;
  next_window_started_at TIMESTAMP WITH TIME ZONE;
  next_send_count INTEGER;
  active_account_count INTEGER;
BEGIN
  IF p_scope IS NULL
    OR p_scope NOT IN ('student', 'staff')
    OR p_email IS NULL
    OR length(trim(p_email)) = 0
    OR length(p_email) > 254
    OR p_code_hash IS NULL
    OR p_code_hash !~ '^[0-9a-f]{64}$'
  THEN
    RAISE EXCEPTION 'Invalid password reset request';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_scope || ':' || lower(p_email)));
  IF p_scope = 'staff' THEN
    SELECT count(*) INTO active_account_count
    FROM public.staff_users
    WHERE lower(email) = lower(p_email) AND is_active = true;
  ELSE
    SELECT count(*) INTO active_account_count
    FROM public.student_accounts
    WHERE lower(email) = lower(p_email) AND is_active = true;
  END IF;

  IF active_account_count <> 1 THEN
    RETURN false;
  END IF;

  DELETE FROM public.password_reset_otps
  WHERE expires_at < now() - interval '1 day';

  SELECT * INTO current_record
  FROM public.password_reset_otps
  WHERE scope = p_scope AND email = lower(p_email)
  FOR UPDATE;

  IF FOUND THEN
    IF current_record.sent_at > now() - interval '60 seconds'
      OR (
        current_record.window_started_at > now() - interval '1 hour'
        AND current_record.send_count >= 5
      )
    THEN
      RETURN false;
    END IF;

    IF current_record.window_started_at <= now() - interval '1 hour' THEN
      next_window_started_at := now();
      next_send_count := 1;
    ELSE
      next_window_started_at := current_record.window_started_at;
      next_send_count := current_record.send_count + 1;
    END IF;

    UPDATE public.password_reset_otps
    SET code_hash = p_code_hash,
        expires_at = now() + interval '10 minutes',
        attempt_count = 0,
        sent_at = now(),
        window_started_at = next_window_started_at,
        send_count = next_send_count
    WHERE scope = p_scope AND email = lower(p_email);
  ELSE
    INSERT INTO public.password_reset_otps (
      scope, email, code_hash, expires_at, attempt_count, sent_at, window_started_at, send_count
    )
    VALUES (p_scope, lower(p_email), p_code_hash, now() + interval '10 minutes', 0, now(), now(), 1);
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_password_reset_with_otp(
  p_scope TEXT,
  p_email TEXT,
  p_code_hash TEXT,
  p_new_password TEXT,
  p_student_password_hash TEXT,
  p_student_password_salt TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_record public.password_reset_otps%ROWTYPE;
  affected_rows INTEGER;
  active_account_count INTEGER;
  account_id UUID;
BEGIN
  IF p_scope IS NULL
    OR p_scope NOT IN ('student', 'staff')
    OR p_email IS NULL
    OR length(trim(p_email)) = 0
    OR length(p_email) > 254
    OR p_code_hash IS NULL
    OR p_code_hash !~ '^[0-9a-f]{64}$'
    OR p_new_password IS NULL
    OR length(p_new_password) < 8
    OR length(p_new_password) > 128
  THEN
    RAISE EXCEPTION 'Invalid password reset request';
  END IF;

  IF p_scope = 'student'
    AND (
      p_student_password_hash IS NULL
      OR p_student_password_hash !~ '^[0-9a-f]{64}$'
      OR p_student_password_salt IS NULL
      OR p_student_password_salt !~ '^[0-9a-f]{32}$'
    )
  THEN
    RAISE EXCEPTION 'Invalid student password hash';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_scope || ':' || lower(p_email)));
  SELECT * INTO current_record
  FROM public.password_reset_otps
  WHERE scope = p_scope AND email = lower(p_email)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'invalid';
  END IF;

  IF current_record.expires_at <= now() THEN
    DELETE FROM public.password_reset_otps WHERE scope = p_scope AND email = lower(p_email);
    RETURN 'invalid';
  END IF;

  IF current_record.attempt_count >= 5 THEN
    RETURN 'locked';
  END IF;

  IF current_record.code_hash <> p_code_hash THEN
    UPDATE public.password_reset_otps
    SET attempt_count = attempt_count + 1
    WHERE scope = p_scope AND email = lower(p_email);
    IF current_record.attempt_count + 1 >= 5 THEN
      RETURN 'locked';
    END IF;
    RETURN 'invalid';
  END IF;

  IF p_scope = 'staff' THEN
    SELECT count(*) INTO active_account_count
    FROM public.staff_users
    WHERE lower(email) = lower(p_email) AND is_active = true;
    SELECT id INTO account_id
    FROM public.staff_users
    WHERE lower(email) = lower(p_email) AND is_active = true
    ORDER BY id
    LIMIT 1
    FOR UPDATE;
  ELSE
    SELECT count(*) INTO active_account_count
    FROM public.student_accounts
    WHERE lower(email) = lower(p_email) AND is_active = true;
    SELECT id INTO account_id
    FROM public.student_accounts
    WHERE lower(email) = lower(p_email) AND is_active = true
    ORDER BY id
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF active_account_count <> 1 OR account_id IS NULL THEN
    DELETE FROM public.password_reset_otps WHERE scope = p_scope AND email = lower(p_email);
    RETURN 'invalid';
  END IF;

  IF p_scope = 'staff' THEN
    UPDATE public.staff_users
    SET password = p_new_password
    WHERE id = account_id AND is_active = true;
  ELSE
    UPDATE public.student_accounts
    SET password_hash = p_student_password_hash,
        password_salt = p_student_password_salt,
        updated_at = now()
    WHERE id = account_id AND is_active = true;
  END IF;

  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  DELETE FROM public.password_reset_otps WHERE scope = p_scope AND email = lower(p_email);

  IF affected_rows = 0 THEN
    RETURN 'invalid';
  END IF;

  RETURN 'success';
END;
$$;

REVOKE ALL ON FUNCTION public.request_password_reset_otp(TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_password_reset_with_otp(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_password_reset_otp(TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_password_reset_with_otp(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)
  TO service_role;

-- ===================================================================
-- หมวดที่ 11: ส่วนเสริมจาก migration files สำหรับระบบปัจจุบัน
-- ===================================================================

-- 11.1 บทบาทผู้ดูข้อมูล และการจัดการบัญชีเจ้าหน้าที่
INSERT INTO public.staff_roles (id, role_name, role_title) VALUES
  ('f0000000-0000-0000-0000-000000000003', 'viewer', 'อาจารย์ (ดูข้อมูลอย่างเดียว)')
ON CONFLICT (id) DO UPDATE
SET role_name = EXCLUDED.role_name, role_title = EXCLUDED.role_title;

DROP POLICY IF EXISTS "Public insert staff_users" ON public.staff_users;
DROP POLICY IF EXISTS "Public delete staff_users" ON public.staff_users;
CREATE POLICY "Public insert staff_users" ON public.staff_users
  FOR INSERT WITH CHECK (true);
CREATE POLICY "Public delete staff_users" ON public.staff_users
  FOR DELETE USING (true);

-- 11.2 ฟิลด์สำหรับซ่อนทุน (application_start_date อยู่ใน schema หลักแล้ว)
ALTER TABLE public.scholarship_programs
  ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false;

-- 11.3 สิทธิ์เพิ่ม แก้ไข และลบโครงการทุน
DROP POLICY IF EXISTS "Public insert scholarship_programs" ON public.scholarship_programs;
DROP POLICY IF EXISTS "Public update scholarship_programs" ON public.scholarship_programs;
DROP POLICY IF EXISTS "Public delete scholarship_programs" ON public.scholarship_programs;
CREATE POLICY "Public insert scholarship_programs" ON public.scholarship_programs
  FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update scholarship_programs" ON public.scholarship_programs
  FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Public delete scholarship_programs" ON public.scholarship_programs
  FOR DELETE USING (true);

-- 11.4 Storage สำหรับไฟล์ PDF ประกาศทุน (Supabase Storage)
INSERT INTO storage.buckets (id, name, public)
VALUES ('scholarship-pdfs', 'scholarship-pdfs', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public read scholarship-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Public upload scholarship-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Public update scholarship-pdfs" ON storage.objects;
DROP POLICY IF EXISTS "Public delete scholarship-pdfs" ON storage.objects;
CREATE POLICY "Public read scholarship-pdfs" ON storage.objects
  FOR SELECT USING (bucket_id = 'scholarship-pdfs');
CREATE POLICY "Public upload scholarship-pdfs" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'scholarship-pdfs');
CREATE POLICY "Public update scholarship-pdfs" ON storage.objects
  FOR UPDATE USING (bucket_id = 'scholarship-pdfs');
CREATE POLICY "Public delete scholarship-pdfs" ON storage.objects
  FOR DELETE USING (bucket_id = 'scholarship-pdfs');

-- 11.5 การแจ้งผลทุนทางอีเมล
ALTER TABLE public.email_digest_settings
  ADD COLUMN IF NOT EXISTS student_notify_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS student_notify_time CHARACTER VARYING(5) NOT NULL DEFAULT '16:00',
  ADD COLUMN IF NOT EXISTS student_notify_approved BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS student_notify_interview BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS student_notify_since TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS student_last_notify_date DATE,
  ADD COLUMN IF NOT EXISTS student_last_notify_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS student_last_notify_status TEXT,
  ADD COLUMN IF NOT EXISTS student_preview_requested_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS student_test_email CHARACTER VARYING(254),
  ADD COLUMN IF NOT EXISTS student_test_run_requested_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS student_script_version TEXT;

ALTER TABLE public.email_digest_settings
  DROP CONSTRAINT IF EXISTS email_digest_settings_student_time_check;
ALTER TABLE public.email_digest_settings
  ADD CONSTRAINT email_digest_settings_student_time_check
  CHECK (student_notify_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

ALTER TABLE public.email_digest_settings
  DROP CONSTRAINT IF EXISTS email_digest_settings_student_test_email_check;
ALTER TABLE public.email_digest_settings
  ADD CONSTRAINT email_digest_settings_student_test_email_check
  CHECK (student_test_email IS NULL OR student_test_email = '' OR student_test_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$');

CREATE TABLE IF NOT EXISTS public.student_result_emails (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id UUID NOT NULL REFERENCES public.scholarship_applications(id) ON DELETE CASCADE,
  tracking_id CHARACTER VARYING,
  kind CHARACTER VARYING(10) NOT NULL CHECK (kind IN ('approved', 'interview')),
  signature TEXT NOT NULL,
  skipped BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT student_result_emails_unique UNIQUE (application_id, signature)
);

CREATE INDEX IF NOT EXISTS student_result_emails_app_idx
  ON public.student_result_emails (application_id);

ALTER TABLE public.email_digest_logs
  ALTER COLUMN kind TYPE CHARACTER VARYING(20);
ALTER TABLE public.email_digest_logs
  DROP CONSTRAINT IF EXISTS email_digest_logs_kind_check;
ALTER TABLE public.email_digest_logs
  ADD CONSTRAINT email_digest_logs_kind_check
  CHECK (kind IN ('daily', 'test', 'student', 'student_test'));

ALTER TABLE public.student_result_emails ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public select student_result_emails" ON public.student_result_emails;
DROP POLICY IF EXISTS "Public insert student_result_emails" ON public.student_result_emails;
DROP POLICY IF EXISTS "Public delete skipped student_result_emails" ON public.student_result_emails;
CREATE POLICY "Public select student_result_emails" ON public.student_result_emails
  FOR SELECT USING (true);
CREATE POLICY "Public insert student_result_emails" ON public.student_result_emails
  FOR INSERT WITH CHECK (true);
CREATE POLICY "Public delete skipped student_result_emails" ON public.student_result_emails
  FOR DELETE USING (skipped = true);
