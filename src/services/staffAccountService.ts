import { supabase, isSupabaseConfigured } from '../lib/supabase';

/** บทบาทในตาราง staff_roles */
export interface StaffRole {
  id: string;
  roleName: string;
  roleTitle: string;
}

/** บัญชีเจ้าหน้าที่ (ไม่ดึงรหัสผ่านมาที่หน้าเว็บ) */
export interface StaffAccount {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  createdAt: string;
  roleId: string;
  roleName: string;
  roleTitle: string;
}

export interface StaffAccountInput {
  firstName: string;
  lastName: string;
  email: string;
  roleId: string;
}

/** ลำดับและคำอธิบายบทบาทที่แสดงในหน้าเว็บ */
export const ROLE_INFO: Record<string, { label: string; description: string; color: string; bg: string; border: string }> = {
  admin: {
    label: 'ผู้ดูแลระบบ',
    description: 'ทำได้ทุกอย่าง รวมถึงจัดการบัญชีเจ้าหน้าที่',
    color: '#b91c1c',
    bg: '#fef2f2',
    border: '#fecaca'
  },
  committee: {
    label: 'กรรมการพิจารณาทุน',
    description: 'พิจารณาใบสมัคร จัดการทุน ข่าว และเอกสาร แต่จัดการบัญชีไม่ได้',
    color: '#047857',
    bg: '#ecfdf5',
    border: '#a7f3d0'
  },
  viewer: {
    label: 'อาจารย์ (ดูอย่างเดียว)',
    description: 'ดูใบสมัครและประวัตินักศึกษาทุกคนได้ พิมพ์ได้ แต่แก้ไขหรือตั้งผลไม่ได้',
    color: '#1d4ed8',
    bg: '#eff6ff',
    border: '#bfdbfe'
  }
};

export const ROLE_ORDER = ['admin', 'committee', 'viewer'];

export const STAFF_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;

/** สุ่มรหัสผ่านชั่วคราว (ตัด 0/O/1/l/I ที่อ่านสับสนออก) */
export const generateTempPassword = (length = 10): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  return Array.from(values, v => chars[v % chars.length]).join('');
};

const RLS_HINT = 'ฐานข้อมูลไม่อนุญาต กรุณารันไฟล์ supabase/staff_accounts.sql ใน Supabase';

type Result = { ok: true } | { ok: false; message: string };

const getFullName = (input: StaffAccountInput): string =>
  `${input.firstName.trim()} ${input.lastName.trim()}`.trim();

const toMessage = (error: { code?: string; message?: string } | null, fallback: string): string => {
  if (!error) return fallback;
  if (error.code === '23505') return 'อีเมลนี้มีบัญชีอยู่แล้ว';
  if (error.code === '42501') return RLS_HINT;
  return `${fallback} (${error.message || error.code})`;
};

export const staffAccountService = {
  isAvailable: isSupabaseConfigured,

  async listRoles(): Promise<StaffRole[]> {
    const { data, error } = await supabase.from('staff_roles').select('id, role_name, role_title');
    if (error || !data) return [];
    return (data as Array<{ id: string; role_name: string; role_title: string | null }>)
      .map(r => ({ id: r.id, roleName: r.role_name, roleTitle: r.role_title || r.role_name }))
      .sort((a, b) => ROLE_ORDER.indexOf(a.roleName) - ROLE_ORDER.indexOf(b.roleName));
  },

  async listAccounts(): Promise<StaffAccount[]> {
    const { data, error } = await supabase
      .from('staff_users')
      .select('id, name, email, is_active, created_at, role_id, staff_roles(role_name, role_title)')
      .order('created_at', { ascending: true });
    if (error || !data) {
      if (error) console.error('โหลดบัญชีเจ้าหน้าที่ไม่สำเร็จ:', error.message);
      return [];
    }
    return (data as unknown as Array<Record<string, unknown>>).map(row => {
      const rawRole = row.staff_roles as { role_name: string; role_title: string | null } | Array<{ role_name: string; role_title: string | null }> | null;
      const role = Array.isArray(rawRole) ? rawRole[0] : rawRole;
      return {
        id: String(row.id),
        name: String(row.name || ''),
        email: String(row.email || ''),
        isActive: row.is_active !== false,
        createdAt: String(row.created_at || ''),
        roleId: String(row.role_id || ''),
        roleName: role?.role_name || '',
        roleTitle: role?.role_title || role?.role_name || ''
      };
    });
  },

  async createAccount(input: StaffAccountInput, password: string): Promise<Result> {
    const email = input.email.trim().toLowerCase();
    const { data, error } = await supabase
      .from('staff_users')
      .insert([{
        password,
        name: getFullName(input),
        email,
        role_id: input.roleId,
        is_active: true
      }])
      .select('id');
    if (error) return { ok: false, message: toMessage(error, 'เพิ่มบัญชีไม่สำเร็จ') };
    if (!data || data.length === 0) return { ok: false, message: RLS_HINT };
    return { ok: true };
  },

  async updateAccount(id: string, input: StaffAccountInput): Promise<Result> {
    const email = input.email.trim().toLowerCase();
    const { data, error } = await supabase
      .from('staff_users')
      .update({
        name: getFullName(input),
        email,
        role_id: input.roleId
      })
      .eq('id', id)
      .select('id');
    if (error) return { ok: false, message: toMessage(error, 'แก้ไขบัญชีไม่สำเร็จ') };
    if (!data || data.length === 0) return { ok: false, message: RLS_HINT };
    return { ok: true };
  },

  async setActive(id: string, isActive: boolean): Promise<Result> {
    const { data, error } = await supabase
      .from('staff_users')
      .update({ is_active: isActive })
      .eq('id', id)
      .select('id');
    if (error) return { ok: false, message: toMessage(error, 'เปลี่ยนสถานะบัญชีไม่สำเร็จ') };
    if (!data || data.length === 0) return { ok: false, message: RLS_HINT };
    return { ok: true };
  },

  async resetPassword(id: string, password: string): Promise<Result> {
    const { data, error } = await supabase
      .from('staff_users')
      .update({ password })
      .eq('id', id)
      .select('id');
    if (error) return { ok: false, message: toMessage(error, 'ตั้งรหัสผ่านใหม่ไม่สำเร็จ') };
    if (!data || data.length === 0) return { ok: false, message: RLS_HINT };
    return { ok: true };
  },

  async deleteAccount(id: string): Promise<Result> {
    const { data, error } = await supabase
      .from('staff_users')
      .delete()
      .eq('id', id)
      .select('id');
    if (error) return { ok: false, message: toMessage(error, 'ลบบัญชีไม่สำเร็จ') };
    if (!data || data.length === 0) return { ok: false, message: RLS_HINT };
    return { ok: true };
  }
};
