import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-staff-session',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const jsonResponse = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });

const encoder = new TextEncoder();
const encodeBase64Url = (value: string) =>
  btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');

const decodeBase64Url = (value: string): Uint8Array => {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
};

interface SessionClaims {
  sub: string;
  exp: number;
}

interface StaffRecord {
  id: string;
  name: string;
  email: string;
  department: string | null;
  position: string | null;
  avatar_url: string | null;
  staff_roles: { role_name: string; role_title: string | null } | { role_name: string; role_title: string | null }[] | null;
}

const getRole = (staff: StaffRecord) =>
  Array.isArray(staff.staff_roles) ? staff.staff_roles[0] : staff.staff_roles;

const toPublicUser = (staff: StaffRecord) => {
  const role = getRole(staff);
  return {
    id: staff.id,
    name: staff.name,
    email: staff.email,
    department: staff.department,
    position: staff.position,
    avatarUrl: staff.avatar_url,
    roleName: role?.role_name || '',
    roleTitle: role?.role_title || null
  };
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse(405, { error: 'Method not allowed' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(503, { error: 'ยังไม่ได้ตั้งค่า Supabase Edge Function Secrets ที่จำเป็น' });
  }

  try {
    const body: unknown = await req.json();
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return jsonResponse(400, { error: 'ข้อมูลคำขอไม่ถูกต้อง' });
    }

    const payload = body as Record<string, unknown>;
    const action = payload.action;
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const createSessionToken = async (staffId: string): Promise<string> => {
      const claims: SessionClaims = {
        sub: staffId,
        exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60
      };
      const encodedClaims = encodeBase64Url(JSON.stringify(claims));
      const key = await crypto.subtle.importKey(
        'raw',
        encoder.encode(serviceRoleKey),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(encodedClaims));
      return `${encodedClaims}.${encodeBase64Url(String.fromCharCode(...new Uint8Array(signature)))}`;
    };

    const getStaffFromSession = async (
      token: string | null
    ): Promise<{ staff: StaffRecord | null; error?: string }> => {
      if (!token || token.length > 2048) return { staff: null };
      const [encodedClaims, encodedSignature, ...extraParts] = token.split('.');
      if (!encodedClaims || !encodedSignature || extraParts.length > 0) return { staff: null };

      let claims: SessionClaims;
      try {
        const key = await crypto.subtle.importKey(
          'raw',
          encoder.encode(serviceRoleKey),
          { name: 'HMAC', hash: 'SHA-256' },
          false,
          ['verify']
        );
        const valid = await crypto.subtle.verify(
          'HMAC',
          key,
          decodeBase64Url(encodedSignature),
          encoder.encode(encodedClaims)
        );
        if (!valid) return { staff: null };

        claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(encodedClaims))) as SessionClaims;
        if (
          typeof claims.sub !== 'string' ||
          !claims.sub ||
          typeof claims.exp !== 'number' ||
          claims.exp <= Math.floor(Date.now() / 1000)
        ) return { staff: null };
      } catch (error) {
        console.error('อ่านเซสชันเจ้าหน้าที่ไม่สำเร็จ:', error instanceof Error ? error.message : 'unknown error');
        return { staff: null };
      }

      const { data, error } = await supabaseAdmin
        .from('staff_users')
        .select('id, name, email, department, position, avatar_url, staff_roles(role_name, role_title)')
        .eq('id', claims.sub)
        .eq('is_active', true)
        .maybeSingle();
      if (error) {
        console.error('ตรวจสอบบัญชีเซสชันเจ้าหน้าที่ไม่สำเร็จ:', error.message);
        return { staff: null, error: 'ตรวจสอบบัญชีเจ้าหน้าที่ไม่สำเร็จ' };
      }
      return { staff: data as StaffRecord | null };
    };

    if (action === 'login') {
      const email = payload.email;
      const password = payload.password;
      if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
        return jsonResponse(400, { error: 'กรุณากรอกอีเมลและรหัสผ่าน' });
      }

      const { data, error } = await supabaseAdmin
        .from('staff_users')
        .select('id, name, email, department, position, avatar_url, staff_roles(role_name, role_title)')
        .eq('email', email.trim().toLowerCase())
        .eq('password', password)
        .eq('is_active', true)
        .maybeSingle();

      if (error) {
        console.error('ตรวจสอบบัญชีเจ้าหน้าที่ไม่สำเร็จ:', error.message);
        return jsonResponse(500, { error: 'ตรวจสอบบัญชีเจ้าหน้าที่ไม่สำเร็จ' });
      }
      if (!data) return jsonResponse(401, { error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือบัญชีถูกปิดใช้งาน' });

      const staff = data as StaffRecord;
      const role = getRole(staff);
      if (!role || !['admin', 'committee', 'viewer'].includes(role.role_name)) {
        return jsonResponse(403, { error: 'บัญชีนี้ไม่มีสิทธิ์เข้าใช้งานระบบเจ้าหน้าที่' });
      }

      return jsonResponse(200, {
        token: await createSessionToken(staff.id),
        user: toPublicUser(staff)
      });
    }

    const session = await getStaffFromSession(req.headers.get('x-staff-session'));
    if (session.error) return jsonResponse(500, { error: session.error });
    const staff = session.staff;
    if (!staff) return jsonResponse(401, { error: 'เซสชันหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่' });

    if (action === 'session') {
      return jsonResponse(200, { user: toPublicUser(staff) });
    }

    const role = getRole(staff);
    if (!role || !['admin', 'committee'].includes(role.role_name)) {
      return jsonResponse(403, { error: 'บัญชีนี้ไม่มีสิทธิ์จัดการข่าวสาร' });
    }

    if (action === 'create') {
      const title = payload.title;
      const content = payload.content;
      if (typeof title !== 'string' || !title.trim() || title.length > 300) {
        return jsonResponse(400, { error: 'กรุณาระบุหัวข้อข่าวไม่เกิน 300 ตัวอักษร' });
      }
      if (typeof content !== 'string' || content.length > 30000) {
        return jsonResponse(400, { error: 'เนื้อหาข่าวไม่ถูกต้องหรือยาวเกินกำหนด' });
      }

      const { data, error } = await supabaseAdmin
        .from('news')
        .insert({ title: title.trim(), content: content.trim(), is_published: true })
        .select('id, created_at')
        .single();
      if (error) {
        console.error('บันทึกข่าวลงฐานข้อมูลไม่สำเร็จ:', error.message);
        return jsonResponse(500, { error: 'บันทึกข่าวลงฐานข้อมูลไม่สำเร็จ' });
      }
      return jsonResponse(200, { id: data.id, created_at: data.created_at });
    }

    if (action === 'update') {
      const id = payload.id;
      if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        return jsonResponse(400, { error: 'รหัสข่าวไม่ถูกต้อง' });
      }
      const updates: { title?: string; content?: string } = {};
      if (payload.title !== undefined) {
        if (typeof payload.title !== 'string' || !payload.title.trim() || payload.title.length > 300) {
          return jsonResponse(400, { error: 'กรุณาระบุหัวข้อข่าวไม่เกิน 300 ตัวอักษร' });
        }
        updates.title = payload.title.trim();
      }
      if (payload.content !== undefined) {
        if (typeof payload.content !== 'string' || payload.content.length > 30000) {
          return jsonResponse(400, { error: 'เนื้อหาข่าวไม่ถูกต้องหรือยาวเกินกำหนด' });
        }
        updates.content = payload.content.trim();
      }
      if (Object.keys(updates).length === 0) {
        return jsonResponse(400, { error: 'ไม่มีข้อมูลข่าวที่ต้องการแก้ไข' });
      }

      const { data, error } = await supabaseAdmin
        .from('news')
        .update(updates)
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (error) {
        console.error('แก้ไขข่าวในฐานข้อมูลไม่สำเร็จ:', error.message);
        return jsonResponse(500, { error: 'แก้ไขข่าวในฐานข้อมูลไม่สำเร็จ' });
      }
      if (!data) return jsonResponse(404, { error: 'ไม่พบข่าวที่ต้องการแก้ไข' });
      return jsonResponse(200, { ok: true });
    }

    if (action === 'delete') {
      const id = payload.id;
      if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        return jsonResponse(400, { error: 'รหัสข่าวไม่ถูกต้อง' });
      }

      const { data, error } = await supabaseAdmin
        .from('news')
        .delete()
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (error) {
        console.error('ลบข่าวจากฐานข้อมูลไม่สำเร็จ:', error.message);
        return jsonResponse(500, { error: 'ลบข่าวจากฐานข้อมูลไม่สำเร็จ' });
      }
      if (!data) return jsonResponse(404, { error: 'ไม่พบข่าวที่ต้องการลบ' });
      return jsonResponse(200, { ok: true });
    }

    return jsonResponse(400, { error: 'คำสั่งที่ร้องขอไม่ถูกต้อง' });
  } catch (error) {
    console.error('staff-news error:', error instanceof Error ? error.message : 'unknown error');
    return jsonResponse(500, { error: 'ดำเนินการข่าวสารไม่สำเร็จ กรุณาลองอีกครั้ง' });
  }
});
