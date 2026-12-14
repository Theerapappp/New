import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Scholarship, ScholarshipCategory } from '../types/scholarship';
import { INITIAL_SCHOLARSHIPS } from '../data/scholarshipData';
import { getCurrentAcademicYear } from '../utils/academicCalendar';
import { stripScholarshipCode } from '../utils/scholarshipName';

interface DbScholarshipProgram {
  id: string;
  name: string;
  category_id: string | null;
  scholarship_type: string | null;
  amount: number | null;
  quota: number | null;
  is_open: boolean;
  deadline: string | null;
  academic_year: string | null;
  term: string | null;
  application_start_date: string | null;
  min_gpax: number | null;
  target_years: string[] | null;
  description: string | null;
  requirements?: string[] | null;
  documents?: string[] | null;
  funding_source?: string | null;
  pdf_url?: string | null;
  pdf_name?: string | null;
  is_hidden?: boolean | null;
  created_at: string;
  updated_at: string;
  category?: {
    id: string;
    name: string;
  } | null;
}

// แปลงชื่อหมวดหมู่ภาษาไทยเป็น slug category สำหรับฟิลเตอร์ UI
const mapCategoryNameToSlug = (catName?: string): Exclude<ScholarshipCategory, 'all'> => {
  if (!catName) return 'academic';
  if (catName.includes('เรียนดี') || catName.includes('วิชาการ')) return 'academic';
  if (catName.includes('ขาดแคลน') || catName.includes('ทุนทรัพย์')) return 'need';
  if (catName.includes('ทำงาน') || catName.includes('ผู้ช่วย') || catName.includes('TA')) return 'work';
  if (catName.includes('ศิษย์เก่า')) return 'alumni';
  if (catName.includes('กิจกรรม') || catName.includes('จิตสาธารณะ') || catName.includes('อาสา')) return 'activity';
  return 'academic';
};

const getBadgeColorByCategory = (category: Exclude<ScholarshipCategory, 'all'>): Scholarship['badgeColor'] => {
  switch (category) {
    case 'academic': return 'gold';
    case 'need': return 'blue';
    case 'work': return 'purple';
    case 'alumni': return 'emerald';
    case 'activity': return 'orange';
    default: return 'gold';
  }
};

const mapProgramToScholarship = (row: DbScholarshipProgram): Scholarship => {
  const categoryName = row.category?.name || 'ทุนการศึกษา ภาควิชาคณิตศาสตร์';
  const categorySlug = mapCategoryNameToSlug(categoryName);
  const badgeColor = getBadgeColorByCategory(categorySlug);
  const title = stripScholarshipCode(row.name);

  const isExternal = 
    categorySlug === 'alumni' ||
    row.scholarship_type === 'external' ||
    title.includes('ศิษย์เก่า') ||
    title.includes('ภายนอก') ||
    title.includes('มูลนิธิ') ||
    (row.description ? (row.description.includes('ภายนอก') || row.description.includes('ศิษย์เก่า')) : false);

  const scope: 'internal' | 'external' = isExternal ? 'external' : 'internal';
  const scopeName = scope === 'external' ? 'ทุนภายนอก (องค์กร/ศิษย์เก่า)' : 'ทุนภายใน (ภาควิชา/มจพ.)';
  const targetYears = (row.target_years ?? []).filter(year => year !== 'บัณฑิตศึกษา');

  return {
    id: row.id,
    title,
    scope,
    scopeName,
    category: categorySlug,
    categoryName,
    badgeColor,
    amount: row.amount ? `${Number(row.amount).toLocaleString()} บาท / ภาคการศึกษา` : 'ตามประกาศภาควิชา',
    totalSlots: row.quota || 10,
    remainingSlots: Math.max(1, Math.floor((row.quota || 10) * 0.4)),
    academicYear: row.academic_year || getCurrentAcademicYear(),
    term: row.term || 'ภาคการศึกษาที่ 1',
    startDate: row.application_start_date?.slice(0, 10) || undefined,
    deadline: row.deadline?.slice(0, 10) || '2026-10-31',
    status: row.is_open ? 'open' : 'closed',
    minGPAX: row.min_gpax ?? (categorySlug === 'academic' ? 3.00 : 2.00),
    targetYears: targetYears.length > 0 ? targetYears : ['ปี 1', 'ปี 2', 'ปี 3', 'ปี 4'],
    targetMajors: ['คณิตศาสตร์ประยุกต์', 'สถิติประยุกต์และการวิเคราะห์ข้อมูล'],
    description: row.description || 'ทุนการศึกษาเพื่อส่งเสริมศักยภาพนักศึกษา ภาควิชาคณิตศาสตร์ คณะวิทยาศาสตร์ประยุกต์ มจพ.',
    requirements: row.requirements && row.requirements.length > 0 ? row.requirements : [
      'เป็นนักศึกษาภาควิชาคณิตศาสตร์ คณะวิทยาศาสตร์ประยุกต์ มจพ.',
      categorySlug === 'academic' ? 'มีผลการเรียนสะสม GPAX ไม่ต่ำกว่า 3.00' : 'มีความประพฤติดีและตั้งใจศึกษาเล่าเรียน',
      'ไม่เคยถูกลงโทษทางวินัยนักศึกษา'
    ],
    documents: row.documents && row.documents.length > 0 ? row.documents : [
      'ใบแสดงผลการเรียน (Transcript)',
      'สำเนาบัตรประจำตัวนักศึกษา',
      'เอกสารรับรองคุณสมบัติตามเกณฑ์ของทุน'
    ],
    fundingSource: row.funding_source || 'กองทุนภาควิชาคณิตศาสตร์ คณะวิทยาศาสตร์ประยุกต์ มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ',
    pdfUrl: row.pdf_url || undefined,
    isHidden: row.is_hidden === true,
    manualOpen: row.is_open,
    pdfName: row.pdf_name || undefined
  };
};

/**
 * Supabase ไม่แจ้ง error ถ้า RLS ไม่อนุญาตให้แก้/ลบ แต่จะไม่มีแถวไหนถูกเปลี่ยนเลย
 * จึงต้องเช็กเองว่ามีแถวถูกเปลี่ยนจริง ไม่อย่างนั้นหน้าเว็บจะขึ้นว่าบันทึกสำเร็จทั้งที่ไม่ได้บันทึก
 */
const assertRowsChanged = (data: unknown, action: string) => {
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(
      `${action}: ไม่พบข้อมูลทุนที่ตรงกับรหัสในฐานข้อมูล หรือไม่มีสิทธิ์เข้าถึงแถวนั้น`
    );
  }
};

const parseScholarshipAmount = (amount: string): number | null => {
  const digits = amount.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const parsed = Number(digits);
  return Number.isSafeInteger(parsed) ? parsed : null;
};

export const scholarshipService = {
  /**
   * ดึงโครงการทุนทั้งหมดจากตาราง scholarship_programs เชื่อมกับ scholarship_categories
   */
  async getAllScholarships(): Promise<{ data: Scholarship[]; source: 'supabase' | 'local' }> {
    if (!isSupabaseConfigured()) {
      return { data: INITIAL_SCHOLARSHIPS, source: 'local' };
    }

    try {
      // is_hidden มีเมื่อรัน supabase/scholarship_hidden.sql แล้ว ถ้ายังไม่มีให้ดึงแบบเดิม
      const fetchPrograms = (withHidden: boolean) => supabase
        .from('scholarship_programs')
        .select(`
          id,
          name,
          category_id,
          scholarship_type,
          amount,
          quota,
          is_open,
          deadline,
          academic_year,
          term,
          application_start_date,
          min_gpax,
          target_years,
          description,
          requirements,
          documents,
          funding_source,
          pdf_url,
          pdf_name,
          ${withHidden ? 'is_hidden,' : ''}
          created_at,
          updated_at,
          category:scholarship_categories (
            id,
            name
          )
        `)
        .order('created_at', { ascending: true });

      let { data, error } = await fetchPrograms(true);
      if (error && /is_hidden/.test(error.message || '')) {
        ({ data, error } = await fetchPrograms(false));
      }

      if (error) throw error;

      if (data && data.length > 0) {
        const mapped = (data as unknown as DbScholarshipProgram[]).map(mapProgramToScholarship);
        return { data: mapped, source: 'supabase' };
      }

      // ถ้าตารางยังว่างอยู่ ให้ใช้ initial scholarships
      return { data: INITIAL_SCHOLARSHIPS, source: 'local' };
    } catch (err) {
      console.warn('ดึงข้อมูล scholarship_programs ไม่สำเร็จ, สลับไปใช้ข้อมูลภายในเครื่อง:', err);
      return { data: INITIAL_SCHOLARSHIPS, source: 'local' };
    }
  },

  /**
   * ดึงรายการหมวดหมู่ทุนจากตาราง scholarship_categories
   */
  async getCategories(): Promise<{ id: string; name: string }[]> {
    if (!isSupabaseConfigured()) return [];

    try {
      const { data, error } = await supabase
        .from('scholarship_categories')
        .select('id, name')
        .order('name');

      if (error) throw error;
      return data || [];
    } catch (err) {
      console.error('Error fetching scholarship categories:', err);
      return [];
    }
  },

  /**
   * เพิ่มโครงการทุนใหม่ลงตาราง scholarship_programs
   */
  async createScholarship(sch: Scholarship): Promise<string> {
    if (!isSupabaseConfigured()) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase');

    try {
      // ดึง category_id ที่ตรงกัน หรือใส่ null
      const categories = await this.getCategories();
      const matchedCat = categories.find(c => 
        c.name.toLowerCase().includes(sch.categoryName.toLowerCase()) || 
        sch.categoryName.toLowerCase().includes(c.name.toLowerCase())
      );

      const parsedAmount = parseScholarshipAmount(sch.amount);

      const { data, error } = await supabase.from('scholarship_programs').insert({
        name: sch.title,
        category_id: matchedCat ? matchedCat.id : null,
        scholarship_type: sch.scope,
        amount: parsedAmount,
        quota: sch.totalSlots,
        is_open: sch.status === 'open',
        description: sch.description,
        requirements: sch.requirements,
        documents: sch.documents,
        funding_source: sch.fundingSource,
        pdf_url: sch.pdfUrl || null,
        pdf_name: sch.pdfName || null,
        application_start_date: sch.startDate || null,
        deadline: sch.deadline ? `${sch.deadline}T00:00:00.000Z` : null,
        academic_year: sch.academicYear,
        term: sch.term,
        min_gpax: sch.minGPAX,
        target_years: sch.targetYears,
      })
        .select('id')
        .single();

      if (error) throw error;
      return data.id;
    } catch (err) {
      console.error('Error creating scholarship_program in Supabase:', err);
      throw err;
    }
  },

  async toggleScholarshipStatus(programId: string, isOpen: boolean): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;

    try {
      const { data, error } = await supabase
        .from('scholarship_programs')
        .update({ is_open: isOpen, updated_at: new Date().toISOString() })
        .eq('id', programId)
        .select('id');

      if (error) throw error;
      assertRowsChanged(data, 'เปิด/ปิดรับสมัครทุน');
      return true;
    } catch (err) {
      console.error('Error updating scholarship status:', err);
      return false;
    }
  },

  /**
   * แก้ไขโครงการทุนในตาราง scholarship_programs
   */
  async updateScholarship(programId: string, sch: Partial<Scholarship>): Promise<void> {
    if (!isSupabaseConfigured()) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase');

    try {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(programId)) {
        throw new Error('รหัสทุนนี้ไม่ใช่ UUID จากฐานข้อมูล อาจเป็นข้อมูลตัวอย่างหรือข้อมูลที่ยังไม่ได้บันทึกใน Supabase');
      }

      const updates: any = { updated_at: new Date().toISOString() };
      if (sch.title) updates.name = sch.title;
      if (sch.scope) updates.scholarship_type = sch.scope;
      if (sch.amount !== undefined) updates.amount = parseScholarshipAmount(sch.amount);
      if (sch.totalSlots !== undefined) updates.quota = sch.totalSlots;
      if (sch.status) updates.is_open = sch.status === 'open';
      if (sch.description !== undefined) updates.description = sch.description;
      if (sch.requirements !== undefined) updates.requirements = sch.requirements;
      if (sch.documents !== undefined) updates.documents = sch.documents;
      if (sch.fundingSource !== undefined) updates.funding_source = sch.fundingSource;
      if (sch.pdfUrl !== undefined) updates.pdf_url = sch.pdfUrl || null;
      if (sch.isHidden !== undefined) updates.is_hidden = sch.isHidden;
      if (sch.pdfName !== undefined) updates.pdf_name = sch.pdfName || null;
      if (sch.startDate !== undefined) updates.application_start_date = sch.startDate || null;
      if (sch.deadline !== undefined) updates.deadline = `${sch.deadline}T00:00:00.000Z`;
      if (sch.academicYear !== undefined) updates.academic_year = sch.academicYear;
      if (sch.term !== undefined) updates.term = sch.term;
      if (sch.minGPAX !== undefined) updates.min_gpax = sch.minGPAX;
      if (sch.targetYears !== undefined) updates.target_years = sch.targetYears;

      const { data, error } = await supabase
        .from('scholarship_programs')
        .update(updates)
        .eq('id', programId)
        .select('id');

      if (error) throw error;
      assertRowsChanged(data, 'แก้ไขข้อมูลทุน');
    } catch (err) {
      console.error('Error updating scholarship in Supabase:', err);
      throw err;
    }
  },

  async updateScholarshipDates(
    programIds: string[],
    startDate: string,
    deadline: string
  ): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;

    try {
      const { data, error } = await supabase
        .from('scholarship_programs')
        .update({
          application_start_date: startDate,
          deadline: `${deadline}T00:00:00.000Z`,
          updated_at: new Date().toISOString()
        })
        .in('id', programIds)
        .select('id');

      if (error) throw error;
      assertRowsChanged(data, 'ปรับวันรับสมัคร');
      return true;
    } catch (err) {
      console.error('Error updating scholarship dates in Supabase:', err);
      return false;
    }
  },

  async updateScholarshipTerms(programIds: string[], term: string): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;

    try {
      const { data, error } = await supabase
        .from('scholarship_programs')
        .update({ term, updated_at: new Date().toISOString() })
        .in('id', programIds)
        .select('id');

      if (error) throw error;
      assertRowsChanged(data, 'ปรับภาคการศึกษา');
      return true;
    } catch (err) {
      console.error('Error updating scholarship terms in Supabase:', err);
      return false;
    }
  },

  /**
   * ลบโครงการทุนจากตาราง scholarship_programs
   */
  async deleteScholarship(programId: string): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;

    try {
      const { data, error } = await supabase
        .from('scholarship_programs')
        .delete()
        .eq('id', programId)
        .select('id');

      if (error) throw error;
      assertRowsChanged(data, 'ลบทุน');
      return true;
    } catch (err) {
      console.error('Error deleting scholarship from Supabase:', err);
      return false;
    }
  },

  /**
   * อัปโหลดไฟล์ PDF ประกาศทุนไปยัง Supabase Storage (bucket: scholarship-pdfs)
   * ในโหมด Demo จะเก็บไฟล์เป็น Data URL ภายในข้อมูลทุน
   */
  async uploadScholarshipPdf(file: File): Promise<{ url: string; name: string }> {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      throw new Error('กรุณาเลือกไฟล์ PDF เท่านั้น');
    }

    const fileToDataUrl = () =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });

    if (isSupabaseConfigured()) {
      try {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `announcements/${crypto.randomUUID()}_${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from('scholarship-pdfs')
          .upload(path, file, { contentType: 'application/pdf', upsert: true });

        if (uploadError) throw uploadError;

        const { data: publicData } = supabase.storage
          .from('scholarship-pdfs')
          .getPublicUrl(path);
        if (!publicData.publicUrl) throw new Error('ไม่สามารถสร้างลิงก์สาธารณะสำหรับไฟล์ PDF ได้');
        return { url: publicData.publicUrl, name: file.name };
      } catch (err) {
        console.error('อัปโหลดไฟล์ PDF ไปยัง Supabase Storage ไม่สำเร็จ:', err);
        throw new Error(
          `อัปโหลดไฟล์ PDF ไม่สำเร็จ${err instanceof Error && err.message ? `: ${err.message}` : ''}`
        );
      }
    }

    const dataUrl = await fileToDataUrl();
    return { url: dataUrl, name: file.name };
  }
};
