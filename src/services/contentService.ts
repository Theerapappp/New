import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { DOWNLOAD_FORMS } from '../data/staticContent';
import { Announcement, DownloadDoc } from '../types/common';

export interface StaffSessionUser {
  id: string;
  name: string;
  email: string;
  department: string | null;
  position: string | null;
  avatarUrl: string | null;
  roleName: string;
  roleTitle: string | null;
}

interface StaffFunctionResponse {
  error?: string;
  token?: string;
  user?: StaffSessionUser;
  id?: string;
  created_at?: string;
}

const getFunctionError = async (error: unknown): Promise<string> => {
  if (typeof error === 'object' && error !== null && 'context' in error && error.context instanceof Response) {
    try {
      const body: unknown = await error.context.clone().json();
      if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
        return body.error;
      }
    } catch {
      // Fall back to the SDK error message when the response has no JSON body.
    }
  }
  return error instanceof Error ? error.message : String(error);
};

const invokeStaffFunction = async (
  body: Record<string, unknown>,
  token?: string
): Promise<{ data: StaffFunctionResponse | null; error?: string }> => {
  try {
    const { data, error } = await supabase.functions.invoke<StaffFunctionResponse>('staff-news', {
      body,
      headers: token ? { 'x-staff-session': token } : undefined
    });

    if (error) {
      const message = await getFunctionError(error);
      console.error('เรียกใช้งาน Edge Function จัดการข่าวไม่สำเร็จ:', message);
      return { data: null, error: message };
    }
    if (!data || data.error) {
      const message = data?.error || 'Edge Function ไม่ส่งผลลัพธ์กลับมา';
      console.error('Edge Function จัดการข่าวตอบกลับไม่สำเร็จ:', message);
      return { data: null, error: message };
    }
    return { data };
  } catch (error) {
    const message = await getFunctionError(error);
    console.error('เชื่อมต่อ Edge Function จัดการข่าวไม่สำเร็จ:', message);
    return { data: null, error: message };
  }
};

export const contentService = {
  async loginStaff(
    email: string,
    password: string
  ): Promise<{ token?: string; user?: StaffSessionUser; error?: string }> {
    if (!isSupabaseConfigured()) return { error: 'ยังไม่ได้เชื่อมต่อ Supabase' };

    const result = await invokeStaffFunction({ action: 'login', email, password });
    if (!result.data?.token || !result.data.user) {
      return { error: result.error || 'ข้อมูลตอบกลับจากระบบเข้าสู่ระบบไม่ถูกต้อง' };
    }
    return { token: result.data.token, user: result.data.user };
  },

  async restoreStaffSession(token: string): Promise<{ user?: StaffSessionUser; error?: string }> {
    if (!isSupabaseConfigured()) return { error: 'ยังไม่ได้เชื่อมต่อ Supabase' };

    const result = await invokeStaffFunction({ action: 'session' }, token);
    if (!result.data?.user) {
      return { error: result.error || 'ไม่พบเซสชันเจ้าหน้าที่ที่ใช้งานได้' };
    }
    return { user: result.data.user };
  },

  /**
   * ดึงข่าวสารและประกาศจากตาราง news เท่านั้น
   */
  async getNews(): Promise<{ data: Announcement[]; error?: string }> {
    if (!isSupabaseConfigured()) {
      return { data: [] };
    }

    try {
      const { data, error } = await supabase
        .from('news')
        .select(`
          id,
          title,
          content,
          image_url,
          created_at,
          category:news_categories (
            name
          )
        `)
        .eq('is_published', true)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return { data: (data || []).map((row: Record<string, unknown>, idx: number) => {
        const catObj = row.category as { name?: string } | null;
        const categoryName = catObj?.name || 'ข่าวประชาสัมพันธ์';
        const dateStr = typeof row.created_at === 'string' ? row.created_at.slice(0, 10) : 'ล่าสุด';

        return {
          id: (row.id as string) || `news-${idx}`,
          title: (row.title as string) || '',
          date: dateStr,
          tag: categoryName,
          tagType: 'primary',
          summary: (row.content as string) || '',
          linkText: 'อ่านรายละเอียด'
        };
      }) };
    } catch (err) {
      console.error('เกิดข้อผิดพลาดในการดึงข่าวสารจากฐานข้อมูล:', err);
      return {
        data: [],
        error: err instanceof Error ? err.message : String(err)
      };
    }
  },

  /**
   * ดึงรายการเอกสารดาวน์โหลดจากตาราง pdf_documents
   */
  async getPdfDocuments(): Promise<{ source: 'supabase' | 'local'; data: DownloadDoc[] }> {
    if (!isSupabaseConfigured()) {
      return { source: 'local', data: DOWNLOAD_FORMS };
    }

    try {
      const { data, error } = await supabase
        .from('pdf_documents')
        .select(`
          id,
          name,
          description,
          doc_type,
          size,
          url,
          category:pdf_document_categories (
            name
          )
        `)
        .order('created_at', { ascending: true });

      if (error) {
        console.warn('ดึงเอกสารดาวน์โหลดจาก Supabase ไม่สำเร็จ:', error.message);
        return { source: 'local', data: DOWNLOAD_FORMS };
      }

      if (!data) {
        return { source: 'supabase', data: [] };
      }

      return {
        source: 'supabase',
        data: data.map((row: Record<string, unknown>, idx: number) => {
          const catObj = row.category as { name?: string } | null;
          const categoryName = catObj?.name || 'แบบฟอร์ม';
          const description = typeof row.description === 'string' && row.description.trim()
            ? row.description
            : `หมวดหมู่: ${categoryName}`;

          return {
            id: (row.id as string) || `doc-${idx}`,
            title: (row.name as string) || '',
            desc: description,
            size: (row.size as string) || 'PDF',
            type: (row.doc_type as string) || 'PDF',
            url: (row.url as string) || '#'
          };
        })
      };
    } catch (err) {
      console.warn('เกิดข้อผิดพลาดในการดึงเอกสารดาวน์โหลด:', err);
      return { source: 'local', data: DOWNLOAD_FORMS };
    }
  },

  /**
   * เพิ่มข่าวผ่าน Edge Function ซึ่งตรวจสอบเซสชันเจ้าหน้าที่ฝั่งเซิร์ฟเวอร์
   */
  async createNews(
    news: Omit<Announcement, 'id'>,
    token: string
  ): Promise<{ data: Announcement | null; error?: string }> {
    if (!isSupabaseConfigured()) return { data: null, error: 'ยังไม่ได้เชื่อมต่อ Supabase' };
    if (!token) return { data: null, error: 'กรุณาเข้าสู่ระบบเจ้าหน้าที่ใหม่ก่อนบันทึกข่าว' };

    const result = await invokeStaffFunction({
      action: 'create',
      title: news.title,
      content: news.summary
    }, token);
    if (!result.data?.id) return { data: null, error: result.error || 'ระบบไม่ส่งรหัสข่าวกลับมา' };
    return {
      data: {
        ...news,
        id: result.data.id,
        date: typeof result.data.created_at === 'string' ? result.data.created_at.slice(0, 10) : news.date
      }
    };
  },

  /**
   * แก้ไขข่าวผ่าน Edge Function
   */
  async updateNews(
    newsId: string,
    news: Partial<Announcement>,
    token: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured()) return { ok: false, error: 'ยังไม่ได้เชื่อมต่อ Supabase' };
    if (!token) return { ok: false, error: 'กรุณาเข้าสู่ระบบเจ้าหน้าที่ใหม่ก่อนแก้ไขข่าว' };

    const result = await invokeStaffFunction({
      action: 'update',
      id: newsId,
      title: news.title,
      content: news.summary
    }, token);
    return result.data ? { ok: true } : { ok: false, error: result.error };
  },

  /**
   * ลบข่าวผ่าน Edge Function
   */
  async deleteNews(newsId: string, token: string): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured()) return { ok: false, error: 'ยังไม่ได้เชื่อมต่อ Supabase' };
    if (!token) return { ok: false, error: 'กรุณาเข้าสู่ระบบเจ้าหน้าที่ใหม่ก่อนลบข่าว' };

    const result = await invokeStaffFunction({ action: 'delete', id: newsId }, token);
    return result.data ? { ok: true } : { ok: false, error: result.error };
  },

  /**
   * เพิ่มเอกสารดาวน์โหลดใหม่ลงตาราง pdf_documents
   */
  async createPdfDocument(doc: Omit<DownloadDoc, 'id'>): Promise<{ ok: boolean; data?: DownloadDoc }> {
    if (!isSupabaseConfigured()) return { ok: false };

    try {
      const { data, error } = await supabase
        .from('pdf_documents')
        .insert([
          {
            name: doc.title,
            description: doc.desc || '',
            doc_type: doc.type || 'PDF',
            size: doc.size || 'PDF',
            url: doc.url || '#'
          }
        ])
        .select('id, name, description, doc_type, size, url')
        .single();

      if (error) throw error;

      return {
        ok: true,
        data: {
          id: data.id as string,
          title: (data.name as string) || doc.title,
          desc: (data.description as string) || doc.desc || '',
          size: (data.size as string) || doc.size || 'PDF',
          type: (data.doc_type as string) || doc.type || 'PDF',
          url: (data.url as string) || doc.url || '#'
        }
      };
    } catch (err) {
      console.error('Error creating pdf_document in Supabase:', err);
      return { ok: false };
    }
  },

  /**
   * แก้ไขเอกสารดาวน์โหลดในตาราง pdf_documents
   */
  async updatePdfDocument(docId: string, doc: Partial<DownloadDoc>): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;

    try {
      const updates: Record<string, unknown> = {};
      if (doc.title !== undefined) updates.name = doc.title;
      if (doc.desc !== undefined) updates.description = doc.desc;
      if (doc.type !== undefined) updates.doc_type = doc.type;
      if (doc.size !== undefined) updates.size = doc.size;
      if (doc.url !== undefined) updates.url = doc.url;

      const { error } = await supabase
        .from('pdf_documents')
        .update(updates)
        .eq('id', docId);

      if (error) throw error;
      return true;
    } catch (err) {
      console.error('Error updating pdf_document in Supabase:', err);
      return false;
    }
  },

  /**
   * ลบเอกสารดาวน์โหลดจากตาราง pdf_documents
   */
  async deletePdfDocument(docId: string): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;

    try {
      const { error } = await supabase
        .from('pdf_documents')
        .delete()
        .eq('id', docId);

      if (error) throw error;
      return true;
    } catch (err) {
      console.error('Error deleting pdf_document from Supabase:', err);
      return false;
    }
  }
};

