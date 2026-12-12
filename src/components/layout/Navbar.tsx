import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useScholarship } from '../../context/ScholarshipContext';
import { StudentPersonalInfoForm } from '../profile/StudentPersonalInfoForm';
import { validatePersonalInfo } from '../../utils/personalInfoValidation';
import {
  calculateStudentYear,
  describeStudentYearBasis,
  createEmptyPersonalInfo,
  DEPARTMENT_MAJOR_OPTIONS,
  formatMajorShortName,
  hasFilledPersonalInfo,
  normalizeMajorName,
  normalizePersonalInfo
} from '../../utils/studentProfile';
import { isStudentUniversityEmail } from '../../utils/studentRegistrationValidation';
import {
  AtSign,
  BriefcaseBusiness,
  Camera,
  ClipboardList,
  GraduationCap,
  LogIn,
  LockKeyhole,
  Mail,
  Phone,
  ShieldCheck,
  Trash2,
  UserRound,
  X
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const {
    currentUser,
    hasStaffCredentials,
    scrollToSection,
    isAdminActive,
    isPreviewMode,
    openLoginModal,
    openLogoutModal,
    updateCurrentUser,
    saveStaffProfile,
    changeStaffCredentials,
    changeStudentPassword,
    showToast,
    openMyApplications
  } = useScholarship();

  const isStaffMode = Boolean(currentUser && isAdminActive);
  const isStudent = Boolean(currentUser && currentUser.role === 'student');
  // ชื่อเต็มที่แสดงในปุ่มโปรไฟล์ และชื่อที่ตัดคำนำหน้า (นาย/นางสาว/นาง) ออกเพื่อใช้ทำตัวอักษรย่อ
  const displayFullName = currentUser?.name.trim().replace(/\s+/g, ' ') || (isStudent ? 'นักศึกษา' : 'Staff');
  const staffNamePart = displayFullName.replace(/^(นางสาว|นาย|นาง|น\.ส\.)\s*/, '').split(' ')[0] || displayFullName;
  const staffInitials = staffNamePart.replace(/^[เแโใไ]/, '').slice(0, 1) || (isStudent ? 'น' : 'S');

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isStaffProfilePageOpen, setIsStaffProfilePageOpen] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isPersonalInfoModalOpen, setIsPersonalInfoModalOpen] = useState(false);
  // แสดงข้อความเตือนใต้ช่องหลังกดบันทึกครั้งแรก (ก่อนหน้านั้นไม่เตือน จะได้ไม่แดงทั้งฟอร์มตั้งแต่เปิด)
  const [showPersonalErrors, setShowPersonalErrors] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const openProfileEditor = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setIsStaffProfilePageOpen(false);
    setIsProfileMenuOpen(false);
    setIsEditingProfile(true);
  };

  const [profileForm, setProfileForm] = useState({
    name: currentUser?.name || '',
    email: currentUser?.email || '',
    phone: currentUser?.phone || '',
    major: isStudent ? normalizeMajorName(currentUser?.major) : (currentUser?.major || ''),
    year: calculateStudentYear(currentUser?.studentId, currentUser?.year),
    gpax: currentUser?.gpax !== undefined ? String(currentUser.gpax) : '3.00',
    position: currentUser?.position || (currentUser?.role === 'admin' ? 'เจ้าหน้าที่ธุรการ/กรรมการทุน' : currentUser?.major || ''),
    avatarUrl: currentUser?.avatarUrl || ''
  });

  const [personalForm, setPersonalForm] = useState(() =>
    currentUser?.personalInfo ? normalizePersonalInfo(currentUser.personalInfo) : createEmptyPersonalInfo()
  );

  useEffect(() => {
    if (currentUser) {
      setProfileForm({
        name: currentUser.name,
        email: currentUser.email,
        phone: currentUser.phone || '',
        major: isStudent ? normalizeMajorName(currentUser.major) : (currentUser.major || ''),
        year: calculateStudentYear(currentUser.studentId, currentUser.year),
        gpax: currentUser.gpax !== undefined ? String(currentUser.gpax) : '3.00',
        position: currentUser.position || (currentUser.role === 'admin' ? 'เจ้าหน้าที่ธุรการ/กรรมการทุน' : currentUser.major || ''),
        avatarUrl: currentUser.avatarUrl || ''
      });
      setPersonalForm(
        currentUser.personalInfo ? normalizePersonalInfo(currentUser.personalInfo) : createEmptyPersonalInfo()
      );
    }
  }, [currentUser]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (
        !target.closest('[data-profile-menu-trigger]') &&
        !target.closest('[data-profile-menu-root]') &&
        !target.closest('.staff-profile-overlay')
      ) {
        setIsProfileMenuOpen(false);
        setIsEditingProfile(false);
      }
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isStaffProfilePageOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsStaffProfilePageOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isStaffProfilePageOpen]);

  const handleProfileImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('กรุณาเลือกไฟล์รูปภาพ', 'warning');
      return;
    }
    if (file.size > 1024 * 1024) {
      showToast('รูปโปรไฟล์ต้องมีขนาดไม่เกิน 1 MB', 'warning');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfileForm(prev => ({ ...prev, avatarUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    const trimmedName = profileForm.name.trim();
    const trimmedEmail = profileForm.email.trim();

    if (!trimmedEmail) {
      showToast('กรุณากรอกอีเมลให้ครบถ้วน', 'warning');
      return;
    }

    if (isStudent) {
      if (!isStudentUniversityEmail(currentUser.studentId, trimmedEmail)) {
        showToast('อีเมลต้องเป็นรูปแบบ s ตามด้วยรหัสนักศึกษา 13 หลัก @email.kmutnb.ac.th', 'warning');
        return;
      }

      const gpaxNum = parseFloat(profileForm.gpax);
      if (isNaN(gpaxNum) || gpaxNum < 0 || gpaxNum > 4.0) {
        showToast('เกรดเฉลี่ยสะสม (GPAX) ต้องอยู่ระหว่าง 0.00 - 4.00', 'warning');
        return;
      }

      updateCurrentUser({
        name: trimmedName,
        email: trimmedEmail,
        phone: profileForm.phone.trim(),
        major: profileForm.major.trim(),
        year: calculateStudentYear(currentUser.studentId, profileForm.year),
        gpax: gpaxNum,
        avatarUrl: profileForm.avatarUrl || null
      });

      setIsProfileMenuOpen(false);
      setIsEditingProfile(false);
      return;
    }

    // Staff Profile Save
    if (!profileForm.position.trim()) {
      showToast('กรุณากรอกตำแหน่งให้ครบถ้วน', 'warning');
      return;
    }

    const saved = await saveStaffProfile({
      name: trimmedName,
      email: trimmedEmail,
      avatarUrl: profileForm.avatarUrl || null,
      position: profileForm.position.trim()
    });
    if (!saved) return;
    setIsProfileMenuOpen(false);
    setIsEditingProfile(false);
  };

  // บันทึกข้อมูลประกอบการพิจารณาทุนแยกจากข้อมูลส่วนตัว
  const handleSavePersonalInfo = (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentUser) return;

    const errors = validatePersonalInfo(personalForm);
    const errorKeys = Object.keys(errors);
    if (errorKeys.length > 0) {
      setShowPersonalErrors(true);
      showToast(`กรอกข้อมูลไม่ครบหรือไม่ถูกต้อง ${errorKeys.length} ช่อง กรุณาตรวจสอบช่องที่เป็นสีแดง`, 'warning');
      // เลื่อนไปที่ช่องแรกที่ผิด
      window.setTimeout(() => {
        const first = document.querySelector<HTMLElement>(`[data-field="${errorKeys[0]}"]`);
        first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (first && 'focus' in first && first.tagName !== 'DIV') first.focus({ preventScroll: true });
      }, 50);
      return;
    }
    const hasFamilyIncome = String(personalForm.fatherIncome).trim() !== '' ||
      String(personalForm.motherIncome).trim() !== '';
    const toAmount = (value: number | string) => {
      const amount = Number(value);
      return Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
    };
    const familyIncome = hasFamilyIncome
      ? toAmount(personalForm.fatherIncome) + toAmount(personalForm.motherIncome)
      : '';
    updateCurrentUser({ personalInfo: { ...personalForm, familyIncome } });
    setIsPersonalInfoModalOpen(false);
  };

  const openPersonalInfoModal = () => {
    setPersonalForm(
      currentUser?.personalInfo ? normalizePersonalInfo(currentUser.personalInfo) : createEmptyPersonalInfo()
    );
    setShowPersonalErrors(false);
    setIsProfileMenuOpen(false);
    setIsPersonalInfoModalOpen(true);
  };

  // เปิดหน้า "ข้อมูลประกอบการพิจารณาทุน" จากที่อื่น (เช่น ปุ่มในฟอร์มสมัครทุน)
  useEffect(() => {
    const handleOpenPersonalInfo = () => openPersonalInfoModal();
    window.addEventListener('kmutnb:open-personal-info', handleOpenPersonalInfo);
    return () => window.removeEventListener('kmutnb:open-personal-info', handleOpenPersonalInfo);
  });

  const handleChangePassword = async () => {
    const minimumPasswordLength = isStudent ? 6 : 8;
    if (newPassword.length < minimumPasswordLength) {
      showToast(`รหัสผ่านใหม่ต้องมีอย่างน้อย ${minimumPasswordLength} ตัวอักษร`, 'warning');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      showToast('รหัสผ่านใหม่และการยืนยันรหัสผ่านไม่ตรงกัน', 'warning');
      return;
    }

    if (isStudent) {
      const res = await changeStudentPassword(currentPassword, newPassword);
      if (res.success) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setIsChangingPassword(false);
      }
      return;
    }

    // Staff password change
    if (hasStaffCredentials && !currentPassword) {
      showToast('กรุณากรอกรหัสผ่านเดิมเพื่อยืนยัน', 'warning');
      return;
    }
    const changed = await changeStaffCredentials(newPassword, currentPassword);
    if (!changed) return;
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setIsChangingPassword(false);
  };

  return (
    <header className="site-header">
      <div className="container header-inner">
        <div
          className="brand-wrapper"
          onClick={() => (isStaffMode && !isPreviewMode) ? window.scrollTo({ top: 0, behavior: 'smooth' }) : scrollToSection('hero')}
          role="button"
          tabIndex={0}
        >
          <img
            src="/logo.png"
            alt="ภาควิชาคณิตศาสตร์ มจพ."
            className="brand-logo-img"
          />
          <div className="brand-text">
            <span className="brand-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span>
                {(isStaffMode && !isPreviewMode) ? 'ระบบจัดการเว็บไซต์และทุนการศึกษา (Staff Portal)' : 'ระบบทุนการศึกษา ภาควิชาคณิตศาสตร์'}
              </span>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 9999,
                  background: '#ecfdf5',
                  color: '#047857',
                  border: '1px solid #a7f3d0',
                  letterSpacing: '0.02em',
                  lineHeight: 1.4,
                  whiteSpace: 'nowrap'
                }}
              >
                beta 1.1
              </span>
            </span>
            <span className="brand-subtitle">
              {(isStaffMode && !isPreviewMode) ? 'ภาควิชาคณิตศาสตร์ คณะวิทยาศาสตร์ประยุกต์ มจพ.' : 'คณะวิทยาศาสตร์ประยุกต์ มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ'}
            </span>
          </div>
        </div>

        <nav>
          {isStaffMode && !isPreviewMode ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            </div>
          ) : (
            <>
              {/* Desktop Nav */}
              <ul className="nav-links">
                <li><button className="nav-item" onClick={() => { scrollToSection('hero'); document.querySelector('.nav-links')?.classList.remove('mobile-open'); }}>หน้าหลัก</button></li>
                {isStudent && (
                  <li><button className="nav-item" onClick={() => { openMyApplications(); document.querySelector('.nav-links')?.classList.remove('mobile-open'); }}>สถานะใบสมัคร</button></li>
                )}
                <li><button className="nav-item" onClick={() => { scrollToSection('scholarships'); document.querySelector('.nav-links')?.classList.remove('mobile-open'); }}>ทุนการศึกษา</button></li>
                <li><button className="nav-item" onClick={() => { scrollToSection('downloads'); document.querySelector('.nav-links')?.classList.remove('mobile-open'); }}>เอกสาร</button></li>
                <li><button className="nav-item" onClick={() => { scrollToSection('news'); document.querySelector('.nav-links')?.classList.remove('mobile-open'); }}>ข่าวสาร</button></li>
              </ul>
            </>
          )}
        </nav>

        <div className="header-actions">
          {/* Mobile Menu Toggle (Only visible on small screens) */}
          {!(isStaffMode && !isPreviewMode) && (
            <button 
              className="mobile-menu-toggle"
              onClick={() => {
                const nav = document.querySelector('.nav-links');
                nav?.classList.toggle('mobile-open');
              }}
              aria-label="Toggle mobile menu"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="12" x2="21" y2="12"></line>
                <line x1="3" y1="6" x2="21" y2="6"></line>
                <line x1="3" y1="18" x2="21" y2="18"></line>
              </svg>
            </button>
          )}

          {/* Not logged in: Show Login button */}
          {!currentUser ? (
            <button
              type="button"
              className="btn btn-primary btn-sm btn-header-login"
              aria-label="เข้าสู่ระบบ"
              onClick={openLoginModal}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 16px',
                borderRadius: '10px',
                fontWeight: 600,
                fontSize: '0.88rem',
                cursor: 'pointer'
              }}
            >
              <LogIn size={16} />
              <span>เข้าสู่ระบบ</span>
            </button>
          ) : (
            /* Logged in: Profile Pill & Dropdown */
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                data-profile-menu-trigger="true"
                onClick={() => {
                  if (isStudent) {
                    setIsProfileMenuOpen(prev => !prev);
                  } else {
                    setIsStaffProfilePageOpen(true);
                  }
                  setIsEditingProfile(false);
                }}
                aria-label="เปิดเมนูโปรไฟล์"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                justifyContent: 'center',
                width: 44,
                height: 44,
                flex: '0 0 44px',
                boxSizing: 'border-box',
                background: 'transparent',
                border: isStudent ? '2px solid #077b38' : '2px solid #dc2626',
                borderRadius: '50%',
                padding: 3,
                  cursor: 'pointer',
                boxShadow: 'none'
                }}
                title="เปิดเมนูโปรไฟล์"
              >
                <span style={{
                width: 34,
                height: 34,
                flex: '0 0 34px',
                  borderRadius: '50%',
                background: '#64748b',
                  color: 'white',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.74rem',
                  letterSpacing: '0.02em',
                  fontWeight: 700,
                  overflow: 'hidden',
                  boxShadow: 'inset 0 0 0 2px rgba(255,255,255,0.2)'
                }}>
                  {currentUser.avatarUrl ? (
                    <img src={currentUser.avatarUrl} alt="รูปโปรไฟล์" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : staffInitials}
                </span>
              </button>

              {isStudent && isProfileMenuOpen && (
                <div
                  data-profile-menu-root="true"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 10px)',
                    width: 300,
                    background: 'var(--surface-card)',
                    borderRadius: '14px',
                    border: '1px solid rgba(148, 163, 184, 0.2)',
                    boxShadow: '0 12px 30px rgba(15, 23, 42, 0.12)',
                    padding: '8px',
                    zIndex: 1000
                  }}
                >
                  {/* User Profile Header Card */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderBottom: '1px solid var(--border-light)', marginBottom: 8 }}>
                    <span style={{
                      width: 52,
                      height: 52,
                      flex: '0 0 52px',
                      display: 'grid',
                      placeItems: 'center',
                      overflow: 'hidden',
                      borderRadius: '50%',
                      background: isStudent ? 'var(--math-green, #077b38)' : '#64748b',
                      color: '#fff',
                      fontSize: '1rem',
                      fontWeight: 700
                    }}>
                      {currentUser.avatarUrl ? (
                        <img src={currentUser.avatarUrl} alt={`รูปโปรไฟล์ ${currentUser.name}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : staffInitials}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ overflow: 'hidden', fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {currentUser.name}
                      </div>
                      {isStudent ? (
                        <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span style={{ fontSize: '0.78rem', color: 'var(--math-green)', fontWeight: 600 }}>
                            รหัส: {currentUser.studentId}
                          </span>
                          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                            {formatMajorShortName(currentUser.major)}
                          </span>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {currentUser.gpax !== undefined ? (
                              <>GPAX: <strong>{Number(currentUser.gpax).toFixed(2)}</strong> • </>
                            ) : null}
                            {calculateStudentYear(currentUser.studentId, currentUser.year)}
                          </span>
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {currentUser.position || 'เจ้าหน้าที่ธุรการ/กรรมการทุน'}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <button
                      type="button"
                      onClick={openProfileEditor}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: '8px 12px',
                        textAlign: 'left',
                        fontSize: '0.82rem',
                        color: 'var(--text-main)',
                        cursor: 'pointer',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontWeight: 600
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'var(--surface-alt)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                      <span>{isStudent ? '🎓' : '✏️'}</span>
                      <span>{isStudent ? 'ข้อมูลส่วนตัวนักศึกษา' : 'แก้ไขข้อมูลส่วนตัว'}</span>
                    </button>

                    {isStudent && (
                      <button
                        type="button"
                        onClick={openPersonalInfoModal}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: '8px 12px',
                          textAlign: 'left',
                           fontSize: '0.82rem',
                          color: 'var(--text-main)',
                          cursor: 'pointer',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontWeight: 600
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'var(--surface-alt)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                      >
                        <span>📋</span>
                        <span>ข้อมูลประกอบการพิจารณาทุน</span>
                      </button>
                    )}

                    {isStudent && (
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentPassword('');
                          setNewPassword('');
                          setConfirmNewPassword('');
                          setIsChangingPassword(true);
                          setIsProfileMenuOpen(false);
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: '8px 12px',
                          textAlign: 'left',
                          fontSize: '0.82rem',
                          color: 'var(--text-main)',
                          cursor: 'pointer',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontWeight: 600
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = 'var(--surface-alt)'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                      >
                        <span>🔒</span>
                        <span>เปลี่ยนรหัสผ่าน</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={openLogoutModal}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: '8px 12px',
                        textAlign: 'left',
                        fontSize: '0.82rem',
                        color: 'var(--danger)',
                        cursor: 'pointer',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontWeight: 600
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'var(--danger-bg)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                      <span>🚪</span>
                      <span>ออกจากระบบ</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isStaffProfilePageOpen && currentUser && !isStudent && typeof document !== 'undefined' && createPortal(
        <div className="account-page-overlay">
          <div className="account-page-shell" data-profile-menu-root="true">
            <aside className="account-page-sidebar">
              <div className="account-page-sidebar-heading">
                <ShieldCheck size={20} />
                <div>
                  <strong>บัญชีเจ้าหน้าที่</strong>
                  <span>จัดการข้อมูลบัญชีของคุณ</span>
                </div>
              </div>
              <nav className="account-page-navigation" aria-label="เมนูบัญชีเจ้าหน้าที่">
                <div className="account-page-navigation-current" aria-current="page">
                  <UserRound size={18} />
                  <span>ข้อมูลส่วนตัว</span>
                </div>
                <button
                  type="button"
                  className="account-page-logout"
                  onClick={() => {
                    setIsStaffProfilePageOpen(false);
                    openLogoutModal();
                  }}
                >
                  <span aria-hidden="true">🚪</span>
                  <span>ออกจากระบบ</span>
                </button>
              </nav>
            </aside>

            <main className="account-page-content">
              <header className="account-page-header">
                <div>
                  <span className="section-tag-minimal">STAFF ACCOUNT</span>
                  <h1>ข้อมูลส่วนตัว</h1>
                  <p>แก้ไขข้อมูลบัญชีและตั้งค่าความปลอดภัยได้จากหน้านี้</p>
                </div>
                <button
                  type="button"
                  className="account-page-close"
                  onClick={() => setIsStaffProfilePageOpen(false)}
                  aria-label="ปิดหน้าข้อมูลบัญชี"
                  title="ปิด"
                >
                  <X size={20} />
                </button>
              </header>

              <div className="acct-stack">
                {/* การ์ดที่ 1: ข้อมูลโปรไฟล์ */}
                <form className="acct-card" onSubmit={handleSaveProfile}>
                  <div className="acct-identity-row">
                    <div className="acct-avatar">
                      <div className="acct-avatar-image">
                        {profileForm.avatarUrl ? <img src={profileForm.avatarUrl} alt="รูปโปรไฟล์" /> : staffInitials}
                      </div>
                      <label className="acct-avatar-btn" htmlFor="staff-profile-photo" title="เปลี่ยนรูปโปรไฟล์" aria-label="เปลี่ยนรูปโปรไฟล์">
                        <Camera size={15} />
                      </label>
                      <input id="staff-profile-photo" className="staff-profile-file-input" type="file" accept="image/*" onChange={handleProfileImageChange} aria-label="เลือกรูปโปรไฟล์" />
                    </div>
                    <div className="acct-identity">
                      <strong>{profileForm.name || currentUser.name}</strong>
                      <span className="acct-identity-email">{profileForm.email || currentUser.email}</span>
                      <span className={`acct-role-chip acct-role-${currentUser.role || 'officer'}`}>
                        <ShieldCheck size={14} aria-hidden="true" />
                        {currentUser.role === 'admin' ? 'ผู้ดูแลระบบสูงสุด' : currentUser.role === 'viewer' ? 'อาจารย์ (ดูอย่างเดียว)' : 'กรรมการพิจารณาทุน'}
                      </span>
                    </div>
                    {profileForm.avatarUrl && (
                      <button
                        type="button"
                        className="acct-link-danger"
                        onClick={() => setProfileForm(prev => ({ ...prev, avatarUrl: '' }))}
                      >
                        <Trash2 size={14} />
                        ลบรูป
                      </button>
                    )}
                  </div>

                  <div className="acct-card-title">
                    <span className="acct-card-icon"><UserRound size={17} /></span>
                    <div>
                      <strong>ข้อมูลโปรไฟล์</strong>
                      <span>ชื่อและตำแหน่งจะแสดงในระบบ อีเมลใช้สำหรับเข้าสู่ระบบ</span>
                    </div>
                  </div>

                  <div className="acct-grid">
                    <div className="acct-field">
                      <label htmlFor="staff-profile-name">ชื่อ-นามสกุล</label>
                      <div className="acct-input">
                        <UserRound size={17} aria-hidden="true" />
                        <input
                          id="staff-profile-name"
                          value={profileForm.name}
                          onChange={(e) => setProfileForm(prev => ({ ...prev, name: e.target.value }))}
                          placeholder="ชื่อ-นามสกุล"
                          required
                        />
                      </div>
                    </div>

                    <div className="acct-field">
                      <label htmlFor="staff-profile-position">ตำแหน่ง</label>
                      <div className="acct-input">
                        <BriefcaseBusiness size={17} aria-hidden="true" />
                        <input
                          id="staff-profile-position"
                          value={profileForm.position}
                          onChange={(e) => setProfileForm(prev => ({ ...prev, position: e.target.value }))}
                          placeholder="เช่น อาจารย์ / เจ้าหน้าที่ธุรการ"
                          required
                        />
                      </div>
                    </div>

                    <div className="acct-field acct-field-full">
                      <label htmlFor="staff-profile-email">อีเมล (ใช้เข้าสู่ระบบ)</label>
                      <div className="acct-input">
                        <Mail size={17} aria-hidden="true" />
                        <input
                          id="staff-profile-email"
                          type="email"
                          value={profileForm.email}
                          onChange={(e) => setProfileForm(prev => ({ ...prev, email: e.target.value }))}
                          placeholder="อีเมล"
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <div className="acct-card-foot">
                    <button type="submit" className="btn btn-primary acct-btn">
                      บันทึกข้อมูล
                    </button>
                  </div>
                </form>

                {/* การ์ดที่ 2: เปลี่ยนรหัสผ่าน (แยกจากการบันทึกโปรไฟล์) */}
                <form
                  className="acct-card"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleChangePassword();
                  }}
                >
                  <div className="acct-card-title">
                    <span className="acct-card-icon"><LockKeyhole size={17} /></span>
                    <div>
                      <strong>เปลี่ยนรหัสผ่าน</strong>
                      <span>ตั้งรหัสผ่านใหม่อย่างน้อย 8 ตัวอักษร</span>
                    </div>
                  </div>

                  <div className="acct-grid">
                    <div className="acct-field acct-field-full">
                      <label htmlFor="staff-current-password">รหัสผ่านเดิม</label>
                      <div className="acct-input">
                        <LockKeyhole size={17} aria-hidden="true" />
                        <input
                          id="staff-current-password"
                          type="password"
                          autoComplete="current-password"
                          value={currentPassword}
                          onChange={event => setCurrentPassword(event.target.value)}
                          placeholder="กรอกรหัสผ่านปัจจุบัน"
                        />
                      </div>
                    </div>
                    <div className="acct-field">
                      <label htmlFor="staff-new-password">รหัสผ่านใหม่</label>
                      <div className="acct-input">
                        <LockKeyhole size={17} aria-hidden="true" />
                        <input
                          id="staff-new-password"
                          type="password"
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={event => setNewPassword(event.target.value)}
                          minLength={8}
                          placeholder="อย่างน้อย 8 ตัวอักษร"
                        />
                      </div>
                    </div>
                    <div className="acct-field">
                      <label htmlFor="staff-confirm-password">ยืนยันรหัสผ่านใหม่</label>
                      <div className="acct-input">
                        <LockKeyhole size={17} aria-hidden="true" />
                        <input
                          id="staff-confirm-password"
                          type="password"
                          autoComplete="new-password"
                          value={confirmNewPassword}
                          onChange={event => setConfirmNewPassword(event.target.value)}
                          minLength={8}
                          placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                        />
                      </div>
                      {confirmNewPassword && newPassword !== confirmNewPassword && (
                        <span className="acct-field-error">รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน</span>
                      )}
                    </div>
                  </div>

                  <div className="acct-card-foot">
                    <button type="submit" className="btn btn-secondary acct-btn">
                      <LockKeyhole size={15} />
                      เปลี่ยนรหัสผ่าน
                    </button>
                  </div>
                </form>
              </div>
            </main>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Profile Modal */}
      {isEditingProfile && isStudent && typeof document !== 'undefined' && createPortal(
        <div className="staff-profile-overlay">
          <div
            className={`staff-profile-edit-dialog${isStudent ? ' student-profile-edit-dialog' : ''}`}
            data-profile-menu-root="true"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: isStudent ? 820 : 620, width: `min(100%, ${isStudent ? 820 : 620}px)` }}
          >
            <div className="staff-profile-edit-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {isStudent ? <GraduationCap size={20} color="var(--math-green)" /> : <ShieldCheck size={20} color="var(--navy-800)" />}
                <h3 style={{ margin: 0 }}>
                  {isStudent ? 'ข้อมูลส่วนตัวนักศึกษา' : 'แก้ไขข้อมูลส่วนตัวเจ้าหน้าที่'}
                </h3>
              </div>
              <button
                type="button"
                className="staff-profile-close"
                onClick={() => setIsEditingProfile(false)}
                aria-label="ปิดหน้าต่าง"
                title="ปิด"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveProfile}>
              <div className="staff-profile-photo-editor staff-profile-photo-centered">
                <div className="staff-profile-avatar-wrap">
                  <div className="staff-profile-photo-preview">
                    {profileForm.avatarUrl ? <img src={profileForm.avatarUrl} alt="รูปโปรไฟล์" /> : staffInitials}
                  </div>
                  <label className="staff-profile-photo-upload" htmlFor="staff-profile-photo" title="เปลี่ยนรูปโปรไฟล์" aria-label="เปลี่ยนรูปโปรไฟล์">
                    <Camera size={16} />
                  </label>
                  {profileForm.avatarUrl && (
                    <button type="button" className="staff-profile-photo-remove-icon" onClick={() => setProfileForm(prev => ({ ...prev, avatarUrl: '' }))} aria-label="ลบรูปโปรไฟล์" title="ลบรูปโปรไฟล์">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                <input id="staff-profile-photo" className="staff-profile-file-input" type="file" accept="image/*" onChange={handleProfileImageChange} aria-label="เลือกรูปโปรไฟล์" />
              </div>

              {isStudent ? (
                /* Student Profile Form Fields */
                <div className="staff-profile-edit-fields" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="staff-profile-edit-field">
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--navy-800)', display: 'block', marginBottom: 4 }}>
                      ชื่อ-นามสกุล
                    </label>
                    <div className="staff-profile-input-wrap">
                      <UserRound size={17} aria-hidden="true" />
                      <input
                        className="form-input-light"
                        aria-label="ชื่อ-นามสกุล"
                        value={profileForm.name}
                        onChange={(e) => setProfileForm(prev => ({ ...prev, name: e.target.value }))}
                        placeholder="ชื่อ-นามสกุล"
                        required
                      />
                    </div>
                  </div>

                  <div className="staff-profile-edit-field">
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--navy-800)', display: 'block', marginBottom: 4 }}>
                      รหัสนักศึกษา (ไม่สามารถแก้ไขได้)
                    </label>
                    <div className="staff-profile-input-wrap" style={{ background: '#f1f5f9' }}>
                      <AtSign size={17} aria-hidden="true" />
                      <input
                        className="form-input-light"
                        aria-label="รหัสนักศึกษา"
                        value={currentUser?.studentId || ''}
                        disabled
                        style={{ cursor: 'not-allowed', color: '#64748b' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: 12 }}>
                    <div className="staff-profile-edit-field">
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--navy-800)', display: 'block', marginBottom: 4 }}>
                        สาขาวิชา (แก้ไขไม่ได้หลังลงทะเบียน)
                      </label>
                      <select
                        className="form-input-light"
                        value={profileForm.major}
                        disabled
                        required
                      >
                        {profileForm.major && !(DEPARTMENT_MAJOR_OPTIONS as readonly string[]).includes(profileForm.major) && (
                          <option value={profileForm.major}>{profileForm.major}</option>
                        )}
                        {DEPARTMENT_MAJOR_OPTIONS.map(opt => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>

                    <div className="staff-profile-edit-field">
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--navy-800)', display: 'block', marginBottom: 4 }}>
                        ชั้นปี (คำนวณอัตโนมัติ)
                      </label>
                      <div className="staff-profile-input-wrap" style={{ background: '#f1f5f9' }}>
                        <LockKeyhole size={17} aria-hidden="true" />
                        <input
                          type="text"
                          className="form-input-light"
                          aria-label="ชั้นปี (คำนวณอัตโนมัติจากรหัสนักศึกษา)"
                          value={calculateStudentYear(currentUser?.studentId, profileForm.year)}
                          readOnly
                          tabIndex={-1}
                          title={describeStudentYearBasis(currentUser?.studentId)}
                          style={{ background: '#f1f5f9', color: '#334155', fontWeight: 600, cursor: 'not-allowed' }}
                        />
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div className="staff-profile-edit-field">
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--navy-800)', display: 'block', marginBottom: 4 }}>
                        เบอร์โทรศัพท์
                      </label>
                      <div className="staff-profile-input-wrap">
                        <Phone size={17} aria-hidden="true" />
                        <input
                          type="tel"
                          className="form-input-light"
                          aria-label="เบอร์โทรศัพท์"
                          value={profileForm.phone}
                          onChange={(e) => setProfileForm(prev => ({ ...prev, phone: e.target.value }))}
                          placeholder="เช่น 089-123-4567"
                        />
                      </div>
                    </div>

                    <div className="staff-profile-edit-field">
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--navy-800)', display: 'block', marginBottom: 4 }}>
                        เกรดเฉลี่ยสะสม (GPAX)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="4.00"
                        className="form-input-light"
                        aria-label="GPAX"
                        value={profileForm.gpax}
                        onChange={(e) => setProfileForm(prev => ({ ...prev, gpax: e.target.value }))}
                        placeholder="เช่น 3.45"
                        required
                      />
                    </div>
                  </div>

                  <div className="staff-profile-edit-field">
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--navy-800)', display: 'block', marginBottom: 4 }}>
                      อีเมลนักศึกษา มจพ.
                    </label>
                    <div className="staff-profile-input-wrap">
                      <Mail size={17} aria-hidden="true" />
                      <input
                        type="email"
                        className="form-input-light"
                        aria-label="อีเมล"
                        value={profileForm.email}
                        onChange={(e) => setProfileForm(prev => ({ ...prev, email: e.target.value }))}
                        placeholder="อีเมล"
                        required
                      />
                    </div>
                  </div>

                  {/* ข้อมูลเชิงลึก (ที่อยู่ ครอบครัว เงินทุน กิจกรรม) แยกไปที่เมนู "ข้อมูลประกอบการพิจารณาทุน" */}
                  <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px dashed var(--border-light)' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingProfile(false);
                        openPersonalInfoModal();
                      }}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        color: 'var(--math-green)',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 6
                      }}
                    >
                      <ClipboardList size={14} />
                      <span>ไปกรอกข้อมูลประกอบการพิจารณาทุน</span>
                      <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>
                        ({hasFilledPersonalInfo(personalForm) ? 'มีข้อมูลแล้ว' : 'ยังไม่ได้กรอก'})
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Staff Profile Form Fields */
                <div className="staff-profile-edit-fields staff-profile-staff-fields">
                  <div className="staff-profile-edit-field">
                    <label>ชื่อ-นามสกุล</label>
                    <div className="staff-profile-input-wrap">
                      <UserRound size={17} aria-hidden="true" />
                      <input
                        className="form-input-light"
                        aria-label="ชื่อ-นามสกุล"
                        value={profileForm.name}
                        onChange={(e) => setProfileForm(prev => ({ ...prev, name: e.target.value }))}
                        placeholder="ชื่อ-นามสกุล"
                        required
                      />
                    </div>
                  </div>

                  <div className="staff-profile-edit-field">
                    <label>สิทธิ์การใช้งาน <span>แก้ไขไม่ได้</span></label>
                    <div className="staff-profile-role-badge">
                      <ShieldCheck size={17} aria-hidden="true" />
                      {currentUser?.role === 'admin' ? 'ผู้ดูแลระบบสูงสุด' : currentUser?.role === 'viewer' ? 'อาจารย์ (ดูอย่างเดียว)' : 'เจ้าหน้าที่'}
                    </div>
                  </div>

                  <div className="staff-profile-edit-field">
                    <label>อีเมล</label>
                    <div className="staff-profile-input-wrap">
                      <Mail size={17} aria-hidden="true" />
                      <input type="email" className="form-input-light" aria-label="อีเมล" value={profileForm.email} onChange={(e) => setProfileForm(prev => ({ ...prev, email: e.target.value }))} placeholder="อีเมล" required />
                    </div>
                  </div>

                  <div className="staff-profile-edit-field">
                    <label>ตำแหน่ง</label>
                    <div className="staff-profile-input-wrap">
                      <BriefcaseBusiness size={17} aria-hidden="true" />
                      <input className="form-input-light" aria-label="ตำแหน่ง" value={profileForm.position} onChange={(e) => setProfileForm(prev => ({ ...prev, position: e.target.value }))} placeholder="ตำแหน่ง" required />
                    </div>
                  </div>

                  <section className="staff-profile-password-section">
                    <div className="staff-profile-password-heading">
                      <span className="staff-profile-password-icon"><LockKeyhole size={17} /></span>
                      <div>
                        <strong>เปลี่ยนรหัสผ่าน</strong>
                        <span>กรอกรหัสผ่านเดิมและตั้งรหัสผ่านใหม่อย่างน้อย 8 ตัวอักษร</span>
                      </div>
                    </div>
                    <div className="staff-profile-password-fields">
                      <label className="staff-password-field-full">รหัสผ่านเดิม
                        <input
                          className="form-input-light"
                          type="password"
                          autoComplete="current-password"
                          value={currentPassword}
                          onChange={event => setCurrentPassword(event.target.value)}
                          placeholder="กรอกรหัสผ่านปัจจุบัน"
                        />
                      </label>
                      <label>รหัสผ่านใหม่
                        <input
                          className="form-input-light"
                          type="password"
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={event => setNewPassword(event.target.value)}
                          minLength={8}
                        />
                      </label>
                      <label>ยืนยันรหัสผ่านใหม่
                        <input
                          className="form-input-light"
                          type="password"
                          autoComplete="new-password"
                          value={confirmNewPassword}
                          onChange={event => setConfirmNewPassword(event.target.value)}
                          minLength={8}
                        />
                      </label>
                    </div>
                    <button type="button" className="btn btn-secondary staff-profile-password-submit" onClick={() => void handleChangePassword()}>
                      <LockKeyhole size={15} />
                      เปลี่ยนรหัสผ่าน
                    </button>
                  </section>
                </div>
              )}

              <div className="staff-profile-dialog-actions" style={{ marginTop: 20 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsEditingProfile(false)}
                >
                  ยกเลิก
                </button>
                <button type="submit" className="btn btn-primary">
                  บันทึกข้อมูล
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Personal Info Modal (ข้อมูลประกอบการพิจารณาทุน) */}
      {isPersonalInfoModalOpen && typeof document !== 'undefined' && createPortal(
        <div className="staff-profile-overlay">
          <div
            className="staff-profile-edit-dialog"
            data-profile-menu-root="true"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 640, width: 'min(100%, 640px)' }}
          >
            <div className="staff-profile-edit-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ClipboardList size={20} color="var(--math-green)" />
                <h3 style={{ margin: 0 }}>ข้อมูลประกอบการพิจารณาทุน</h3>
              </div>
              <button
                type="button"
                className="staff-profile-close"
                onClick={() => setIsPersonalInfoModalOpen(false)}
                aria-label="ปิดหน้าต่าง"
                title="ปิด"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSavePersonalInfo}>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '2px 9px',
                    borderRadius: 999,
                    whiteSpace: 'nowrap',
                    background: hasFilledPersonalInfo(personalForm) ? '#ecfdf5' : '#fef3c7',
                    color: hasFilledPersonalInfo(personalForm) ? '#047857' : '#92400e',
                    border: `1px solid ${hasFilledPersonalInfo(personalForm) ? '#a7f3d0' : '#fde68a'}`
                  }}
                >
                  {hasFilledPersonalInfo(personalForm) ? 'มีข้อมูลแล้ว' : 'ยังไม่ได้กรอก'}
                </span>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  กรอกครั้งเดียว ระบบจะนำไปเติมในใบสมัครทุนให้อัตโนมัติ
                </span>
              </div>

              <StudentPersonalInfoForm
                value={personalForm}
                onChange={setPersonalForm}
                errors={showPersonalErrors ? validatePersonalInfo(personalForm) : undefined}
              />

              <div className="staff-profile-dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsPersonalInfoModalOpen(false)}
                >
                  ยกเลิก
                </button>
                <button type="submit" className="btn btn-primary">
                  บันทึกข้อมูล
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Change Password Modal */}
      {isChangingPassword && typeof document !== 'undefined' && createPortal(
        <div className="staff-profile-overlay">
          <div
            className="staff-profile-dialog staff-password-dialog"
            data-profile-menu-root="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="staff-profile-dialog-header">
              <div>
                <h3>เปลี่ยนรหัสผ่าน</h3>
                <p>กรอกรหัสผ่านเดิมและรหัสผ่านใหม่เพื่อยืนยัน</p>
              </div>
              <button type="button" className="staff-profile-close" onClick={() => setIsChangingPassword(false)} aria-label="ปิดหน้าต่าง">✕</button>
            </div>
            <form onSubmit={(event) => { event.preventDefault(); void handleChangePassword(); }}>
              <div className="staff-password-fields">
                <label className="staff-password-field-full">รหัสผ่านเดิม
                  <input
                    className="form-input-light"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={event => setCurrentPassword(event.target.value)}
                    placeholder="กรอกรหัสผ่านปัจจุบัน"
                    required
                  />
                </label>
                <label>รหัสผ่านใหม่
                  <input
                    className="form-input-light"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={event => setNewPassword(event.target.value)}
                    minLength={6}
                    required
                  />
                </label>
                <label>ยืนยันรหัสผ่านใหม่
                  <input
                    className="form-input-light"
                    type="password"
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={event => setConfirmNewPassword(event.target.value)}
                    minLength={6}
                    required
                  />
                </label>
              </div>
              <p className="staff-credentials-note">รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร</p>
              <div className="staff-profile-dialog-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setIsChangingPassword(false)}>ยกเลิก</button>
                <button type="submit" className="btn btn-primary">บันทึกรหัสผ่าน</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </header>
  );
};
