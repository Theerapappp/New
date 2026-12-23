import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useScholarship } from '../../context/ScholarshipContext';
import {
  MIN_PASSWORD_LENGTH,
  ROLE_INFO,
  STAFF_EMAIL_PATTERN,
  StaffAccount,
  StaffAccountInput,
  StaffRole,
  generateTempPassword,
  staffAccountService
} from '../../services/staffAccountService';

const card: React.CSSProperties = {
  background: 'var(--surface-card, #ffffff)',
  border: '1px solid var(--border-light, #e2e8f0)',
  borderRadius: 14,
  padding: '18px 20px'
};
const label: React.CSSProperties = { display: 'block', fontSize: '0.84rem', fontWeight: 700, color: 'var(--navy-800, #1e293b)', marginBottom: 6 };
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border-light, #cbd5e1)', fontFamily: 'inherit', fontSize: '0.92rem' };
const hint: React.CSSProperties = { fontSize: '0.76rem', color: 'var(--text-muted, #64748b)', marginTop: 4 };

const roleInfoOf = (roleName: string) =>
  ROLE_INFO[roleName] || { label: roleName || 'ไม่ทราบบทบาท', description: '', color: '#475569', bg: '#f1f5f9', border: '#e2e8f0' };

const RoleBadge: React.FC<{ roleName: string }> = ({ roleName }) => {
  const info = roleInfoOf(roleName);
  return (
    <span style={{ fontSize: '0.74rem', fontWeight: 700, padding: '3px 9px', borderRadius: 999, color: info.color, background: info.bg, border: `1px solid ${info.border}`, whiteSpace: 'nowrap' }}>
      {info.label}
    </span>
  );
};

type FormMode = { kind: 'create' } | { kind: 'edit'; account: StaffAccount };

const splitStaffName = (fullName: string) => {
  const parts = fullName.trim().split(/\s+/);
  const lastName = parts.pop() || '';
  return { firstName: parts.join(' '), lastName };
};

/** หน้าจัดการบัญชีเจ้าหน้าที่ (เฉพาะผู้ดูแลระบบ) */
export const StaffAccountsPanel: React.FC = () => {
  const { currentUser, showToast } = useScholarship();
  const myEmail = (currentUser?.email || '').trim().toLowerCase();

  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<StaffRole[]>([]);
  const [accounts, setAccounts] = useState<StaffAccount[]>([]);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [formMode, setFormMode] = useState<FormMode | null>(null);
  const [form, setForm] = useState<StaffAccountInput>({ firstName: '', lastName: '', email: '', roleId: '' });
  const [formPassword, setFormPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [resetTarget, setResetTarget] = useState<StaffAccount | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  /** แสดงรหัสผ่านที่เพิ่งตั้ง ให้ผู้ดูแลคัดลอกไปบอกเจ้าของบัญชี */
  const [issued, setIssued] = useState<{ name: string; email: string; password: string } | null>(null);

  const load = useCallback(async () => {
    const [r, a] = await Promise.all([staffAccountService.listRoles(), staffAccountService.listAccounts()]);
    setRoles(r);
    setAccounts(a);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!staffAccountService.isAvailable()) {
      setLoading(false);
      return;
    }
    load();
  }, [load]);

  const viewerRole = roles.find(r => r.roleName === 'viewer');
  const activeAdmins = accounts.filter(a => a.roleName === 'admin' && a.isActive);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(a =>
      a.name.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q) ||
      roleInfoOf(a.roleName).label.toLowerCase().includes(q)
    );
  }, [accounts, search]);

  const countByRole = (roleName: string) => accounts.filter(a => a.roleName === roleName).length;

  /** กันผู้ดูแลระบบคนสุดท้ายถูกลด/ปิด/ลบ (ไม่งั้นจะไม่มีใครเข้าหน้านี้ได้อีก) */
  const isLastAdmin = (account: StaffAccount) =>
    account.roleName === 'admin' && account.isActive && activeAdmins.length <= 1;

  const isMe = (account: StaffAccount) => account.email.toLowerCase() === myEmail;

  const openCreate = () => {
    setForm({ firstName: '', lastName: '', email: '', roleId: viewerRole?.id || roles[0]?.id || '' });
    setFormPassword(generateTempPassword());
    setFormError('');
    setFormMode({ kind: 'create' });
  };

  const openEdit = (account: StaffAccount) => {
    setForm({ ...splitStaffName(account.name), email: account.email, roleId: account.roleId });
    setFormPassword('');
    setFormError('');
    setFormMode({ kind: 'edit', account });
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formMode) return;
    const email = form.email.trim().toLowerCase();
    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    if (!firstName || !lastName) return setFormError('กรุณากรอกชื่อและนามสกุลให้ครบถ้วน');
    if (!STAFF_EMAIL_PATTERN.test(email)) return setFormError('รูปแบบอีเมลไม่ถูกต้อง');
    if (!form.roleId) return setFormError('กรุณาเลือกบทบาท');
    if (accounts.some(a => a.email.toLowerCase() === email && (formMode.kind === 'create' || a.id !== formMode.account.id))) {
      return setFormError('อีเมลนี้มีบัญชีอยู่แล้ว');
    }

    if (formMode.kind === 'edit') {
      const target = formMode.account;
      const newRole = roles.find(r => r.id === form.roleId)?.roleName;
      if (newRole !== 'admin' && isLastAdmin(target)) {
        return setFormError('เปลี่ยนบทบาทไม่ได้: นี่คือผู้ดูแลระบบคนสุดท้าย ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน');
      }
      if (newRole !== target.roleName && isMe(target)) {
        return setFormError('เปลี่ยนบทบาทของบัญชีตัวเองไม่ได้ ให้ผู้ดูแลระบบคนอื่นเปลี่ยนให้');
      }
    } else if (formPassword.length < MIN_PASSWORD_LENGTH) {
      return setFormError(`รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`);
    }

    setSaving(true);
    const input: StaffAccountInput = { ...form, firstName, lastName, email };
    const fullName = `${firstName} ${lastName}`;
    const result = formMode.kind === 'create'
      ? await staffAccountService.createAccount(input, formPassword)
      : await staffAccountService.updateAccount(formMode.account.id, input);
    setSaving(false);

    if (!result.ok) {
      setFormError(result.message);
      return;
    }
    if (formMode.kind === 'create') {
      setIssued({ name: fullName, email, password: formPassword });
      showToast(`เพิ่มบัญชี ${fullName} แล้ว`, 'success');
    } else {
      showToast(`บันทึกบัญชี ${fullName} แล้ว`, 'success');
      if (isMe(formMode.account)) showToast('ข้อมูลบัญชีตัวเองจะอัปเดตเมื่อเข้าสู่ระบบใหม่', 'info');
    }
    setFormMode(null);
    load();
  };

  const handleToggleActive = async (account: StaffAccount) => {
    if (account.isActive && isMe(account)) return showToast('ปิดใช้งานบัญชีตัวเองไม่ได้', 'warning');
    if (account.isActive && isLastAdmin(account)) return showToast('ปิดไม่ได้: ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อย 1 คน', 'warning');
    const next = !account.isActive;
    if (!next && !window.confirm(`ปิดใช้งานบัญชี "${account.name}"?\nเจ้าของบัญชีจะเข้าสู่ระบบไม่ได้จนกว่าจะเปิดใช้งานอีกครั้ง`)) return;
    setBusyId(account.id);
    const result = await staffAccountService.setActive(account.id, next);
    setBusyId(null);
    if (!result.ok) return showToast(result.message, 'error');
    showToast(next ? `เปิดใช้งานบัญชี ${account.name} แล้ว` : `ปิดใช้งานบัญชี ${account.name} แล้ว`, 'info');
    load();
  };

  const handleDelete = async (account: StaffAccount) => {
    if (isMe(account)) return showToast('ลบบัญชีตัวเองไม่ได้', 'warning');
    if (isLastAdmin(account)) return showToast('ลบไม่ได้: ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน', 'warning');
    if (!window.confirm(`ลบบัญชี "${account.name}" (${account.email}) ถาวร?\nกู้คืนไม่ได้ ถ้าแค่ไม่ให้เข้าสู่ระบบชั่วคราว ให้กด "ปิดใช้งาน" แทน`)) return;
    setBusyId(account.id);
    const result = await staffAccountService.deleteAccount(account.id);
    setBusyId(null);
    if (!result.ok) return showToast(result.message, 'error');
    showToast(`ลบบัญชี ${account.name} แล้ว`, 'info');
    load();
  };

  const openReset = (account: StaffAccount) => {
    setResetTarget(account);
    setResetPassword(generateTempPassword());
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetPassword.length < MIN_PASSWORD_LENGTH) return showToast(`รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`, 'warning');
    setSaving(true);
    const result = await staffAccountService.resetPassword(resetTarget.id, resetPassword);
    setSaving(false);
    if (!result.ok) return showToast(result.message, 'error');
    setIssued({ name: resetTarget.name, email: resetTarget.email, password: resetPassword });
    setResetTarget(null);
  };

  const copyIssued = async () => {
    if (!issued) return;
    const text = `บัญชีระบบทุนการศึกษา ภาควิชาคณิตศาสตร์\nอีเมล: ${issued.email}\nรหัสผ่าน: ${issued.password}\nกรุณาเปลี่ยนรหัสผ่านหลังเข้าสู่ระบบครั้งแรก`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('คัดลอกแล้ว', 'success');
    } catch {
      showToast('คัดลอกไม่สำเร็จ กรุณาคัดลอกเอง', 'warning');
    }
  };

  if (!staffAccountService.isAvailable()) {
    return <div style={card}>หน้าจัดการบัญชีใช้ได้เมื่อเชื่อมต่อ Supabase แล้วเท่านั้น</div>;
  }

  const modalShell = (title: string, onClose: () => void, body: React.ReactNode, onSubmit: (e: React.FormEvent) => void, submitText: string) =>
    createPortal(
      <div className="modal-backdrop open" style={{ zIndex: 2600 }}>
        <form className="modal-card" role="dialog" aria-modal="true" onSubmit={onSubmit} style={{ maxWidth: 560, width: 'min(100%, 560px)' }}>
          <div className="modal-header">
            <h3 style={{ margin: 0 }}>{title}</h3>
            <button type="button" className="modal-close-btn" onClick={onClose} aria-label="ปิด" disabled={saving}>&times;</button>
          </div>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>{body}</div>
          <div className="modal-footer" style={{ gap: 10 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={saving}>ยกเลิก</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'กำลังบันทึก...' : submitText}</button>
          </div>
        </form>
      </div>,
      document.body
    );

  const selectedRoleName = roles.find(r => r.id === form.roleId)?.roleName || '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 300px' }}>
            <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>จัดการบัญชีเจ้าหน้าที่</h3>
            <p style={{ ...hint, marginTop: 0 }}>เพิ่มบัญชีอาจารย์ กำหนดบทบาท ตั้งรหัสผ่านใหม่ และปิดใช้งานบัญชี (เฉพาะผู้ดูแลระบบ)</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate} disabled={roles.length === 0}>
            + เพิ่มบัญชี
          </button>
        </div>

        {!loading && !viewerRole && (
          <div style={{ padding: '8px 12px', borderRadius: 8, background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.84rem', marginTop: 12 }}>
            ยังไม่มีบทบาท "อาจารย์ (ดูอย่างเดียว)" กรุณารัน <code>supabase/staff_accounts.sql</code> ใน Supabase แล้วรีเฟรชหน้านี้
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginTop: 14 }}>
          {['admin', 'committee', 'viewer'].map(roleName => {
            const info = roleInfoOf(roleName);
            return (
              <div key={roleName} style={{ padding: '10px 12px', borderRadius: 10, background: info.bg, border: `1px solid ${info.border}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, color: info.color, fontWeight: 700, fontSize: '0.88rem' }}>
                  <span>{info.label}</span>
                  <span>{countByRole(roleName)} บัญชี</span>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--navy-700, #334155)', marginTop: 4, lineHeight: 1.5 }}>{info.description}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div style={card}>
        <input
          type="search"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="ค้นหาชื่อ อีเมล หน่วยงาน หรือบทบาท"
          aria-label="ค้นหาบัญชี"
          style={{ ...input, marginBottom: 12 }}
        />

        {loading ? (
          <div style={{ color: 'var(--text-muted)' }}>กำลังโหลด...</div>
        ) : filtered.length === 0 ? (
          <div style={{ color: 'var(--text-muted)' }}>ไม่พบบัญชี</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.8rem', borderBottom: '1px solid var(--border-light, #e2e8f0)' }}>
                  <th style={{ padding: '8px' }}>ชื่อ / อีเมล</th>
                  <th style={{ padding: '8px' }}>บทบาท</th>
                  <th style={{ padding: '8px' }}>สถานะ</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(account => (
                  <tr key={account.id} style={{ borderBottom: '1px solid var(--border-light, #f1f5f9)', opacity: account.isActive ? 1 : 0.6 }}>
                    <td style={{ padding: '10px 8px' }}>
                      <div style={{ fontWeight: 700 }}>
                        {account.name}
                        {isMe(account) && <span style={{ marginLeft: 6, fontSize: '0.72rem', color: 'var(--math-green, #077b38)' }}>(คุณ)</span>}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{account.email}</div>
                    </td>
                    <td style={{ padding: '10px 8px' }}><RoleBadge roleName={account.roleName} /></td>
                    <td style={{ padding: '10px 8px' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: account.isActive ? '#047857' : '#64748b' }}>
                        {account.isActive ? '● ใช้งานได้' : '○ ปิดใช้งาน'}
                      </span>
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(account)} disabled={busyId === account.id}>แก้ไข</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openReset(account)} disabled={busyId === account.id}>ตั้งรหัสผ่านใหม่</button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleToggleActive(account)}
                          disabled={busyId === account.id || (account.isActive && (isMe(account) || isLastAdmin(account)))}
                        >
                          {account.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => handleDelete(account)}
                          disabled={busyId === account.id || isMe(account) || isLastAdmin(account)}
                          style={{ color: '#dc2626', border: '1px solid #fecaca', background: '#fef2f2' }}
                        >
                          ลบ
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formMode && modalShell(
        formMode.kind === 'create' ? 'เพิ่มบัญชีเจ้าหน้าที่' : `แก้ไขบัญชี ${formMode.account.name}`,
        () => setFormMode(null),
        <>
          <div>
            <label htmlFor="staff-first-name" style={label}>ชื่อ *</label>
            <input id="staff-first-name" autoComplete="given-name" style={input} value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} placeholder="เช่น สมชาย หรือ ผศ.ดร.สมชาย" required />
          </div>
          <div>
            <label htmlFor="staff-last-name" style={label}>นามสกุล *</label>
            <input id="staff-last-name" autoComplete="family-name" style={input} value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} placeholder="นามสกุล" required />
          </div>
          <div>
            <label htmlFor="staff-email" style={label}>อีเมล (ใช้เข้าสู่ระบบ) *</label>
            <input id="staff-email" type="email" style={input} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="name@kmutnb.ac.th" required />
          </div>
          <div>
            <label htmlFor="staff-role" style={label}>บทบาท *</label>
            <select id="staff-role" style={input} value={form.roleId} onChange={e => setForm({ ...form, roleId: e.target.value })} required>
              {roles.map(r => (
                <option key={r.id} value={r.id}>{roleInfoOf(r.roleName).label}</option>
              ))}
            </select>
            {selectedRoleName && <div style={hint}>{roleInfoOf(selectedRoleName).description}</div>}
          </div>
          {formMode.kind === 'create' && (
            <div>
              <label htmlFor="staff-password" style={label}>รหัสผ่านเริ่มต้น *</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input id="staff-password" style={{ ...input, fontFamily: 'monospace' }} value={formPassword} onChange={e => setFormPassword(e.target.value)} minLength={MIN_PASSWORD_LENGTH} required />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFormPassword(generateTempPassword())}>สุ่มใหม่</button>
              </div>
              <div style={hint}>อย่างน้อย {MIN_PASSWORD_LENGTH} ตัวอักษร บันทึกแล้วจะแสดงให้คัดลอกไปส่งให้เจ้าของบัญชี</div>
            </div>
          )}
          {formError && (
            <div role="alert" style={{ padding: '8px 12px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.84rem' }}>{formError}</div>
          )}
        </>,
        handleSubmitForm,
        formMode.kind === 'create' ? 'เพิ่มบัญชี' : 'บันทึก'
      )}

      {resetTarget && modalShell(
        `ตั้งรหัสผ่านใหม่: ${resetTarget.name}`,
        () => setResetTarget(null),
        <>
          <div style={{ fontSize: '0.86rem' }}>{resetTarget.email}</div>
          <div>
            <label htmlFor="staff-reset" style={label}>รหัสผ่านใหม่</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input id="staff-reset" style={{ ...input, fontFamily: 'monospace' }} value={resetPassword} onChange={e => setResetPassword(e.target.value)} minLength={MIN_PASSWORD_LENGTH} required />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setResetPassword(generateTempPassword())}>สุ่มใหม่</button>
            </div>
            <div style={hint}>รหัสผ่านเดิมจะใช้ไม่ได้ทันที</div>
          </div>
        </>,
        handleResetPassword,
        'ตั้งรหัสผ่านใหม่'
      )}

      {issued && createPortal(
        <div className="modal-backdrop open" style={{ zIndex: 2700 }}>
          <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 480, width: 'min(100%, 480px)' }}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>ส่งข้อมูลเข้าสู่ระบบให้ {issued.name}</h3>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--surface-ground, #f8fafc)', border: '1px solid var(--border-light, #e2e8f0)', fontSize: '0.92rem', lineHeight: 1.8 }}>
                <div>อีเมล: <strong>{issued.email}</strong></div>
                <div>รหัสผ่าน: <strong style={{ fontFamily: 'monospace', fontSize: '1rem' }}>{issued.password}</strong></div>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#92400e' }}>
                รหัสผ่านนี้จะแสดงครั้งเดียว คัดลอกไปส่งให้เจ้าของบัญชี แล้วแนะนำให้เปลี่ยนรหัสผ่านหลังเข้าสู่ระบบครั้งแรก
              </div>
            </div>
            <div className="modal-footer" style={{ gap: 10 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyIssued}>คัดลอก</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setIssued(null)}>เสร็จแล้ว</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
