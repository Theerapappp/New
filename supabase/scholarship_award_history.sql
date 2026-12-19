-- ประวัติทุนที่ได้รับ: บันทึกวันอนุมัติและเปิดมุมมองจากใบสมัครที่อนุมัติแล้ว
-- รันหลัง supabase/schema.sql ใน Supabase SQL Editor ได้หลายครั้ง

ALTER TABLE public.scholarship_applications
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP WITH TIME ZONE;

UPDATE public.scholarship_applications
SET approved_at = updated_at
WHERE status = 'approved'
  AND approved_at IS NULL;

CREATE OR REPLACE FUNCTION public.set_scholarship_application_approved_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'approved' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved' THEN
      NEW.approved_at := COALESCE(NEW.approved_at, now());
    ELSE
      NEW.approved_at := COALESCE(NEW.approved_at, OLD.approved_at, now());
    END IF;
  ELSE
    NEW.approved_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_scholarship_application_approved_at
  ON public.scholarship_applications;

CREATE TRIGGER set_scholarship_application_approved_at
BEFORE INSERT OR UPDATE OF status
ON public.scholarship_applications
FOR EACH ROW
EXECUTE FUNCTION public.set_scholarship_application_approved_at();

CREATE OR REPLACE VIEW public.scholarship_award_history
WITH (security_invoker = true)
AS
SELECT
  application.id AS application_id,
  student.student_code,
  COALESCE(
    NULLIF(application.form_data ->> 'fullName', ''),
    concat_ws(' ', student.first_name, student.last_name)
  ) AS student_name,
  COALESCE(
    NULLIF(program.name, ''),
    NULLIF(application.form_data ->> 'scholarshipName', ''),
    'ทุนการศึกษา'
  ) AS scholarship_name,
  program.academic_year,
  program.term,
  program.amount,
  COALESCE(application.approved_at, application.updated_at) AS awarded_at
FROM public.scholarship_applications AS application
JOIN public.students AS student ON student.id = application.student_id
LEFT JOIN public.scholarship_programs AS program ON program.id = application.program_id
WHERE application.status = 'approved';

COMMENT ON VIEW public.scholarship_award_history IS
  'ประวัติทุนที่ได้รับ โดยอ้างอิงใบสมัครที่มีสถานะ approved';

-- ตรวจสอบรายการทุนที่อนุมัติแล้ว
-- SELECT * FROM public.scholarship_award_history ORDER BY awarded_at DESC;
