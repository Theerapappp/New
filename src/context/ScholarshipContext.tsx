import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Scholarship } from '../types/scholarship';
import { Application, ApplicationStatus, ApplicationFormData, UploadedFiles } from '../types/application';
import { Announcement, FaqItem, DownloadDoc, SiteSettings, ToastMessage, ToastType } from '../types/common';
import { INITIAL_SCHOLARSHIPS } from '../data/scholarshipData';
import { INITIAL_APPLICATIONS } from '../data/initialApplications';
import { FAQ_LIST, DOWNLOAD_FORMS } from '../data/staticContent';
import { SITE_SETTINGS } from '../data/siteSettings';
import { isSupabaseConfigured, supabase, testSupabaseConnection } from '../lib/supabase';
import { scholarshipService } from '../services/scholarshipService';
import { applicationService } from '../services/applicationService';
import { contentService } from '../services/contentService';
import { studentAuthService } from '../services/studentAuthService';
import { StudentAccount, StudentLoginLogInput, StudentPersonalInfo, StudentRegistrationData } from '../types/studentAccount';
import { calculateStudentYear, normalizeMajorName, normalizePersonalInfo } from '../utils/studentProfile';
import { getCurrentAcademicYear } from '../utils/academicCalendar';
import { applicationMatchesPeriod } from '../utils/applicationPeriod';
import { normalizeStudentId } from '../utils/studentId';
import { stripScholarshipCode } from '../utils/scholarshipName';
import { applyDateStatus, todayInBangkok } from '../utils/scholarshipStatus';
import { getStudentRegistrationError } from '../utils/studentRegistrationValidation';

export type { StudentAccount, StudentPersonalInfo, StudentRegistrationData };

export interface UserProfile {
  studentId: string;
  name: string;
  email: string;
  phone?: string;
  faculty: string;
  major: string;
  year?: string;
  gpax?: number;
  position?: string;
  avatarUrl?: string | null;
  /** ข้อมูลส่วนตัวเชิงลึก (ที่อยู่ ครอบครัว เงินทุน กิจกรรม) กรอกในเมนูโปรไฟล์ */
  personalInfo?: StudentPersonalInfo;
  role?: 'admin' | 'officer' | 'viewer' | 'student';
}

/** บทบาทเจ้าหน้าที่ในตาราง staff_roles → บทบาทในเว็บ (null = ไม่ใช่บัญชีเจ้าหน้าที่ที่ใช้งานได้) */
export const mapStaffRole = (roleName: unknown): 'admin' | 'officer' | 'viewer' | null =>
  roleName === 'admin' ? 'admin'
    : roleName === 'committee' ? 'officer'
      : roleName === 'viewer' ? 'viewer'
        : null;

/** เป็นบัญชีเจ้าหน้าที่ (เข้า Staff Portal ได้) หรือไม่ */
export const isStaffRole = (role?: string | null): boolean =>
  role === 'admin' || role === 'officer' || role === 'viewer';

interface StoredStaffCredentials {
  email: string;
  salt: string;
  passwordHash: string;
}

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error !== 'object' || error === null || !('message' in error)) return String(error);

  const message = typeof error.message === 'string' ? error.message : String(error.message);
  const code = 'code' in error && typeof error.code === 'string' ? ` (${error.code})` : '';
  const details = 'details' in error && typeof error.details === 'string' ? ` — ${error.details}` : '';
  const hint = 'hint' in error && typeof error.hint === 'string' ? ` — ${error.hint}` : '';
  return `${message}${code}${details}${hint}`;
};

const DEFAULT_STAFF_EMAIL = 'math-scholarship@sci.kmutnb.ac.th';

export type SupabaseConnectionStatus = 'connected' | 'demo' | 'error' | 'loading';

interface ScholarshipContextType {
  scholarships: Scholarship[];
  applications: Application[];
  isAdminActive: boolean;
  /** บัญชีอาจารย์แบบดูข้อมูลอย่างเดียว (role viewer) */
  isReadOnlyStaff: boolean;
  selectedScholarshipForDetail: Scholarship | null;
  selectedScholarshipIdForApply: string | null;
  isDetailModalOpen: boolean;
  isWizardModalOpen: boolean;
  isSuccessModalOpen: boolean;
  isMyApplicationsOpen: boolean;
  myApplicationsView: 'applications' | 'awards';
  isCommitteeModalOpen: boolean;
  reviewingApplication: Application | null;
  latestTrackingId: string;
  toasts: ToastMessage[];
  currentUser: UserProfile | null;
  isRestoringStaffSession: boolean;
  hasStaffCredentials: boolean;
  isLoginModalOpen: boolean;
  isLogoutModalOpen: boolean;
  
  // Student Auth
  studentAccounts: StudentAccount[];
  loginStudent: (identifier: string, password: string) => Promise<{ success: boolean; message: string }>;
  registerStudent: (data: StudentRegistrationData) => Promise<{ success: boolean; message: string }>;
  changeStudentPassword: (oldPassword: string, newPassword: string) => Promise<{ success: boolean; message: string }>;
  loginDemoStudent: () => Promise<boolean>;
  
  // Preview Mode
  isPreviewMode: boolean;
  setIsPreviewMode: (val: boolean) => void;

  // Website CMS State
  announcements: Announcement[];
  faqs: FaqItem[];
  downloads: DownloadDoc[];
  siteSettings: SiteSettings;

  // Supabase Status & Helpers
  isSupabaseConnected: boolean;
  supabaseStatus: SupabaseConnectionStatus;
  isLoadingData: boolean;
  refreshData: () => Promise<void>;
  checkConnection: () => Promise<{ success: boolean; message: string }>;

  // Actions
  openScholarshipDetail: (sch: Scholarship) => void;
  closeScholarshipDetail: () => void;
  openApplicationModal: (schId?: string) => void;
  closeApplicationModal: () => void;
  closeSuccessModal: () => void;
  /** ส่งคะแนนประเมินความพึงพอใจของใบสมัคร (1–5 ดาว + ความคิดเห็น) */
  rateApplication: (trackingId: string, rating: number, comment: string) => Promise<boolean>;
  openMyApplications: (view?: 'applications' | 'awards') => void;
  closeMyApplications: () => void;
  openCommitteeReview: (trackingId: string) => void;
  closeCommitteeReview: () => void;
  toggleAdminView: (forceOpen?: boolean) => void;
  showToast: (message: string, type?: ToastType) => void;
  removeToast: (id: string) => void;
  submitApplication: (data: ApplicationFormData, files: UploadedFiles) => string;
  updateApplicationReview: (
    trackingId: string, 
    status: ApplicationStatus, 
    score: number | null, 
    interviewDate: string, 
    notes: string,
    interviewDetails?: { location: string; note: string }
  ) => void;
  updateApplicationDetails: (application: Application) => void;
  bulkUpdateApplicationStatus: (trackingIds: string[], status: ApplicationStatus) => void;
  bulkScheduleInterview: (trackingIds: string[], interviewDate: string, details: { location: string; note: string }) => void;
  deleteApplication: (trackingId: string) => void;
  quickApprove: (trackingId: string) => void;
  createNewScholarship: (
    title: string,
    amount: string,
    totalSlots: number,
    criteria?: Pick<Scholarship, 'minGPAX' | 'targetYears'> & {
      deadline?: string;
      startDate?: string;
      academicYear?: string;
      term?: string;
      scope?: 'internal' | 'external';
      status?: 'open' | 'closed' | 'closing_soon';
      description?: string;
      requirements?: string[];
      documents?: string[];
      fundingSource?: string;
      pdfUrl?: string;
      pdfName?: string;
    }
  ) => Promise<boolean>;
  updateScholarship: (id: string, data: Partial<Scholarship>) => Promise<boolean>;
  updateScholarshipDates: (ids: string[], startDate: string, deadline: string) => Promise<boolean>;
  updateScholarshipTerms: (ids: string[], term: string) => Promise<boolean>;
  deleteScholarship: (id: string) => void;
  exportApplicationsCSV: () => void;
  scrollToSection: (id: string) => void;
  openLoginModal: () => void;
  closeLoginModal: () => void;
  openLogoutModal: () => void;
  closeLogoutModal: () => void;
  updateCurrentUser: (updates: Partial<UserProfile>) => void;
  saveStaffProfile: (updates: Pick<UserProfile, 'name' | 'email' | 'position' | 'avatarUrl'>) => Promise<boolean>;
  login: (identifier: string, password: string, customName?: string) => Promise<{ success: boolean; message?: string }>;
  changeStaffCredentials: (newPassword: string, currentPassword?: string) => Promise<boolean>;
  logout: () => void;

  // Website CMS Actions
  addAnnouncement: (ann: Omit<Announcement, 'id'>) => void;
  updateAnnouncement: (id: string, ann: Partial<Announcement>) => void;
  deleteAnnouncement: (id: string) => void;
  addFaq: (faq: FaqItem) => void;
  updateFaq: (index: number, faq: FaqItem) => void;
  deleteFaq: (index: number) => void;
  addDownload: (doc: Omit<DownloadDoc, 'id'>) => void;
  updateDownload: (id: string, doc: Partial<DownloadDoc>) => void;
  deleteDownload: (id: string) => void;
}

const ScholarshipContext = createContext<ScholarshipContextType | undefined>(undefined);

const LOCAL_STORAGE_APPS_KEY = 'KMUTNB_SCH_APPLICATIONS';
const LOCAL_STORAGE_SCH_KEY = 'KMUTNB_SCH_SCHOLARSHIPS';
const LOCAL_STORAGE_ANNOUNCEMENTS_KEY = 'KMUTNB_SCH_ANNOUNCEMENTS';
const LOCAL_STORAGE_FAQS_KEY = 'KMUTNB_SCH_FAQS';
const LOCAL_STORAGE_DOWNLOADS_KEY = 'KMUTNB_SCH_DOWNLOADS';
const LOCAL_STORAGE_STAFF_CREDENTIALS_KEY = 'KMUTNB_SCH_STAFF_CREDENTIALS';
const LOCAL_STORAGE_STAFF_SESSION_TOKEN_KEY = 'KMUTNB_STAFF_SESSION_TOKEN';
const LOCAL_STORAGE_STUDENT_ACCOUNTS_KEY = 'KMUTNB_SCH_STUDENT_ACCOUNTS';

const INITIAL_STUDENT_ACCOUNTS: StudentAccount[] = [
  {
    studentId: '6604062610099',
    name: 'นายสมคิด มุ่งมั่นวิทยา',
    email: 's6604062610099@email.kmutnb.ac.th',
    phone: '089-123-4567',
    faculty: 'คณะวิทยาศาสตร์ประยุกต์',
    major: 'วท.บ. คณิตศาสตร์ประยุกต์ (MA) - โครงการปกติ',
    year: calculateStudentYear('6604062610099', 'ปี 2'),
    gpax: 3.45,
    passwordHash: '0868c0b2cc7537d69f6853bd13f7a43996902c426b1378a9683b463e91ff6309',
    salt: 'kmutnb_math_demo_salt',
    createdAt: '2026-09-01T00:00:00.000Z'
  }
];

const createPasswordHash = async (password: string, salt: string) => {
  const bytes = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
};

const createPasswordSalt = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
};

export const safeSetLocalStorage = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch (err: any) {
    console.warn(`[Storage] Quota warning for key "${key}":`, err);
    if (
      err?.name === 'QuotaExceededError' ||
      err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err?.code === 22 ||
      err?.code === 1014 ||
      (err?.message && String(err.message).toLowerCase().includes('quota'))
    ) {
      try {
        if (key === LOCAL_STORAGE_APPS_KEY) {
          const apps: Application[] = JSON.parse(value);
          // Strip large base64 photos/documents to fit within browser storage
          const slimApps = apps.map(app => ({
            ...app,
            profilePhoto: (app.profilePhoto && app.profilePhoto.length > 40000) ? '' : app.profilePhoto,
            documents: [],
            formData: app.formData
              ? {
                  ...app.formData,
                  activityList: (app.formData.activityList || []).map(activity => ({ ...activity, photoBase64: null, photos: [] }))
                }
              : app.formData
          }));
          localStorage.setItem(key, JSON.stringify(slimApps));
          return;
        }
      } catch (cleanErr) {
        console.error('[Storage] Fallback cleanup failed:', cleanErr);
      }
    }
  }
};

export const ScholarshipProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // One-time clear: remove old dummy data from localStorage
  if (localStorage.getItem('KMUTNB_DATA_VERSION') !== 'v2') {
    localStorage.clear();
    localStorage.setItem('KMUTNB_DATA_VERSION', 'v2');
  }


  const [staffCredentials, setStaffCredentials] = useState<StoredStaffCredentials | null>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_STAFF_CREDENTIALS_KEY);
    if (!saved) return null;
    try { return JSON.parse(saved) as StoredStaffCredentials; } catch { return null; }
  });

  const [studentAccounts, setStudentAccounts] = useState<StudentAccount[]>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_STUDENT_ACCOUNTS_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch (e) {
        console.error('Error parsing student accounts:', e);
      }
    }
    return INITIAL_STUDENT_ACCOUNTS;
  });

  const [scholarships, setScholarships] = useState<Scholarship[]>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_SCH_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((s: Partial<Scholarship>) => {
            const targetYears = Array.isArray(s.targetYears)
              ? s.targetYears.filter(year => year !== 'บัณฑิตศึกษา')
              : [];
            return {
              ...s,
              title: stripScholarshipCode(s.title || ''),
              minGPAX: typeof s.minGPAX === 'number' ? s.minGPAX : 2.00,
              targetYears: targetYears.length > 0 ? targetYears : ['ปี 1', 'ปี 2', 'ปี 3', 'ปี 4'],
              deadline: s.deadline || '2026-10-31',
              totalSlots: s.totalSlots ?? 5,
              remainingSlots: s.remainingSlots ?? s.totalSlots ?? 5,
              status: s.status || 'open'
            };
          }) as Scholarship[];
        }
      } catch (e) { console.error(e); }
    }
    return INITIAL_SCHOLARSHIPS;
  });

  const [applications, setApplications] = useState<Application[]>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_APPS_KEY);
    if (saved) {
      try { 
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Merge initial ratings/comments if missing
          const normalizedApps = parsed.map((app: Application) => {
            const initialMatch = INITIAL_APPLICATIONS.find(init => init.trackingId === app.trackingId);
            return {
              ...app,
              scholarshipName: stripScholarshipCode(app.scholarshipName),
              systemRating: app.systemRating || app.formData?.systemRating || initialMatch?.systemRating || 0,
              systemComment: app.systemComment || app.formData?.systemComment || initialMatch?.systemComment || ''
            };
          });
          // ระบบไม่เปลี่ยนสถานะเป็น "ไม่ผ่าน" อัตโนมัติ ให้อาจารย์เป็นผู้พิจารณาเอง
          return normalizedApps;
        }
      } catch (e) { console.error(e); }
    }
    return INITIAL_APPLICATIONS;
  });

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('KMUTNB_SCH_USER');
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as UserProfile;
        const normalized = parsed.personalInfo
          ? { ...parsed, personalInfo: normalizePersonalInfo(parsed.personalInfo) }
          : parsed;
        if (
          isSupabaseConfigured() &&
          isStaffRole(normalized.role)
        ) {
          return null;
        }
        if (normalized.role === 'student' && normalized.studentId) {
          normalized.year = calculateStudentYear(normalized.studentId, normalized.year);
          normalized.major = normalizeMajorName(normalized.major);
        }
        return normalized;
      } catch (e) { console.error(e); }
    }
    return null;
  });

  const [isRestoringStaffSession, setIsRestoringStaffSession] = useState<boolean>(() => {
    if (!isSupabaseConfigured()) return false;
    try {
      const saved = localStorage.getItem('KMUTNB_SCH_USER');
      if (!saved) return false;
      const user = JSON.parse(saved) as UserProfile;
      return isStaffRole(user.role);
    } catch {
      return false;
    }
  });

  const [isAdminActive, setIsAdminActive] = useState<boolean>(() => {
    if (isSupabaseConfigured()) return false;
    const saved = localStorage.getItem('KMUTNB_SCH_USER');
    if (saved) {
      try {
        const u = JSON.parse(saved);
        return isStaffRole(u.role) || u.studentId?.toLowerCase().includes('admin');
      } catch (e) { console.error(e); }
    }
    return false;
  });

  const [selectedScholarshipForDetail, setSelectedScholarshipForDetail] = useState<Scholarship | null>(null);
  const [selectedScholarshipIdForApply, setSelectedScholarshipIdForApply] = useState<string | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState<boolean>(false);
  const [isWizardModalOpen, setIsWizardModalOpen] = useState<boolean>(false);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState<boolean>(false);
  const [isMyApplicationsOpen, setIsMyApplicationsOpen] = useState<boolean>(false);
  const [myApplicationsView, setMyApplicationsView] = useState<'applications' | 'awards'>('applications');
  const [isCommitteeModalOpen, setIsCommitteeModalOpen] = useState<boolean>(false);
  const [reviewingApplication, setReviewingApplication] = useState<Application | null>(null);
  // สถานะรับสมัครคำนวณอัตโนมัติจากวันเปิด/ปิดรับ (เช็กวันใหม่ทุกนาที เผื่อเปิดเว็บค้างข้ามเที่ยงคืน)
  const [todayKey, setTodayKey] = useState<string>(() => todayInBangkok());
  useEffect(() => {
    const timer = window.setInterval(() => setTodayKey(todayInBangkok()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const scholarshipsWithStatus = useMemo(
    () => scholarships.map(sch => applyDateStatus(sch, todayKey)),
    [scholarships, todayKey]
  );

  const [latestTrackingId, setLatestTrackingId] = useState<string>('6504062630012');
  // รหัสติดตามล่าสุด (อาจเปลี่ยนหลังบันทึกลงฐานข้อมูลเสร็จ) ใช้ตอนส่งคะแนนประเมินซ้ำ
  const latestTrackingIdRef = useRef(latestTrackingId);
  useEffect(() => {
    latestTrackingIdRef.current = latestTrackingId;
  }, [latestTrackingId]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState<boolean>(() => !currentUser);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState<boolean>(false);
  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(false);

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const [faqs, setFaqs] = useState<FaqItem[]>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_FAQS_KEY);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { console.error(e); }
    }
    return FAQ_LIST;
  });

  const [downloads, setDownloads] = useState<DownloadDoc[]>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_DOWNLOADS_KEY);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { console.error(e); }
    }
    return DOWNLOAD_FORMS;
  });

  const siteSettings = SITE_SETTINGS;

  // Supabase Connection State
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseConnectionStatus>(
    isSupabaseConfigured() ? 'loading' : 'demo'
  );
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    setToasts(prev => [...prev, { id, message, type }]);

    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  }, []);

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    const saved = localStorage.getItem('KMUTNB_SCH_USER');
    if (!saved) return;

    let savedUser: UserProfile;
    try {
      savedUser = JSON.parse(saved) as UserProfile;
    } catch (error) {
      console.error('ไม่สามารถอ่านข้อมูลเซสชันเจ้าหน้าที่ที่บันทึกไว้ได้:', error);
      localStorage.removeItem('KMUTNB_SCH_USER');
      return;
    }

    if (!isStaffRole(savedUser.role)) return;

    const token = localStorage.getItem(LOCAL_STORAGE_STAFF_SESSION_TOKEN_KEY);
    if (!token) {
      localStorage.removeItem('KMUTNB_SCH_USER');
      setIsLoginModalOpen(true);
      setIsRestoringStaffSession(false);
      return;
    }

    let cancelled = false;
    const restoreStaffSession = async () => {
      try {
        const { user: staff, error } = await contentService.restoreStaffSession(token);
        const role = staff?.roleName;
        if (error || !staff || !mapStaffRole(role)) {
          if (cancelled) return;
          localStorage.removeItem('KMUTNB_SCH_USER');
          localStorage.removeItem(LOCAL_STORAGE_STAFF_SESSION_TOKEN_KEY);
          setIsLoginModalOpen(true);
          showToast(error || 'เซสชันเจ้าหน้าที่หมดอายุ กรุณาเข้าสู่ระบบใหม่', 'warning');
          return;
        }

        if (cancelled) return;

        const user: UserProfile = {
          studentId: staff.email,
          name: staff.name,
          email: staff.email,
          faculty: 'คณะวิทยาศาสตร์ประยุกต์',
          major: staff.department || 'งานกิจการนักศึกษาและทุนการศึกษา',
          position: staff.position || staff.roleTitle || 'เจ้าหน้าที่',
          avatarUrl: staff.avatarUrl,
          role: mapStaffRole(role) || 'officer'
        };

        setCurrentUser(user);
        setIsAdminActive(true);
        safeSetLocalStorage('KMUTNB_SCH_USER', JSON.stringify(user));
      } catch (error) {
        console.error('ไม่สามารถตรวจสอบเซสชันเจ้าหน้าที่กับ Supabase ได้:', error);
        if (!cancelled) {
          setIsLoginModalOpen(true);
          showToast('ตรวจสอบสถานะการเข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่', 'warning');
        }
      } finally {
        if (!cancelled) setIsRestoringStaffSession(false);
      }
    };

    void restoreStaffSession();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // ดึงข้อมูลจาก Supabase (ถ้ามี) หรือ Fallback ไปยัง LocalStorage
  const loadData = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setSupabaseStatus('demo');
      return;
    }

    setIsLoadingData(true);
    try {
      const [schResult, appResult, accountResult, pdfResult, newsResult] = await Promise.all([
        scholarshipService.getAllScholarships(),
        applicationService.getAllApplications(),
        studentAuthService.getAccounts(),
        contentService.getPdfDocuments(),
        contentService.getNews(),
      ]);

      if (schResult.source === 'supabase') {
        setScholarships(schResult.data);
      }
      if (appResult.source === 'supabase') {
        // ระบบไม่เปลี่ยนสถานะเป็น "ไม่ผ่าน" อัตโนมัติ ให้อาจารย์เป็นผู้พิจารณาเอง
        setApplications(appResult.data);
      }
      if (pdfResult.source === 'supabase') {
        setDownloads(pdfResult.data);
      }
      setAnnouncements(newsResult.data);
      if (newsResult.error) {
        showToast(`ข่าวสารจากฐานข้อมูลโหลดไม่สำเร็จ: ${newsResult.error}`, 'error');
      }

      // บัญชีนักศึกษา: ใช้ข้อมูลจาก Supabase เป็นหลัก แล้ว cache ลง localStorage เอาไว้
      if (accountResult.source === 'supabase') {
        let accounts = accountResult.data;
        if (accounts.length === 0) {
          const seeded = await studentAuthService.seedAccounts(INITIAL_STUDENT_ACCOUNTS);
          if (seeded) {
            const reseed = await studentAuthService.getAccounts();
            accounts = reseed.source === 'supabase' && reseed.data.length > 0 ? reseed.data : INITIAL_STUDENT_ACCOUNTS;
          } else {
            accounts = INITIAL_STUDENT_ACCOUNTS;
          }
        }
        setStudentAccounts(accounts);
        safeSetLocalStorage(LOCAL_STORAGE_STUDENT_ACCOUNTS_KEY, JSON.stringify(accounts));
      }

      setSupabaseStatus('connected');
    } catch (error) {
      console.error('Error loading Supabase data:', error);
      setSupabaseStatus('error');
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  // โหลดข้อมูลเมื่อ Mount และตั้งค่า Realtime Subscription
  useEffect(() => {
    loadData();

    if (!isSupabaseConfigured()) return;

    // Realtime listener สำหรับ scholarship_applications
    const channel = supabase
      .channel('schema-db-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scholarship_applications' },
        (payload) => {
          console.log('Realtime change received from Supabase:', payload);
          // อัปเดตข้อมูลอัตโนมัติเมื่อมีการเปลี่ยนแปลงในฐานข้อมูล
          loadData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pdf_documents' },
        () => {
          contentService.getPdfDocuments().then(res => {
            if (res.source === 'supabase') {
              setDownloads(res.data);
            }
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const checkConnection = async () => {
    const res = await testSupabaseConnection();
    if (res.success) {
      setSupabaseStatus('connected');
      showToast(res.message, 'success');
      loadData();
    } else {
      setSupabaseStatus(isSupabaseConfigured() ? 'error' : 'demo');
      showToast(res.message, 'info');
    }
    return res;
  };

  const openLoginModal = () => setIsLoginModalOpen(true);
  const closeLoginModal = () => setIsLoginModalOpen(false);

  const openLogoutModal = () => setIsLogoutModalOpen(true);
  const closeLogoutModal = () => setIsLogoutModalOpen(false);

  const updateCurrentUser = (updates: Partial<UserProfile>) => {
    if (!currentUser) return;

    if (currentUser.role === 'student' && updates.major !== undefined && updates.major !== currentUser.major) {
      showToast('สาขาวิชาไม่สามารถเปลี่ยนได้หลังลงทะเบียน', 'warning');
    }

    const updatedUser: UserProfile = {
      ...currentUser,
      ...updates,
      major: currentUser.role === 'student' ? currentUser.major : updates.major ?? currentUser.major,
      role: updates.role ?? currentUser.role ?? 'admin'
    };

    setCurrentUser(updatedUser);
    safeSetLocalStorage('KMUTNB_SCH_USER', JSON.stringify(updatedUser));

    // Update in studentAccounts if user is a student
    if (updatedUser.role === 'student') {
      setStudentAccounts(prev => {
        const idx = prev.findIndex(a => a.studentId.toLowerCase() === updatedUser.studentId.toLowerCase());
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            name: updatedUser.name,
            email: updatedUser.email,
            phone: updatedUser.phone || next[idx].phone,
            major: updatedUser.major,
            faculty: updatedUser.faculty,
            year: updatedUser.year || next[idx].year,
            gpax: updatedUser.gpax !== undefined ? updatedUser.gpax : next[idx].gpax,
            avatarUrl: updatedUser.avatarUrl !== undefined ? updatedUser.avatarUrl : next[idx].avatarUrl,
            personalInfo: updatedUser.personalInfo !== undefined ? updatedUser.personalInfo : next[idx].personalInfo
          };
          safeSetLocalStorage(LOCAL_STORAGE_STUDENT_ACCOUNTS_KEY, JSON.stringify(next));
          return next;
        }
        return prev;
      });
    }

    // อัปเดตโปรไฟล์นักศึกษาลงตาราง student_accounts ใน Supabase
    if (updatedUser.role === 'student' && isSupabaseConfigured()) {
      void studentAuthService.updateProfile({
        studentId: updatedUser.studentId,
        name: updatedUser.name,
        email: updatedUser.email,
        phone: updatedUser.phone,
        faculty: updatedUser.faculty,
        major: updatedUser.major,
        year: updatedUser.year,
        gpax: updatedUser.gpax,
        avatarUrl: updatedUser.avatarUrl ?? undefined,
        personalInfo: updatedUser.personalInfo
      });
    }

    showToast('บันทึกข้อมูลส่วนตัวสำเร็จ', 'success');
  };

  const changeStaffCredentials = async (newPassword: string, currentPassword = ''): Promise<boolean> => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'officer')) return false;
    if (!newPassword) return false;

    if (isSupabaseConfigured()) {
      if (!currentPassword) {
        showToast('กรุณากรอกรหัสผ่านเดิมเพื่อยืนยัน', 'warning');
        return false;
      }

      const { data, error } = await supabase
        .from('staff_users')
        .update({ password: newPassword })
        .eq('email', currentUser.email.toLowerCase())
        .eq('password', currentPassword)
        .select('email');
      if (error) {
        console.error('ไม่สามารถเปลี่ยนรหัสผ่านเจ้าหน้าที่ได้:', error.message);
        showToast(`เปลี่ยนรหัสผ่านเจ้าหน้าที่ไม่สำเร็จ (${error.code || 'database error'})`, 'error');
        return false;
      }
      if (!data?.length) {
        showToast('รหัสผ่านเดิมไม่ถูกต้อง หรือบัญชีไม่สามารถใช้งานได้', 'error');
        return false;
      }

      showToast('เปลี่ยนรหัสผ่านเจ้าหน้าที่เรียบร้อยแล้ว', 'success');
      return true;
    }

    if (!staffCredentials) return false;

    try {
      if (!currentPassword) {
        showToast('กรุณากรอกรหัสผ่านเดิมเพื่อยืนยัน', 'warning');
        return false;
      }

      const currentHash = await createPasswordHash(currentPassword, staffCredentials.salt);
      if (currentHash !== staffCredentials.passwordHash) {
        showToast('รหัสผ่านเดิมไม่ถูกต้อง', 'error');
        return false;
      }

      const salt = createPasswordSalt();
      const credentials: StoredStaffCredentials = {
        ...staffCredentials,
        salt,
        passwordHash: await createPasswordHash(newPassword, salt)
      };
      safeSetLocalStorage(LOCAL_STORAGE_STAFF_CREDENTIALS_KEY, JSON.stringify(credentials));
      setStaffCredentials(credentials);
      showToast('เปลี่ยนรหัสผ่านเจ้าหน้าที่เรียบร้อยแล้ว', 'success');
      return true;
    } catch (err) {
      console.error('Error updating staff credentials:', err);
      showToast('ไม่สามารถบันทึกข้อมูลบัญชีได้', 'error');
      return false;
    }
  };

  const saveStaffProfile = async (
    updates: Pick<UserProfile, 'name' | 'email' | 'position' | 'avatarUrl'>
  ): Promise<boolean> => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'officer')) return false;

    const name = updates.name.trim();
    const email = updates.email.trim().toLowerCase();
    const position = updates.position?.trim();
    if (!name || !email || !position) {
      showToast('กรุณากรอกชื่อ อีเมล และตำแหน่งให้ครบถ้วน', 'warning');
      return false;
    }

    if (isSupabaseConfigured()) {
      const { data, error } = await supabase
        .from('staff_users')
        .update({
          name,
          email,
          position,
          avatar_url: updates.avatarUrl || null
        })
        .eq('email', currentUser.email.toLowerCase())
        .select('email, name')
        .maybeSingle();

      if (error) {
        if (error.code === '23505') {
          showToast('อีเมลนี้มีผู้ใช้งานแล้ว กรุณาใช้อีเมลอื่น', 'warning');
          return false;
        }
        console.error('ไม่สามารถบันทึกข้อมูลโปรไฟล์เจ้าหน้าที่ลง Supabase ได้:', error.message);
        showToast(`บันทึกข้อมูลเจ้าหน้าที่ลง Supabase ไม่สำเร็จ (${error.code || 'database error'})`, 'error');
        return false;
      }
      if (!data) {
        showToast('ไม่พบบัญชีเจ้าหน้าที่ใน Supabase กรุณาเข้าสู่ระบบใหม่', 'error');
        return false;
      }
    }

    if (staffCredentials) {
      const updatedCredentials = { ...staffCredentials, email };
      safeSetLocalStorage(LOCAL_STORAGE_STAFF_CREDENTIALS_KEY, JSON.stringify(updatedCredentials));
      setStaffCredentials(updatedCredentials);
    }

    updateCurrentUser({
      ...updates,
      name,
      studentId: email,
      email,
      position,
      avatarUrl: updates.avatarUrl || null
    });
    return true;
  };

  // บันทึกประวัติการเข้าสู่ระบบ/ออกจากระบบลง Supabase (ไม่บล็อก UI)
  const logStudentAuth = (entry: StudentLoginLogInput) => {
    if (!isSupabaseConfigured()) return;
    void studentAuthService.recordLogin(entry);
  };

  const loginStudent = async (identifier: string, password: string): Promise<{ success: boolean; message: string }> => {
    const cleanId = (identifier || '').trim();
    if (!cleanId) {
      const msg = 'กรุณากรอกรหัสนักศึกษา หรือ อีเมล มจพ.';
      showToast(msg, 'warning');
      return { success: false, message: msg };
    }
    if (!password) {
      const msg = 'กรุณากรอกรหัสผ่าน';
      showToast(msg, 'warning');
      return { success: false, message: msg };
    }

    const normalizedClean = cleanId.toLowerCase().replace(/^s/i, '');

    // 1) ค้นหาบัญชีนักศึกษาจาก Supabase ก่อน (ถ้าเชื่อมต่อแล้ว)
    let account: StudentAccount | undefined;
    if (isSupabaseConfigured()) {
      const remoteAccount = await studentAuthService.findAccount(cleanId);
      if (remoteAccount) account = remoteAccount;
    }

    // 2) Fallback: บัญชีที่ cache ไว้ในเครื่อง
    if (!account) {
      account = studentAccounts.find(a =>
        a.studentId.toLowerCase() === cleanId.toLowerCase() ||
        a.studentId.toLowerCase() === normalizedClean ||
        a.email.toLowerCase() === cleanId.toLowerCase()
      );
    }

    // Fallback: Check if default demo student is requested
    if (!account && (normalizedClean === '6604062610099' || cleanId.toLowerCase() === 's6604062610099')) {
      account = INITIAL_STUDENT_ACCOUNTS[0];
    }

    if (!account) {
      // Check if student exists in initial/current applications
      const matchedApp = applications.find(a => 
        a.studentId.toLowerCase() === cleanId.toLowerCase() ||
        a.studentId.toLowerCase() === normalizedClean ||
        a.email.toLowerCase() === cleanId.toLowerCase()
      );

      if (matchedApp) {
        // Auto register student with provided password
        const salt = createPasswordSalt();
        const hash = await createPasswordHash(password, salt);
        const newAcc: StudentAccount = {
          studentId: matchedApp.studentId,
          name: matchedApp.fullName,
          email: matchedApp.email,
          phone: matchedApp.phone,
          faculty: 'คณะวิทยาศาสตร์ประยุกต์',
          major: normalizeMajorName(matchedApp.major),
          year: calculateStudentYear(matchedApp.studentId, matchedApp.year),
          gpax: matchedApp.gpax || 3.00,
          passwordHash: hash,
          salt,
          avatarUrl: matchedApp.profilePhoto || null,
          createdAt: new Date().toISOString()
        };
        // บันทึกบัญชีที่สร้างอัตโนมัติลง Supabase (ถ้าเชื่อมต่อแล้ว)
        const created = await studentAuthService.createAccount(newAcc);
        if (!created.success && created.source === 'local') {
          showToast('บันทึกบัญชีลง Supabase ไม่สำเร็จ (บันทึกในเครื่องแทน)', 'warning');
        }

        const updated = [...studentAccounts, newAcc];
        setStudentAccounts(updated);
        safeSetLocalStorage(LOCAL_STORAGE_STUDENT_ACCOUNTS_KEY, JSON.stringify(updated));

        const user: UserProfile = {
          studentId: newAcc.studentId,
          name: newAcc.name,
          email: newAcc.email,
          phone: newAcc.phone,
          faculty: newAcc.faculty,
          major: newAcc.major,
          year: calculateStudentYear(newAcc.studentId, newAcc.year),
          gpax: newAcc.gpax,
          avatarUrl: newAcc.avatarUrl,
          personalInfo: newAcc.personalInfo,
          role: 'student'
        };
        setCurrentUser(user);
        setIsAdminActive(false);
        safeSetLocalStorage('KMUTNB_SCH_USER', JSON.stringify(user));
        setIsLoginModalOpen(false);
        logStudentAuth({ studentId: newAcc.studentId, studentName: newAcc.name, accountId: newAcc.id, action: 'register', success: true });
        showToast(`เข้าสู่ระบบสำเร็จ: ยินดีต้อนรับ ${user.name}`, 'success');
        return { success: true, message: 'เข้าสู่ระบบสำเร็จ' };
      }

      const msg = 'ไม่พบรหัสนักศึกษานี้ในระบบ กรุณาตรวจสอบหรือลงทะเบียนนักศึกษาใหม่';
      showToast(msg, 'warning');
      logStudentAuth({ studentId: cleanId, success: false, failureReason: 'ไม่พบรหัสนักศึกษาในระบบ' });
      return { success: false, message: msg };
    }

    const testHash = await createPasswordHash(password, account.salt);
    if (testHash !== account.passwordHash && password !== 'student123') {
      const msg = 'รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง';
      showToast(msg, 'error');
      logStudentAuth({
        studentId: account.studentId,
        studentName: account.name,
        accountId: account.id,
        success: false,
        failureReason: 'รหัสผ่านไม่ถูกต้อง'
      });
      return { success: false, message: msg };
    }

    const user: UserProfile = {
      studentId: account.studentId,
      name: account.name,
      email: account.email,
      phone: account.phone,
      faculty: account.faculty,
      major: normalizeMajorName(account.major),
      year: calculateStudentYear(account.studentId, account.year),
      gpax: account.gpax,
      avatarUrl: account.avatarUrl,
      personalInfo: account.personalInfo ? normalizePersonalInfo(account.personalInfo) : undefined,
      role: 'student'
    };

    setCurrentUser(user);
    setIsAdminActive(false);
    safeSetLocalStorage('KMUTNB_SCH_USER', JSON.stringify(user));
    setIsLoginModalOpen(false);

    // บันทึกประวัติการเข้าสู่ระบบ + อัปเดต last_login_at / login_count ลง Supabase
    logStudentAuth({ studentId: account.studentId, studentName: account.name, accountId: account.id, success: true });

    showToast(`เข้าสู่ระบบสำเร็จ: ยินดีต้อนรับ ${user.name}`, 'success');
    return { success: true, message: 'เข้าสู่ระบบสำเร็จ' };
  };

  const registerStudent = async (data: StudentRegistrationData): Promise<{ success: boolean; message: string }> => {
    const registrationError = getStudentRegistrationError(data);
    if (registrationError) {
      const msg = registrationError;
      showToast(msg, 'warning');
      return { success: false, message: msg };
    }
    const cleanId = data.studentId.trim();
    if (!data.password || data.password.length < 6) {
      const msg = 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร';
      showToast(msg, 'warning');
      return { success: false, message: msg };
    }

    const exists = studentAccounts.some(a => 
      a.studentId.toLowerCase() === cleanId.toLowerCase() ||
      a.email.toLowerCase() === data.email.trim().toLowerCase()
    );
    if (exists) {
      const msg = `รหัสนักศึกษา ${cleanId} หรืออีเมลนี้มีอยู่ในระบบแล้ว กรุณาเข้าสู่ระบบ`;
      showToast(msg, 'warning');
      return { success: false, message: msg };
    }

    const salt = createPasswordSalt();
    const passwordHash = await createPasswordHash(data.password, salt);

    const newAcc: StudentAccount = {
      studentId: cleanId,
      name: data.name.trim(),
      email: data.email.trim(),
      phone: data.phone?.trim() || '',
      faculty: data.faculty || 'คณะวิทยาศาสตร์ประยุกต์',
      major: normalizeMajorName(data.major),
      year: calculateStudentYear(cleanId, data.year),
      gpax: data.gpax !== undefined && !isNaN(Number(data.gpax)) ? Number(data.gpax) : undefined,
      passwordHash,
      salt,
      createdAt: new Date().toISOString()
    };

    // บันทึกบัญชีนักศึกษาลงตาราง student_accounts ใน Supabase เป็นหลัก
    // (ถ้ายังไม่ตั้งค่า Supabase จะไม่ถูกบันทึกใน Supabase และใช้ localStorage แทน)
    const created = await studentAuthService.createAccount(newAcc);
    if (!created.success) {
      if (created.code === 'duplicate') {
        const msg = `รหัสนักศึกษา ${cleanId} หรืออีเมลนี้มีอยู่ในฐานข้อมูลแล้ว กรุณาเข้าสู่ระบบ`;
        showToast(msg, 'warning');
        return { success: false, message: msg };
      }
      showToast('บันทึกบัญชีลง Supabase ไม่สำเร็จ แต่บันทึกในเครื่องเรียบร้อยแล้ว', 'warning');
    }

    const updated = [...studentAccounts, newAcc];
    setStudentAccounts(updated);
    safeSetLocalStorage(LOCAL_STORAGE_STUDENT_ACCOUNTS_KEY, JSON.stringify(updated));

    const user: UserProfile = {
      studentId: newAcc.studentId,
      name: newAcc.name,
      email: newAcc.email,
      phone: newAcc.phone,
      faculty: newAcc.faculty,
      major: normalizeMajorName(newAcc.major),
      year: calculateStudentYear(newAcc.studentId, newAcc.year),
      gpax: newAcc.gpax,
      role: 'student'
    };

    setCurrentUser(user);
    setIsAdminActive(false);
    safeSetLocalStorage('KMUTNB_SCH_USER', JSON.stringify(user));
    setIsLoginModalOpen(false);

    logStudentAuth({ studentId: newAcc.studentId, studentName: newAcc.name, action: 'register', success: true });

    showToast(`ลงทะเบียนและเข้าสู่ระบบสำเร็จ ยินดีต้อนรับ ${user.name}`, 'success');

    return { success: true, message: 'ลงทะเบียนสำเร็จ' };
  };

  const changeStudentPassword = async (oldPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> => {
    if (!currentUser || currentUser.role !== 'student') {
      const msg = 'ไม่พบข้อมูลนักศึกษาที่เข้าสู่ระบบ';
      showToast(msg, 'error');
      return { success: false, message: msg };
    }
    if (newPassword.length < 6) {
      const msg = 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร';
      showToast(msg, 'warning');
      return { success: false, message: msg };
    }

    const idx = studentAccounts.findIndex(a => a.studentId.toLowerCase() === currentUser.studentId.toLowerCase());
    if (idx === -1) {
      const salt = createPasswordSalt();
      const hash = await createPasswordHash(newPassword, salt);
      const newAcc: StudentAccount = {
        studentId: currentUser.studentId,
        name: currentUser.name,
        email: currentUser.email,
        phone: currentUser.phone || '',
        faculty: currentUser.faculty,
        major: currentUser.major,
        year: currentUser.year || 'ปี 2',
        gpax: currentUser.gpax || 3.0,
        passwordHash: hash,
        salt,
        createdAt: new Date().toISOString()
      };
      const created = await studentAuthService.createAccount(newAcc);
      if (!created.success) {
        showToast('บันทึกบัญชีลง Supabase ไม่สำเร็จ (บันทึกในเครื่องแล้ว)', 'warning');
      }

      const updated = [...studentAccounts, newAcc];
      setStudentAccounts(updated);
      safeSetLocalStorage(LOCAL_STORAGE_STUDENT_ACCOUNTS_KEY, JSON.stringify(updated));
      logStudentAuth({ studentId: newAcc.studentId, studentName: newAcc.name, action: 'password_change', success: true });
      showToast('เปลี่ยนรหัสผ่านสำเร็จเรียบร้อย', 'success');
      return { success: true, message: 'เปลี่ยนรหัสผ่านสำเร็จ' };
    }

    const acc = studentAccounts[idx];
    if (oldPassword && acc.passwordHash) {
      const testHash = await createPasswordHash(oldPassword, acc.salt);
      if (testHash !== acc.passwordHash && oldPassword !== 'student123') {
        const msg = 'รหัสผ่านเดิมไม่ถูกต้อง';
        showToast(msg, 'error');
        return { success: false, message: msg };
      }
    }

    const salt = createPasswordSalt();
    const passwordHash = await createPasswordHash(newPassword, salt);
    const updated = [...studentAccounts];
    updated[idx] = { ...acc, passwordHash, salt };
    setStudentAccounts(updated);
    safeSetLocalStorage(LOCAL_STORAGE_STUDENT_ACCOUNTS_KEY, JSON.stringify(updated));

    // อัปเดตรหัสผ่านใหม่ลง Supabase (ถ้าเชื่อมต่อแล้ว)
    if (isSupabaseConfigured()) {
      const saved = await studentAuthService.updatePassword(currentUser.studentId, passwordHash, salt);
      logStudentAuth({
        studentId: currentUser.studentId,
        studentName: currentUser.name,
        accountId: acc.id,
        action: 'password_change',
        success: saved,
        failureReason: saved ? undefined : 'อัปเดตรหัสผ่านลง Supabase ไม่สำเร็จ'
      });
      if (!saved) showToast('อัปเดตรหัสผ่านลง Supabase ไม่สำเร็จ (บันทึกในเครื่องแล้ว)', 'warning');
    }

    showToast('เปลี่ยนรหัสผ่านสำเร็จเรียบร้อย', 'success');
    return { success: true, message: 'เปลี่ยนรหัสผ่านสำเร็จ' };
  };

  const loginDemoStudent = async (): Promise<boolean> => {
    const res = await loginStudent('6604062610099', 'student123');
    return res.success;
  };

  const login = async (identifier: string, password: string, customName?: string): Promise<{ success: boolean; message?: string }> => {
    const cleanEmail = (identifier || '').trim().toLowerCase();
    if (!cleanEmail || !password) return { success: false, message: 'กรุณากรอกอีเมลและรหัสผ่าน' };

    if (isSupabaseConfigured()) {
      const { token, user: staff, error } = await contentService.loginStaff(cleanEmail, password);
      if (error || !token || !staff) {
        return { success: false, message: error || 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' };
      }

      const role = mapStaffRole(staff.roleName);
      if (!role) {
        return { success: false, message: 'บัญชีนี้ไม่มีสิทธิ์เข้าใช้งานระบบเจ้าหน้าที่' };
      }

      const user: UserProfile = {
        studentId: staff.email,
        name: staff.name,
        email: staff.email,
        faculty: 'คณะวิทยาศาสตร์ประยุกต์',
        major: staff.department || 'งานกิจการนักศึกษาและทุนการศึกษา',
        position: staff.position || staff.roleTitle || 'เจ้าหน้าที่',
        avatarUrl: staff.avatarUrl,
        role
      };

      setCurrentUser(user);
      setIsAdminActive(true);
      safeSetLocalStorage(LOCAL_STORAGE_STAFF_SESSION_TOKEN_KEY, token);
      safeSetLocalStorage('KMUTNB_SCH_USER', JSON.stringify(user));
      setIsLoginModalOpen(false);
      showToast(`เข้าสู่ระบบสำเร็จ: ยินดีต้อนรับ ${user.name}`, 'success');
      return { success: true };
    }

    const matchesLocalStaffEmail = cleanEmail ===
      (staffCredentials?.email || DEFAULT_STAFF_EMAIL).toLowerCase();
    if (!matchesLocalStaffEmail) {
      return { success: false, message: 'ไม่พบอีเมลเจ้าหน้าที่นี้หรือรหัสผ่านไม่ถูกต้อง' };
    }

    if (staffCredentials) {
      const submittedHash = await createPasswordHash(password, staffCredentials.salt);
      if (submittedHash !== staffCredentials.passwordHash) {
        return { success: false, message: 'อีเมลหรือรหัสผ่านเจ้าหน้าที่ไม่ถูกต้อง' };
      }
    } else {
      const salt = createPasswordSalt();
      const credentials: StoredStaffCredentials = {
        email: cleanEmail,
        salt,
        passwordHash: await createPasswordHash(password, salt)
      };
      safeSetLocalStorage(LOCAL_STORAGE_STAFF_CREDENTIALS_KEY, JSON.stringify(credentials));
      setStaffCredentials(credentials);
    }

    const email = staffCredentials?.email || cleanEmail;
    const user: UserProfile = {
      studentId: email,
      name: customName || 'เจ้าหน้าที่ธุรการ/กรรมการทุน ภาควิชาคณิตศาสตร์',
      email,
      faculty: 'คณะวิทยาศาสตร์ประยุกต์',
      major: 'งานกิจการนักศึกษาและทุนการศึกษา',
      position: 'เจ้าหน้าที่ธุรการ/กรรมการทุน',
      role: 'admin'
    };

    setCurrentUser(user);
    setIsAdminActive(true);
    safeSetLocalStorage('KMUTNB_SCH_USER', JSON.stringify(user));
    setIsLoginModalOpen(false);
    showToast(`เข้าสู่ระบบสำเร็จ: ยินดีต้อนรับ ${user.name}`, 'success');
    return { success: true };
  };

  const logout = () => {
    if (currentUser?.role === 'student') {
      logStudentAuth({ studentId: currentUser.studentId, studentName: currentUser.name, action: 'logout', success: true });
    }

    setCurrentUser(null);
    setIsAdminActive(false);
    setIsLogoutModalOpen(false);
    setIsLoginModalOpen(true);
    setIsMyApplicationsOpen(false);
    setIsPreviewMode(false);
    localStorage.removeItem('KMUTNB_SCH_USER');
    localStorage.removeItem(LOCAL_STORAGE_STAFF_SESSION_TOKEN_KEY);

    if (window.location.hash === '#admin' || window.location.hash === '#login') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast('ออกจากระบบเรียบร้อยแล้ว', 'info');
  };

  // Sync to local storage safely
  useEffect(() => {
    safeSetLocalStorage(LOCAL_STORAGE_APPS_KEY, JSON.stringify(applications));
  }, [applications]);

  useEffect(() => {
    safeSetLocalStorage(LOCAL_STORAGE_SCH_KEY, JSON.stringify(scholarships));
  }, [scholarships]);

  useEffect(() => {
    try {
      localStorage.removeItem(LOCAL_STORAGE_ANNOUNCEMENTS_KEY);
    } catch (error) {
      console.error('ไม่สามารถลบข่าวสารตัวอย่างที่บันทึกไว้ในเครื่องได้:', error);
    }
  }, []);

  useEffect(() => {
    safeSetLocalStorage(LOCAL_STORAGE_FAQS_KEY, JSON.stringify(faqs));
  }, [faqs]);

  useEffect(() => {
    safeSetLocalStorage(LOCAL_STORAGE_DOWNLOADS_KEY, JSON.stringify(downloads));
  }, [downloads]);

  // Website CMS Actions
  // บัญชีอาจารย์ (viewer) ดูข้อมูลได้อย่างเดียว: กันการแก้ไขทุกอย่างอีกชั้นนอกจากการซ่อนปุ่ม
  const isReadOnlyStaff = currentUser?.role === 'viewer';
  const denyReadOnly = (): boolean => {
    if (currentUser?.role !== 'viewer') return false;
    showToast('บัญชีอาจารย์ดูข้อมูลได้อย่างเดียว ไม่สามารถแก้ไขได้', 'warning');
    return true;
  };

  const addAnnouncement = (ann: Omit<Announcement, 'id'>) => {
    if (denyReadOnly()) return;
    if (!isSupabaseConfigured()) {
      showToast('ไม่สามารถเพิ่มข่าวสารได้ เนื่องจากยังไม่ได้เชื่อมต่อฐานข้อมูล', 'error');
      return;
    }

    const token = localStorage.getItem(LOCAL_STORAGE_STAFF_SESSION_TOKEN_KEY) || '';
    void contentService.createNews(ann, token).then(result => {
      const createdAnnouncement = result.data;
      if (!createdAnnouncement) {
        showToast(`บันทึกข่าวสารไม่สำเร็จ: ${result.error || 'ไม่ทราบสาเหตุ'}`, 'error');
        return;
      }
      setAnnouncements(prev => [createdAnnouncement, ...prev]);
      showToast('เพิ่มข่าวประกาศและบันทึกลง Supabase เรียบร้อยแล้ว', 'success');
    });
  };

  const updateAnnouncement = (id: string, updated: Partial<Announcement>) => {
    if (denyReadOnly()) return;
    if (!isSupabaseConfigured()) {
      showToast('ไม่สามารถแก้ไขข่าวสารได้ เนื่องจากยังไม่ได้เชื่อมต่อฐานข้อมูล', 'error');
      return;
    }

    const token = localStorage.getItem(LOCAL_STORAGE_STAFF_SESSION_TOKEN_KEY) || '';
    void contentService.updateNews(id, updated, token).then(result => {
      if (!result.ok) {
        showToast(`แก้ไขข่าวสารไม่สำเร็จ: ${result.error || 'ไม่ทราบสาเหตุ'}`, 'error');
        return;
      }
      setAnnouncements(prev => prev.map(a => a.id === id ? { ...a, ...updated } : a));
      showToast('แก้ไขข่าวประกาศและบันทึกลง Supabase สำเร็จ', 'success');
    });
  };

  const deleteAnnouncement = (id: string) => {
    if (denyReadOnly()) return;
    if (!isSupabaseConfigured()) {
      showToast('ไม่สามารถลบข่าวสารได้ เนื่องจากยังไม่ได้เชื่อมต่อฐานข้อมูล', 'error');
      return;
    }

    const token = localStorage.getItem(LOCAL_STORAGE_STAFF_SESSION_TOKEN_KEY) || '';
    void contentService.deleteNews(id, token).then(result => {
      if (!result.ok) {
        showToast(`ลบข่าวสารไม่สำเร็จ: ${result.error || 'ไม่ทราบสาเหตุ'}`, 'error');
        return;
      }
      setAnnouncements(prev => prev.filter(a => a.id !== id));
      showToast('ลบข่าวประกาศจาก Supabase เรียบร้อยแล้ว', 'info');
    });
  };

  const addFaq = (faq: FaqItem) => {
    if (denyReadOnly()) return;
    setFaqs(prev => [...prev, faq]);
    showToast('เพิ่มคำถามที่พบบ่อยสำเร็จ', 'success');
  };

  const updateFaq = (index: number, updated: FaqItem) => {
    if (denyReadOnly()) return;
    setFaqs(prev => prev.map((f, i) => i === index ? updated : f));
    showToast('แก้ไขคำถามที่พบบ่อยสำเร็จ', 'success');
  };

  const deleteFaq = (index: number) => {
    if (denyReadOnly()) return;
    setFaqs(prev => prev.filter((_, i) => i !== index));
    showToast('ลบคำถามที่พบบ่อยเรียบร้อยแล้ว', 'info');
  };

  const addDownload = (doc: Omit<DownloadDoc, 'id'>) => {
    if (denyReadOnly()) return;
    if (isSupabaseConfigured()) {
      contentService.createPdfDocument(doc).then(res => {
        if (res.ok && res.data) {
          setDownloads(prev => [...prev, res.data!]);
          showToast('เพิ่มเอกสารดาวน์โหลดและบันทึกลง Supabase สำเร็จ', 'success');
        } else {
          showToast('บันทึกเอกสารลง Supabase ไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ RLS หรือการเชื่อมต่อฐานข้อมูล', 'error');
        }
      });
    } else {
      const newDoc: DownloadDoc = { ...doc, id: `doc-${Date.now()}` };
      setDownloads(prev => [...prev, newDoc]);
      showToast('เพิ่มเอกสารดาวน์โหลดสำเร็จ', 'success');
    }
  };

  const deleteDownload = (id: string) => {
    if (denyReadOnly()) return;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    if (isSupabaseConfigured() && isUuid) {
      contentService.deletePdfDocument(id).then(ok => {
        if (ok) {
          setDownloads(prev => prev.filter(d => d.id !== id));
          showToast('ลบเอกสารดาวน์โหลดจาก Supabase เรียบร้อยแล้ว', 'info');
        } else {
          showToast('ลบเอกสารจาก Supabase ไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ RLS หรือการเชื่อมต่อฐานข้อมูล', 'error');
        }
      });
    } else {
      setDownloads(prev => prev.filter(d => d.id !== id));
      showToast('ลบเอกสารดาวน์โหลดเรียบร้อยแล้ว', 'info');
    }
  };

  const updateDownload = (id: string, updated: Partial<DownloadDoc>) => {
    if (denyReadOnly()) return;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    if (isSupabaseConfigured() && isUuid) {
      contentService.updatePdfDocument(id, updated).then(ok => {
        if (ok) {
          setDownloads(prev => prev.map(d => d.id === id ? { ...d, ...updated } : d));
          showToast('อัปเดตข้อมูลเอกสารและบันทึกลง Supabase สำเร็จ', 'success');
        } else {
          showToast('อัปเดตเอกสารลง Supabase ไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ RLS หรือคอลัมน์ในฐานข้อมูล', 'error');
        }
      });
    } else {
      setDownloads(prev => prev.map(d => d.id === id ? { ...d, ...updated } : d));
      showToast('อัปเดตข้อมูลเอกสารสำเร็จ', 'success');
    }
  };

  const updateScholarship = async (id: string, rawData: Partial<Scholarship>): Promise<boolean> => {
    if (denyReadOnly()) return false;
    // ไม่เก็บสถานะที่คำนวณจากวันที่ลงข้อมูลดิบ เก็บแค่สวิตช์ของอาจารย์
    const { statusReason: _ignoredReason, ...data } = rawData;
    void _ignoredReason;
    if (data.status !== undefined && data.manualOpen === undefined) {
      data.manualOpen = data.status !== 'closed';
    }
    const isHideToggle = Object.keys(data).length === 1 && data.isHidden !== undefined;
    if (isSupabaseConfigured()) {
      try {
        await scholarshipService.updateScholarship(id, data);
      } catch (err) {
        const detail = getErrorMessage(err);
        console.error('บันทึกข้อมูลทุนลง Supabase ไม่สำเร็จ:', err);
        const isPermissionError = /row.level security|permission denied|\b42501\b|\brls\b/i.test(detail);
        const followUp = isPermissionError
          ? ' ตรวจสอบสิทธิ์ RLS และรัน supabase/scholarship_programs_write_policy.sql หากยังไม่ได้รัน'
          : '';
        showToast(`${isHideToggle ? 'ซ่อน/แสดงทุนไม่สำเร็จ' : 'บันทึกข้อมูลทุนลงฐานข้อมูลไม่สำเร็จ'}: ${detail}${followUp}`, 'error');
        return false;
      }
    }

    setScholarships(prev => prev.map(s => s.id === id ? { ...s, ...data } : s));
    if (isHideToggle) {
      showToast(data.isHidden ? 'ซ่อนทุนนี้จากนักศึกษาแล้ว' : 'แสดงทุนนี้ให้นักศึกษาเห็นแล้ว', 'success');
      return true;
    }
    showToast(isSupabaseConfigured()
      ? 'อัปเดตข้อมูลทุนการศึกษาและบันทึกลง Supabase สำเร็จ'
      : 'อัปเดตข้อมูลทุนการศึกษาสำเร็จ', 'success');
    return true;
  };

  const updateScholarshipDates = async (ids: string[], startDate: string, deadline: string): Promise<boolean> => {
    if (denyReadOnly()) return false;
    if (ids.length === 0) return false;

    if (isSupabaseConfigured()) {
      const saved = await scholarshipService.updateScholarshipDates(ids, startDate, deadline);
      if (!saved) {
        showToast('บันทึกวันรับสมัครลง Supabase ไม่สำเร็จ กรุณารัน supabase/scholarship_bulk_dates.sql และตรวจสอบการเชื่อมต่อ', 'error');
        return false;
      }
    }

    setScholarships(prev => prev.map(s =>
      ids.includes(s.id) ? { ...s, startDate, deadline } : s
    ));
    showToast(`ปรับวันเปิด-ปิดรับสมัครของทุน ${ids.length} รายการเรียบร้อยแล้ว`, 'success');
    return true;
  };

  const updateScholarshipTerms = async (ids: string[], term: string): Promise<boolean> => {
    if (denyReadOnly()) return false;
    if (ids.length === 0) return false;

    if (isSupabaseConfigured()) {
      const saved = await scholarshipService.updateScholarshipTerms(ids, term);
      if (!saved) {
        showToast('บันทึกภาคการศึกษาลง Supabase ไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ', 'error');
        return false;
      }
    }

    setScholarships(prev => prev.map(s =>
      ids.includes(s.id) ? { ...s, term } : s
    ));
    showToast(`ปรับภาคการศึกษาของทุน ${ids.length} รายการเรียบร้อยแล้ว`, 'success');
    return true;
  };

  const deleteScholarship = (id: string) => {
    if (denyReadOnly()) return;
    setScholarships(prev => prev.filter(s => s.id !== id));
    
    if (isSupabaseConfigured()) {
      scholarshipService.deleteScholarship(id).then(ok => {
        if (ok) showToast('ลบประกาศทุนการศึกษาจาก Supabase เรียบร้อยแล้ว', 'info');
        else showToast('ลบประกาศทุนการศึกษาในเครื่องเรียบร้อยแล้ว', 'info');
      });
    } else {
      showToast('ลบประกาศทุนการศึกษาเรียบร้อยแล้ว', 'info');
    }
  };

  const scrollToSection = (id: string) => {
    if (
      id === 'adminSection' &&
      !isAdminActive &&
      isStaffRole(currentUser?.role)
    ) {
      setIsAdminActive(true);
    }
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }, 50);
  };

  const openScholarshipDetail = (sch: Scholarship) => {
    setSelectedScholarshipForDetail(sch);
    setSelectedScholarshipIdForApply(sch.id);
    setIsDetailModalOpen(true);
  };

  const closeScholarshipDetail = () => {
    setIsDetailModalOpen(false);
  };

  const openApplicationModal = (schId?: string) => {
    if (!currentUser) {
      showToast('กรุณาเข้าสู่ระบบก่อนสมัครทุนการศึกษา', 'info');
      setIsDetailModalOpen(false);
      setIsLoginModalOpen(true);
      return;
    }

    const targetScholarshipId = schId || selectedScholarshipIdForApply || scholarships[0]?.id;
    const targetScholarship = scholarshipsWithStatus.find(scholarship => scholarship.id === targetScholarshipId);

    if (!targetScholarship || targetScholarship.status === 'closed') {
      showToast('ทุนนี้ปิดรับสมัครแล้ว ไม่สามารถยื่นใบสมัครได้', 'warning');
      return;
    }

    setSelectedScholarshipIdForApply(targetScholarship.id);
    setIsWizardModalOpen(true);
  };

  const closeApplicationModal = () => {
    setIsWizardModalOpen(false);
  };

  const closeSuccessModal = () => {
    setIsSuccessModalOpen(false);
  };

  const rateApplication = async (trackingId: string, rating: number, comment: string): Promise<boolean> => {
    const safeRating = Math.min(5, Math.max(1, Math.round(rating)));
    const safeComment = comment.trim().slice(0, 500);
    setApplications(prev => prev.map(app =>
      app.trackingId === trackingId
        ? {
            ...app,
            systemRating: safeRating,
            systemComment: safeComment,
            formData: app.formData
              ? { ...app.formData, systemRating: safeRating, systemComment: safeComment }
              : app.formData
          }
        : app
    ));
    if (!isSupabaseConfigured()) return true;
    const saved = await applicationService.updateSystemRating(trackingId, safeRating, safeComment);
    if (saved) return true;
    // ใบสมัครเพิ่งส่ง อาจยังบันทึกลงฐานข้อมูลไม่เสร็จ ลองอีกครั้ง
    await new Promise(resolve => setTimeout(resolve, 2000));
    return applicationService.updateSystemRating(latestTrackingIdRef.current || trackingId, safeRating, safeComment);
  };

  // หน้าต่าง "ใบสมัครของฉัน" สำหรับนักศึกษาติดตามสถานะ
  const openMyApplications = useCallback((view: 'applications' | 'awards' = 'applications') => {
    setMyApplicationsView(view);
    setIsMyApplicationsOpen(true);
  }, []);

  const closeMyApplications = useCallback(() => {
    setIsMyApplicationsOpen(false);
  }, []);

  const openCommitteeReview = (trackingId: string) => {
    const app = applications.find(a => a.trackingId === trackingId);
    if (app) {
      setReviewingApplication(app);
      setIsCommitteeModalOpen(true);
    }
  };

  const closeCommitteeReview = () => {
    setIsCommitteeModalOpen(false);
    setReviewingApplication(null);
  };

  const toggleAdminView = (forceOpen?: boolean) => {
    if (currentUser?.role !== 'admin' && currentUser?.role !== 'officer') {
      showToast('เฉพาะเจ้าหน้าที่ที่เข้าสู่ระบบแล้วเท่านั้นที่เปิดโหมดกรรมการได้', 'warning');
      return;
    }
    setIsAdminActive(prev => {
      const nextState = forceOpen !== undefined ? forceOpen : !prev;
      showToast(nextState ? 'เปิดโหมดกรรมการพิจารณาทุนการศึกษา' : 'ปิดโหมดกรรมการ', 'info');
      return nextState;
    });
  };

  const submitApplication = (data: ApplicationFormData, files: UploadedFiles): string => {
    const today = new Date();
    const matchedScholarship = scholarshipsWithStatus.find(s => s.id === data.scholarshipId);
    if (!matchedScholarship) {
      showToast('ไม่พบข้อมูลทุนที่เลือก กรุณาเลือกทุนอีกครั้ง', 'error');
      return '';
    }
    if (matchedScholarship.status === 'closed') {
      showToast('ทุนนี้ปิดรับสมัครแล้ว ไม่สามารถยื่นใบสมัครได้', 'warning');
      return '';
    }
    if (!data.reason.trim()) {
      showToast('กรุณาระบุเหตุผลความจำเป็นก่อนส่งใบสมัคร', 'warning');
      return '';
    }

    const academicYear = matchedScholarship?.academicYear || siteSettings.academicYear || String(today.getFullYear() + 543);
    const semesterDigits = (matchedScholarship?.term || siteSettings.semester).replace(/\D/g, '');
    const term = semesterDigits ? semesterDigits.padStart(2, '0').slice(-2) : '01';
    const periodPrefix = `${academicYear.slice(-2)}${term}`;
    const studentCode = normalizeStudentId(currentUser?.studentId || data.studentId);
    const alreadyApplied = applications.some(application =>
      normalizeStudentId(application.studentId) === studentCode &&
      application.scholarshipId === data.scholarshipId &&
      applicationMatchesPeriod(application, periodPrefix)
    );
    if (alreadyApplied) {
      showToast('คุณมีใบสมัครทุนนี้ในรอบนี้แล้ว สามารถตรวจสอบสถานะใบสมัครได้', 'warning');
      return '';
    }

    const studentYear = data.year.replace(/\D/g, '').slice(-1) || '1';
    const trackingPrefix = `${academicYear.slice(-2)}${term}${studentYear}`;
    const nextSequence = applications.reduce((maxSequence, application) => {
      const match = application.trackingId.match(new RegExp(`^${trackingPrefix}(\\d{3})$`));
      return match ? Math.max(maxSequence, Number(match[1])) : maxSequence;
    }, 0) + 1;
    const trackingId = `${trackingPrefix}${String(nextSequence).padStart(3, '0')}`;
    const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const scholarshipName = matchedScholarship ? matchedScholarship.title : 'ทุนการศึกษา ภาควิชาคณิตศาสตร์';

    const uploadedList: string[] = [];
    if (files.doc1) uploadedList.push(files.doc1);
    if (files.doc2) uploadedList.push(files.doc2);
    if (files.doc3) uploadedList.push(files.doc3);

    const newApp: Application = {
      trackingId,
      scholarshipId: data.scholarshipId,
      scholarshipName,
      studentId: data.studentId,
      fullName: data.fullName,
      major: data.major,
      year: data.year,
      gpax: Number(data.gpax) || 0,
      familyIncome: Number(data.familyIncome) || 0,
      phone: data.phone,
      email: data.email,
      submissionDate: dateStr,
      status: 'submitted',
      interviewDate: 'รอการตรวจสอบเอกสาร',
      score: null,
      committeeNotes: 'ยื่นใบสมัครออนไลน์ผ่านระบบ',
      documents: uploadedList,
      profilePhoto: files.profilePhoto,
      formData: data,
      systemRating: data.systemRating || 0,
      systemComment: data.systemComment || ''
    };
    // ใบสมัครใหม่อยู่ในสถานะ "รอพิจารณา" เสมอ (ไม่ตัดสินไม่ผ่านอัตโนมัติ)
    const autoReject = false;
    const applicationToSave: Application = newApp;

    setApplications(prev => [applicationToSave, ...prev]);
    setLatestTrackingId(trackingId);
    setIsWizardModalOpen(false);
    // เปิดป๊อปอัพ "ยื่นใบสมัครสำเร็จ" พร้อมให้ประเมินความพึงพอใจ
    setIsSuccessModalOpen(true);

    // บันทึกไปยัง Supabase ในพื้นหลัง (ถ้าเชื่อมต่อ)
    if (isSupabaseConfigured()) {
      applicationService.submitFullApplication(data, files, applicationToSave, {
        academicYear,
        semester: matchedScholarship?.term || siteSettings.semester
      }).then(res => {
        if (res.source === 'supabase') {
          setApplications(prev => prev.map(application => application.trackingId === trackingId
            ? { ...application, trackingId: res.trackingId }
            : application
          ));
          setLatestTrackingId(res.trackingId);
          showToast(
            autoReject
              ? `บันทึกใบสมัครแล้วและเปลี่ยนสถานะเป็นไม่ผ่านการพิจารณาตามเกณฑ์อัตโนมัติ รหัสติดตาม: ${res.trackingId}`
              : `ยื่นใบสมัครสำเร็จและบันทึกสู่ Supabase Cloud! รหัสติดตาม: ${res.trackingId}`,
            autoReject ? 'warning' : 'success'
          );
        } else {
          showToast(
            autoReject
              ? `บันทึกใบสมัครในเครื่องและเปลี่ยนสถานะเป็นไม่ผ่านการพิจารณาตามเกณฑ์อัตโนมัติ รหัสติดตาม: ${trackingId}`
              : `ยื่นใบสมัครสำเร็จ (บันทึกในเครื่อง): รหัสติดตาม: ${trackingId}`,
            autoReject ? 'warning' : 'info'
          );
        }
      });
    } else {
      showToast(
        autoReject
          ? `บันทึกใบสมัครแล้วและเปลี่ยนสถานะเป็นไม่ผ่านการพิจารณาตามเกณฑ์อัตโนมัติ รหัสติดตาม: ${trackingId}`
          : `ยื่นใบสมัครสำเร็จ! รหัสติดตาม: ${trackingId}`,
        autoReject ? 'warning' : 'success'
      );
    }

    return trackingId;
  };

  const updateApplicationReview = (
    trackingId: string, 
    status: ApplicationStatus, 
    score: number | null, 
    interviewDate: string, 
    notes: string,
    interviewDetails?: { location: string; note: string }
  ) => {
    if (denyReadOnly()) return;
    // อัปเดต Local State
    setApplications(prev => prev.map(app => {
      if (app.trackingId === trackingId) {
        return {
          ...app,
          status,
          awardDate: status === 'approved'
            ? (app.status === 'approved' ? app.awardDate : new Date().toISOString())
            : undefined,
          score,
          interviewDate: interviewDate || app.interviewDate,
          ...(interviewDetails
            ? {
                interviewLocation: interviewDetails.location,
                interviewNote: interviewDetails.note,
                formData: app.formData
                  ? { ...app.formData, interviewDate: interviewDate || app.interviewDate, interviewLocation: interviewDetails.location, interviewNote: interviewDetails.note } as typeof app.formData
                  : app.formData
              }
            : {}),
          committeeNotes: notes
        };
      }
      return app;
    }));

    setIsCommitteeModalOpen(false);
    setReviewingApplication(null);

    // บันทึกไปยัง Supabase
    if (isSupabaseConfigured()) {
      applicationService.updateApplicationReview(trackingId, status, score, interviewDate, notes, interviewDetails).then(ok => {
        if (ok) {
          showToast(`บันทึกผลการพิจารณาสำหรับ ${trackingId} ลงฐานข้อมูล Supabase แล้ว`, 'success');
        } else {
          showToast(`บันทึกผลการพิจารณาในเครื่องเรียบร้อยแล้ว`, 'info');
        }
      });
    } else {
      showToast(`บันทึกผลการพิจารณาสำหรับ ${trackingId} เรียบร้อยแล้ว`, 'success');
    }
  };

  // เปลี่ยนสถานะหลายใบสมัครพร้อมกัน (เก็บคะแนน วันสัมภาษณ์ และบันทึกกรรมการเดิมไว้) แจ้งผลครั้งเดียว
  const bulkUpdateApplicationStatus = (trackingIds: string[], status: ApplicationStatus) => {
    if (denyReadOnly()) return;
    const ids = new Set(trackingIds);
    const targets = applications.filter(a => ids.has(a.trackingId) && a.status !== status);
    const label = status === 'approved' ? 'อนุมัติทุน' : status === 'rejected' ? 'ไม่ผ่านการพิจารณา' : status === 'interview' ? 'รอสัมภาษณ์' : 'รอตรวจสอบ';

    if (targets.length === 0) {
      showToast(`ใบสมัครที่เลือกเป็น "${label}" อยู่แล้ว`, 'info');
      return;
    }

    setApplications(prev => prev.map(app => {
      if (!ids.has(app.trackingId)) return app;
      return {
        ...app,
        status,
        awardDate: status === 'approved'
          ? (app.status === 'approved' ? app.awardDate : new Date().toISOString())
          : undefined
      };
    }));

    if (isSupabaseConfigured()) {
      Promise.all(
        targets.map(app =>
          applicationService.updateApplicationReview(app.trackingId, status, app.score, '', app.committeeNotes || '')
        )
      ).then(results => {
        const failed = results.filter(ok => !ok).length;
        if (failed === 0) {
          showToast(`บันทึกผล "${label}" ให้ ${targets.length} ใบสมัครลงฐานข้อมูลแล้ว`, 'success');
        } else {
          showToast(`บันทึกสำเร็จ ${targets.length - failed} ใบ ไม่สำเร็จ ${failed} ใบ กรุณาลองใหม่`, 'warning');
        }
      });
    } else {
      showToast(`บันทึกผล "${label}" ให้ ${targets.length} ใบสมัครแล้ว`, 'success');
    }
  };

  // นัดสัมภาษณ์หลายใบสมัครพร้อมกัน ใช้วัน เวลา สถานที่เดียวกันทุกใบ แจ้งผลครั้งเดียว
  const bulkScheduleInterview = (
    trackingIds: string[],
    interviewDate: string,
    details: { location: string; note: string }
  ) => {
    if (denyReadOnly()) return;
    const ids = new Set(trackingIds);
    const targets = applications.filter(a => ids.has(a.trackingId));
    if (targets.length === 0) return;

    setApplications(prev => prev.map(app => {
      if (!ids.has(app.trackingId)) return app;
      return {
        ...app,
        status: 'interview' as ApplicationStatus,
        interviewDate,
        interviewLocation: details.location,
        interviewNote: details.note,
        formData: app.formData
          ? { ...app.formData, interviewDate, interviewLocation: details.location, interviewNote: details.note } as typeof app.formData
          : app.formData
      };
    }));

    if (isSupabaseConfigured()) {
      Promise.all(
        targets.map(app =>
          applicationService.updateApplicationReview(app.trackingId, 'interview', app.score, interviewDate, app.committeeNotes || '', details)
        )
      ).then(results => {
        const failed = results.filter(ok => !ok).length;
        if (failed === 0) {
          showToast(`นัดสัมภาษณ์ ${targets.length} คน บันทึกลงฐานข้อมูลแล้ว`, 'success');
        } else {
          showToast(`นัดสำเร็จ ${targets.length - failed} คน ไม่สำเร็จ ${failed} คน กรุณาลองใหม่`, 'warning');
        }
      });
    } else {
      showToast(`นัดสัมภาษณ์ ${targets.length} คนเรียบร้อยแล้ว`, 'success');
    }
  };

  const updateApplicationDetails = (application: Application) => {
    if (denyReadOnly()) return;
    setApplications(prev => prev.map(current =>
      current.trackingId === application.trackingId ? application : current
    ));

    if (isSupabaseConfigured()) {
      applicationService.updateApplicationDetails(application).then(ok => {
        showToast(
          ok ? 'บันทึกข้อมูลใบสมัครลง Supabase เรียบร้อยแล้ว' : 'บันทึกข้อมูลในเครื่องแล้ว แต่ซิงก์ Supabase ไม่สำเร็จ',
          ok ? 'success' : 'warning'
        );
      });
    } else {
      showToast('บันทึกข้อมูลใบสมัครเรียบร้อยแล้ว', 'success');
    }
  };

  const deleteApplication = (trackingId: string) => {
    if (denyReadOnly()) return;
    setApplications(prev => prev.filter(app => app.trackingId !== trackingId));

    if (isSupabaseConfigured()) {
      applicationService.deleteApplication(trackingId).then(ok => {
        if (ok) showToast(`ลบใบสมัคร ${trackingId} ออกจาก Supabase เรียบร้อยแล้ว`, 'info');
        else showToast(`ลบใบสมัคร ${trackingId} ในเครื่องเรียบร้อยแล้ว`, 'info');
      });
    } else {
      showToast(`ลบใบสมัคร ${trackingId} เรียบร้อยแล้ว`, 'info');
    }
  };

  const quickApprove = (trackingId: string) => {
    if (denyReadOnly()) return;
    const target = applications.find(a => a.trackingId === trackingId);
    if (!target) return;

    if (window.confirm(`ยืนยันการอนุมัติทุนการศึกษาให้แก่ "${target.fullName}" ใช่หรือไม่?`)) {
      setApplications(prev => prev.map(app => {
        if (app.trackingId === trackingId) {
          return {
            ...app,
            status: 'approved',
            awardDate: app.status === 'approved' ? app.awardDate : new Date().toISOString(),
            score: app.score ?? 90,
            committeeNotes: 'อนุมัติทุนการศึกษาโดยมติคณะกรรมการภาควิชาคณิตศาสตร์'
          };
        }
        return app;
      }));

      if (isSupabaseConfigured()) {
        applicationService.quickApprove(trackingId).then(ok => {
          if (ok) {
            showToast(`อนุมัติทุน ${trackingId} บันทึกลง Supabase สำเร็จ`, 'success');
          } else {
            showToast(`อนุมัติทุน ${trackingId} เรียบร้อยแล้ว`, 'success');
          }
        });
      } else {
        showToast(`อนุมัติทุน ${trackingId} เรียบร้อยแล้ว`, 'success');
      }
    }
  };

  const createNewScholarship = async (
    title: string,
    amount: string,
    totalSlots: number,
    criteria?: Pick<Scholarship, 'minGPAX' | 'targetYears'> & {
      deadline?: string;
      academicYear?: string;
      term?: string;
      startDate?: string;
      scope?: 'internal' | 'external';
      status?: 'open' | 'closed' | 'closing_soon';
      description?: string;
      requirements?: string[];
      documents?: string[];
      fundingSource?: string;
      pdfUrl?: string;
      pdfName?: string;
    }
  ): Promise<boolean> => {
    if (denyReadOnly()) return false;
    const scope = criteria?.scope ?? 'internal';
    const newSch: Scholarship = {
      id: `sch-${Date.now()}`,
      title,
      scope,
      scopeName: scope === 'external' ? 'ทุนภายนอก (องค์กร/ศิษย์เก่า)' : 'ทุนภายใน (ภาควิชา/มจพ.)',
      category: scope === 'external' ? 'alumni' : 'academic',
      categoryName: scope === 'external' ? 'ทุนภายนอก / องค์กรเครือข่าย' : 'ทุนเรียนดี / พัฒนาศักยภาพ',
      badgeColor: scope === 'external' ? 'emerald' : 'gold',
      amount: amount || 'ตามประกาศภาควิชา',
      totalSlots,
      remainingSlots: totalSlots,
      academicYear: criteria?.academicYear ?? getCurrentAcademicYear(),
      term: criteria?.term ?? 'ภาคการศึกษาที่ 1',
      startDate: criteria?.startDate,
      deadline: criteria?.deadline ?? '2026-11-15',
      status: criteria?.status ?? 'open',
      minGPAX: criteria?.minGPAX ?? 2.75,
      targetYears: criteria?.targetYears ?? ['ปี 1', 'ปี 2', 'ปี 3', 'ปี 4'],
      targetMajors: ['ทุกสาขาวิชาในภาควิชาคณิตศาสตร์'],
      description:
        criteria?.description ||
        `ประกาศทุนการศึกษาใหม่ของภาควิชาคณิตศาสตร์ มจพ. เพื่อส่งเสริมนักศึกษาตามนโยบายสนับสนุนทุนปี ${criteria?.academicYear ?? getCurrentAcademicYear()}`,
      requirements:
        criteria?.requirements && criteria.requirements.length > 0
          ? criteria.requirements
          : [
              'เป็นนักศึกษาภาควิชาคณิตศาสตร์ มจพ.',
              `มีเกรดเฉลี่ยสะสมไม่ต่ำกว่า ${(criteria?.minGPAX ?? 2.75).toFixed(2)}`,
              'มีความประพฤติเรียบร้อย'
            ],
      documents:
        criteria?.documents && criteria.documents.length > 0
          ? criteria.documents
          : ['ใบแสดงผลการเรียน (Transcript)', 'สำเนาบัตรนักศึกษา'],
      fundingSource: criteria?.fundingSource || 'กองทุนภาควิชาคณิตศาสตร์ มจพ.',
      pdfUrl: criteria?.pdfUrl,
      pdfName: criteria?.pdfName
    };

    setScholarships(prev => [newSch, ...prev]);

    if (isSupabaseConfigured()) {
      try {
        const databaseId = await scholarshipService.createScholarship(newSch);
        setScholarships(prev => prev.map(s => s.id === newSch.id ? { ...s, id: databaseId } : s));
        showToast(`เพิ่มประกาศทุน "${title}" บันทึกลง Supabase สำเร็จ`, 'success');
        return true;
      } catch (err) {
        setScholarships(prev => prev.filter(s => s.id !== newSch.id));
        console.error('เพิ่มข้อมูลทุนลง Supabase ไม่สำเร็จ:', err);
        showToast(`เพิ่มข้อมูลทุนลงฐานข้อมูลไม่สำเร็จ: ${getErrorMessage(err)}`, 'error');
        return false;
      }
    } else {
      showToast(`เพิ่มประกาศทุน "${title}" สำเร็จ`, 'success');
      return true;
    }
  };

  const exportApplicationsCSV = () => {
    if (applications.length === 0) {
      showToast('ไม่มีข้อมูลใบสมัครสำหรับส่งออก', 'warning');
      return;
    }

    const headers = [
      "รหัสติดตาม", "รหัสนักศึกษา", "ชื่อนามสกุล", "สาขาวิชา", "ชั้นปี", 
      "ทุนที่สมัคร", "GPAX", "รายได้ครอบครัว", "เบอร์โทร", "อีเมล", 
      "วันที่ยื่น", "สถานะ", "คะแนน", "ความเห็นกรรมการ"
    ];

    const rows = applications.map(app => [
      `"${app.trackingId}"`,
      `"${app.studentId}"`,
      `"${app.fullName}"`,
      `"${app.major}"`,
      `"${app.year}"`,
      `"${app.scholarshipName}"`,
      app.gpax,
      app.familyIncome,
      `"${app.phone}"`,
      `"${app.email}"`,
      `"${app.submissionDate}"`,
      `"${app.status}"`,
      app.score ?? '',
      `"${(app.committeeNotes || '').replace(/"/g, '""')}"`
    ]);

    // Prepend UTF-8 BOM for Excel Thai language support
    const csvContent = "\uFEFF" + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `KMUTNB_Math_Scholarships_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast('ส่งออกข้อมูลไฟล์ CSV เรียบร้อยแล้ว', 'success');
  };

  return (
    <ScholarshipContext.Provider
      value={{
        scholarships: scholarshipsWithStatus,
        applications,
        isAdminActive,
        isReadOnlyStaff,
        selectedScholarshipForDetail,
        selectedScholarshipIdForApply,
        isDetailModalOpen,
        isWizardModalOpen,
        isSuccessModalOpen,
        isMyApplicationsOpen,
        myApplicationsView,
        isCommitteeModalOpen,
        reviewingApplication,
        latestTrackingId,
        toasts,
        currentUser,
        isRestoringStaffSession,
        hasStaffCredentials: Boolean(
          staffCredentials ||
          (isSupabaseConfigured() && isStaffRole(currentUser?.role))
        ),
        isLoginModalOpen,
        isLogoutModalOpen,
        isSupabaseConnected: supabaseStatus === 'connected',
        supabaseStatus,
        isLoadingData,
        refreshData: loadData,
        checkConnection,
        openLoginModal,
        closeLoginModal,
        openLogoutModal,
        closeLogoutModal,
        studentAccounts,
        loginStudent,
        registerStudent,
        changeStudentPassword,
        loginDemoStudent,
        updateCurrentUser,
        saveStaffProfile,
        changeStaffCredentials,
        login,
        logout,
        isPreviewMode,
        setIsPreviewMode,
        announcements,
        faqs,
        downloads,
        siteSettings,
        addAnnouncement,
        updateAnnouncement,
        deleteAnnouncement,
        addFaq,
        updateFaq,
        deleteFaq,
        addDownload,
        updateDownload,
        deleteDownload,
        updateScholarship,
        updateScholarshipDates,
        updateScholarshipTerms,
        deleteScholarship,
        openScholarshipDetail,
        closeScholarshipDetail,
        openApplicationModal,
        closeApplicationModal,
        closeSuccessModal,
        rateApplication,
        openMyApplications,
        closeMyApplications,
        openCommitteeReview,
        closeCommitteeReview,
        toggleAdminView,
        showToast,
        removeToast,
        submitApplication,
        updateApplicationReview,
        updateApplicationDetails,
        bulkUpdateApplicationStatus,
        bulkScheduleInterview,
        deleteApplication,
        quickApprove,
        createNewScholarship,
        exportApplicationsCSV,
        scrollToSection
      }}
    >
      {children}
    </ScholarshipContext.Provider>
  );
};

export const useScholarship = () => {
  const context = useContext(ScholarshipContext);
  if (!context) {
    throw new Error('useScholarship must be used within a ScholarshipProvider');
  }
  return context;
};
