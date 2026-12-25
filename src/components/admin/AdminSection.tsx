import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Pencil, 
  Trash2, 
  FileText, 
  FileDown,
  GraduationCap, 
  Bell, 
  HelpCircle, 
  Clock, 
  CheckCircle2, 
  Search,
  Filter,
  Calendar,
  Plus,
  Eye,
  EyeOff,
  Check,
  Printer,
  LayoutGrid,
  List,
  Users,
  X,
  XCircle,
  Star,
  Mail,
  MessageSquare,
  RefreshCw,
  ShieldCheck
} from 'lucide-react';
import { useScholarship } from '../../context/ScholarshipContext';
import { scholarshipService } from '../../services/scholarshipService';
import { DecisionPicker, type Decision } from './DecisionPicker';
import { InterviewScheduleModal } from './InterviewScheduleModal';
import { NewRoundModal, type NewRoundDetails } from './NewRoundModal';
import { StaffAccountsPanel } from './StaffAccountsPanel';
import { formatRoundKey, getApplicationRoundKey, getScholarshipRoundLabel } from '../../utils/scholarshipRound';
import { statusLabel, todayInBangkok } from '../../utils/scholarshipStatus';
import { formatInterviewDateTime, type InterviewDetails } from '../../utils/interview';
import { StudentHistoryModal } from './StudentHistoryModal';
import { StudentsOverview } from './StudentsOverview';
import { EmailDigestSettingsPanel } from './EmailDigestSettingsPanel';
import { StudentResultEmailPanel } from './StudentResultEmailPanel';
import { ActivityListEditor, cleanActivityList, getActivityPhotos, MAX_ACTIVITIES } from '../wizard/ActivityListEditor';
import { normalizeStudentId } from '../../hooks/useMyApplications';
import { Application, ApplicationStatus, ApplicationFormData } from '../../types/application';
import { Scholarship } from '../../types/scholarship';
import { Announcement, FaqItem, DownloadDoc } from '../../types/common';
import { formatThaiDate, formatThaiDateNumeric } from '../../utils/dateFormatter';
import { getCurrentAcademicYear } from '../../utils/academicCalendar';
import { PROVINCES } from '../../data/provinces';
import { compressImage } from '../../utils/imageUtils';
import {
  buildApplicationRecommendations,
  compareApplicationRecommendations
} from '../../utils/applicationRecommendation';

/** แปลงค่าจากช่องตัวเลข (อาจเป็นข้อความว่าง) เป็นตัวเลข ว่างหรือไม่ใช่ตัวเลข = 0 */
const toNumberOrZero = (value: unknown): number => {
  if (value === '' || value === null || value === undefined) return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const toggleFilterSelection = <T,>(selected: T[], value: T): T[] =>
  selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value];

type AdminTab = 'applications' | 'scholarships' | 'news' | 'faq' | 'downloads' | 'ratings' | 'email' | 'accounts';
type PrintListField = 'fullName' | 'studentId' | 'year' | 'scholarshipName';

const PRINT_LIST_FIELDS: { key: PrintListField; heading: string }[] = [
  { key: 'studentId', heading: 'รหัสนักศึกษา' },
  { key: 'fullName', heading: 'ชื่อ-นามสกุล' },
  { key: 'year', heading: 'ชั้นปี' },
  { key: 'scholarshipName', heading: 'ทุนการศึกษาที่สมัคร' }
];

const SCHOLARSHIP_YEAR_PRESETS = [
  { value: 'all', label: 'ทุกชั้นปี', years: ['ปี 1', 'ปี 2', 'ปี 3', 'ปี 4'] },
  { value: 'year-1', label: 'ปี 1', years: ['ปี 1'] },
  { value: 'year-2', label: 'ปี 2', years: ['ปี 2'] },
  { value: 'year-3', label: 'ปี 3', years: ['ปี 3'] },
  { value: 'year-4', label: 'ปี 4', years: ['ปี 4'] }
];

const ADMIN_TABS: readonly AdminTab[] = ['applications', 'scholarships', 'news', 'faq', 'downloads', 'ratings', 'email', 'accounts'];

export const AdminSection: React.FC = () => {
  const { 
    applications, 
    scholarships,
    announcements,
    faqs,
    downloads,
    siteSettings,
    createNewScholarship, 
    updateScholarship,
    updateScholarshipDates,
    updateScholarshipTerms,
    deleteScholarship,
    addAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    addFaq,
    updateFaq,
    deleteFaq,
    addDownload,
    updateDownload,
    deleteDownload,
    updateApplicationDetails,
    updateApplicationReview,
    bulkUpdateApplicationStatus,
    bulkScheduleInterview,
    deleteApplication,
    showToast,
    currentUser,
    isReadOnlyStaff
  } = useScholarship();

  // อาจารย์ (viewer) ดูได้อย่างเดียว: เห็นแค่แท็บใบสมัคร ไม่มีปุ่มแก้ไข/ตั้งผล/ลบ
  const isReadOnly = isReadOnlyStaff;
  const isSystemAdmin = currentUser?.role === 'admin';

  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const savedTab = localStorage.getItem('KMUTNB_ADMIN_ACTIVE_TAB');
    return ADMIN_TABS.find(tab => tab === savedTab) || 'applications';
  });
  const [adminNavSlot, setAdminNavSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    localStorage.setItem('KMUTNB_ADMIN_ACTIVE_TAB', activeTab);
  }, [activeTab]);

  useEffect(() => {
    setAdminNavSlot(document.getElementById('admin-navbar-tabs-slot'));
  }, []);

  // กันเปิดแท็บที่ไม่มีสิทธิ์ (เช่น แท็บที่จำไว้จากบัญชีก่อนหน้า)
  useEffect(() => {
    if (isReadOnly && activeTab !== 'applications') setActiveTab('applications');
    else if (activeTab === 'accounts' && !isSystemAdmin) setActiveTab('applications');
  }, [isReadOnly, isSystemAdmin, activeTab]);

  // Application Filter & Review states
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterType, setFilterType] = useState('all');
  const [filterStudentYear, setFilterStudentYear] = useState<string[]>([]);
  const [filterRound, setFilterRound] = useState<string[]>([]);
  const [filterScope, setFilterScope] = useState<Array<'internal' | 'external'>>([]);
  const [isApplicationFilterOpen, setIsApplicationFilterOpen] = useState(false);
  const applicationFilterRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isApplicationFilterOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (event.target instanceof Node && !applicationFilterRef.current?.contains(event.target)) {
        setIsApplicationFilterOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsApplicationFilterOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isApplicationFilterOpen]);
  const [selectedApp, setSelectedApp] = useState<Application | null>(null);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [appModalTab, setAppModalTab] = useState<number>(1);
  const selectedStudentAwards = useMemo(() => {
    const studentId = normalizeStudentId(selectedApp?.studentId);
    if (!studentId) return [];
    return applications
      .filter(app => app.status === 'approved' && normalizeStudentId(app.studentId) === studentId)
      .sort((a, b) => (b.awardDate || b.submissionDate).localeCompare(a.awardDate || a.submissionDate));
  }, [applications, selectedApp]);
  // เปลี่ยนแท็บในหน้าดูใบสมัครแล้วเลื่อนกลับขึ้นบนสุด
  const reviewScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    reviewScrollRef.current?.scrollTo({ top: 0 });
  }, [appModalTab]);
  const [appEditData, setAppEditData] = useState<ApplicationFormData | null>(null);
  const [reviewStatus, setReviewStatus] = useState<ApplicationStatus>('submitted');
  const [printModalState, setPrintModalState] = useState<{
    isOpen: boolean;
    type: 'list' | 'application';
    targetAppId?: string;
  }>({
    isOpen: false,
    type: 'list'
  });
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const pendingPdfPopupRef = useRef<Window | null>(null);
  const activePdfPopupRef = useRef<Window | null>(null);
  const pendingListPopupRef = useRef<Window | null>(null);
  const activeListPopupRef = useRef<Window | null>(null);

  const getFullAddressText = (addr?: { houseNo?: string; moo?: string; soi?: string; road?: string; subDistrict?: string; district?: string; province?: string; zipCode?: string }) => {
    if (!addr) return '-';
    const parts = [
      addr.houseNo ? `บ้านเลขที่ ${addr.houseNo}` : '',
      addr.moo ? `หมู่ ${addr.moo}` : '',
      addr.soi ? `ซอย${addr.soi}` : '',
      addr.road ? `ถนน${addr.road}` : '',
      addr.subDistrict ? `ต./แขวง ${addr.subDistrict}` : '',
      addr.district ? `อ./เขต ${addr.district}` : '',
      addr.province ? `จ.${addr.province}` : '',
      addr.zipCode ? addr.zipCode : ''
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(' ') : '-';
  };
  const [appProfilePhoto, setAppProfilePhoto] = useState<string | null>(null);

  // Scholarship Modal states
  const [isSchModalOpen, setIsSchModalOpen] = useState(false);
  const [editingSchId, setEditingSchId] = useState<string | null>(null);
  const [schTitle, setSchTitle] = useState('');
  const [schAmount, setSchAmount] = useState('25,000 บาท/ภาคการศึกษา');
  const [scholarshipSearchTerm, setScholarshipSearchTerm] = useState('');
  const [scholarshipFilters, setScholarshipFilters] = useState({
    internal: false,
    external: false,
    open: false,
    closed: false
  });
  const [isScholarshipFilterOpen, setIsScholarshipFilterOpen] = useState(false);
  const scholarshipFilterRef = useRef<HTMLDivElement>(null);
  // ช่องตัวเลขยอมให้ว่างระหว่างพิมพ์ ('' = ยังไม่ได้กรอก) ตรวจตอนกดบันทึก
  const [schSlots, setSchSlots] = useState<number | ''>(5);
  const [schMinGPAX, setSchMinGPAX] = useState<number | ''>(2.75);
  const [schTargetYears, setSchTargetYears] = useState<string[]>(['ปี 1', 'ปี 2', 'ปี 3', 'ปี 4']);
  const [schStartDate, setSchStartDate] = useState('');
  const [schDeadline, setSchDeadline] = useState('2026-10-31');
  const [schTerm, setSchTerm] = useState('ภาคการศึกษาที่ 1');
  const [selectedScholarshipIds, setSelectedScholarshipIds] = useState<string[]>([]);
  const [isBulkDateModalOpen, setIsBulkDateModalOpen] = useState(false);
  const [bulkStartDate, setBulkStartDate] = useState('');
  const [bulkDeadline, setBulkDeadline] = useState('');
  const [isBulkTermModalOpen, setIsBulkTermModalOpen] = useState(false);
  const [bulkTerm, setBulkTerm] = useState('ภาคการศึกษาที่ 1');
  const [schScope, setSchScope] = useState<'internal' | 'external'>('internal');
  const [schStatus, setSchStatus] = useState<'open' | 'closed' | 'closing_soon'>('open');
  const [schDesc, setSchDesc] = useState('');
  const [schRequirements, setSchRequirements] = useState<string[] | undefined>(undefined);
  const [schDocuments, setSchDocuments] = useState<string[] | undefined>(undefined);
  const [schFundingSource, setSchFundingSource] = useState<string | undefined>(undefined);
  const [schPdfUrl, setSchPdfUrl] = useState<string | undefined>(undefined);
  const [schPdfName, setSchPdfName] = useState<string | undefined>(undefined);
  const [schPdfFile, setSchPdfFile] = useState<File | null>(null);
  const [isSavingScholarshipPdf, setIsSavingScholarshipPdf] = useState(false);

  useEffect(() => {
    if (!isScholarshipFilterOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (event.target instanceof Node && !scholarshipFilterRef.current?.contains(event.target)) {
        setIsScholarshipFilterOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsScholarshipFilterOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isScholarshipFilterOpen]);

  // Announcement Modal states
  const [isAnnModalOpen, setIsAnnModalOpen] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annDate, setAnnDate] = useState(new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' }));
  const [annTag, setAnnTag] = useState('ประกาศสำคัญ');
  const [annTagType, setAnnTagType] = useState<'primary' | 'warning' | 'success'>('primary');
  const [annSummary, setAnnSummary] = useState('');

  // FAQ Modal states
  const [isFaqModalOpen, setIsFaqModalOpen] = useState(false);
  const [editingFaqIndex, setEditingFaqIndex] = useState<number | null>(null);
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');

  // Download Docs CMS states
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docDesc, setDocDesc] = useState('');
  const [docSize, setDocSize] = useState('200 KB');
  const [docType, setDocType] = useState('PDF');
  const [docUrl, setDocUrl] = useState('');
  const [selectedDocFileName, setSelectedDocFileName] = useState('');

  // Statistics
  const totalApps = applications.length;
  const submittedCount = applications.filter(a => a.status === 'submitted').length;
  const approvedCount = applications.filter(a => a.status === 'approved').length;
  const rejectedCount = applications.filter(a => a.status === 'rejected').length;

  // Helper to find matching scholarship info
  const getAppScholarshipInfo = (app: Application) => {
    return scholarships.find(s => 
      s.id === app.scholarshipId ||
      s.title === app.scholarshipName ||
      app.scholarshipName.includes(s.title) ||
      s.title.includes(app.scholarshipName)
    );
  };

  const checkAppMatchesType = (app: Application, typeVal: string) => {
    if (typeVal === 'all') return true;
    const sch = getAppScholarshipInfo(app);
    if (typeVal === 'internal') {
      return sch ? sch.scope === 'internal' : !app.scholarshipName.includes('ศิษย์เก่า');
    }
    if (typeVal === 'external') {
      return sch ? sch.scope === 'external' : app.scholarshipName.includes('ศิษย์เก่า');
    }

    // Direct match by scholarship ID or title
    if (sch) {
      if (sch.id === typeVal || sch.title === typeVal) return true;
    }
    if (app.scholarshipId === typeVal || app.scholarshipName === typeVal || app.scholarshipName.includes(typeVal)) {
      return true;
    }

    // Fallbacks for categories
    if (typeVal === 'academic') {
      return (sch?.category === 'academic') || app.scholarshipName.includes('เรียนดี') || app.scholarshipName.includes('วิจัย') || app.scholarshipName.includes('การแข่งขัน');
    }
    if (typeVal === 'need') {
      return (sch?.category === 'need') || app.scholarshipName.includes('ขาดแคลน') || app.scholarshipName.includes('ช่วยเหลือ') || app.scholarshipName.includes('มูลนิธิ');
    }
    if (typeVal === 'work') {
      return (sch?.category === 'work') || app.scholarshipName.includes('ผู้ช่วยสอน') || app.scholarshipName.includes('Teaching Assistant');
    }
    if (typeVal === 'alumni') {
      return (sch?.category === 'alumni') || app.scholarshipName.includes('ศิษย์เก่า');
    }
    if (typeVal === 'activity') {
      return (sch?.category === 'activity') || app.scholarshipName.includes('จิตสาธารณะ') || app.scholarshipName.includes('กิจกรรม');
    }

    return false;
  };

  const getFilterTypeLabel = (typeVal: string) => {
    if (typeVal === 'all') return 'ทุนการศึกษาทั้งหมด';
    if (typeVal === 'internal') return 'ทุนภายใน';
    if (typeVal === 'external') return 'ทุนภายนอก';
    const sch = scholarships.find(s => s.id === typeVal || s.title === typeVal);
    if (sch) return sch.title;
    return typeVal;
  };

  const checkAppMatchesScope = (app: Application, scopeVal: string) => {
    if (scopeVal === 'all') return true;
    const sch = getAppScholarshipInfo(app);
    const appScope = sch ? sch.scope : (app.scholarshipName.includes('ศิษย์เก่า') ? 'external' : 'internal');
    return appScope === scopeVal;
  };

  const internalAppsCount = useMemo(() => {
    return applications.filter(a => checkAppMatchesScope(a, 'internal')).length;
  }, [applications]);

  const externalAppsCount = useMemo(() => {
    return applications.filter(a => checkAppMatchesScope(a, 'external')).length;
  }, [applications]);

  // รอบ (ปี/เทอม) ที่มีใบสมัคร เรียงล่าสุดก่อน
  const roundCounts = useMemo(() => {
    const counts = new Map<string, number>();
    applications.forEach(app => {
      const key = getApplicationRoundKey(app);
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return [...counts.entries()].sort(([a], [b]) => (a === 'legacy' ? 1 : b === 'legacy' ? -1 : b.localeCompare(a)));
  }, [applications]);

  // ใบสมัครในรอบที่เลือก (ใช้นับตัวเลขบนปุ่มสถานะ)
  const roundScopedApps = useMemo(
    () => (filterRound.length === 0
      ? applications
      : applications.filter(app => filterRound.includes(getApplicationRoundKey(app)))),
    [applications, filterRound]
  );

  const studentYearCounts = useMemo(() => {
    const counts = new Map<string, number>();
    applications.forEach(app => {
      const studentYear = app.year.trim();
      if (studentYear) {
        counts.set(studentYear, (counts.get(studentYear) || 0) + 1);
      }
    });
    return [...counts.entries()].sort(([yearA], [yearB]) => yearB.localeCompare(yearA, undefined, { numeric: true }));
  }, [applications]);

  const activeApplicationFilterCount = filterScope.length + filterStudentYear.length + filterRound.length;

  const applicationRecommendations = useMemo(
    () => buildApplicationRecommendations(applications, scholarships),
    [applications, scholarships]
  );

  // Keep active applications first, with transparent recommendation ordering.
  const matchingApps = applications.filter(app => {
    const matchesSearch =
      app.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      app.studentId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      app.trackingId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      app.scholarshipName.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = filterStatus === 'all' || app.status === filterStatus;
    const matchesScope = filterScope.length === 0 || filterScope.some(scope => checkAppMatchesScope(app, scope));
    const matchesType = filterType === 'all' || checkAppMatchesType(app, filterType);
    const matchesStudentYear = filterStudentYear.length === 0 || filterStudentYear.includes(app.year);
    const matchesRound = filterRound.length === 0 || filterRound.includes(getApplicationRoundKey(app));

    return matchesSearch && matchesStatus && matchesScope && matchesType && matchesStudentYear && matchesRound;
  });
  const pendingApps = matchingApps.filter(app => app.status === 'submitted');
  pendingApps.sort((first, second) => compareApplicationRecommendations(
    applicationRecommendations.get(first.trackingId),
    applicationRecommendations.get(second.trackingId),
    first,
    second
  ));
  const interviewApps = matchingApps
    .filter(app => app.status === 'interview')
    .sort((first, second) => (first.interviewDate || '').localeCompare(second.interviewDate || ''));
  const filteredApps = [
    ...pendingApps,
    ...interviewApps,
    ...matchingApps.filter(app => app.status !== 'submitted' && app.status !== 'interview')
  ];

  // Multi-select state
  const [selectedAppIds, setSelectedAppIds] = useState<Set<string>>(new Set());
  const [isSelectionMode, setIsSelectionMode] = useState(false);

  // มุมมองรายการใบสมัคร: 'list' = ตาราง, 'grid' = การ์ด (จำค่าไว้ในเบราว์เซอร์)
  const [appViewMode, setAppViewMode] = useState<'list' | 'grid' | 'students'>(() => {
    try {
      const saved = localStorage.getItem('KMUTNB_ADMIN_APP_VIEW');
      return saved === 'grid' || saved === 'students' ? saved : 'list';
    } catch {
      return 'list';
    }
  });
  const changeAppViewMode = (mode: 'list' | 'grid' | 'students') => {
    setAppViewMode(mode);
    try {
      localStorage.setItem('KMUTNB_ADMIN_APP_VIEW', mode);
    } catch {
      /* ignore: storage อาจถูกปิดไว้ */
    }
  };

  const selectedAppsList = useMemo(() => {
    return filteredApps.filter(app => selectedAppIds.has(app.trackingId));
  }, [filteredApps, selectedAppIds]);

  const printListApps = useMemo(() => {
    if (selectedAppIds.size > 0) {
      return selectedAppsList;
    }
    return filteredApps;
  }, [filteredApps, selectedAppsList, selectedAppIds]);

  const printListConditions = [
    selectedAppIds.size > 0
      ? `เลือกเฉพาะรายชื่อ (${printListApps.length} คน)`
      : filterScope.length > 0
        ? `ประเภท: ${filterScope.map(scope => scope === 'internal' ? 'ทุนภายใน' : 'ทุนภายนอก').join(', ')}`
        : null,
    filterType !== 'all'
      ? `ทุน: ${getFilterTypeLabel(filterType)}`
      : selectedAppIds.size === 0 ? 'ทุนการศึกษาทั้งหมด' : null,
    filterStudentYear.length > 0 ? `ชั้นปี: ${filterStudentYear.join(', ')}` : null,
    filterRound.length > 0 ? `รอบ: ${filterRound.map(formatRoundKey).join(', ')}` : null,
    filterStatus !== 'all' ? `สถานะ: ${filterStatus}` : 'ทุกสถานะ'
  ].filter((condition): condition is string => Boolean(condition)).join(' | ');
  const printListColumns = PRINT_LIST_FIELDS.filter(field => (
    !(field.key === 'scholarshipName' && filterType !== 'all')
    && !(field.key === 'year' && filterStudentYear.length === 1)
  ));

  const handleToggleApp = (trackingId: string) => {
    setSelectedAppIds(prev => {
      const next = new Set(prev);
      if (next.has(trackingId)) {
        next.delete(trackingId);
      } else {
        next.add(trackingId);
      }
      if (next.size === 0) {
        setIsSelectionMode(false);
      } else {
        setIsSelectionMode(true);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (selectedAppIds.size === filteredApps.length && filteredApps.length > 0) {
      setSelectedAppIds(new Set());
      setIsSelectionMode(false);
    } else {
      setSelectedAppIds(new Set(filteredApps.map(a => a.trackingId)));
      setIsSelectionMode(true);
    }
  };

  const handleClearSelection = () => {
    setSelectedAppIds(new Set());
    setIsSelectionMode(false);
  };

  const handleRowClick = (app: Application) => {
    if (isSelectionMode || selectedAppIds.size > 0) {
      handleToggleApp(app.trackingId);
    }
  };

  // อนุมัติ / ไม่ผ่าน ทั้งหมดที่เลือกไว้
  const handleBulkDecision = (decision: Decision) => {
    if (isReadOnly) return;
    const targets = selectedAppsList;
    if (targets.length === 0) return;
    const label = decision === 'approved' ? 'ผ่าน (อนุมัติทุน)' : decision === 'rejected' ? 'ไม่ผ่าน' : decision === 'interview' ? 'รอสัมภาษณ์' : 'รอพิจารณา';
    if (!window.confirm(`ยืนยันตั้งผลพิจารณา "${label}" ให้ใบสมัครที่เลือกทั้งหมด ${targets.length} ใบ ใช่หรือไม่?`)) return;
    bulkUpdateApplicationStatus(targets.map(app => app.trackingId), decision);
    handleClearSelection();
  };

  const handlePrintList = () => {
    const listWindow = window.open('', '_blank');
    if (!listWindow) {
      showToast('เบราว์เซอร์บล็อกแท็บใหม่ กรุณาอนุญาตป๊อปอัปแล้วลองอีกครั้ง', 'warning');
      return;
    }

    listWindow.document.title = 'กำลังจัดเตรียมรายชื่อผู้สมัคร';
    listWindow.document.body.textContent = 'กำลังจัดเตรียมรายงานรายชื่อผู้สมัคร...';
    listWindow.document.body.style.cssText = 'font: 16px sans-serif; padding: 32px; color: #334155;';
    pendingListPopupRef.current = listWindow;
    activeListPopupRef.current = null;
    setIsGeneratingPdf(true);
    setPrintModalState({
      isOpen: true,
      type: 'list'
    });
  };

  useEffect(() => {
    const listWindow = pendingListPopupRef.current;
    if (!listWindow || !printModalState.isOpen || printModalState.type !== 'list') return;
    if (activeListPopupRef.current === listWindow) return;
    activeListPopupRef.current = listWindow;

    const generatePdf = async () => {
      if (listWindow.closed) {
        pendingListPopupRef.current = null;
        activeListPopupRef.current = null;
        setPrintModalState(current => ({ ...current, isOpen: false }));
        return;
      }
      const source = document.querySelector<HTMLElement>('.list-report-stack');
      if (!source) throw new Error('Application list report content was not rendered');
      await renderReportPdf(listWindow, source, 'scholarship-applicant-list.pdf');
      pendingListPopupRef.current = null;
      activeListPopupRef.current = null;
      setPrintModalState(current => ({ ...current, isOpen: false }));
    };

    void generatePdf().catch(error => {
      console.error('Failed to generate application list PDF:', error);
      if (!listWindow.closed) listWindow.close();
      if (pendingListPopupRef.current === listWindow) pendingListPopupRef.current = null;
      if (activeListPopupRef.current === listWindow) activeListPopupRef.current = null;
      showToast('สร้าง PDF รายชื่อผู้สมัครไม่สำเร็จ กรุณาลองอีกครั้ง', 'error');
      setPrintModalState(current => ({ ...current, isOpen: false }));
    }).finally(() => setIsGeneratingPdf(false));
  }, [printModalState.isOpen, printModalState.type]);

  const handlePrintApplications = (appId?: string) => {
    let target = appId;
    if (!target) {
      if (selectedAppIds.size > 0) {
        target = 'selected';
      } else {
        target = 'all';
      }
    }

    const pdfWindow = window.open('', '_blank');
    if (pdfWindow) {
      pdfWindow.document.title = 'กำลังสร้าง PDF ใบสมัครทุน';
      pdfWindow.document.body.textContent = 'กำลังจัดเตรียมเอกสาร PDF...';
      pdfWindow.document.body.style.cssText = 'font: 16px sans-serif; padding: 32px; color: #334155;';
      pendingPdfPopupRef.current = pdfWindow;
      setIsGeneratingPdf(true);
    } else {
      showToast('เบราว์เซอร์บล็อกแท็บใหม่ กรุณาอนุญาตป๊อปอัปแล้วเลือกเปิด PDF ในแท็บใหม่อีกครั้ง', 'warning');
    }

    setPrintModalState({
      isOpen: true,
      type: 'application',
      targetAppId: target
    });
  };

  const renderReportPdf = async (pdfWindow: Window, source: HTMLElement, filename: string) => {
    source.classList.add('pdf-exporting');
    try {
      await document.fonts.ready;
      const { default: html2pdf } = await import('html2pdf.js');
      const pdf = await html2pdf()
        .set({
          margin: 0,
          filename,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        })
        .from(source)
        .toPdf()
        .get('pdf');
      const pdfUrl = URL.createObjectURL(pdf.output('blob'));
      if (!pdfWindow.closed) pdfWindow.location.replace(pdfUrl);
      window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 5 * 60 * 1000);
    } finally {
      source.classList.remove('pdf-exporting');
    }
  };

  useEffect(() => {
    const pdfWindow = pendingPdfPopupRef.current;
    if (!pdfWindow || !printModalState.isOpen || printModalState.type !== 'application') return;
    if (activePdfPopupRef.current === pdfWindow) return;
    activePdfPopupRef.current = pdfWindow;

    const generatePdf = async () => {
      const source = document.querySelector<HTMLElement>('.application-report-stack');
      if (!source) throw new Error('Application PDF content was not rendered');
      await renderReportPdf(pdfWindow, source, 'scholarship-application.pdf');
      pendingPdfPopupRef.current = null;
      activePdfPopupRef.current = null;
      setPrintModalState(current => ({ ...current, isOpen: false }));
    };

    void generatePdf().catch(error => {
      console.error('Failed to generate application PDF:', error);
      if (!pdfWindow.closed) pdfWindow.close();
      if (pendingPdfPopupRef.current === pdfWindow) pendingPdfPopupRef.current = null;
      if (activePdfPopupRef.current === pdfWindow) activePdfPopupRef.current = null;
      showToast('สร้าง PDF ใบสมัครไม่สำเร็จ กรุณาลองอีกครั้ง', 'error');
    }).finally(() => setIsGeneratingPdf(false));
  }, [printModalState.isOpen, printModalState.type, printModalState.targetAppId]);

  const handleOpenApplicationPdfFromPreview = async () => {
    const source = document.querySelector<HTMLElement>('.application-report-stack');
    if (!source) {
      showToast('ไม่พบข้อมูลใบสมัครสำหรับสร้าง PDF', 'error');
      return;
    }
    const pdfWindow = window.open('', '_blank');
    if (!pdfWindow) {
      showToast('เบราว์เซอร์บล็อกแท็บใหม่ กรุณาอนุญาตป๊อปอัปแล้วลองอีกครั้ง', 'warning');
      return;
    }
    pdfWindow.document.title = 'กำลังสร้าง PDF ใบสมัครทุน';
    pdfWindow.document.body.textContent = 'กำลังจัดเตรียมเอกสาร PDF...';
    pdfWindow.document.body.style.cssText = 'font: 16px sans-serif; padding: 32px; color: #334155;';
    setIsGeneratingPdf(true);
    try {
      await renderReportPdf(pdfWindow, source, 'scholarship-application.pdf');
      setPrintModalState(current => ({ ...current, isOpen: false }));
    } catch (error) {
      console.error('Failed to generate application PDF:', error);
      if (!pdfWindow.closed) pdfWindow.close();
      showToast('สร้าง PDF ใบสมัครไม่สำเร็จ กรุณาลองอีกครั้ง', 'error');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Rating states & filters
  const [ratingFilterStar, setRatingFilterStar] = useState<number | 'all'>('all');
  const [ratingSearchTerm, setRatingSearchTerm] = useState('');
  const [ratingFilterSch, setRatingFilterSch] = useState<string>('all');

  // Pull rating data directly from applications
  const ratingData = useMemo(() => {
    return applications.map(app => {
      const rating = app.systemRating || app.formData?.systemRating || 0;
      const comment = app.systemComment || app.formData?.systemComment || '';
      return {
        ...app,
        rating,
        comment
      };
    });
  }, [applications]);

  const ratedApps = useMemo(() => {
    return ratingData.filter(app => app.rating > 0);
  }, [ratingData]);

  const ratingStats = useMemo(() => {
    const total = ratedApps.length;
    if (total === 0) {
      return {
        total: 0,
        average: 0,
        starCounts: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } as Record<number, number>,
        starPercentages: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } as Record<number, number>,
        totalComments: 0
      };
    }

    const sum = ratedApps.reduce((acc, a) => acc + a.rating, 0);
    const average = sum / total;

    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let commentsCount = 0;

    ratedApps.forEach(a => {
      const r = Math.min(5, Math.max(1, Math.round(a.rating)));
      counts[r] = (counts[r] || 0) + 1;
      if (a.comment && a.comment.trim() !== '') commentsCount++;
    });

    return {
      total,
      average: Number(average.toFixed(1)),
      starCounts: counts,
      starPercentages: {
        5: Math.round(((counts[5] || 0) / total) * 100),
        4: Math.round(((counts[4] || 0) / total) * 100),
        3: Math.round(((counts[3] || 0) / total) * 100),
        2: Math.round(((counts[2] || 0) / total) * 100),
        1: Math.round(((counts[1] || 0) / total) * 100)
      },
      totalComments: commentsCount
    };
  }, [ratedApps]);

  const filteredRatedApps = useMemo(() => {
    return ratedApps.filter(app => {
      if (ratingFilterStar !== 'all' && app.rating !== ratingFilterStar) return false;
      if (ratingFilterSch !== 'all' && app.scholarshipId !== ratingFilterSch && app.scholarshipName !== ratingFilterSch) return false;
      if (ratingSearchTerm.trim()) {
        const q = ratingSearchTerm.toLowerCase();
        const matches = 
          app.fullName.toLowerCase().includes(q) ||
          app.studentId.toLowerCase().includes(q) ||
          app.scholarshipName.toLowerCase().includes(q) ||
          (app.comment && app.comment.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [ratedApps, ratingFilterStar, ratingFilterSch, ratingSearchTerm]);

  // Handlers for Applications View & Edit
  const handleOpenReview = (app: Application) => {
    setSelectedApp(app);
    setAppModalTab(1);
    setIsEditMode(false);

    const fallbackForm: ApplicationFormData = app.formData ? JSON.parse(JSON.stringify(app.formData)) : {
      scholarshipId: app.scholarshipId || (scholarships[0]?.id || ''),
      studentId: app.studentId || '',
      fullName: app.fullName || '',
      nickname: '',
      major: app.major || 'MA โครงการปกติ',
      year: app.year || 'ปี 2',
      gpax: app.gpax || 3.00,
      phone: app.phone || '',
      email: app.email || '',
      address: {
        houseNo: '1518',
        moo: '',
        soi: '',
        road: 'ประชาราษฎร์ 1',
        subDistrict: 'วงศ์สว่าง',
        district: 'บางซื่อ',
        province: 'กรุงเทพมหานคร',
        zipCode: '10800'
      },
      isIdCardAddress: true,
      idCardAddress: {
        houseNo: '1518',
        moo: '',
        soi: '',
        road: 'ประชาราษฎร์ 1',
        subDistrict: 'วงศ์สว่าง',
        district: 'บางซื่อ',
        province: 'กรุงเทพมหานคร',
        zipCode: '10800'
      },
      fatherName: 'นายประสิทธิ์ มุ่งมั่นวิทยา',
      fatherPhone: '081-999-8888',
      fatherJob: 'รับจ้างทั่วไป',
      fatherIncome: 12000,
      fatherAlive: 'alive',
      motherName: 'นางมาลี มุ่งมั่นวิทยา',
      motherPhone: '081-777-6666',
      motherJob: 'ค้าขาย',
      motherIncome: 8000,
      motherAlive: 'alive',
      parentsRelation: 'together',
      familyIncome: app.familyIncome || 240000,
      siblings: 2,
      sponsor: ['father', 'mother'],
      sponsorOther: '',
      loanStatus: 'none',
      loanAmount: 0,
      hasPartTimeJob: false,
      partTimeJobLocation: '',
      partTimeJobIncome: 0,
      hasActivities: true,
      activities: 'ค่ายคณิตศาสตร์สัญจร มจพ.',
      activityRole: 'สวัสดิการ',
      activityList: [
        { name: 'ค่ายคณิตศาสตร์สัญจร มจพ.', role: 'สวัสดิการ', photoBase64: null }
      ],
      volunteerHours: 35,
      reason: 'ครอบครัวมีภาระค่าใช้จ่ายสูง\nต้องการนำเงินมาแบ่งเบาภาระค่าใช้จ่ายในการครองชีพ และค่าอุปกรณ์การเรียน',
      reasonsList: [
        'ครอบครัวมีภาระค่าใช้จ่ายสูง',
        'ต้องการนำเงินมาแบ่งเบาภาระค่าใช้จ่ายในการครองชีพ และค่าอุปกรณ์การเรียน'
      ],
      consent: true
    };

    setAppEditData(fallbackForm);
    setReviewStatus(app.status);
    setAppProfilePhoto(app.profilePhoto || null);
    setIsReviewModalOpen(true);
  };

  const handleSaveReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (!isEditMode) {
      setIsEditMode(true);
      return;
    }
    if (!selectedApp || !appEditData) return;

    const targetSch = scholarships.find(s => s.id === appEditData.scholarshipId);

    const updatedApp: Application = {
      ...selectedApp,
      scholarshipId: appEditData.scholarshipId,
      scholarshipName: targetSch ? targetSch.title : selectedApp.scholarshipName,
      studentId: appEditData.studentId,
      fullName: appEditData.fullName,
      major: appEditData.major,
      year: appEditData.year,
      gpax: toNumberOrZero(appEditData.gpax),
      phone: appEditData.phone,
      email: appEditData.email,
      familyIncome: Number(appEditData.familyIncome) || ((Number(appEditData.fatherIncome || 0) + Number(appEditData.motherIncome || 0)) * 12),
      status: reviewStatus,
      score: selectedApp.score ?? null,
      interviewDate: selectedApp.interviewDate || '',
      committeeNotes: selectedApp.committeeNotes || '',
      documents: [],
      profilePhoto: appProfilePhoto,
      formData: {
        ...appEditData,
        // ช่องตัวเลขเก็บเป็นข้อความระหว่างพิมพ์ (ลบจนว่างได้) แปลงเป็นตัวเลขตอนบันทึก
        gpax: toNumberOrZero(appEditData.gpax),
        fatherIncome: toNumberOrZero(appEditData.fatherIncome),
        motherIncome: toNumberOrZero(appEditData.motherIncome),
        familyIncome: toNumberOrZero(appEditData.familyIncome),
        siblings: toNumberOrZero(appEditData.siblings),
        loanAmount: toNumberOrZero(appEditData.loanAmount),
        partTimeJobIncome: toNumberOrZero(appEditData.partTimeJobIncome),
        activityList: cleanActivityList(appEditData.activityList),
        activities: cleanActivityList(appEditData.activityList).map(a => a.name).filter(Boolean).join(', ') || appEditData.activities,
        reason: (appEditData.reasonsList || []).filter(Boolean).join('\n') || appEditData.reason
      }
    };

    updateApplicationDetails(updatedApp);
    setIsReviewModalOpen(false);
  };

  const handleDeleteCurrentApp = () => {
    if (!selectedApp) return;
    if (window.confirm(`คุณแน่ใจหรือไม่ว่าต้องการลบใบสมัครของ "${selectedApp.fullName}" (${selectedApp.trackingId}) ออกจากระบบ?`)) {
      deleteApplication(selectedApp.trackingId);
      setIsReviewModalOpen(false);
    }
  };

  // ประวัติการสมัครของนักศึกษา: นับจำนวนใบสมัคร/ได้ทุนต่อรหัสนักศึกษา
  const [historyStudentId, setHistoryStudentId] = useState<string | null>(null);
  const applicationCountsByStudent = useMemo(() => {
    const map = new Map<string, { total: number; approved: number }>();
    applications.forEach(app => {
      const id = normalizeStudentId(app.studentId);
      const entry = map.get(id) || { total: 0, approved: 0 };
      entry.total += 1;
      if (app.status === 'approved') entry.approved += 1;
      map.set(id, entry);
    });
    return map;
  }, [applications]);

  // ชื่อผู้สมัคร (กดเพื่อดูประวัติ) + รหัส + ป้ายจำนวนครั้งที่เคยสมัคร
  const renderApplicantName = (app: Application, variant: 'table' | 'card') => {
    const counts = applicationCountsByStudent.get(normalizeStudentId(app.studentId));
    return (
      <div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setHistoryStudentId(app.studentId);
          }}
          title="ดูประวัติการสมัครทุนของนักศึกษาคนนี้"
          style={{
            padding: 0,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            textAlign: 'left',
            fontFamily: 'inherit',
            fontSize: variant === 'card' ? '1rem' : 'inherit',
            fontWeight: variant === 'card' ? 700 : 600,
            lineHeight: 1.35,
            color: 'var(--navy-900)',
            textDecoration: 'underline',
            textDecorationColor: 'rgba(7, 123, 56, 0.35)',
            textUnderlineOffset: 3
          }}
        >
          {app.fullName}
        </button>
        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
          {variant === 'card' ? `${app.studentId} · ${formatMajorAbbr(app.major)} ${app.year}` : app.studentId}
        </div>
        {counts && counts.total > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setHistoryStudentId(app.studentId);
            }}
            title="ดูประวัติการสมัครทุน"
            style={{
              marginTop: 5,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '1px 8px',
              borderRadius: 999,
              border: '1px solid #c7d2fe',
              background: '#eef2ff',
              color: '#4338ca',
              fontSize: '0.7rem',
              fontWeight: 700,
              fontFamily: 'inherit',
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            สมัคร {counts.total} ครั้ง{counts.approved > 0 ? ` · ได้ทุน ${counts.approved}` : ''}
          </button>
        )}
      </div>
    );
  };

  // เปลี่ยนผลพิจารณาจากเมนูในตาราง (อนุมัติ <-> ไม่ผ่าน) โดยเก็บคะแนน/วันสัมภาษณ์/บันทึกเดิมไว้
  // นัดสัมภาษณ์: เปิดหน้าต่างกรอกวัน เวลา สถานที่
  const [interviewModalApps, setInterviewModalApps] = useState<Application[]>([]);
  const setInterviewApp = (app: Application | null) => {
    if (isReadOnly && app) return;
    setInterviewModalApps(app ? [app] : []);
  };
  const handleSaveInterview = (apps: Application[], details: InterviewDetails) => {
    const when = `${details.date}T${details.time}`;
    const extra = { location: details.location, note: details.note };
    if (apps.length === 1) {
      const app = apps[0];
      updateApplicationReview(app.trackingId, 'interview', app.score ?? null, when, app.committeeNotes || '', extra);
    } else if (apps.length > 1) {
      bulkScheduleInterview(apps.map(app => app.trackingId), when, extra);
      handleClearSelection();
    }
    setInterviewModalApps([]);
  };

  // แสดงวัน เวลา สถานที่นัดบนการ์ด/ตาราง กดเพื่อแก้ไขนัด
  const renderInterviewInfo = (app: Application, compact = false) => {
    if (app.status !== 'interview') return null;
    const when = formatInterviewDateTime(app.interviewDate, false);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setInterviewApp(app);
        }}
        disabled={isReadOnly}
        title={isReadOnly ? 'นัดสัมภาษณ์' : 'แก้ไขนัดสัมภาษณ์'}
        style={{
          display: 'block',
          width: compact ? 'auto' : '100%',
          marginTop: compact ? 6 : 0,
          padding: '6px 10px',
          borderRadius: 8,
          border: '1px solid #ddd6fe',
          background: '#f5f3ff',
          color: '#5b21b6',
          fontSize: '0.76rem',
          fontWeight: 600,
          fontFamily: 'inherit',
          textAlign: 'left',
          lineHeight: 1.45,
          cursor: 'pointer'
        }}
      >
        📅 {when || 'ยังไม่ได้ระบุวันเวลา'}
        {app.interviewLocation ? <span style={{ display: 'block', fontWeight: 500 }}>📍 {app.interviewLocation}</span> : null}
      </button>
    );
  };

  const handleSetDecision = (app: Application, decision: Decision) => {
    if (isReadOnly) return;
    if (decision === 'interview') {
      setInterviewApp(app);
      return;
    }
    if (app.status === decision) return;
    updateApplicationReview(
      app.trackingId,
      decision,
      app.score ?? null,
      '',
      app.committeeNotes || ''
    );
  };

  // Handlers for Scholarships CMS
  const handleOpenNewSch = (defaultScope: 'internal' | 'external' = 'internal') => {
    setEditingSchId(null);
    setSchTitle('');
    setSchAmount('20,000 บาท/คน');
    setSchSlots(5);
    setSchMinGPAX(2.75);
    setSchTargetYears(['ปี 1', 'ปี 2', 'ปี 3', 'ปี 4']);
    setSchStartDate('');
    setSchDeadline('2026-10-31');
    setSchTerm('ภาคการศึกษาที่ 1');
    setSchScope(defaultScope);
    setSchStatus('open');
    setSchDesc(
      defaultScope === 'external'
        ? 'ทุนการศึกษาภายนอกสำหรับนักศึกษาภาควิชาคณิตศาสตร์ คณะวิทยาศาสตร์ประยุกต์ มจพ.'
        : 'ทุนการศึกษาสำหรับนักศึกษาภาควิชาคณิตศาสตร์ คณะวิทยาศาสตร์ประยุกต์ มจพ.'
    );
    setSchRequirements(undefined);
    setSchDocuments(undefined);
    setSchFundingSource(undefined);
    setSchPdfUrl(undefined);
    setSchPdfName(undefined);
    setSchPdfFile(null);
    setIsSchModalOpen(true);
  };

  const handleOpenEditSch = (sch: Scholarship) => {
    setEditingSchId(sch.id);
    setSchTitle(sch.title);
    setSchAmount(sch.amount);
    setSchSlots(sch.totalSlots);
    setSchMinGPAX(typeof sch.minGPAX === 'number' ? sch.minGPAX : 2.0);
    setSchTargetYears(Array.isArray(sch.targetYears) && sch.targetYears.length > 0 ? sch.targetYears : ['ปี 1', 'ปี 2', 'ปี 3', 'ปี 4']);
    setSchStartDate(sch.startDate || '');
    setSchDeadline(sch.deadline ? sch.deadline.split('T')[0] : '2026-10-31');
    setSchTerm(sch.term || 'ภาคการศึกษาที่ 1');
    setSchScope(sch.scope || 'internal');
    // ใช้สวิตช์ของอาจารย์ ไม่ใช่สถานะที่คำนวณจากวันที่ (กันแก้วันแล้วสวิตช์ถูกปิดเอง)
    setSchStatus(sch.manualOpen === false ? 'closed' : 'open');
    setSchDesc(sch.description || '');
    setSchRequirements(sch.requirements);
    setSchDocuments(sch.documents);
    setSchFundingSource(sch.fundingSource);
    setSchPdfUrl(sch.pdfUrl);
    setSchPdfName(sch.pdfName);
    setSchPdfFile(null);
    setIsSchModalOpen(true);
  };

  const handleScholarshipPdfSelection = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showToast('กรุณาเลือกไฟล์ PDF เท่านั้น', 'warning');
      event.target.value = '';
      return;
    }

    setSchPdfFile(file);
    setSchPdfName(file.name);
  };

  const selectedSchYearPreset = SCHOLARSHIP_YEAR_PRESETS.find(
    preset => preset.years.join('|') === (schTargetYears || []).join('|')
  )?.value;

  const handleSaveSch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schPdfFile && !schPdfUrl) {
      showToast('กรุณาแนบไฟล์ PDF ประกาศทุนก่อนบันทึก', 'warning');
      return;
    }
    if (!schTitle.trim()) {
      showToast('กรุณาระบุชื่อทุนการศึกษา', 'warning');
      return;
    }
    if (schTargetYears.length === 0) {
      showToast('กรุณาเลือกชั้นปีที่มีสิทธิ์สมัครอย่างน้อย 1 ชั้นปี', 'warning');
      return;
    }
    if (schMinGPAX === '' || !Number.isFinite(schMinGPAX) || schMinGPAX < 0 || schMinGPAX > 4) {
      showToast('กรุณาระบุ GPAX ขั้นต่ำระหว่าง 0.00 ถึง 4.00', 'warning');
      return;
    }
    if (schSlots === '' || !Number.isInteger(schSlots) || schSlots < 1) {
      showToast('กรุณาระบุจำนวนทุนที่เปิดรับให้ถูกต้อง', 'warning');
      return;
    }
    if (schStartDate && schDeadline && schStartDate > schDeadline) {
      showToast('วันเริ่มรับสมัครต้องไม่อยู่หลังวันปิดรับสมัคร', 'warning');
      return;
    }

    setIsSavingScholarshipPdf(true);
    try {
      let pdfUrl = schPdfUrl;
      let pdfName = schPdfName;
      if (schPdfFile) {
        const uploaded = await scholarshipService.uploadScholarshipPdf(schPdfFile);
        pdfUrl = uploaded.url;
        pdfName = uploaded.name;
        setSchPdfUrl(uploaded.url);
        setSchPdfName(uploaded.name);
        setSchPdfFile(null);
      }

      if (editingSchId) {
        const saved = await updateScholarship(editingSchId, {
          title: schTitle.trim(),
          amount: schAmount.trim(),
          totalSlots: Number(schSlots),
          minGPAX: Number(schMinGPAX),
          targetYears: schTargetYears,
          startDate: schStartDate,
          deadline: schDeadline,
          academicYear: getCurrentAcademicYear(),
          term: schTerm,
          scope: schScope,
          status: schStatus,
          description: schDesc.trim(),
          requirements: schRequirements,
          documents: schDocuments,
          fundingSource: schFundingSource,
          pdfUrl,
          pdfName
        });
        if (!saved) return;
      } else {
        const saved = await createNewScholarship(schTitle.trim(), schAmount.trim(), Number(schSlots), {
          minGPAX: Number(schMinGPAX),
          targetYears: schTargetYears,
          startDate: schStartDate,
          deadline: schDeadline,
          academicYear: getCurrentAcademicYear(),
          term: schTerm,
          scope: schScope,
          status: schStatus,
          description: schDesc.trim(),
          requirements: schRequirements,
          documents: schDocuments,
          fundingSource: schFundingSource,
          pdfUrl,
          pdfName
        });
        if (!saved) return;
      }
      setIsSchModalOpen(false);
    } catch (error) {
      console.error('บันทึกไฟล์ PDF ประกาศทุนไม่สำเร็จ:', error);
      const message = error instanceof Error ? error.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ';
      showToast(`บันทึกไฟล์ PDF ไม่สำเร็จ: ${message}`, 'error');
    } finally {
      setIsSavingScholarshipPdf(false);
    }
  };

  const handleDeleteSch = (id: string, title: string) => {
    // ลบทุนแล้วใบสมัครของทุนนั้นในฐานข้อมูลจะถูกลบตามไปด้วย (ON DELETE CASCADE)
    const linkedApps = applications.filter(app => checkAppMatchesType(app, id)).length;
    const warning = linkedApps > 0
      ? `\n\n⚠ ใบสมัครของทุนนี้ทุกรอบ ${linkedApps} ใบจะถูกลบไปด้วยและกู้คืนไม่ได้\nถ้าต้องการเปิดรับเทอมใหม่ ให้กด "เปิดรอบใหม่" แทนการลบ`
      : '';
    if (window.confirm(`ยืนยันการลบประกาศทุน "${title}" ใช่หรือไม่?${warning}`)) {
      deleteScholarship(id);
      setSelectedScholarshipIds(prev => prev.filter(selectedId => selectedId !== id));
    }
  };

  const toggleScholarshipSelection = (id: string) => {
    setSelectedScholarshipIds(prev =>
      prev.includes(id) ? prev.filter(selectedId => selectedId !== id) : [...prev, id]
    );
  };

  // เปิดรับสมัครทุนเดิมในรอบ (เทอม) ใหม่ ใบสมัครรอบก่อนยังอยู่ครบ
  const [newRoundSch, setNewRoundSch] = useState<Scholarship | null>(null);
  const newRoundApps = useMemo(
    () => (newRoundSch ? applications.filter(app => checkAppMatchesType(app, newRoundSch.id)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [applications, newRoundSch]
  );
  const handleSaveNewRound = async (sch: Scholarship, details: NewRoundDetails) => {
    const saved = await updateScholarship(sch.id, {
      academicYear: details.academicYear,
      term: details.term,
      startDate: details.startDate,
      deadline: details.deadline,
      totalSlots: details.totalSlots,
      remainingSlots: details.totalSlots,
      status: 'open'
    });
    if (saved) setNewRoundSch(null);
    return saved;
  };

  // ซ่อน/แสดงทุนให้นักศึกษาเห็น (ไม่เกี่ยวกับเปิด/ปิดรับสมัคร)
  const handleToggleScholarshipHidden = async (sch: Scholarship) => {
    await updateScholarship(sch.id, { isHidden: !sch.isHidden });
  };

  const handleToggleScholarshipStatus = async (sch: Scholarship) => {
    // สวิตช์ = เปิด/ปิดเอง ส่วนวันที่ระบบคุมให้อัตโนมัติ
    const turnOn = sch.manualOpen === false;
    const saved = await updateScholarship(sch.id, { status: turnOn ? 'open' : 'closed', manualOpen: turnOn });
    if (saved && turnOn && sch.deadline && sch.deadline.slice(0, 10) < todayInBangkok()) {
      showToast('เปิดสวิตช์แล้ว แต่ทุนนี้หมดเขตรับสมัครแล้ว นักศึกษายังสมัครไม่ได้ กรุณาแก้วันสิ้นสุด หรือกด "เปิดรอบใหม่"', 'warning');
    }
  };

  const handleApplyBulkScholarshipDates = async (event: React.FormEvent) => {
    event.preventDefault();
    if (selectedScholarshipIds.length === 0) {
      showToast('กรุณาเลือกทุนที่ต้องการปรับวันอย่างน้อย 1 รายการ', 'warning');
      return;
    }
    if (!bulkStartDate || !bulkDeadline) {
      showToast('กรุณาระบุวันเริ่มและวันสิ้นสุดรับสมัคร', 'warning');
      return;
    }
    if (bulkStartDate > bulkDeadline) {
      showToast('วันเริ่มรับสมัครต้องไม่อยู่หลังวันสิ้นสุด', 'warning');
      return;
    }

    const saved = await updateScholarshipDates(selectedScholarshipIds, bulkStartDate, bulkDeadline);
    if (saved) {
      setIsBulkDateModalOpen(false);
      setSelectedScholarshipIds([]);
    }
  };

  const handleApplyBulkScholarshipTerm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (selectedScholarshipIds.length === 0) {
      showToast('กรุณาเลือกทุนที่ต้องการปรับภาคการศึกษาอย่างน้อย 1 รายการ', 'warning');
      return;
    }

    const saved = await updateScholarshipTerms(selectedScholarshipIds, bulkTerm);
    if (saved) {
      setIsBulkTermModalOpen(false);
      setSelectedScholarshipIds([]);
    }
  };

  // Handlers for Announcement CMS
  const handleOpenNewAnn = () => {
    setEditingAnnId(null);
    setAnnTitle('');
    setAnnDate(new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' }));
    setAnnTag('ประกาศสำคัญ');
    setAnnTagType('primary');
    setAnnSummary('');
    setIsAnnModalOpen(true);
  };

  const handleOpenEditAnn = (ann: Announcement) => {
    setEditingAnnId(ann.id);
    setAnnTitle(ann.title);
    setAnnDate(ann.date);
    setAnnTag(ann.tag);
    setAnnTagType(ann.tagType);
    setAnnSummary(ann.summary);
    setIsAnnModalOpen(true);
  };

  const handleSaveAnn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim()) {
      showToast('กรุณาระบุหัวข้อข่าว/ประกาศ', 'warning');
      return;
    }

    if (editingAnnId) {
      updateAnnouncement(editingAnnId, {
        title: annTitle.trim(),
        date: annDate.trim(),
        tag: annTag,
        tagType: annTagType,
        summary: annSummary.trim()
      });
    } else {
      addAnnouncement({
        title: annTitle.trim(),
        date: annDate.trim(),
        tag: annTag,
        tagType: annTagType,
        summary: annSummary.trim(),
        linkText: 'อ่านประกาศฉบับเต็ม'
      });
    }
    setIsAnnModalOpen(false);
  };

  const handleDeleteAnn = (id: string, title: string) => {
    if (window.confirm(`ยืนยันการลบประกาศ "${title}" ใช่หรือไม่?`)) {
      deleteAnnouncement(id);
    }
  };

  // Handlers for FAQ CMS
  const handleOpenNewFaq = () => {
    setEditingFaqIndex(null);
    setFaqQuestion('');
    setFaqAnswer('');
    setIsFaqModalOpen(true);
  };

  const handleOpenEditFaq = (index: number, faq: FaqItem) => {
    setEditingFaqIndex(index);
    setFaqQuestion(faq.question);
    setFaqAnswer(faq.answer);
    setIsFaqModalOpen(true);
  };

  const handleSaveFaq = (e: React.FormEvent) => {
    e.preventDefault();
    if (!faqQuestion.trim() || !faqAnswer.trim()) {
      showToast('กรุณากรอกทั้งคำถามและคำตอบ', 'warning');
      return;
    }

    if (editingFaqIndex !== null) {
      updateFaq(editingFaqIndex, {
        question: faqQuestion.trim(),
        answer: faqAnswer.trim()
      });
    } else {
      addFaq({
        question: faqQuestion.trim(),
        answer: faqAnswer.trim()
      });
    }
    setIsFaqModalOpen(false);
  };

  const handleDeleteFaq = (index: number) => {
    if (window.confirm('ยืนยันการลบคำถามนี้ใช่หรือไม่?')) {
      deleteFaq(index);
    }
  };

  // Handlers for Download Docs CMS
  const handleOpenNewDoc = () => {
    setEditingDocId(null);
    setDocTitle('');
    setDocDesc('');
    setDocSize('200 KB');
    setDocType('PDF');
    setDocUrl('');
    setSelectedDocFileName('');
    setIsDocModalOpen(true);
  };

  const handleOpenEditDoc = (doc: DownloadDoc) => {
    setEditingDocId(doc.id);
    setDocTitle(doc.title);
    setDocDesc(doc.desc);
    setDocSize(doc.size || 'PDF');
    setDocType(doc.type || 'PDF');
    setDocUrl(doc.url && doc.url !== '#' ? doc.url : '');
    setSelectedDocFileName('');
    setIsDocModalOpen(true);
  };

  const handleFileChangeForDoc = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedDocFileName(file.name);
      const sizeKb = Math.round(file.size / 1024);
      setDocSize(sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`);
      const ext = file.name.split('.').pop()?.toUpperCase() || 'PDF';
      setDocType(ext);
      if (!docTitle) {
        setDocTitle(file.name.replace(/\.[^/.]+$/, ''));
      }
    }
  };

  const handleSaveDoc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim()) {
      showToast('กรุณาระบุชื่อเอกสาร', 'warning');
      return;
    }

    if (editingDocId) {
      updateDownload(editingDocId, {
        title: docTitle.trim(),
        desc: docDesc.trim(),
        size: docSize.trim() || 'PDF',
        type: docType.trim() || 'PDF',
        url: docUrl.trim() || '#'
      });
    } else {
      addDownload({
        title: docTitle.trim(),
        desc: docDesc.trim(),
        size: docSize.trim() || 'PDF',
        type: docType.trim() || 'PDF',
        url: docUrl.trim() || '#'
      });
    }
    setIsDocModalOpen(false);
  };

  const handleDeleteDoc = (id: string, title: string) => {
    if (window.confirm(`ยืนยันการลบเอกสาร "${title}" ใช่หรือไม่?`)) {
      deleteDownload(id);
    }
  };

  const formatMajorAbbr = (major: string): string => {
    if (!major) return 'MA';
    const text = major.trim();
    if (text.includes('MC') || text.includes('คอมพิวเตอร์')) return 'MC';
    if (text.includes('MA') || text.includes('ประยุกต์')) return 'MA';
    if (text.includes('สถิติ')) return 'AS';
    return text;
  };

  const formatMajorFullName = (major: string): string => {
    if (!major) return 'คณิตศาสตร์ประยุกต์ (MA)';
    const text = major.trim();
    if (text.includes('MC') || text.includes('คอมพิวเตอร์')) return 'คณิตศาสตร์เชิงคำนวณ (MC)';
    if (text.includes('AS') || text.includes('สถิติ')) return 'สถิติประยุกต์และการวิเคราะห์ข้อมูล (AS)';
    if (text.includes('FM') || text.includes('การเงิน')) return 'คณิตศาสตร์การเงิน (FM)';
    if (text.includes('MA') || text.includes('ประยุกต์')) return 'คณิตศาสตร์ประยุกต์ (MA)';
    return text;
  };


  const getStatusBadge = (status: ApplicationStatus) => {
    switch (status) {
      case 'submitted':
        return (
          <span 
            className="status-badge" 
            style={{ 
              background: '#eff6ff', 
              color: '#1d4ed8', 
              border: '1px solid #bfdbfe', 
              fontWeight: 600, 
              padding: '4px 12px', 
              borderRadius: '20px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: '0 1px 3px rgba(37, 99, 235, 0.08)'
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#2563eb' }} />
            รอตรวจสอบ
          </span>
        );
      case 'interview':
        return (
          <span
            className="status-badge"
            style={{
              background: '#f5f3ff',
              color: '#6d28d9',
              border: '1px solid #ddd6fe',
              fontWeight: 600,
              padding: '4px 12px',
              borderRadius: '20px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: '0 1px 3px rgba(109, 40, 217, 0.08)'
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#7c3aed' }} />
            รอสัมภาษณ์
          </span>
        );
      case 'approved':
        return (
          <span 
            className="status-badge" 
            style={{ 
              background: '#f0fdf4', 
              color: '#047857', 
              border: '1px solid #86efac', 
              fontWeight: 600, 
              padding: '4px 12px', 
              borderRadius: '20px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: '0 1px 3px rgba(16, 185, 129, 0.08)'
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981' }} />
            อนุมัติทุนแล้ว
          </span>
        );
      case 'rejected':
        return (
          <span 
            className="status-badge" 
            style={{ 
              background: '#fef2f2', 
              color: '#b91c1c', 
              border: '1px solid #fecaca', 
              fontWeight: 600, 
              padding: '4px 12px', 
              borderRadius: '20px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: '0 1px 3px rgba(239, 68, 68, 0.08)'
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ef4444' }} />
            ไม่ผ่านการพิจารณา
          </span>
        );
      default:
        return <span className="status-badge">{status}</span>;
    }
  };

  return (
    <section id="adminSection" className="admin-section admin-dashboard" style={{ minHeight: 'calc(100vh - 160px)', background: 'var(--surface-ground)', paddingTop: 14, paddingBottom: 60, borderTop: '1px solid var(--border-light, #e2e8f0)' }}>
      <div className="container" style={{ paddingTop: 0 }}>
        {adminNavSlot && createPortal(
        <div className="admin-tabs admin-nav-root" role="tablist" aria-label="เมนูจัดการเว็บไซต์" aria-orientation="horizontal">
          <button
            className="admin-tab-button"
            role="tab"
            aria-label="จัดการใบสมัคร"
            title="จัดการใบสมัคร"
            aria-selected={activeTab === 'applications'}
            data-active={activeTab === 'applications'}
            onClick={() => setActiveTab('applications')}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'applications' ? 'var(--math-green, #077b38)' : 'transparent',
              color: activeTab === 'applications' ? 'white' : 'var(--navy-700, #334155)',
              fontWeight: activeTab === 'applications' ? 700 : 500,
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              transition: 'all 0.2s',
              whiteSpace: 'nowrap'
            }}
          >
            <FileText size={15} />
            <span>ใบสมัคร</span>
            <span className="admin-tab-count" style={{
              background: activeTab === 'applications' ? 'rgba(255,255,255,0.25)' : '#E2E8F0',
              color: activeTab === 'applications' ? 'white' : '#475569',
              padding: '1px 6px',
              borderRadius: '10px',
              fontSize: '0.72rem',
              fontWeight: 700
            }}>
              {applications.length}
            </span>
          </button>

          {!isReadOnly && (
          <>
          <button
            className="admin-tab-button"
            role="tab"
            aria-label="จัดการประกาศทุน"
            title="จัดการประกาศทุน"
            aria-selected={activeTab === 'scholarships'}
            data-active={activeTab === 'scholarships'}
            onClick={() => setActiveTab('scholarships')}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'scholarships' ? 'var(--math-green, #077b38)' : 'transparent',
              color: activeTab === 'scholarships' ? 'white' : 'var(--navy-700, #334155)',
              fontWeight: activeTab === 'scholarships' ? 700 : 500,
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              transition: 'all 0.2s',
              whiteSpace: 'nowrap'
            }}
          >
            <GraduationCap size={15} />
            <span>ทุน</span>
            <span className="admin-tab-count" style={{
              background: activeTab === 'scholarships' ? 'rgba(255,255,255,0.25)' : '#E2E8F0',
              color: activeTab === 'scholarships' ? 'white' : '#475569',
              padding: '1px 6px',
              borderRadius: '10px',
              fontSize: '0.72rem',
              fontWeight: 700
            }}>
              {scholarships.length}
            </span>
          </button>

          <button
            className="admin-tab-button"
            role="tab"
            aria-label="ข่าวสาร & ประกาศ"
            title="ข่าวสาร & ประกาศ"
            aria-selected={activeTab === 'news'}
            data-active={activeTab === 'news'}
            onClick={() => setActiveTab('news')}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'news' ? 'var(--math-green, #077b38)' : 'transparent',
              color: activeTab === 'news' ? 'white' : 'var(--navy-700, #334155)',
              fontWeight: activeTab === 'news' ? 700 : 500,
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              transition: 'all 0.2s',
              whiteSpace: 'nowrap'
            }}
          >
            <Bell size={15} />
            <span>ข่าว</span>
            <span className="admin-tab-count" style={{
              background: activeTab === 'news' ? 'rgba(255,255,255,0.25)' : '#E2E8F0',
              color: activeTab === 'news' ? 'white' : '#475569',
              padding: '1px 6px',
              borderRadius: '10px',
              fontSize: '0.72rem',
              fontWeight: 700
            }}>
              {announcements.length}
            </span>
          </button>

          <button
            className="admin-tab-button"
            role="tab"
            aria-label="คำถามที่พบบ่อย"
            title="คำถามที่พบบ่อย"
            aria-selected={activeTab === 'faq'}
            data-active={activeTab === 'faq'}
            onClick={() => setActiveTab('faq')}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'faq' ? 'var(--math-green, #077b38)' : 'transparent',
              color: activeTab === 'faq' ? 'white' : 'var(--navy-700, #334155)',
              fontWeight: activeTab === 'faq' ? 700 : 500,
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              transition: 'all 0.2s',
              whiteSpace: 'nowrap'
            }}
          >
            <HelpCircle size={15} />
            <span>FAQ</span>
            <span className="admin-tab-count" style={{
              background: activeTab === 'faq' ? 'rgba(255,255,255,0.25)' : '#E2E8F0',
              color: activeTab === 'faq' ? 'white' : '#475569',
              padding: '1px 6px',
              borderRadius: '10px',
              fontSize: '0.72rem',
              fontWeight: 700
            }}>
              {faqs.length}
            </span>
          </button>

          <button
            className="admin-tab-button"
            role="tab"
            aria-label="เอกสาร & PDF"
            title="เอกสาร & PDF"
            aria-selected={activeTab === 'downloads'}
            data-active={activeTab === 'downloads'}
            onClick={() => setActiveTab('downloads')}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'downloads' ? 'var(--math-green, #077b38)' : 'transparent',
              color: activeTab === 'downloads' ? 'white' : 'var(--navy-700, #334155)',
              fontWeight: activeTab === 'downloads' ? 700 : 500,
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              transition: 'all 0.2s',
              whiteSpace: 'nowrap'
            }}
          >
            <FileDown size={15} />
            <span>เอกสาร</span>
            <span className="admin-tab-count" style={{
              background: activeTab === 'downloads' ? 'rgba(255,255,255,0.25)' : '#E2E8F0',
              color: activeTab === 'downloads' ? 'white' : '#475569',
              padding: '1px 6px',
              borderRadius: '10px',
              fontSize: '0.72rem',
              fontWeight: 700
            }}>
              {downloads.length}
            </span>
          </button>

          <button
            className="admin-tab-button"
            role="tab"
            aria-label="คะแนนประเมิน"
            title="คะแนนประเมิน"
            aria-selected={activeTab === 'ratings'}
            data-active={activeTab === 'ratings'}
            onClick={() => setActiveTab('ratings')}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'ratings' ? 'var(--math-green, #077b38)' : 'transparent',
              color: activeTab === 'ratings' ? 'white' : 'var(--navy-700, #334155)',
              fontWeight: activeTab === 'ratings' ? 700 : 500,
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              transition: 'all 0.2s',
              whiteSpace: 'nowrap'
            }}
          >
            <Star size={15} />
            <span>คะแนน</span>
            <span className="admin-tab-count" style={{
              background: activeTab === 'ratings' ? 'rgba(255,255,255,0.25)' : '#E2E8F0',
              color: activeTab === 'ratings' ? 'white' : '#475569',
              padding: '1px 6px',
              borderRadius: '10px',
              fontSize: '0.72rem',
              fontWeight: 700
            }}>
              {ratingStats.total}
            </span>
          </button>

          <button
            className="admin-tab-button"
            role="tab"
            aria-label="แจ้งเตือนอีเมล"
            title="แจ้งเตือนอีเมล"
            aria-selected={activeTab === 'email'}
            data-active={activeTab === 'email'}
            onClick={() => setActiveTab('email')}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'email' ? 'var(--math-green, #077b38)' : 'transparent',
              color: activeTab === 'email' ? 'white' : 'var(--navy-700, #334155)',
              fontWeight: activeTab === 'email' ? 700 : 500,
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              transition: 'all 0.2s',
              whiteSpace: 'nowrap'
            }}
          >
            <Mail size={15} />
            <span>อีเมล</span>
          </button>
          </>
          )}
          {isSystemAdmin && (
          <button
            className="admin-tab-button"
            role="tab"
            aria-label="จัดการบัญชี"
            title="จัดการบัญชี"
            aria-selected={activeTab === 'accounts'}
            data-active={activeTab === 'accounts'}
            onClick={() => setActiveTab('accounts')}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: '8px',
              border: 'none',
              background: activeTab === 'accounts' ? 'var(--math-green, #077b38)' : 'transparent',
              color: activeTab === 'accounts' ? 'white' : 'var(--navy-700, #334155)',
              fontWeight: activeTab === 'accounts' ? 700 : 500,
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              transition: 'all 0.2s',
              whiteSpace: 'nowrap'
            }}
          >
            <ShieldCheck size={15} />
            <span>บัญชี</span>
          </button>
          )}

        </div>,
        adminNavSlot
        )}
        <div className="admin-console-layout">
        <div className="admin-console-content">
        {/* TAB 1: APPLICATIONS MANAGEMENT */}
        {activeTab === 'applications' && (
          <div className="admin-applications-minimal">
            {isReadOnly && (
              <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', marginBottom: 14, borderRadius: 10, background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontSize: '0.88rem' }}>
                <Eye size={16} />
                <span><strong>โหมดดูข้อมูลอย่างเดียว</strong> ดูใบสมัครและประวัตินักศึกษาได้ทุกคน พิมพ์ได้ แต่ตั้งผลหรือแก้ไขข้อมูลไม่ได้</span>
              </div>
            )}
            {/* KPI Grid */}
            <div className="admin-kpi-grid">
              {/* Card 1: ใบสมัครทั้งหมด */}
              <div 
                className="kpi-card" 
                onClick={() => setFilterStatus('all')}
                style={{ 
                  border: '1px solid var(--border-light)', 
                  borderTop: '3px solid var(--info)', 
                  borderRadius: '8px', 
                  background: filterStatus === 'all' ? '#f0f9ff' : '#ffffff', 
                  padding: '16px 20px', 
                  boxShadow: filterStatus === 'all' ? '0 0 0 2px #38bdf8, var(--shadow-sm)' : 'var(--shadow-sm)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                title="คลิกเพื่อกรอง: ใบสมัครทั้งหมด"
              >
                <div className="kpi-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.86rem', color: '#1e3a8a', fontWeight: 600 }}>ใบสมัครทั้งหมด</span>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, borderRadius: '8px', background: '#dbeafe', border: '1px solid #93c5fd', color: '#1d4ed8' }}>
                    <FileText size={17} strokeWidth={2} />
                  </div>
                </div>
                <div className="kpi-value" style={{ fontSize: '1.75rem', fontWeight: 800, color: '#1d4ed8', marginTop: 8 }}>{totalApps}</div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>จากทุกประกาศทุน</div>
              </div>

              {/* Card 2: รอตรวจสอบคุณสมบัติ */}
              <div 
                className="kpi-card" 
                onClick={() => setFilterStatus('submitted')}
                style={{ 
                  border: '1px solid var(--border-light)', 
                  borderTop: '3px solid #3b82f6', 
                  borderRadius: '8px', 
                  background: filterStatus === 'submitted' ? '#eff6ff' : '#ffffff', 
                  padding: '16px 20px', 
                  boxShadow: filterStatus === 'submitted' ? '0 0 0 2px #60a5fa, var(--shadow-sm)' : 'var(--shadow-sm)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                title="คลิกเพื่อกรอง: รอตรวจสอบคุณสมบัติ (ยื่นแล้ว)"
              >
                <div className="kpi-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.86rem', color: '#1e40af', fontWeight: 600 }}>รอตรวจสอบคุณสมบัติ</span>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#2563eb' }}>
                    <Clock size={17} strokeWidth={2} />
                  </div>
                </div>
                <div className="kpi-value" style={{ fontSize: '1.75rem', fontWeight: 800, color: '#2563eb', marginTop: 8 }}>{submittedCount}</div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>รอตรวจสอบ</div>
              </div>


              {/* Card 3: อนุมัติทุนแล้ว */}
              <div 
                className="kpi-card" 
                onClick={() => setFilterStatus('approved')}
                style={{ 
                  border: '1px solid var(--border-light)', 
                  borderTop: '3px solid var(--success)', 
                  borderRadius: '8px', 
                  background: filterStatus === 'approved' ? '#f0fdf4' : '#ffffff', 
                  padding: '16px 20px', 
                  boxShadow: filterStatus === 'approved' ? '0 0 0 2px #4ade80, var(--shadow-sm)' : 'var(--shadow-sm)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                title="คลิกเพื่อกรอง: อนุมัติทุนแล้ว"
              >
                <div className="kpi-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.86rem', color: '#064e3b', fontWeight: 600 }}>อนุมัติทุนแล้ว</span>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, borderRadius: '8px', background: '#dcfce7', border: '1px solid #86efac', color: '#059669' }}>
                    <CheckCircle2 size={17} strokeWidth={2} />
                  </div>
                </div>
                <div className="kpi-value" style={{ fontSize: '1.75rem', fontWeight: 800, color: '#047857', marginTop: 8 }}>{approvedCount}</div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>พร้อมทำสัญญารับทุน</div>
              </div>

              {/* Card 4: ไม่ผ่านการพิจารณา */}
              <div 
                className="kpi-card" 
                onClick={() => setFilterStatus('rejected')}
                style={{ 
                  border: '1px solid var(--border-light)', 
                  borderTop: '3px solid #dc2626', 
                  borderRadius: '8px', 
                  background: filterStatus === 'rejected' ? '#fef2f2' : '#ffffff', 
                  padding: '16px 20px', 
                  boxShadow: filterStatus === 'rejected' ? '0 0 0 2px #f87171, var(--shadow-sm)' : 'var(--shadow-sm)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease'
                }}
                title="คลิกเพื่อกรอง: ไม่ผ่านการพิจารณา"
              >
                <div className="kpi-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.86rem', color: '#991b1b', fontWeight: 600 }}>ไม่ผ่านการพิจารณา</span>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, borderRadius: '8px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626' }}>
                    <XCircle size={17} strokeWidth={2} />
                  </div>
                </div>
                <div className="kpi-value" style={{ fontSize: '1.75rem', fontWeight: 800, color: '#dc2626', marginTop: 8 }}>{rejectedCount}</div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>ไม่ผ่านการคัดเลือก</div>
              </div>
            </div>

            {/* Search & Combobox Filters */}
            <div className="application-filters-minimal" style={{
              background: 'var(--surface-card)', 
              padding: '12px 16px', 
              borderRadius: '12px', 
              border: '1px solid var(--border-light, #e2e8f0)',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 14
            }}>
              {/* Search Input */}
              <div className="application-filter-search" style={{ position: 'relative', flex: '1 1 260px' }}>
                <Search size={16} strokeWidth={1.8} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  className="form-input-light"
                  placeholder="ค้นหาชื่อผู้สมัคร, รหัสนักศึกษา หรือชื่อทุน..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{ fontSize: '0.88rem', paddingLeft: 38, height: '42px', borderRadius: '8px', width: '100%', boxSizing: 'border-box' }}
                />
              </div>

              <div className="admin-scholarship-filter-wrap application-filter-popover-wrap" ref={applicationFilterRef}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm admin-scholarship-filter-button"
                  aria-haspopup="dialog"
                  aria-expanded={isApplicationFilterOpen}
                  aria-controls="application-filter-popover"
                  onClick={() => {
                    setIsApplicationFilterOpen(open => !open);
                  }}
                >
                  <Filter size={16} />
                  ตัวกรอง
                  {activeApplicationFilterCount > 0 && (
                    <span className="admin-scholarship-filter-count">{activeApplicationFilterCount}</span>
                  )}
                </button>
                {isApplicationFilterOpen && (
                  <div
                    id="application-filter-popover"
                    className="admin-scholarship-filter-popover application-filter-popover"
                    role="dialog"
                    aria-label="ตัวกรองใบสมัคร"
                  >
                    <div className="application-filter-popover-content">
                      <div className="admin-scholarship-filter-section">
                        <strong>ประเภททุน</strong>
                        <label className="admin-scholarship-filter-option">
                          <input
                            type="checkbox"
                            checked={filterScope.includes('internal')}
                            onChange={() => setFilterScope(current => toggleFilterSelection(current, 'internal'))}
                          />
                          ทุนภายใน ({internalAppsCount})
                        </label>
                        <label className="admin-scholarship-filter-option">
                          <input
                            type="checkbox"
                            checked={filterScope.includes('external')}
                            onChange={() => setFilterScope(current => toggleFilterSelection(current, 'external'))}
                          />
                          ทุนภายนอก ({externalAppsCount})
                        </label>
                      </div>

                      <div className="admin-scholarship-filter-section">
                        <strong>ชั้นปี</strong>
                        {studentYearCounts.map(([year, count]) => (
                          <label key={year} className="admin-scholarship-filter-option">
                            <input
                              type="checkbox"
                              checked={filterStudentYear.includes(year)}
                              onChange={() => setFilterStudentYear(current => toggleFilterSelection(current, year))}
                            />
                            {year} ({count})
                          </label>
                        ))}
                      </div>

                      <div className="admin-scholarship-filter-section">
                        <strong>รอบ (ปีการศึกษา/เทอม)</strong>
                        {roundCounts.map(([key, count]) => (
                          <label key={key} className="admin-scholarship-filter-option">
                            <input
                              type="checkbox"
                              checked={filterRound.includes(key)}
                              onChange={() => setFilterRound(current => toggleFilterSelection(current, key))}
                            />
                            รอบ {formatRoundKey(key)} ({count})
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="application-filter-scholarship">
                <select
                  className="form-input-light"
                  aria-label="กรองตามทุนการศึกษา"
                  value={filterType}
                  onChange={event => setFilterType(event.target.value)}
                >
                  <option value="all">ชื่อทุน: ทั้งหมด</option>
                  <optgroup label="ทุนภายใน">
                    {scholarships.filter(sch => sch.scope === 'internal').map(sch => {
                      const count = applications.filter(app => checkAppMatchesType(app, sch.id)).length;
                      return <option key={sch.id} value={sch.id}>{sch.title} ({count})</option>;
                    })}
                  </optgroup>
                  <optgroup label="ทุนภายนอก">
                    {scholarships.filter(sch => sch.scope === 'external').map(sch => {
                      const count = applications.filter(app => checkAppMatchesType(app, sch.id)).length;
                      return <option key={sch.id} value={sch.id}>{sch.title} ({count})</option>;
                    })}
                  </optgroup>
                </select>
              </div>
            </div>

            {/* Filter: สถานะใบสมัคร & ปุ่มพิมพ์รายงาน (1. รายชื่อ 2. ใบสมัคร) */}
            <div className="application-status-filters-minimal" style={{ marginBottom: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ 
                  fontSize: '0.85rem', 
                  fontWeight: 600, 
                  color: 'var(--navy-800)', 
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6
                }}>
                  <Clock size={15} color="var(--math-green, #077b38)" />
                  <span>สถานะใบสมัคร:</span>
                </span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {[
                  { 
                    value: 'all', 
                    label: 'ทั้งหมด', 
                    count: roundScopedApps.length,
                    activeBg: '#2563eb',
                    activeBorder: '#2563eb',
                    activeColor: '#ffffff',
                    inactiveBg: '#eff6ff',
                    inactiveBorder: '#bfdbfe',
                    inactiveColor: '#1d4ed8',
                    badgeBg: '#dbeafe',
                    badgeText: '#1e40af',
                    activeBadgeBg: 'rgba(255,255,255,0.28)',
                    activeBadgeText: '#ffffff',
                    shadow: '0 2px 8px rgba(37, 99, 235, 0.35)'
                  },
                  { 
                    value: 'submitted',
                    label: 'รอตรวจ',
                    count: roundScopedApps.filter(a => a.status === 'submitted').length,
                    activeBg: '#d97706',
                    activeBorder: '#d97706',
                    activeColor: '#ffffff',
                    inactiveBg: '#fffbeb',
                    inactiveBorder: '#fde68a',
                    inactiveColor: '#b45309',
                    badgeBg: '#fef3c7',
                    badgeText: '#92400e',
                    activeBadgeBg: 'rgba(255,255,255,0.28)',
                    activeBadgeText: '#ffffff',
                    shadow: '0 2px 8px rgba(217, 119, 6, 0.35)'
                  },
                  {
                    value: 'interview',
                    label: 'รอสัมภาษณ์',
                    count: roundScopedApps.filter(a => a.status === 'interview').length,
                    activeBg: '#7c3aed',
                    activeBorder: '#7c3aed',
                    activeColor: '#ffffff',
                    inactiveBg: '#f5f3ff',
                    inactiveBorder: '#ddd6fe',
                    inactiveColor: '#6d28d9',
                    badgeBg: '#ede9fe',
                    badgeText: '#5b21b6',
                    activeBadgeBg: 'rgba(255,255,255,0.28)',
                    activeBadgeText: '#ffffff',
                    shadow: '0 2px 8px rgba(124, 58, 237, 0.35)'
                  },
                  {
                    value: 'approved', 
                    label: 'อนุมัติ',
                    count: roundScopedApps.filter(a => a.status === 'approved').length,
                    activeBg: '#059669',
                    activeBorder: '#059669',
                    activeColor: '#ffffff',
                    inactiveBg: '#f0fdf4',
                    inactiveBorder: '#bbf7d0',
                    inactiveColor: '#047857',
                    badgeBg: '#dcfce7',
                    badgeText: '#065f46',
                    activeBadgeBg: 'rgba(255,255,255,0.28)',
                    activeBadgeText: '#ffffff',
                    shadow: '0 2px 8px rgba(5, 150, 105, 0.35)'
                  },
                  { 
                    value: 'rejected', 
                    label: 'ไม่ผ่าน',
                    count: roundScopedApps.filter(a => a.status === 'rejected').length,
                    activeBg: '#dc2626',
                    activeBorder: '#dc2626',
                    activeColor: '#ffffff',
                    inactiveBg: '#fef2f2',
                    inactiveBorder: '#fecaca',
                    inactiveColor: '#be123c',
                    badgeBg: '#fee2e2',
                    badgeText: '#b91c1c',
                    activeBadgeBg: 'rgba(255,255,255,0.28)',
                    activeBadgeText: '#ffffff',
                    shadow: '0 2px 8px rgba(220, 38, 38, 0.35)'
                  }
                ].map((opt) => {
                  const isActive = filterStatus === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className={`application-status-option status-${opt.value}${isActive ? ' is-active' : ''}`}
                      onClick={() => setFilterStatus(opt.value)}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '20px',
                        fontSize: '0.82rem',
                        fontWeight: isActive ? 700 : 600,
                        border: `1px solid ${isActive ? opt.activeBorder : opt.inactiveBorder}`,
                        background: isActive ? opt.activeBg : opt.inactiveBg,
                        color: isActive ? opt.activeColor : opt.inactiveColor,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 7,
                        boxShadow: isActive ? opt.shadow : '0 1px 3px rgba(0,0,0,0.03)',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <span>{opt.label}</span>
                      <span className="application-status-count" style={{
                        fontSize: '0.72rem',
                        padding: '1px 6px',
                        borderRadius: '10px',
                        background: isActive ? opt.activeBadgeBg : opt.badgeBg,
                        color: isActive ? opt.activeBadgeText : opt.badgeText,
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums'
                      }}>
                        {opt.count}
                      </span>
                    </button>
                  );
                })}
                </div>
              </div>

              {/* ปุ่มสลับมุมมอง: การ์ด / ตาราง */}
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                  justifyContent: 'flex-end'
                }}
              >
                <button
                  type="button"
                  onClick={handlePrintList}
                  disabled={printListApps.length === 0}
                  className="application-print-button"
                >
                  <Printer size={15} />
                  <span>พิมพ์รายชื่อ</span>
                  <span className="application-print-count">{printListApps.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintApplications()}
                  disabled={printListApps.length === 0}
                  className="application-print-button"
                >
                  <FileText size={15} />
                  <span>พิมพ์ใบสมัคร</span>
                  <span className="application-print-count">{printListApps.length}</span>
                </button>
                <div
                  role="group"
                  aria-label="เลือกมุมมองรายการใบสมัคร"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: 3,
                    gap: 2,
                    borderRadius: 10,
                    border: '1px solid var(--border-light, #e2e8f0)',
                    background: 'var(--surface-card, #ffffff)',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
                  }}
                >
                  {([
                    { mode: 'grid', label: 'มุมมองการ์ด', Icon: LayoutGrid },
                    { mode: 'list', label: 'มุมมองตาราง', Icon: List },
                    { mode: 'students', label: 'มุมมองรายนักศึกษา (ดูว่าแต่ละคนสมัครทุนอะไรไปแล้วบ้าง)', Icon: Users }
                  ] as const).map(({ mode, label, Icon }) => {
                    const active = appViewMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => changeAppViewMode(mode)}
                        aria-pressed={active}
                        title={label}
                        aria-label={label}
                        style={{
                          width: 34,
                          height: 30,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: 7,
                          border: 'none',
                          cursor: 'pointer',
                          background: active ? 'var(--math-green, #077b38)' : 'transparent',
                          color: active ? '#ffffff' : 'var(--text-muted, #64748b)',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <Icon size={17} strokeWidth={2} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Multi-Select Action Bar */}
            {selectedAppIds.size > 0 ? (
              <div className="application-selection-toolbar-minimal" style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                background: '#ffffff',
                border: '2px solid #475569',
                borderRadius: '10px',
                color: 'var(--navy-800, #1e293b)',
                boxShadow: '0 2px 8px rgba(15,23,42,0.05)',
                marginBottom: 12,
                flexWrap: 'wrap',
                gap: 10
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{
                    background: '#dcfce7',
                    color: 'var(--math-green)',
                    fontWeight: 800,
                    fontSize: '0.84rem',
                    minWidth: 24,
                    height: 24,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '999px'
                  }}>
                    {selectedAppIds.size}
                  </span>
                  <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                    เลือกอยู่ {selectedAppIds.size} คน จากทั้งหมด {filteredApps.length} คน
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {!isReadOnly && (
                  <>
                  {/* ผ่าน / ไม่ผ่าน ทั้งหมดที่เลือก */}
                  <button
                    type="button"
                    onClick={() => handleBulkDecision('approved')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '8px 14px',
                      borderRadius: '7px',
                      background: 'var(--math-green, #077b38)',
                      color: '#ffffff',
                      border: '1px solid var(--math-green, #077b38)',
                      fontWeight: 700,
                      fontSize: '0.84rem',
                      cursor: 'pointer'
                    }}
                  >
                    <Check size={15} strokeWidth={2.4} />
                    <span>ผ่านทั้งหมดที่เลือก ({selectedAppIds.size})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (selectedAppsList.length > 0) setInterviewModalApps(selectedAppsList);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '8px 14px',
                      borderRadius: '7px',
                      background: '#f5f3ff',
                      color: '#6d28d9',
                      border: '1px solid #ddd6fe',
                      fontWeight: 700,
                      fontSize: '0.84rem',
                      cursor: 'pointer'
                    }}
                  >
                    <span aria-hidden="true">📅</span>
                    <span>นัดสัมภาษณ์ที่เลือก ({selectedAppIds.size})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleBulkDecision('rejected')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '8px 14px',
                      borderRadius: '7px',
                      background: '#fef2f2',
                      color: '#b91c1c',
                      border: '1px solid #fecaca',
                      fontWeight: 700,
                      fontSize: '0.84rem',
                      cursor: 'pointer'
                    }}
                  >
                    <XCircle size={15} strokeWidth={2.2} />
                    <span>ไม่ผ่านทั้งหมดที่เลือก ({selectedAppIds.size})</span>
                  </button>

                  <span aria-hidden="true" style={{ width: 1, height: 24, background: 'rgba(7, 123, 56, 0.25)', margin: '0 2px' }} />
                  </>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '7px',
                      background: '#f0fdf4',
                      color: 'var(--math-green-dark, #166534)',
                      border: '1px solid #bbf7d0',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    {selectedAppIds.size === filteredApps.length ? 'ยกเลิกทั้งหมด' : `เลือกทั้งหมด (${filteredApps.length})`}
                  </button>

                  <button
                    type="button"
                    onClick={handleClearSelection}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '6px 10px',
                      borderRadius: '7px',
                      background: 'transparent',
                      color: '#64748b',
                      border: 'none',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                    title="ล้างการเลือกทั้งหมด"
                  >
                    <X size={15} />
                    <span>ล้าง</span>
                  </button>
                </div>
              </div>
            ) : null}

            {/* Applications: มุมมองรายนักศึกษา / การ์ด / ตาราง */}
            {appViewMode === 'students' ? (
              <StudentsOverview
                filteredApps={filteredApps}
                applications={applications}
                onOpenHistory={(studentId) => setHistoryStudentId(studentId)}
                onOpenApplication={(app) => handleOpenReview(app)}
              />
            ) : appViewMode === 'grid' ? (
              filteredApps.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)', fontSize: '0.9rem', background: 'var(--surface-card)', borderRadius: 12, border: '1px solid var(--border-light, #e2e8f0)' }}>
                  ไม่พบข้อมูลใบสมัครที่ตรงกับเงื่อนไขการค้นหา
                </div>
              ) : (
                <div
                  className="admin-applications-grid"
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 16 }}
                >
                  {filteredApps.map((app) => {
                    const isSelected = selectedAppIds.has(app.trackingId);
                    const initials = (app.fullName || '?').replace(/^(นาย|นางสาว|นาง)\s*/, '').trim().charAt(0) || '?';
                    const stop = {
                      onClick: (e: React.MouseEvent) => e.stopPropagation(),
                      onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
                      onTouchStart: (e: React.TouchEvent) => e.stopPropagation()
                    };

                    return (
                      <article
                        key={app.trackingId}
                        onClick={() => handleRowClick(app)}
                        style={{
                          position: 'relative',
                          display: 'flex',
                          flexDirection: 'column',
                          background: 'var(--surface-card, #ffffff)',
                          borderRadius: 14,
                          border: isSelected ? '2px solid var(--math-green, #077b38)' : '1px solid var(--border-light, #e2e8f0)',
                          boxShadow: isSelected ? '0 0 0 3px rgba(7, 123, 56, 0.12)' : '0 1px 3px rgba(15, 23, 42, 0.05)',
                          overflow: 'hidden',
                          cursor: (isSelectionMode || selectedAppIds.size > 0) ? 'pointer' : 'default',
                          transition: 'box-shadow 0.15s ease, border-color 0.15s ease'
                        }}
                      >
                        {/* ส่วนบน: รูป/ตัวอักษรย่อ + checkbox + สถานะ */}
                        <div
                          style={{
                            position: 'relative',
                            height: 120,
                            background: 'var(--surface-ground, #f8fafc)',
                            borderBottom: '1px solid var(--border-light, #f1f5f9)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                        >
                          {app.profilePhoto ? (
                            <img
                              src={app.profilePhoto}
                              alt={`รูปของ ${app.fullName}`}
                              style={{ width: 78, height: 78, borderRadius: '50%', objectFit: 'cover', border: '3px solid #ffffff', boxShadow: '0 2px 8px rgba(15,23,42,0.12)' }}
                            />
                          ) : (
                            <div
                              aria-hidden="true"
                              style={{ width: 78, height: 78, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(7, 123, 56, 0.12)', color: 'var(--math-green, #077b38)', fontSize: '1.9rem', fontWeight: 700, border: '3px solid #ffffff', boxShadow: '0 2px 8px rgba(15,23,42,0.08)' }}
                            >
                              {initials}
                            </div>
                          )}
                          <div style={{ position: 'absolute', top: 10, right: 10, transform: 'scale(0.9)', transformOrigin: 'top right' }}>
                            {getStatusBadge(app.status)}
                          </div>
                        </div>

                        {/* ส่วนข้อมูล */}
                        <div style={{ padding: '14px 16px 12px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                          {renderApplicantName(app, 'card')}
                          <div
                            title={app.scholarshipName}
                            style={{ fontSize: '0.84rem', color: 'var(--navy-800)', lineHeight: 1.45, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '2.9em' }}
                          >
                            {app.scholarshipName}
                          </div>
                          <div style={{ display: 'flex', gap: 14, fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 'auto' }}>
                            <span>GPAX <strong style={{ color: 'var(--navy-900)', fontSize: '0.86rem' }}>{app.gpax.toFixed(2)}</strong></span>
                            <span>ยื่น {formatThaiDate(app.submissionDate)}</span>
                            <span title="รอบที่สมัคร">{formatRoundKey(getApplicationRoundKey(app))}</span>
                          </div>
                          {renderInterviewInfo(app)}
                        </div>

                        {/* ส่วนปุ่ม */}
                        <div
                          {...stop}
                          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px 14px', borderTop: '1px solid var(--border-light, #f1f5f9)' }}
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenReview(app)}
                            title="ดูข้อมูลใบสมัคร"
                            aria-label={`ดูข้อมูลใบสมัครของ ${app.fullName}`}
                            style={{ width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 6, border: '1px solid var(--border-light, #e2e8f0)', background: 'var(--surface-card, #ffffff)', color: 'var(--navy-800, #1e293b)', cursor: 'pointer' }}
                          >
                            <Eye size={15} strokeWidth={1.8} />
                          </button>
                          {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`คุณแน่ใจหรือไม่ว่าต้องการลบใบสมัครของ "${app.fullName}" (${app.trackingId}) ออกจากระบบ?`)) {
                                deleteApplication(app.trackingId);
                              }
                            }}
                            title="ลบใบสมัคร"
                            aria-label={`ลบใบสมัครของ ${app.fullName}`}
                            style={{ width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 6, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}
                          >
                            <Trash2 size={14} strokeWidth={1.8} />
                          </button>
                          )}
                          <div style={{ marginLeft: 'auto' }}>
                            <DecisionPicker
                              readOnly={isReadOnly}
                              status={app.status}
                              applicantName={app.fullName}
                              onChange={(decision) => handleSetDecision(app, decision)}
                            />
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )
            ) : (
            /* Applications: มุมมองตาราง */
            <div className="table-responsive admin-applications-table" style={{ background: 'var(--surface-card)', borderRadius: '12px', border: '1px solid var(--border-light, #e2e8f0)', overflow: 'hidden' }}>
              <table className="admin-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--surface-ground, #f8fafc)', borderBottom: '1px solid var(--border-light, #e2e8f0)' }}>
                    <th style={{ padding: '12px 18px', textAlign: 'left', fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-muted)' }}>ผู้สมัคร</th>
                    <th style={{ padding: '12px 18px', textAlign: 'left', fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-muted)' }}>สาขา / ชั้นปี</th>
                    <th style={{ padding: '12px 18px', textAlign: 'left', fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-muted)' }}>ทุนที่สมัคร</th>
                    <th style={{ padding: '12px 18px', textAlign: 'center', fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-muted)' }}>GPAX</th>
                    <th style={{ padding: '12px 18px', textAlign: 'center', fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-muted)' }}>วันที่ยื่น</th>
                    <th style={{ padding: '12px 18px', textAlign: 'center', fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-muted)' }}>สถานะ</th>
                    <th style={{ padding: '12px 18px', textAlign: 'right', fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-muted)' }}>การดำเนินการ</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredApps.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                        ไม่พบข้อมูลใบสมัครที่ตรงกับเงื่อนไขการค้นหา
                      </td>
                    </tr>
                  ) : (
                    filteredApps.map((app) => {
                      const isSelected = selectedAppIds.has(app.trackingId);

                      return (
                        <tr 
                          key={app.trackingId}
                          onClick={() => handleRowClick(app)}
                          style={{ 
                            borderBottom: '1px solid var(--border-light, #f1f5f9)', 
                            transition: 'all 0.15s ease',
                            background: isSelected ? 'rgba(7, 123, 56, 0.08)' : 'transparent',
                            cursor: (isSelectionMode || selectedAppIds.size > 0) ? 'pointer' : 'default'
                          }}
                        >
                          <td style={{ padding: '14px 18px' }}>
                           <div
                             style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                             onClick={(e) => e.stopPropagation()}
                             onMouseDown={(e) => e.stopPropagation()}
                             onTouchStart={(e) => e.stopPropagation()}
                           >
                             <input
                               type="checkbox"
                               checked={isSelected}
                               onChange={() => handleToggleApp(app.trackingId)}
                               style={{ cursor: 'pointer', width: 16, height: 16, accentColor: 'var(--math-green, #077b38)', flexShrink: 0 }}
                               title={isSelected ? 'ยกเลิกการเลือก' : 'เลือกรายชื่อนี้'}
                             />
                             {renderApplicantName(app, 'table')}
                           </div>
                          </td>
                          <td style={{ padding: '14px 18px' }}>
                            <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--navy-900)' }}>
                              {formatMajorAbbr(app.major)}
                            </div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>{app.year}</div>
                          </td>
                          <td style={{ padding: '14px 18px' }}>
                            <span style={{ fontSize: '0.88rem', fontWeight: 500, color: 'var(--navy-900)' }}>
                              {app.scholarshipName}
                            </span>
                          </td>
                          <td style={{ padding: '14px 18px', textAlign: 'center', fontWeight: 600, color: 'var(--navy-800)' }}>
                            {app.gpax.toFixed(2)}
                          </td>
                          <td style={{ padding: '14px 18px', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            {formatThaiDateNumeric(app.submissionDate)}
                            <div style={{ fontSize: '0.72rem', marginTop: 2, color: 'var(--text-muted)' }} title="รอบที่สมัคร">
                              {formatRoundKey(getApplicationRoundKey(app)).replace(/^เทอม\s*/, '')}
                            </div>
                          </td>
                          <td style={{ padding: '14px 18px', textAlign: 'center' }}>
                            {getStatusBadge(app.status)}
                            {renderInterviewInfo(app, true)}
                          </td>
                          <td 
                            style={{ padding: '14px 18px', textAlign: 'right' }}
                            onClick={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            onTouchStart={(e) => e.stopPropagation()}
                          >
                            <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center', justifyContent: 'flex-end' }}>
                              <button 
                                type="button"
                                onClick={() => handleOpenReview(app)}
                                style={{ 
                                  width: '32px', 
                                  height: '32px', 
                                  display: 'inline-flex', 
                                  alignItems: 'center', 
                                  justifyContent: 'center', 
                                  borderRadius: '6px', 
                                  border: '1px solid var(--border-light, #e2e8f0)', 
                                  background: 'var(--surface-card, #ffffff)', 
                                  color: 'var(--navy-800, #1e293b)', 
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease'
                                }}
                                title="ดูข้อมูลใบสมัคร"
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.background = '#f1f5f9';
                                  e.currentTarget.style.borderColor = '#cbd5e1';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.background = 'var(--surface-card, #ffffff)';
                                  e.currentTarget.style.borderColor = 'var(--border-light, #e2e8f0)';
                                }}
                              >
                                <Eye size={15} strokeWidth={1.8} />
                              </button>
                              {/* ปุ่มลบใบสมัคร */}
                              {!isReadOnly && (
                              <button 
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`คุณแน่ใจหรือไม่ว่าต้องการลบใบสมัครของ "${app.fullName}" (${app.trackingId}) ออกจากระบบ?`)) {
                                    deleteApplication(app.trackingId);
                                  }
                                }}
                                style={{ 
                                  width: '32px', 
                                  height: '32px', 
                                  display: 'inline-flex', 
                                  alignItems: 'center', 
                                  justifyContent: 'center', 
                                  borderRadius: '6px', 
                                  border: '1px solid #fecaca', 
                                  background: '#fef2f2', 
                                  color: '#dc2626', 
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease'
                                }}
                                title="ลบใบสมัคร"
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.background = '#fee2e2';
                                  e.currentTarget.style.borderColor = '#fca5a5';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.background = '#fef2f2';
                                  e.currentTarget.style.borderColor = '#fecaca';
                                }}
                              >
                                <Trash2 size={14} strokeWidth={1.8} />
                              </button>
                              )}

                              {/* เลือกผลพิจารณา: อนุมัติ / ไม่ผ่าน (สลับไปมาได้) */}
                              <DecisionPicker
                              readOnly={isReadOnly}
                                status={app.status}
                                applicantName={app.fullName}
                                onChange={(decision) => handleSetDecision(app, decision)}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            )}

            {/* นัดสัมภาษณ์ */}
            <InterviewScheduleModal
              apps={interviewModalApps}
              onClose={() => setInterviewModalApps([])}
              onSave={handleSaveInterview}
            />

            {/* ประวัติการสมัครทุนของนักศึกษา */}
            <StudentHistoryModal
              studentId={historyStudentId}
              applications={applications}
              onClose={() => setHistoryStudentId(null)}
              onOpenApplication={(app) => {
                setHistoryStudentId(null);
                handleOpenReview(app);
              }}
            />
          </div>
        )}

        {/* TAB 2: SCHOLARSHIPS CMS */}
        {activeTab === 'scholarships' && (() => {
          const normalizedSearch = scholarshipSearchTerm.trim().toLocaleLowerCase();
          const hasScopeFilter = scholarshipFilters.internal || scholarshipFilters.external;
          const hasStatusFilter = scholarshipFilters.open || scholarshipFilters.closed;
          const matchingScholarships = scholarships.filter(sch => {
            if (hasScopeFilter && !scholarshipFilters[sch.scope]) return false;
            if (hasStatusFilter) {
              const isOpen = sch.status !== 'closed';
              if ((isOpen && !scholarshipFilters.open) || (!isOpen && !scholarshipFilters.closed)) return false;
            }
            if (!normalizedSearch) return true;
            return [
              sch.title,
              sch.id,
              sch.scopeName,
              sch.categoryName,
              sch.description,
              sch.fundingSource
            ].some(value => value.toLocaleLowerCase().includes(normalizedSearch));
          });
          const internalSchs = matchingScholarships.filter(s => s.scope === 'internal');
          const externalSchs = matchingScholarships.filter(s => s.scope === 'external');
          const hasScholarshipFilters = Boolean(normalizedSearch || hasScopeFilter || hasStatusFilter);
          const activeFilterCount = Number(scholarshipFilters.internal !== scholarshipFilters.external)
            + Number(scholarshipFilters.open !== scholarshipFilters.closed);

          const renderSchCard = (sch: Scholarship) => {
            let statusBg = '#DCFCE7';
            let statusColor = '#166534';
            const statusText = statusLabel(sch);
            if (sch.status === 'closing_soon') {
              statusBg = '#FEF3C7';
              statusColor = '#B45309';
            } else if (sch.statusReason === 'not_started') {
              statusBg = '#E0F2FE';
              statusColor = '#0369A1';
            } else if (sch.status === 'closed') {
              statusBg = '#F1F5F9';
              statusColor = '#64748B';
            }
            const switchOn = sch.manualOpen !== false;

            return (
              <div 
                key={sch.id}
                className="admin-sch-box"
                style={{
                  opacity: sch.isHidden ? 0.62 : 1,
                  background: sch.isHidden ? '#f8fafc' : 'var(--surface-card)',
                  borderRadius: '16px',
                  border: '1px solid var(--border-light)',
                  boxShadow: 'var(--shadow-xs)',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                  transition: 'all 0.2s ease',
                  position: 'relative'
                }}
              >
                {/* Top Accent Strip */}
                <div style={{
                  height: 5,
                  background: sch.scope === 'internal' 
                    ? 'var(--math-green)' 
                    : 'var(--kmutnb-orange)'
                }} />

                <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', flex: 1 }}>
                  {/* Header Badges */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={selectedScholarshipIds.includes(sch.id)}
                        onChange={() => toggleScholarshipSelection(sch.id)}
                        aria-label={`เลือกทุน ${sch.title} เพื่อปรับวันรับสมัคร`}
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginLeft: 'auto' }}>
                      {sch.isHidden && (
                        <span style={{ fontSize: '0.72rem', padding: '3px 8px', borderRadius: '6px', fontWeight: 600, background: '#e2e8f0', color: '#475569' }}>
                          ซ่อนอยู่
                        </span>
                      )}
                      <button
                        type="button"
                        aria-pressed={!!sch.isHidden}
                        aria-label={sch.isHidden ? `แสดงทุน ${sch.title} ให้นักศึกษาเห็น` : `ซ่อนทุน ${sch.title} จากนักศึกษา`}
                        title={sch.isHidden ? 'ซ่อนอยู่ นักศึกษามองไม่เห็น (กดเพื่อแสดง)' : 'นักศึกษามองเห็น (กดเพื่อซ่อน)'}
                        onClick={() => handleToggleScholarshipHidden(sch)}
                        style={{
                          display: 'grid',
                          placeItems: 'center',
                          width: 30,
                          height: 30,
                          padding: 0,
                          border: `1px solid ${sch.isHidden ? '#cbd5e1' : '#e2e8f0'}`,
                          borderRadius: 8,
                          background: sch.isHidden ? '#e2e8f0' : '#ffffff',
                          color: sch.isHidden ? '#475569' : '#64748b',
                          cursor: 'pointer',
                          flex: '0 0 auto'
                        }}
                      >
                        {sch.isHidden ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                      <span style={{
                        fontSize: '0.72rem',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontWeight: 600,
                        background: statusBg,
                        color: statusColor
                      }}>
                        {statusText}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={switchOn}
                        aria-label={switchOn ? `ปิดรับสมัคร ${sch.title}` : `เปิดรับสมัคร ${sch.title}`}
                        title={switchOn ? 'เปิดอยู่: ระบบเปิด-ปิดตามวันรับสมัครอัตโนมัติ (กดเพื่อปิดเอง)' : 'ปิดอยู่ (กดเพื่อเปิด)'}
                        onClick={() => handleToggleScholarshipStatus(sch)}
                        style={{
                          width: 42,
                          height: 24,
                          padding: 3,
                          border: 0,
                          borderRadius: 999,
                          background: switchOn ? '#10b981' : '#cbd5e1',
                          cursor: 'pointer',
                          flex: '0 0 auto',
                          transition: 'background 0.22s ease'
                        }}
                      >
                        <span
                          style={{
                            display: 'block',
                            width: 18,
                            height: 18,
                            borderRadius: '50%',
                            background: '#ffffff',
                            boxShadow: '0 1px 4px rgba(15, 23, 42, 0.25)',
                            transform: switchOn ? 'translateX(18px)' : 'translateX(0)',
                            transition: 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)'
                          }}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Title */}
                  <h4 style={{ 
                    margin: '0 0 8px 0', 
                    fontSize: '1.05rem', 
                    fontWeight: 700, 
                    color: 'var(--navy-900)',
                    lineHeight: 1.4,
                    minHeight: '2.8rem',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden'
                  }}>
                    {sch.title}
                  </h4>

                  {/* Description */}
                  <p style={{ 
                    margin: '0 0 16px 0', 
                    fontSize: '0.85rem', 
                    color: 'var(--text-muted)',
                    lineHeight: 1.5,
                    minHeight: '2.5rem',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden'
                  }}>
                    {sch.description}
                  </p>

                  {/* Details Info Box */}
                  <div style={{
                    background: 'var(--surface-ground)',
                    borderRadius: '10px',
                    padding: '12px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    marginBottom: 16,
                    border: '1px solid var(--border-light)'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>มูลค่าทุน:</span>
                      <span style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--kmutnb-orange-dark, #c2410c)' }}>
                        {sch.amount}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>จำนวนทุน:</span>
                      <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                        {sch.totalSlots} ทุน (เหลือ {sch.remainingSlots})
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>รอบปัจจุบัน:</span>
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--navy-700)' }} title={`${sch.term || 'ภาคการศึกษาที่ 1'} ปีการศึกษา ${sch.academicYear}`}>
                        {getScholarshipRoundLabel(sch)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>เปิดรับสมัคร:</span>
                      <span style={{ fontSize: '0.82rem', color: 'var(--navy-700)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Calendar size={13} strokeWidth={1.8} style={{ color: 'var(--text-muted)' }} />
                        {sch.startDate || 'ไม่กำหนด'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>สิ้นสุดรับสมัคร:</span>
                      <span style={{ fontSize: '0.82rem', color: 'var(--navy-700)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Calendar size={13} strokeWidth={1.8} style={{ color: 'var(--text-muted)' }} />
                        {sch.deadline}
                      </span>
                    </div>
                  </div>

                  {/* Actions at bottom */}
                  <div style={{ 
                    display: 'flex', 
                    gap: 8, 
                    marginTop: 'auto', 
                    paddingTop: 12, 
                    borderTop: '1px solid var(--border-light)' 
                  }}>
                    <button 
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleOpenEditSch(sch)}
                      style={{ flex: 1, padding: '7px 0', fontSize: '0.82rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 5 }}
                    >
                      <Pencil size={13} /> แก้ไข
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setNewRoundSch(sch)}
                      title="เปิดรับสมัครทุนนี้ในเทอมใหม่ ใบสมัครเทอมก่อนยังอยู่ครบ"
                      style={{
                        flex: 1,
                        padding: '7px 0',
                        fontSize: '0.82rem',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        gap: 5,
                        color: 'var(--math-green, #077b38)',
                        borderColor: '#a7f3d0',
                        background: '#ecfdf5'
                      }}
                    >
                      <RefreshCw size={13} /> เปิดรอบใหม่
                    </button>
                    <button 
                      className="btn btn-sm"
                      onClick={() => handleDeleteSch(sch.id, sch.title)}
                      style={{ 
                        padding: '7px 12px', 
                        fontSize: '0.82rem', 
                        color: '#dc2626', 
                        borderColor: '#fca5a5', 
                        background: 'var(--danger-bg)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5
                      }}
                      title="ลบทุนนี้"
                    >
                      <Trash2 size={13} /> ลบ
                    </button>
                  </div>
                </div>
              </div>
            );
          };

          return (
            <div className="admin-tab-pane admin-scholarship-pane">
              <div className="admin-scholarship-toolbar">
                <div className="admin-scholarship-searchbox">
                  <Search
                    size={17}
                    aria-hidden="true"
                    style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
                  />
                  <input
                    type="search"
                    className="form-input-light"
                    aria-label="ค้นหาประกาศทุนการศึกษา"
                    placeholder="ค้นหาชื่อทุน รายละเอียด หรือประเภททุน..."
                    value={scholarshipSearchTerm}
                    onChange={event => setScholarshipSearchTerm(event.target.value)}
                    style={{ width: '100%', height: 42, paddingLeft: 40, borderRadius: 8, boxSizing: 'border-box' }}
                  />
                </div>
                <div className="admin-scholarship-toolbar-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleOpenNewSch()}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 42, padding: '0 14px' }}
                  >
                    <Plus size={16} /> เพิ่มทุน
                  </button>
                  <div className="admin-scholarship-filter-wrap" ref={scholarshipFilterRef}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm admin-scholarship-filter-button"
                      aria-haspopup="dialog"
                      aria-expanded={isScholarshipFilterOpen}
                      aria-controls="scholarship-filter-popover"
                      onClick={() => setIsScholarshipFilterOpen(open => !open)}
                    >
                      <Filter size={16} />
                      ตัวกรอง
                      {activeFilterCount > 0 && (
                        <span className="admin-scholarship-filter-count">{activeFilterCount}</span>
                      )}
                    </button>
                    {isScholarshipFilterOpen && (
                      <div
                        id="scholarship-filter-popover"
                        className="admin-scholarship-filter-popover"
                        role="dialog"
                        aria-label="ตัวกรองทุนการศึกษา"
                      >
                        <div className="admin-scholarship-filter-section">
                          <strong>ประเภททุน</strong>
                          <label className="admin-scholarship-filter-option">
                            <input
                              type="checkbox"
                              checked={scholarshipFilters.internal}
                              onChange={event => setScholarshipFilters(filters => ({
                                ...filters,
                                internal: event.target.checked
                              }))}
                            />
                            ทุนภายใน
                          </label>
                          <label className="admin-scholarship-filter-option">
                            <input
                              type="checkbox"
                              checked={scholarshipFilters.external}
                              onChange={event => setScholarshipFilters(filters => ({
                                ...filters,
                                external: event.target.checked
                              }))}
                            />
                            ทุนภายนอก
                          </label>
                        </div>
                        <div className="admin-scholarship-filter-section">
                          <strong>สถานะรับสมัคร</strong>
                          <label className="admin-scholarship-filter-option">
                            <input
                              type="checkbox"
                              checked={scholarshipFilters.open}
                              onChange={event => setScholarshipFilters(filters => ({
                                ...filters,
                                open: event.target.checked
                              }))}
                            />
                            เปิดรับสมัคร
                          </label>
                          <label className="admin-scholarship-filter-option">
                            <input
                              type="checkbox"
                              checked={scholarshipFilters.closed}
                              onChange={event => setScholarshipFilters(filters => ({
                                ...filters,
                                closed: event.target.checked
                              }))}
                            />
                            ปิดรับสมัคร
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--navy-900)', fontWeight: 700 }}>
                    รายการประกาศทุนการศึกษา ({matchingScholarships.length} ทุน)
                  </h3>
                  {selectedScholarshipIds.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedScholarshipIds(
                          selectedScholarshipIds.length === scholarships.length ? [] : scholarships.map(sch => sch.id)
                        )}
                      >
                        {selectedScholarshipIds.length === scholarships.length ? 'ยกเลิกเลือกทั้งหมด' : 'เลือกทุนทั้งหมด'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setIsBulkDateModalOpen(true)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        <Calendar size={14} /> ปรับวันเริ่ม–สิ้นสุด ({selectedScholarshipIds.length}/{scholarships.length})
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setIsBulkTermModalOpen(true)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        <Calendar size={14} /> ปรับภาคการศึกษา ({selectedScholarshipIds.length}/{scholarships.length})
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 2 Layers of Scholarships like Main Page */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                {/* ทุนการศึกษาภายใน (Internal Scholarships) */}
                {(!hasScopeFilter || scholarshipFilters.internal) && (
                <div className="scope-block internal">
                  <div className="scope-block-header" style={{ alignItems: 'center', marginBottom: 16, paddingBottom: 16 }}>
                    <span className="scope-block-badge internal" style={{ margin: 0 }}>🏛️ ทุนภายใน</span>

                    <span className="scope-block-badge internal" style={{ margin: 0, fontWeight: 700, minWidth: '32px', textAlign: 'center', justifyContent: 'center' }}>
                      {internalSchs.length}
                    </span>
                  </div>

                  <div className="admin-cards-grid">
                    {internalSchs.length > 0 ? (
                      internalSchs.map(sch => renderSchCard(sch))
                    ) : (
                      <div style={{ gridColumn: '1 / -1', padding: '32px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--surface-ground)', borderRadius: '12px' }}>
                        {hasScholarshipFilters ? 'ไม่พบทุนภายในที่ตรงกับตัวกรอง' : 'ยังไม่มีประกาศทุนภายใน'}
                      </div>
                    )}
                  </div>
                </div>
                )}

                {/* ทุนการศึกษาภายนอก (External Scholarships) */}
                {(!hasScopeFilter || scholarshipFilters.external) && (
                <div className="scope-block external">
                  <div className="scope-block-header" style={{ alignItems: 'center', marginBottom: 16, paddingBottom: 16 }}>
                    <span className="scope-block-badge external" style={{ margin: 0 }}>🌐 ทุนภายนอก</span>

                    <span className="scope-block-badge external" style={{ margin: 0, fontWeight: 700, minWidth: '32px', textAlign: 'center', justifyContent: 'center' }}>
                      {externalSchs.length}
                    </span>
                  </div>

                  <div className="admin-cards-grid">
                    {externalSchs.length > 0 ? (
                      externalSchs.map(sch => renderSchCard(sch))
                    ) : (
                      <div style={{ gridColumn: '1 / -1', padding: '32px', textAlign: 'center', color: 'var(--text-muted)', background: 'var(--surface-ground)', borderRadius: '12px' }}>
                        {hasScholarshipFilters ? 'ไม่พบทุนภายนอกที่ตรงกับตัวกรอง' : 'ยังไม่มีประกาศทุนภายนอก'}
                      </div>
                    )}
                  </div>
                </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* TAB 3: NEWS & ANNOUNCEMENTS CMS */}
        {activeTab === 'news' && (
          <div className="admin-tab-pane admin-news-pane">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--navy-900)', fontWeight: 700 }}>
                  ข่าวสารและประกาศ ({announcements.length} รายการ)
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                  จัดการข่าวสาร ประกาศผล และการแจ้งเตือนต่างๆ
                </p>
              </div>

              <button 
                className="btn btn-primary btn-sm"
                onClick={handleOpenNewAnn}
                style={{ display: 'flex', alignItems: 'center', gap: 6, height: 36, padding: '0 14px' }}
              >
                <span>+</span> เพิ่มประกาศ
              </button>
            </div>
            
            <div className="admin-cards-grid">
                {announcements.map((ann) => {
                  let badgeBg = 'var(--math-green-soft, #dcfce7)';
                  let badgeColor = 'var(--math-green-dark, #166534)';
                  let badgeBorder = 'var(--math-green-border, #bbf7d0)';

                  if (ann.tagType === 'warning') {
                    badgeBg = 'var(--warning-bg, #fef3c7)';
                    badgeColor = 'var(--warning, #b45309)';
                    badgeBorder = 'var(--warning-border, #fde68a)';
                  } else if (ann.tag === 'ทุนนวัตกรรม') {
                    badgeBg = 'rgba(232,78,15,0.1)';
                    badgeColor = 'var(--kmutnb-orange, #e65100)';
                    badgeBorder = 'rgba(232,78,15,0.25)';
                  }

                  return (
                    <div
                      key={ann.id}
                      className="admin-ann-box"
                      style={{
                        background: 'var(--surface-card)',
                        borderRadius: '16px',
                        border: '1px solid var(--border-light)',
                        boxShadow: 'var(--shadow-xs)',
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                        transition: 'all 0.2s ease',
                        position: 'relative'
                      }}
                    >
                      {/* Top Accent Strip */}
                      <div style={{
                        height: 5,
                        background: ann.tagType === 'warning' ? 'var(--warning, #f59e0b)' : 'var(--math-green, #10b981)'
                      }} />

                      <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', flex: 1 }}>
                        {/* Header: Tag + Date */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 }}>
                          <span style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '3px 10px',
                            borderRadius: 'var(--radius-full, 9999px)',
                            background: badgeBg,
                            color: badgeColor,
                            border: `1px solid ${badgeBorder}`
                          }}>
                            {ann.tag}
                          </span>
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                            <Calendar size={13} strokeWidth={1.8} style={{ color: 'var(--text-muted)' }} />
                            {ann.date}
                          </span>
                        </div>

                        {/* Title */}
                        <h4 style={{ 
                          margin: '0 0 10px 0', 
                          fontSize: '1.05rem', 
                          fontWeight: 700, 
                          color: 'var(--navy-900)',
                          lineHeight: 1.45,
                          minHeight: '3.1rem',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden'
                        }}>
                          {ann.title}
                        </h4>

                        {/* Summary */}
                        <p style={{ 
                          margin: '0 0 16px 0', 
                          fontSize: '0.86rem', 
                          color: 'var(--navy-600)',
                          lineHeight: 1.6,
                          flex: 1,
                          display: '-webkit-box',
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          minHeight: '4.1rem'
                        }}>
                          {ann.summary}
                        </p>

                        {/* Actions at bottom */}
                        <div style={{ 
                          display: 'flex', 
                          gap: 8, 
                          marginTop: 'auto', 
                          paddingTop: 12, 
                          borderTop: '1px solid var(--border-light)' 
                        }}>
                          <button 
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleOpenEditAnn(ann)}
                            style={{ flex: 1, padding: '7px 0', fontSize: '0.82rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 5 }}
                          >
                            <Pencil size={13} /> แก้ไข
                          </button>
                          <button 
                            className="btn btn-sm"
                            onClick={() => handleDeleteAnn(ann.id, ann.title)}
                            style={{ 
                              padding: '7px 12px', 
                              fontSize: '0.82rem', 
                              color: '#dc2626', 
                              borderColor: '#fca5a5', 
                              background: 'var(--danger-bg)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 5
                            }}
                            title="ลบประกาศนี้"
                          >
                            <Trash2 size={13} /> ลบ
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
        )}

        {/* TAB 4: FAQ & HELP CMS */}
        {activeTab === 'faq' && (
          <div className="admin-tab-pane admin-faq-pane">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--navy-900)' }}>
                  คำถามที่พบบ่อย (FAQ) ({faqs.length} รายการ)
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  จัดการคำถาม-คำตอบเพื่อช่วยเหลือนักศึกษาในการสมัครทุนการศึกษา
                </p>
              </div>
              <button 
                className="btn btn-primary btn-sm"
                onClick={handleOpenNewFaq}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <Plus size={15} strokeWidth={2} />
                <span>เพิ่มคำถาม-คำตอบ</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {faqs.map((faq, index) => (
                <div key={index} className="admin-faq-card" style={{
                  background: 'var(--surface-card)',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: '10px',
                  padding: '16px 20px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 16
                }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, color: 'var(--navy-900)', fontSize: '0.95rem', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <HelpCircle size={16} strokeWidth={1.8} style={{ color: 'var(--navy-600, #475569)', flexShrink: 0 }} />
                      <span>{faq.question}</span>
                    </div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--navy-700)', lineHeight: 1.6 }}>
                      {faq.answer}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button 
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleOpenEditFaq(index, faq)}
                      style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                    >
                      แก้ไข
                    </button>
                    <button 
                      className="btn btn-sm"
                      onClick={() => handleDeleteFaq(index)}
                      style={{ padding: '4px 8px', fontSize: '0.78rem', color: '#dc2626', borderColor: '#fca5a5', background: 'var(--danger-bg)' }}
                    >
                      ลบ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: DOWNLOAD DOCS & PDF CMS */}
        {activeTab === 'downloads' && (
          <div className="admin-tab-pane admin-downloads-pane">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--navy-900)' }}>
                  เอกสารและแบบฟอร์มดาวน์โหลด ({downloads.length} รายการ)
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  จัดการแบบฟอร์มใบสมัคร ประกาศ และเอกสาร PDF ที่แสดงในหน้าหลักของเว็บไซต์
                </p>
              </div>
              <button 
                className="btn btn-primary btn-sm"
                onClick={handleOpenNewDoc}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <Plus size={15} strokeWidth={2} />
                <span>เพิ่มเอกสารใหม่</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {downloads.map((doc) => (
                <div key={doc.id} className="admin-download-card" style={{
                  background: 'var(--surface-card)',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: '10px',
                  padding: '16px 20px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 16
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1 }}>
                    <div style={{
                      width: 42,
                      height: 42,
                      borderRadius: 8,
                      background: 'rgba(239, 68, 68, 0.1)',
                      color: '#dc2626',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      <FileDown size={22} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, color: 'var(--navy-900)', fontSize: '0.95rem', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span>{doc.title}</span>
                        <span style={{
                          fontSize: '0.7rem',
                          padding: '2px 8px',
                          borderRadius: 4,
                          background: '#f1f5f9',
                          color: '#475569',
                          fontWeight: 600
                        }}>
                          {doc.type || 'PDF'} • {doc.size || 'PDF'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.84rem', color: 'var(--navy-700)' }}>
                        {doc.desc || 'ไม่มีคำอธิบายเพิ่มเติม'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button 
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleOpenEditDoc(doc)}
                      style={{ padding: '5px 12px', fontSize: '0.78rem' }}
                    >
                      แก้ไข
                    </button>
                    <button 
                      className="btn btn-sm"
                      onClick={() => handleDeleteDoc(doc.id, doc.title)}
                      style={{ padding: '5px 10px', fontSize: '0.78rem', color: '#dc2626', borderColor: '#fca5a5', background: 'var(--danger-bg)' }}
                    >
                      ลบ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 7: EMAIL DIGEST SETTINGS */}
        {activeTab === 'accounts' && isSystemAdmin && <StaffAccountsPanel />}

        {activeTab === 'email' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <EmailDigestSettingsPanel />
            <StudentResultEmailPanel />
          </div>
        )}

        {/* TAB 6: STUDENT RATINGS & SATISFACTION */}
        {activeTab === 'ratings' && (
          <div className="admin-tab-pane admin-ratings-pane">
            {/* KPI Cards Grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 14,
              marginBottom: 20
            }}>
              {/* Card 1: คะแนนเฉลี่ย */}
              <div style={{
                background: 'var(--surface-card, #ffffff)',
                border: '1px solid var(--border-light, #e2e8f0)',
                borderTop: '3px solid #eab308',
                borderRadius: '10px',
                padding: '16px 18px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--navy-700)' }}>คะแนนเฉลี่ยรวม</span>
                  <div style={{ width: 32, height: 32, borderRadius: '8px', background: '#fef9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ca8a04' }}>
                    <Star size={16} fill="#ca8a04" />
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 8 }}>
                  <span style={{ fontSize: '1.75rem', fontWeight: 800, color: '#854d0e', lineHeight: 1 }}>
                    {ratingStats.average.toFixed(1)}
                  </span>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>/ 5.0</span>
                </div>
                <div style={{ display: 'flex', gap: 2, marginTop: 6, alignItems: 'center' }}>
                  {[1, 2, 3, 4, 5].map(star => (
                    <Star 
                      key={star} 
                      size={13} 
                      fill={star <= Math.round(ratingStats.average) ? '#eab308' : '#e2e8f0'} 
                      color={star <= Math.round(ratingStats.average) ? '#eab308' : '#cbd5e1'} 
                    />
                  ))}
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginLeft: 5 }}>
                    ({ratingStats.total} ผู้ประเมิน)
                  </span>
                </div>
              </div>

              {/* Card 3: ข้อคิดเห็นและข้อเสนอแนะ */}
              <div style={{
                background: 'var(--surface-card, #ffffff)',
                border: '1px solid var(--border-light, #e2e8f0)',
                borderTop: '3px solid #3b82f6',
                borderRadius: '10px',
                padding: '16px 18px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--navy-700)' }}>ข้อเสนอแนะจากนักศึกษา</span>
                  <div style={{ width: 32, height: 32, borderRadius: '8px', background: '#dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
                    <MessageSquare size={16} />
                  </div>
                </div>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#1e40af', marginTop: 8, lineHeight: 1 }}>
                  {ratingStats.totalComments}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 6 }}>
                  ข้อคิดเห็นที่ส่งผ่านระบบการประเมิน
                </div>
              </div>

              {/* Card 4: การกระจายตัวของระดับดาว */}
              <div style={{
                background: 'var(--surface-card, #ffffff)',
                border: '1px solid var(--border-light, #e2e8f0)',
                borderTop: '3px solid var(--math-green, #077b38)',
                borderRadius: '10px',
                padding: '14px 18px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center'
              }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {[5, 4, 3, 2, 1].map(star => {
                    const count = ratingStats.starCounts[star] || 0;
                    const pct = ratingStats.starPercentages[star] || 0;
                    return (
                      <div key={star} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem' }}>
                        <span style={{ width: 30, color: 'var(--navy-800)', fontWeight: 600 }}>{star} ★</span>
                        <div style={{ flex: 1, height: 5, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: star >= 4 ? '#eab308' : (star === 3 ? '#94a3b8' : '#cbd5e1'), borderRadius: 4 }} />
                        </div>
                        <span style={{ width: 24, textAlign: 'right', color: 'var(--text-muted)' }}>{count}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div style={{
              background: 'var(--surface-card, #ffffff)',
              borderRadius: '10px',
              border: '1px solid var(--border-light, #e2e8f0)',
              padding: '12px 16px',
              marginBottom: 16,
              display: 'flex',
              gap: 12,
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--navy-800)', marginRight: 2 }}>
                  ระดับคะแนน:
                </span>
                {[
                  { value: 'all', label: 'ทั้งหมด' },
                  { value: 5, label: '5 ดาว', star: '5' },
                  { value: 4, label: '4 ดาว', star: '4' },
                  { value: 3, label: '3 ดาว', star: '3' },
                  { value: 2, label: '2 ดาว', star: '2' },
                  { value: 1, label: '1 ดาว', star: '1' }
                ].map(item => (
                  <button
                    key={String(item.value)}
                    type="button"
                    onClick={() => setRatingFilterStar(item.value as any)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '16px',
                      border: ratingFilterStar === item.value ? '1px solid #d97706' : '1px solid var(--border-light, #e2e8f0)',
                      background: ratingFilterStar === item.value ? '#fef3c7' : 'transparent',
                      color: ratingFilterStar === item.value ? '#92400e' : 'var(--navy-700)',
                      fontSize: '0.78rem',
                      fontWeight: ratingFilterStar === item.value ? 700 : 500,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {item.value === 'all' ? item.label : (
                      <>
                        {item.label} (<span style={{ color: '#eab308', WebkitTextStroke: '0.4px #ca8a04' }}>★</span> {item.star})
                      </>
                    )}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  value={ratingFilterSch}
                  onChange={(e) => setRatingFilterSch(e.target.value)}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '7px',
                    border: '1px solid var(--border-light, #cbd5e1)',
                    fontSize: '0.8rem',
                    color: 'var(--navy-800)',
                    background: '#ffffff',
                    cursor: 'pointer',
                    outline: 'none',
                    maxWidth: '200px'
                  }}
                >
                  <option value="all">ทุกทุนการศึกษา</option>
                  {scholarships.map(sch => (
                    <option key={sch.id} value={sch.id}>{sch.title}</option>
                  ))}
                </select>

                <div style={{ position: 'relative', minWidth: '200px' }}>
                  <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    placeholder="ค้นหาชื่อ, รหัส, ข้อคิดเห็น..."
                    value={ratingSearchTerm}
                    onChange={(e) => setRatingSearchTerm(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '6px 10px 6px 30px',
                      borderRadius: '7px',
                      border: '1px solid var(--border-light, #cbd5e1)',
                      fontSize: '0.8rem',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Student Ratings & Feedback Cards List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {filteredRatedApps.length === 0 ? (
                <div style={{
                  padding: '40px 20px',
                  textAlign: 'center',
                  background: 'var(--surface-card, #ffffff)',
                  borderRadius: '10px',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  color: 'var(--text-muted)'
                }}>
                  <div style={{ fontSize: '1.8rem', marginBottom: 6 }}>⭐</div>
                  <div style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--navy-900)', marginBottom: 2 }}>
                    ไม่พบข้อมูลการประเมินที่ตรงกับเงื่อนไข
                  </div>
                  <p style={{ margin: 0, fontSize: '0.82rem' }}>ลองปรับเปลี่ยนระดับดาวหรือคำค้นหา</p>
                </div>
              ) : (
                filteredRatedApps.map((app) => (
                  <div 
                    key={app.trackingId}
                    style={{
                      background: 'var(--surface-card, #ffffff)',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light, #e2e8f0)',
                      padding: '14px 18px',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      transition: 'transform 0.15s ease, box-shadow 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                      {/* Student Info */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{
                          width: 38,
                          height: 38,
                          borderRadius: '50%',
                          background: 'linear-gradient(135deg, #077b38, #059669)',
                          color: '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '0.88rem',
                          flexShrink: 0
                        }}>
                          {app.fullName.replace(/^(นาย|นางสาว|นาง)\s*/, '').charAt(0)}
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--navy-900)' }}>
                              {app.fullName}
                            </span>
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                              ({app.studentId})
                            </span>
                            <span style={{
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              padding: '2px 7px',
                              borderRadius: '10px',
                              background: '#f1f5f9',
                              color: '#475569'
                            }}>
                              {app.major} • {app.year}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--math-green-dark, #065f46)', fontWeight: 600, marginTop: 3 }}>
                            🎓 {app.scholarshipName}
                          </div>
                        </div>
                      </div>

                      {/* Rating & Date */}
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                          {[1, 2, 3, 4, 5].map(star => (
                            <Star 
                              key={star} 
                              size={15} 
                              fill={star <= app.rating ? '#eab308' : '#e2e8f0'} 
                              color={star <= app.rating ? '#eab308' : '#cbd5e1'} 
                            />
                          ))}
                          <span style={{
                            marginLeft: 5,
                            fontWeight: 800,
                            fontSize: '0.84rem',
                            color: '#92400e',
                            background: '#fef3c7',
                            padding: '1px 6px',
                            borderRadius: '8px'
                          }}>
                            {app.rating}.0
                          </span>
                        </div>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          ยื่นเมื่อ {formatThaiDate(app.submissionDate)}
                        </span>
                      </div>
                    </div>

                    {/* Student Comment Box */}
                    <div style={{
                      background: '#f8fafc',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      padding: '10px 14px',
                      display: 'flex',
                      gap: 8,
                      alignItems: 'flex-start'
                    }}>
                      <MessageSquare size={15} color="#64748b" style={{ flexShrink: 0, marginTop: 2 }} />
                      <div style={{ flex: 1 }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 1 }}>
                          ข้อคิดเห็น / ข้อเสนอแนะ:
                        </span>
                        <p style={{ margin: 0, fontSize: '0.84rem', color: app.comment ? 'var(--navy-900)' : 'var(--text-muted)', fontStyle: app.comment ? 'normal' : 'italic', lineHeight: 1.4 }}>
                          {app.comment ? `“${app.comment}”` : 'ผู้สมัครไม่ได้ระบุข้อเสนอแนะเพิ่มเติม'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenReview(app)}
                        style={{
                          background: '#ffffff',
                          border: '1px solid var(--border-light, #cbd5e1)',
                          borderRadius: '6px',
                          padding: '3px 8px',
                          fontSize: '0.75rem',
                          color: 'var(--navy-700)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          flexShrink: 0
                        }}
                        title="ดูใบสมัครเต็ม"
                      >
                        <Eye size={12} />
                        <span>ดูใบสมัคร</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

      </div>

      {/* MODAL: VIEW / EDIT APPLICATION DATA */}
      {isReviewModalOpen && selectedApp && appEditData && (
        <div className="modal-backdrop open" style={{ zIndex: 2000 }}>
          <div className="modal-card" style={{ maxWidth: 920, width: '95%', maxHeight: '92vh', display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.18)', background: '#ffffff' }}>
            {/* Minimal Header */}
            <div style={{
              flexShrink: 0,
              padding: '18px 24px',
              background: '#ffffff',
              borderBottom: '1px solid #f1f5f9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: '1.18rem', color: 'var(--navy-900)', fontWeight: 700 }}>
                    {isEditMode ? 'แก้ไขข้อมูลใบสมัคร' : 'ดูข้อมูลใบสมัคร'}
                  </h3>
                  <span style={{ fontSize: '0.8rem', padding: '2px 8px', borderRadius: '6px', background: '#f1f5f9', color: '#475569', fontWeight: 600, fontFamily: 'monospace' }}>
                    #{selectedApp.trackingId}
                  </span>
                  <select
                    value={reviewStatus}
                    disabled={isReadOnly}
                    onChange={(e) => setReviewStatus(e.target.value as ApplicationStatus)}
                    style={{
                      fontSize: '0.8rem',
                      padding: '4px 10px',
                      borderRadius: '8px',
                      border: '1px solid',
                      borderColor: reviewStatus === 'approved' ? '#86efac' : reviewStatus === 'rejected' ? '#fca5a5' : reviewStatus === 'interview' ? '#ddd6fe' : '#93c5fd',
                      background: reviewStatus === 'approved' ? '#f0fdf4' : reviewStatus === 'rejected' ? '#fef2f2' : reviewStatus === 'interview' ? '#f5f3ff' : '#eff6ff',
                      color: reviewStatus === 'approved' ? '#047857' : reviewStatus === 'rejected' ? '#b91c1c' : reviewStatus === 'interview' ? '#6d28d9' : '#1d4ed8',
                      fontWeight: 600,
                      cursor: 'pointer',
                      outline: 'none'
                    }}
                    title="คลิกเพื่อเปลี่ยนสถานะใบสมัคร"
                  >
                    <option value="submitted">รอตรวจสอบ</option>
                    <option value="interview">รอสัมภาษณ์</option>
                    <option value="approved">อนุมัติทุนการศึกษา</option>
                    <option value="rejected">ไม่ผ่านการพิจารณา</option>
                  </select>
                </div>
                <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 4, display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span>{appEditData.fullName} • รหัส {appEditData.studentId} • ทุน: {selectedApp.scholarshipName}</span>
                  {appEditData.systemRating > 0 && (
                    <span style={{ color: '#eab308', display: 'inline-flex', alignItems: 'center', gap: '2px', background: '#fffbeb', padding: '2px 8px', borderRadius: '12px', border: '1px solid #fef08a', fontSize: '0.75rem' }} title={`คะแนนความพึงพอใจ: ${appEditData.systemRating}/5`}>
                      {[...Array(5)].map((_, i) => (
                        <span key={i} style={{ color: i < appEditData.systemRating ? '#eab308' : '#cbd5e1', fontSize: '1rem', lineHeight: 1 }}>★</span>
                      ))}
                    </span>
                  )}
                </div>
                {appEditData.systemComment && (
                  <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: 8, background: '#f8fafc', padding: '8px 12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <strong>ข้อเสนอแนะ:</strong> {appEditData.systemComment}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => handlePrintApplications(selectedApp.trackingId)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: '8px',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: 'var(--navy-800, #1e293b)'
                  }}
                  title="พิมพ์ใบสมัครนี้"
                >
                  <Printer size={14} />
                  <span>พิมพ์ใบสมัคร</span>
                </button>

                {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => setIsEditMode(!isEditMode)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 14px',
                    borderRadius: '8px',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    border: isEditMode ? '1px solid var(--math-green, #077b38)' : '1px solid #cbd5e1',
                    background: isEditMode ? '#f0fdf4' : '#ffffff',
                    color: isEditMode ? 'var(--math-green, #077b38)' : 'var(--navy-800, #1e293b)'
                  }}
                  title={isEditMode ? 'สลับเป็นโหมดดูข้อมูล' : 'แก้ไขข้อมูลใบสมัคร'}
                >
                  <Pencil size={14} />
                  <span>{isEditMode ? 'กำลังแก้ไข' : 'แก้ไข'}</span>
                </button>
                )}

                <button 
                  type="button"
                  className="modal-close-btn" 
                  onClick={() => setIsReviewModalOpen(false)}
                  style={{ fontSize: '1.4rem', background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', lineHeight: 1 }}
                >
                  &times;
                </button>
              </div>
            </div>

            {/* Minimal Step Navigation Tabs */}
            <div style={{
              display: 'flex',
              flexShrink: 0,
              alignItems: 'stretch',
              background: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              overflowX: 'auto',
              overflowY: 'hidden',
              padding: '0 20px'
            }}>
              {[
                { id: 1, label: '1. ข้อมูลส่วนตัว & การศึกษา' },
                { id: 2, label: '2. ข้อมูลครอบครัว & การกู้ยืม' },
                { id: 3, label: '3. ประวัติทุน' },
                { id: 4, label: '4. กิจกรรม & เหตุผลความจำเป็น' }
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAppModalTab(tab.id)}
                  style={{
                    padding: '12px 18px 11px',
                    flexShrink: 0,
                    lineHeight: 1.5,
                    border: 'none',
                    borderBottom: appModalTab === tab.id ? '2.5px solid var(--math-green, #077b38)' : '2.5px solid transparent',
                    background: 'transparent',
                    color: appModalTab === tab.id ? 'var(--math-green, #077b38)' : '#64748b',
                    fontWeight: appModalTab === tab.id ? 700 : 500,
                    fontSize: '0.86rem',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Form Body */}
            <form onSubmit={handleSaveReview} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <fieldset disabled={!isEditMode} style={{ border: 'none', padding: 0, margin: 0, display: 'contents' }}>
                <div ref={reviewScrollRef} style={{ flex: 1, overflowY: 'auto', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
                  {/* TAB 1: ข้อมูลส่วนตัวและการศึกษา */}
                  {appModalTab === 1 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                        {/* Photo Box */}
                        <div style={{ width: 140, textAlign: 'center' }}>
                          <div style={{
                            width: 140,
                            height: 170,
                            borderRadius: '12px',
                            border: isEditMode ? '2px dashed #cbd5e1' : '1px solid #e2e8f0',
                            background: '#f8fafc',
                            overflow: 'hidden',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            position: 'relative'
                          }}>
                            {appProfilePhoto ? (
                              <img src={appProfilePhoto} alt="Student" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>ไม่มีรูปถ่าย</div>
                            )}
                          </div>
                          {isEditMode && (
                            <>
                              <label style={{
                                display: 'inline-block',
                                marginTop: 8,
                                padding: '4px 10px',
                                background: '#e2e8f0',
                                color: '#334155',
                                borderRadius: '6px',
                                fontSize: '0.76rem',
                                cursor: 'pointer',
                                fontWeight: 600
                              }}>
                                เปลี่ยนรูป
                                <input
                                  type="file"
                                  accept="image/*"
                                  style={{ display: 'none' }}
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      const compressed = await compressImage(file);
                                      setAppProfilePhoto(compressed);
                                    }
                                  }}
                                />
                              </label>
                              {appProfilePhoto && (
                                <button
                                  type="button"
                                  onClick={() => setAppProfilePhoto(null)}
                                  style={{ display: 'block', margin: '4px auto 0', background: 'none', border: 'none', color: '#dc2626', fontSize: '0.72rem', cursor: 'pointer' }}
                                >
                                  ลบรูป
                                </button>
                              )}
                            </>
                          )}
                        </div>

                      {/* Top Form Fields */}
                      <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                            ทุนการศึกษาที่สมัคร *
                          </label>
                          <select
                            className="form-input-light"
                            value={appEditData.scholarshipId}
                            onChange={(e) => setAppEditData({ ...appEditData, scholarshipId: e.target.value })}
                            required
                          >
                            {scholarships.map(s => (
                              <option key={s.id} value={s.id}>{s.title} ({s.amount})</option>
                            ))}
                          </select>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                              ชื่อ-นามสกุล (พร้อมคำนำหน้า) *
                            </label>
                            <input
                              type="text"
                              className="form-input-light"
                              value={appEditData.fullName}
                              onChange={(e) => setAppEditData({ ...appEditData, fullName: e.target.value })}
                              required
                            />
                          </div>

                          <div className="form-group" style={{ marginBottom: 0 }}>
                            <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                              รหัสนักศึกษา (13 หลัก) *
                            </label>
                            <input
                              type="text"
                              className="form-input-light"
                              value={appEditData.studentId}
                              maxLength={13}
                              onChange={(e) => setAppEditData({ ...appEditData, studentId: e.target.value })}
                              required
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Secondary Student Info Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                          ชื่อเล่น
                        </label>
                        <input
                          type="text"
                          className="form-input-light"
                          value={appEditData.nickname || ''}
                          onChange={(e) => setAppEditData({ ...appEditData, nickname: e.target.value })}
                        />
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                          เบอร์โทรศัพท์ติดต่อ *
                        </label>
                        <input
                          type="tel"
                          className="form-input-light"
                          value={appEditData.phone}
                          onChange={(e) => setAppEditData({ ...appEditData, phone: e.target.value })}
                          required
                        />
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                          สาขาวิชา *
                        </label>
                        <select
                          className="form-input-light"
                          value={appEditData.major}
                          onChange={(e) => setAppEditData({ ...appEditData, major: e.target.value })}
                          required
                        >
                          <option value="วท.บ. คณิตศาสตร์ประยุกต์ (MA) - โครงการปกติ">วท.บ. คณิตศาสตร์ประยุกต์ (MA) - โครงการปกติ</option>
                          <option value="วท.บ. คณิตศาสตร์ประยุกต์ (MA) - โครงการสมทบพิเศษ">วท.บ. คณิตศาสตร์ประยุกต์ (MA) - โครงการสมทบพิเศษ</option>
                          <option value="วท.บ. คณิตศาสตร์เชิงคอมพิวเตอร์ (MC) - โครงการปกติ">วท.บ. คณิตศาสตร์เชิงคอมพิวเตอร์ (MC) - โครงการปกติ</option>
                          <option value="วท.บ. คณิตศาสตร์เชิงคอมพิวเตอร์ (MC) - โครงการสมทบพิเศษ">วท.บ. คณิตศาสตร์เชิงคอมพิวเตอร์ (MC) - โครงการสมทบพิเศษ</option>
                        </select>
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                          ระดับชั้นปี *
                        </label>
                        <select
                          className="form-input-light"
                          value={appEditData.year}
                          onChange={(e) => setAppEditData({ ...appEditData, year: e.target.value })}
                          required
                        >
                          <option value="ปี 1">ชั้นปีที่ 1</option>
                          <option value="ปี 2">ชั้นปีที่ 2</option>
                          <option value="ปี 3">ชั้นปีที่ 3</option>
                          <option value="ปี 4">ชั้นปีที่ 4</option>
                        </select>
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                          เกรดเฉลี่ยสะสม (GPAX) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="4"
                          className="form-input-light"
                          value={appEditData.gpax}
                          onChange={(e) => setAppEditData({ ...appEditData, gpax: e.target.value })}
                          required
                        />
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                          อีเมลมหาวิทยาลัย *
                        </label>
                        <input
                          type="email"
                          className="form-input-light"
                          value={appEditData.email}
                          onChange={(e) => setAppEditData({ ...appEditData, email: e.target.value })}
                          required
                        />
                      </div>
                    </div>

                    {/* Address Section */}
                    <div style={{ background: '#f8fafc', padding: 18, borderRadius: 12, border: '1px solid #e2e8f0', marginTop: 10 }}>
                      <h4 style={{ margin: '0 0 12px 0', fontSize: '0.92rem', color: 'var(--navy-900)' }}>
                        ที่อยู่ตามบัตรประจำตัวประชาชน *
                      </h4>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>บ้านเลขที่ *</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.idCardAddress.houseNo}
                            onChange={(e) => setAppEditData({
                              ...appEditData,
                              idCardAddress: { ...appEditData.idCardAddress, houseNo: e.target.value },
                              ...(appEditData.isIdCardAddress ? { address: { ...appEditData.address, houseNo: e.target.value } } : {})
                            })}
                            required
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>หมู่</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.idCardAddress.moo}
                            onChange={(e) => setAppEditData({
                              ...appEditData,
                              idCardAddress: { ...appEditData.idCardAddress, moo: e.target.value },
                              ...(appEditData.isIdCardAddress ? { address: { ...appEditData.address, moo: e.target.value } } : {})
                            })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>ซอย</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.idCardAddress.soi}
                            onChange={(e) => setAppEditData({
                              ...appEditData,
                              idCardAddress: { ...appEditData.idCardAddress, soi: e.target.value },
                              ...(appEditData.isIdCardAddress ? { address: { ...appEditData.address, soi: e.target.value } } : {})
                            })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>ถนน</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.idCardAddress.road}
                            onChange={(e) => setAppEditData({
                              ...appEditData,
                              idCardAddress: { ...appEditData.idCardAddress, road: e.target.value },
                              ...(appEditData.isIdCardAddress ? { address: { ...appEditData.address, road: e.target.value } } : {})
                            })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>ตำบล/แขวง *</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.idCardAddress.subDistrict}
                            onChange={(e) => setAppEditData({
                              ...appEditData,
                              idCardAddress: { ...appEditData.idCardAddress, subDistrict: e.target.value },
                              ...(appEditData.isIdCardAddress ? { address: { ...appEditData.address, subDistrict: e.target.value } } : {})
                            })}
                            required
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>อำเภอ/เขต *</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.idCardAddress.district}
                            onChange={(e) => setAppEditData({
                              ...appEditData,
                              idCardAddress: { ...appEditData.idCardAddress, district: e.target.value },
                              ...(appEditData.isIdCardAddress ? { address: { ...appEditData.address, district: e.target.value } } : {})
                            })}
                            required
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>จังหวัด *</label>
                          <select
                            className="form-input-light"
                            value={appEditData.idCardAddress.province}
                            onChange={(e) => setAppEditData({
                              ...appEditData,
                              idCardAddress: { ...appEditData.idCardAddress, province: e.target.value },
                              ...(appEditData.isIdCardAddress ? { address: { ...appEditData.address, province: e.target.value } } : {})
                            })}
                            required
                          >
                            {PROVINCES.map(p => <option key={p} value={p}>{p}</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>รหัสไปรษณีย์ *</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.idCardAddress.zipCode}
                            onChange={(e) => setAppEditData({
                              ...appEditData,
                              idCardAddress: { ...appEditData.idCardAddress, zipCode: e.target.value },
                              ...(appEditData.isIdCardAddress ? { address: { ...appEditData.address, zipCode: e.target.value } } : {})
                            })}
                            required
                          />
                        </div>
                      </div>

                      <div style={{ marginTop: 14 }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', color: '#334155', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={appEditData.isIdCardAddress}
                            onChange={(e) => {
                              const isChecked = e.target.checked;
                              setAppEditData({
                                ...appEditData,
                                isIdCardAddress: isChecked,
                                address: isChecked ? { ...appEditData.idCardAddress } : { ...appEditData.address }
                              });
                            }}
                          />
                          <span>ที่อยู่ปัจจุบันตรงกับที่อยู่ตามบัตรประชาชน</span>
                        </label>
                      </div>

                      {!appEditData.isIdCardAddress && (
                        <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px dashed #cbd5e1' }}>
                          <h4 style={{ margin: '0 0 12px 0', fontSize: '0.92rem', color: 'var(--navy-900)' }}>
                            ที่อยู่ปัจจุบัน *
                          </h4>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
                            <div>
                              <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>บ้านเลขที่ *</label>
                              <input
                                type="text"
                                className="form-input-light"
                                value={appEditData.address.houseNo}
                                onChange={(e) => setAppEditData({ ...appEditData, address: { ...appEditData.address, houseNo: e.target.value } })}
                                required
                              />
                            </div>
                            <div>
                              <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>หมู่</label>
                              <input
                                type="text"
                                className="form-input-light"
                                value={appEditData.address.moo}
                                onChange={(e) => setAppEditData({ ...appEditData, address: { ...appEditData.address, moo: e.target.value } })}
                              />
                            </div>
                            <div>
                              <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>ซอย</label>
                              <input
                                type="text"
                                className="form-input-light"
                                value={appEditData.address.soi}
                                onChange={(e) => setAppEditData({ ...appEditData, address: { ...appEditData.address, soi: e.target.value } })}
                              />
                            </div>
                            <div>
                              <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>ถนน</label>
                              <input
                                type="text"
                                className="form-input-light"
                                value={appEditData.address.road}
                                onChange={(e) => setAppEditData({ ...appEditData, address: { ...appEditData.address, road: e.target.value } })}
                              />
                            </div>
                            <div>
                              <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>ตำบล/แขวง *</label>
                              <input
                                type="text"
                                className="form-input-light"
                                value={appEditData.address.subDistrict}
                                onChange={(e) => setAppEditData({ ...appEditData, address: { ...appEditData.address, subDistrict: e.target.value } })}
                                required
                              />
                            </div>
                            <div>
                              <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>อำเภอ/เขต *</label>
                              <input
                                type="text"
                                className="form-input-light"
                                value={appEditData.address.district}
                                onChange={(e) => setAppEditData({ ...appEditData, address: { ...appEditData.address, district: e.target.value } })}
                                required
                              />
                            </div>
                            <div>
                              <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>จังหวัด *</label>
                              <select
                                className="form-input-light"
                                value={appEditData.address.province}
                                onChange={(e) => setAppEditData({ ...appEditData, address: { ...appEditData.address, province: e.target.value } })}
                                required
                              >
                                {PROVINCES.map(p => <option key={p} value={p}>{p}</option>)}
                              </select>
                            </div>
                            <div>
                              <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>รหัสไปรษณีย์ *</label>
                              <input
                                type="text"
                                className="form-input-light"
                                value={appEditData.address.zipCode}
                                onChange={(e) => setAppEditData({ ...appEditData, address: { ...appEditData.address, zipCode: e.target.value } })}
                                required
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 2: ข้อมูลครอบครัว & การกู้ยืม */}
                {appModalTab === 2 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    {/* Father Info */}
                    <div style={{ background: '#f8fafc', padding: 18, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                      <h4 style={{ margin: '0 0 12px 0', fontSize: '0.92rem', color: 'var(--navy-900)' }}>
                        ข้อมูลบิดา
                      </h4>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>ชื่อ-นามสกุลบิดา</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.fatherName}
                            onChange={(e) => setAppEditData({ ...appEditData, fatherName: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>เบอร์โทรศัพท์บิดา</label>
                          <input
                            type="tel"
                            className="form-input-light"
                            value={appEditData.fatherPhone}
                            onChange={(e) => setAppEditData({ ...appEditData, fatherPhone: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>อาชีพบิดา</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.fatherJob}
                            onChange={(e) => setAppEditData({ ...appEditData, fatherJob: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>รายได้บิดา (บาท/เดือน)</label>
                          <input
                            type="number"
                            className="form-input-light"
                            value={appEditData.fatherIncome}
                            onChange={(e) => setAppEditData({ ...appEditData, fatherIncome: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>สถานะการมีชีวิต</label>
                          <select
                            className="form-input-light"
                            value={appEditData.fatherAlive}
                            onChange={(e) => setAppEditData({ ...appEditData, fatherAlive: e.target.value as 'alive' | 'deceased' })}
                          >
                            <option value="alive">ยังมีชีวิตอยู่</option>
                            <option value="deceased">ถึงแก่กรรม</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Mother Info */}
                    <div style={{ background: '#f8fafc', padding: 18, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                      <h4 style={{ margin: '0 0 12px 0', fontSize: '0.92rem', color: 'var(--navy-900)' }}>
                        ข้อมูลมารดา
                      </h4>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>ชื่อ-นามสกุลมารดา</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.motherName}
                            onChange={(e) => setAppEditData({ ...appEditData, motherName: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>เบอร์โทรศัพท์มารดา</label>
                          <input
                            type="tel"
                            className="form-input-light"
                            value={appEditData.motherPhone}
                            onChange={(e) => setAppEditData({ ...appEditData, motherPhone: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>อาชีพมารดา</label>
                          <input
                            type="text"
                            className="form-input-light"
                            value={appEditData.motherJob}
                            onChange={(e) => setAppEditData({ ...appEditData, motherJob: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>รายได้มารดา (บาท/เดือน)</label>
                          <input
                            type="number"
                            className="form-input-light"
                            value={appEditData.motherIncome}
                            onChange={(e) => setAppEditData({ ...appEditData, motherIncome: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>สถานะการมีชีวิต</label>
                          <select
                            className="form-input-light"
                            value={appEditData.motherAlive}
                            onChange={(e) => setAppEditData({ ...appEditData, motherAlive: e.target.value as 'alive' | 'deceased' })}
                          >
                            <option value="alive">ยังมีชีวิตอยู่</option>
                            <option value="deceased">ถึงแก่กรรม</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Family Status & Income */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                          สถานภาพของบิดามารดา
                        </label>
                        <select
                          className="form-input-light"
                          value={appEditData.parentsRelation}
                          onChange={(e) => setAppEditData({ ...appEditData, parentsRelation: e.target.value as 'together' | 'divorced' | 'other' })}
                        >
                          <option value="together">บิดามารดาอยู่ด้วยกัน</option>
                          <option value="divorced">หย่าร้าง / แยกกันอยู่</option>
                          <option value="other">บิดาหรือมารดาถึงแก่กรรม / อื่นๆ</option>
                        </select>
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                          รายได้ครอบครัวรวม (บาท/ปี)
                        </label>
                        <input
                          type="number"
                          className="form-input-light"
                          value={appEditData.familyIncome}
                          onChange={(e) => setAppEditData({ ...appEditData, familyIncome: e.target.value })}
                        />
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                          จำนวนพี่น้องร่วมบิดามารดา (คน)
                        </label>
                        <input
                          type="number"
                          className="form-input-light"
                          value={appEditData.siblings}
                          onChange={(e) => setAppEditData({ ...appEditData, siblings: e.target.value })}
                        />
                      </div>
                    </div>

                    {/* Sponsor & Loan */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                          การกู้ยืมเงินเพื่อการศึกษา
                        </label>
                        <select
                          className="form-input-light"
                          value={appEditData.loanStatus}
                          onChange={(e) => setAppEditData({ ...appEditData, loanStatus: e.target.value as 'none' | 'กยศ' })}
                        >
                          <option value="none">ไม่ได้กู้ยืมเงิน</option>
                          <option value="กยศ">กู้ยืมกองทุน กยศ.</option>
                        </select>
                      </div>

                      {appEditData.loanStatus !== 'none' && (
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--navy-800)', marginBottom: 4, display: 'block' }}>
                            จำนวนเงินที่กู้ยืม (บาท/ภาคเรียน)
                          </label>
                          <input
                            type="number"
                            className="form-input-light"
                            value={appEditData.loanAmount}
                            onChange={(e) => setAppEditData({ ...appEditData, loanAmount: e.target.value })}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3: ประวัติทุน (อ่านอย่างเดียว) */}
                {appModalTab === 3 && (
                  <section aria-labelledby="application-award-history-title" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div>
                      <h4 id="application-award-history-title" style={{ margin: 0, fontSize: '1rem', color: 'var(--navy-900)' }}>
                        ทุนที่เคยได้รับ ({selectedStudentAwards.length})
                      </h4>
                      <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        ประวัติทุนที่อนุมัติแล้ว ไม่สามารถแก้ไขได้จากหน้านี้
                      </p>
                    </div>
                    {selectedStudentAwards.length === 0 ? (
                      <div role="status" style={{ padding: '16px', borderRadius: 10, background: '#f8fafc', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                        ยังไม่มีประวัติการได้รับทุน
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {selectedStudentAwards.map(app => (
                          <article
                            key={app.trackingId}
                            style={{ border: '1px solid #a7f3d0', borderLeft: '4px solid #059669', borderRadius: 12, padding: '14px 16px', background: '#f0fdf4' }}
                          >
                            <h5 style={{ margin: 0, fontSize: '0.92rem', color: '#065f46' }}>{app.scholarshipName}</h5>
                            <div style={{ marginTop: 6, display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                              <span>วันที่อนุมัติ {app.awardDate ? formatThaiDate(app.awardDate.slice(0, 10)) : 'ไม่ระบุวันที่'}</span>
                              <span>เลขติดตาม {app.trackingId}</span>
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* TAB 4: กิจกรรม & เหตุผลความจำเป็น */}
                {appModalTab === 4 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    {/* Part-time & Volunteer */}
                    <div style={{ background: '#f8fafc', padding: 18, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                        <input
                          type="checkbox"
                          id="partTimeCheck"
                          checked={appEditData.hasPartTimeJob}
                          onChange={(e) => setAppEditData({ ...appEditData, hasPartTimeJob: e.target.checked })}
                        />
                        <label htmlFor="partTimeCheck" style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)', cursor: 'pointer' }}>
                          มีการทำงานพิเศษ / งานพาร์ทไทม์ (Part-time)
                        </label>
                      </div>

                      {appEditData.hasPartTimeJob && (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                          <div>
                            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>อาชีพงานพิเศษ</label>
                            <input
                              type="text"
                              className="form-input-light"
                              value={appEditData.partTimeJobLocation}
                              onChange={(e) => setAppEditData({ ...appEditData, partTimeJobLocation: e.target.value })}
                            />
                          </div>
                          <div>
                            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>รายได้พิเศษ (บาท/เดือน)</label>
                            <input
                              type="number"
                              className="form-input-light"
                              value={appEditData.partTimeJobIncome}
                              onChange={(e) => setAppEditData({ ...appEditData, partTimeJobIncome: e.target.value })}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Activities List: ชื่อ บทบาท รายละเอียด รูปภาพ (สูงสุด 3) */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                        <label style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--navy-900)' }}>
                          กิจกรรมและจิตอาสา
                        </label>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {(appEditData.activityList || []).length}/{MAX_ACTIVITIES} กิจกรรม
                        </span>
                      </div>
                      {(appEditData.activityList || []).length === 0 && appEditData.activities ? (
                        <div style={{ padding: 12, background: '#f8fafc', borderRadius: 8, fontSize: '0.86rem', color: 'var(--navy-800)', marginBottom: isEditMode ? 10 : 0 }}>
                          {appEditData.activities}{appEditData.activityRole ? ` (${appEditData.activityRole})` : ''}
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>ข้อมูลกิจกรรมแบบเดิม (ก่อนมีระบบแนบรูป)</div>
                        </div>
                      ) : null}
                      {(isEditMode || (appEditData.activityList || []).length > 0 || !appEditData.activities) && (
                        <ActivityListEditor
                          value={appEditData.activityList || []}
                          readOnly={!isEditMode}
                          onChange={(next) => setAppEditData({ ...appEditData, activityList: next })}
                          onError={(message) => showToast(message, 'warning')}
                        />
                      )}
                    </div>

                    {/* Reasons List (Add / Edit / Delete) */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                        <label style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--navy-900)' }}>
                          เหตุผลความจำเป็นในการขอรับทุนการศึกษา
                        </label>
                        {isEditMode && (
                          <button
                            type="button"
                            onClick={() => {
                              const current = appEditData.reasonsList || [];
                              setAppEditData({
                                ...appEditData,
                                reasonsList: [...current, '']
                              });
                            }}
                            style={{
                              padding: '4px 12px',
                              borderRadius: '6px',
                              border: '1px solid var(--math-green, #077b38)',
                              background: '#f0fdf4',
                              color: 'var(--math-green)',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4
                            }}
                          >
                            <Plus size={14} />
                            <span>เพิ่มเหตุผล</span>
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {(!appEditData.reasonsList || appEditData.reasonsList.length === 0) ? (
                          <div style={{ padding: 14, textAlign: 'center', background: '#f8fafc', borderRadius: 8, color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                            {isEditMode ? 'ยังไม่มีรายการเหตุผล (กดปุ่ม "+ เพิ่มเหตุผล" เพื่อเพิ่มข้อความ)' : 'ไม่มีข้อมูลเหตุผล'}
                          </div>
                        ) : (
                          appEditData.reasonsList.map((reasonText, idx) => (
                            <div key={idx} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', width: 20 }}>
                                {idx + 1}.
                              </span>
                              <input
                                type="text"
                                className="form-input-light"
                                placeholder="ระบุเหตุผลความจำเป็น เช่น ครอบครัวมีภาระค่าใช้จ่ายสูง..."
                                value={reasonText}
                                onChange={(e) => {
                                  const next = [...(appEditData.reasonsList || [])];
                                  next[idx] = e.target.value;
                                  setAppEditData({ ...appEditData, reasonsList: next });
                                }}
                                style={{ flex: 1 }}
                              />
                              {isEditMode && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = (appEditData.reasonsList || []).filter((_, i) => i !== idx);
                                    setAppEditData({ ...appEditData, reasonsList: next });
                                  }}
                                  style={{
                                    width: 32,
                                    height: 32,
                                    border: '1px solid #fca5a5',
                                    background: '#fef2f2',
                                    color: '#dc2626',
                                    borderRadius: 6,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                  }}
                                  title="ลบข้อนี้"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}

              </div>
              </fieldset>

              {/* Modal Footer */}
              <div style={{
                padding: '14px 24px',
                borderTop: '1px solid #f1f5f9',
                background: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12
              }}>
                {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleDeleteCurrentApp}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: '1px solid #fecaca',
                    background: '#fef2f2',
                    color: '#dc2626',
                    fontWeight: 600,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    transition: 'all 0.15s ease'
                  }}
                  title="ลบใบสมัครนี้ออกจากระบบ"
                >
                  <Trash2 size={14} />
                  <span>ลบใบสมัครนี้</span>
                </button>
                )}

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      if (isEditMode) {
                        setIsEditMode(false);
                      } else {
                        setIsReviewModalOpen(false);
                      }
                    }}
                    style={{ padding: '8px 20px', fontSize: '0.86rem' }}
                  >
                    {isEditMode ? 'ยกเลิก' : 'ปิด'}
                  </button>
                  {!isReadOnly && (
                  <button
                    type="submit"
                    className="btn btn-primary"
                    style={{
                      padding: '8px 24px',
                      fontSize: '0.86rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      background: 'var(--math-green, #077b38)',
                      borderColor: 'var(--math-green, #077b38)'
                    }}
                  >
                    <Check size={16} strokeWidth={2.2} />
                    <span>บันทึก</span>
                  </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {isBulkDateModalOpen && (
        <div className="modal-backdrop open">
          <div className="modal-card announcement-modal" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: '1.2rem' }}>ปรับวันรับสมัคร</h3>
              <button type="button" className="modal-close-btn" onClick={() => setIsBulkDateModalOpen(false)} aria-label="ปิด">&times;</button>
            </div>
            <form onSubmit={handleApplyBulkScholarshipDates}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  กำลังปรับวันรับสมัครให้ทุนที่เลือก {selectedScholarshipIds.length} รายการ
                </p>
                <div className="form-group">
                  <label htmlFor="bulk-scholarship-start-date">วันเริ่มรับสมัคร</label>
                  <input
                    id="bulk-scholarship-start-date"
                    type="date"
                    className="form-input-light"
                    value={bulkStartDate}
                    onChange={event => setBulkStartDate(event.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="bulk-scholarship-deadline">วันสิ้นสุดรับสมัคร</label>
                  <input
                    id="bulk-scholarship-deadline"
                    type="date"
                    className="form-input-light"
                    value={bulkDeadline}
                    onChange={event => setBulkDeadline(event.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '0 20px 20px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsBulkDateModalOpen(false)}>ยกเลิก</button>
                <button type="submit" className="btn btn-primary">บันทึกวันรับสมัคร</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* เปิดรับสมัครทุนเดิมในรอบใหม่ */}
      <NewRoundModal
        scholarship={newRoundSch}
        applications={newRoundApps}
        onClose={() => setNewRoundSch(null)}
        onSave={handleSaveNewRound}
      />

      {isBulkTermModalOpen && (
        <div className="modal-backdrop open">
          <div className="modal-card announcement-modal" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: '1.2rem' }}>ปรับภาคการศึกษา</h3>
              <button type="button" className="modal-close-btn" onClick={() => setIsBulkTermModalOpen(false)} aria-label="ปิด">&times;</button>
            </div>
            <form onSubmit={handleApplyBulkScholarshipTerm}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  กำลังปรับภาคการศึกษาให้ทุนที่เลือก {selectedScholarshipIds.length} รายการ
                </p>
                <div className="form-group">
                  <label htmlFor="bulk-scholarship-term">ภาคการศึกษา</label>
                  <select
                    id="bulk-scholarship-term"
                    className="form-input-light"
                    value={bulkTerm}
                    onChange={event => setBulkTerm(event.target.value)}
                    required
                  >
                    <option value="ภาคการศึกษาที่ 1">ภาคการศึกษาที่ 1</option>
                    <option value="ภาคการศึกษาที่ 2">ภาคการศึกษาที่ 2</option>
                    <option value="ภาคการศึกษาที่ 3 (ฤดูร้อน)">ภาคการศึกษาที่ 3 (ฤดูร้อน)</option>
                    <option value="ตลอดปีการศึกษา">ตลอดปีการศึกษา</option>
                  </select>
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '0 20px 20px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsBulkTermModalOpen(false)}>ยกเลิก</button>
                <button type="submit" className="btn btn-primary">บันทึกภาคการศึกษา</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT SCHOLARSHIP */}
      {isSchModalOpen && (
        <div className="modal-backdrop open scholarship-modal-backdrop">
          <div className="modal-card announcement-modal scholarship-modal">
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: '1.25rem' }}>
                {editingSchId
                  ? 'แก้ไขประกาศทุนการศึกษา'
                  : schScope === 'external'
                    ? 'เพิ่มประกาศทุนภายนอกใหม่'
                    : 'เพิ่มประกาศทุนภายในใหม่'}
              </h3>
              <button
                className="modal-close-btn"
                onClick={() => setIsSchModalOpen(false)}
                disabled={isSavingScholarshipPdf}
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveSch}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="scholarship-modal-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      ประเภทแหล่งทุน
                    </label>
                    <select
                      className="form-input-light"
                      value={schScope}
                      onChange={(e) => setSchScope(e.target.value as 'internal' | 'external')}
                    >
                      <option value="internal">ทุนภายในภาควิชาคณิตศาสตร์</option>
                      <option value="external">ทุนภายนอก / องค์กรเครือข่าย</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      สถานะการเปิดรับ
                    </label>
                    <select
                      className="form-input-light"
                      value={schStatus}
                      onChange={(e) => setSchStatus(e.target.value as 'open' | 'closed' | 'closing_soon')}
                    >
                      <option value="open">เปิด (ระบบเปิด-ปิดตามวันรับสมัครอัตโนมัติ)</option>
                      <option value="closed">ปิดรับสมัคร (ปิดไว้แม้อยู่ในช่วงวันรับสมัคร)</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    เอกสารประกาศทุน (PDF) <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="file"
                    className="form-input-light"
                    accept=".pdf,application/pdf"
                    onChange={handleScholarshipPdfSelection}
                    required={!schPdfUrl && !schPdfFile}
                    disabled={isSavingScholarshipPdf}
                  />
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                    {schPdfFile
                      ? `ไฟล์ที่เลือก: ${schPdfFile.name}`
                      : schPdfUrl
                        ? `ไฟล์ปัจจุบัน: ${schPdfName || 'เอกสารประกาศทุน.pdf'}`
                        : 'แนบไฟล์ PDF เพื่อให้นักศึกษาเปิดดูรายละเอียดทุน'}
                  </span>
                </div>

                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    ชื่อทุนการศึกษา
                  </label>
                  <input 
                    type="text" 
                    className="form-input-light" 
                    placeholder="เช่น ทุนพัฒนาทักษะวิจัยคณิตศาสตร์ประยุกต์"
                    value={schTitle}
                    onChange={(e) => setSchTitle(e.target.value)}
                    required
                  />
                </div>

                <div className="scholarship-modal-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      มูลค่าทุน
                    </label>
                    <input 
                      type="text" 
                      className="form-input-light" 
                      placeholder="เช่น 20,000 บาท/คน"
                      value={schAmount}
                      onChange={(e) => setSchAmount(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      จำนวนรับ (คน)
                    </label>
                    <input 
                      type="number" 
                      className="form-input-light" 
                      min="1"
                      max="200"
                      value={schSlots}
                      onChange={(e) => setSchSlots(e.target.value === '' ? '' : Number(e.target.value))}
                      required
                    />
                  </div>
                </div>

                <div className="scholarship-modal-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      GPAX ขั้นต่ำ
                    </label>
                    <input
                      type="number"
                      className="form-input-light"
                      min="0"
                      max="4"
                      step="0.01"
                      value={schMinGPAX}
                      onChange={(e) => setSchMinGPAX(e.target.value === '' ? '' : Number(e.target.value))}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      ชั้นปีที่มีสิทธิ์สมัคร
                    </label>
                    <select
                      className="form-input-light"
                      value={selectedSchYearPreset || 'custom'}
                      onChange={(e) => {
                        const preset = SCHOLARSHIP_YEAR_PRESETS.find(option => option.value === e.target.value);
                        if (preset) setSchTargetYears(preset.years);
                      }}
                      required
                    >
                      {!selectedSchYearPreset && (
                        <option value="custom">กำหนดเอง ({(schTargetYears || []).join(', ')})</option>
                      )}
                      {SCHOLARSHIP_YEAR_PRESETS.map(preset => (
                        <option key={preset.value} value={preset.value}>{preset.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="scholarship-modal-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      ปีการศึกษา (อิงตามปีปฏิทิน)
                    </label>
                    <input
                      type="text"
                      className="form-input-light"
                      value={getCurrentAcademicYear()}
                      readOnly
                      aria-readonly="true"
                    />
                  </div>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      ภาคการศึกษา / เทอม
                    </label>
                    <select
                      className="form-input-light"
                      value={schTerm}
                      onChange={(e) => setSchTerm(e.target.value)}
                      required
                    >
                      <option value="ภาคการศึกษาที่ 1">ภาคการศึกษาที่ 1</option>
                      <option value="ภาคการศึกษาที่ 2">ภาคการศึกษาที่ 2</option>
                      <option value="ภาคการศึกษาที่ 3 (ฤดูร้อน)">ภาคการศึกษาที่ 3 (ฤดูร้อน)</option>
                      <option value="ภาคฤดูร้อน">ภาคฤดูร้อน</option>
                      <option value="ตลอดปีการศึกษา">ตลอดปีการศึกษา</option>
                    </select>
                  </div>
                </div>

                <div className="scholarship-modal-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      วันเริ่มรับสมัคร
                    </label>
                    <input
                      type="date"
                      className="form-input-light"
                      value={schStartDate}
                      onChange={(e) => setSchStartDate(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      วันสิ้นสุดรับสมัคร
                    </label>
                    <input
                      type="date"
                      className="form-input-light"
                      value={schDeadline}
                      onChange={(e) => setSchDeadline(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    รายละเอียด / วัตถุประสงค์ทุน
                  </label>
                  <textarea 
                    className="form-input-light" 
                    rows={3}
                    placeholder="ระบุรายละเอียดทุน คุณสมบัติ และเงื่อนไขเบื้องต้น..."
                    value={schDesc}
                    onChange={(e) => setSchDesc(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  onClick={() => setIsSchModalOpen(false)}
                  disabled={isSavingScholarshipPdf}
                >
                  ยกเลิก
                </button>
                <button 
                  type="submit" 
                  className="btn btn-primary"
                  disabled={isSavingScholarshipPdf}
                >
                  {isSavingScholarshipPdf
                    ? 'กำลังบันทึก...'
                    : editingSchId ? 'บันทึกการแก้ไข' : 'สร้างประกาศทุน'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT ANNOUNCEMENT */}
      {isAnnModalOpen && (
        <div className="modal-backdrop open">
          <div className="modal-card announcement-modal" style={{ maxWidth: 520 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: '1.25rem' }}>
                {editingAnnId ? 'แก้ไขข่าวสาร/ประกาศ' : 'เพิ่มข่าวสาร/ประกาศใหม่'}
              </h3>
              <button className="modal-close-btn" onClick={() => setIsAnnModalOpen(false)}>&times;</button>
            </div>

            <form onSubmit={handleSaveAnn}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    หัวข้อข่าว/ประกาศ
                  </label>
                  <input 
                    type="text" 
                    className="form-input-light" 
                    placeholder="เช่น กำหนดการสัมภาษณ์ทุนการศึกษารอบที่ 2"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    required
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      ป้ายกำกับ (Tag)
                    </label>
                    <input 
                      type="text" 
                      className="form-input-light" 
                      placeholder="เช่น ประกาศสำคัญ, นัดสัมภาษณ์"
                      value={annTag}
                      onChange={(e) => setAnnTag(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      รูปแบบสีป้ายกำกับ
                    </label>
                    <select 
                      className="form-input-light"
                      value={annTagType}
                      onChange={(e) => setAnnTagType(e.target.value as 'primary' | 'warning' | 'success')}
                    >
                      <option value="primary">น้ำเงิน (ประกาศสำคัญ/ทั่วไป)</option>
                      <option value="warning">ส้ม/เหลือง (นัดสัมภาษณ์/ด่วน)</option>
                      <option value="success">เขียว (ผลการพิจารณา/กิจกรรม)</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    วันที่ประกาศ
                  </label>
                  <input 
                    type="text" 
                    className="form-input-light" 
                    value={annDate}
                    onChange={(e) => setAnnDate(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    เนื้อหาย่อข่าวสาร
                  </label>
                  <textarea 
                    className="form-input-light" 
                    rows={3}
                    placeholder="กรอกสรุปเนื้อหาข่าวสาร หรือข้อมูลที่ต้องการแจ้งให้นักศึกษาทราบ..."
                    value={annSummary}
                    onChange={(e) => setAnnSummary(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  onClick={() => setIsAnnModalOpen(false)}
                >
                  ยกเลิก
                </button>
                <button 
                  type="submit" 
                  className="btn btn-primary"
                >
                  {editingAnnId ? 'บันทึกการแก้ไข' : 'โพสต์ประกาศ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT FAQ */}
      {isFaqModalOpen && (
        <div className="modal-backdrop open">
          <div className="modal-card" style={{ maxWidth: 520 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: '1.25rem' }}>
                {editingFaqIndex !== null ? 'แก้ไขคำถาม-คำตอบ' : 'เพิ่มคำถาม-คำตอบใหม่'}
              </h3>
              <button className="modal-close-btn" onClick={() => setIsFaqModalOpen(false)}>&times;</button>
            </div>

            <form onSubmit={handleSaveFaq}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    คำถาม (Question)
                  </label>
                  <input 
                    type="text" 
                    className="form-input-light" 
                    placeholder="เช่น สามารถสมัครทุนมากกว่า 1 ทุนได้หรือไม่?"
                    value={faqQuestion}
                    onChange={(e) => setFaqQuestion(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    คำตอบ (Answer)
                  </label>
                  <textarea 
                    className="form-input-light" 
                    rows={4}
                    placeholder="พิมพ์คำตอบเพื่ออธิบายให้นักศึกษาเข้าใจ..."
                    value={faqAnswer}
                    onChange={(e) => setFaqAnswer(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  onClick={() => setIsFaqModalOpen(false)}
                >
                  ยกเลิก
                </button>
                <button 
                  type="submit" 
                  className="btn btn-primary"
                >
                  บันทึกคำถาม-คำตอบ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT DOWNLOAD DOC */}
      {isDocModalOpen && (
        <div className="modal-backdrop open">
          <div className="modal-card" style={{ maxWidth: 540 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: '1.25rem' }}>
                {editingDocId ? 'แก้ไขเอกสารดาวน์โหลด' : 'เพิ่มเอกสารดาวน์โหลดใหม่'}
              </h3>
              <button className="modal-close-btn" onClick={() => setIsDocModalOpen(false)}>&times;</button>
            </div>

            <form onSubmit={handleSaveDoc}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    ชื่อเอกสาร / แบบฟอร์ม <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input 
                    type="text" 
                    className="form-input-light" 
                    placeholder="เช่น แบบฟอร์มหนังสือรับรองรายได้ครอบครัว (มจพ.ท-01)"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    คำอธิบาย / วัตถุประสงค์การใช้งาน
                  </label>
                  <textarea 
                    className="form-input-light" 
                    rows={3}
                    placeholder="เช่น สำหรับใช้ยื่นประกอบการสมัครทุนขาดแคลนทุนทรัพย์และทุนศิษย์เก่า"
                    value={docDesc}
                    onChange={(e) => setDocDesc(e.target.value)}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      ประเภทไฟล์
                    </label>
                    <input 
                      type="text" 
                      className="form-input-light" 
                      placeholder="เช่น PDF, DOCX"
                      value={docType}
                      onChange={(e) => setDocType(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                      ขนาดไฟล์
                    </label>
                    <input 
                      type="text" 
                      className="form-input-light" 
                      placeholder="เช่น 185 KB, 1.2 MB"
                      value={docSize}
                      onChange={(e) => setDocSize(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    ลิงก์ไฟล์ / URL ดาวน์โหลด (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    className="form-input-light"
                    placeholder="เช่น https://... หรือ /documents/form.pdf"
                    value={docUrl}
                    onChange={(e) => setDocUrl(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--navy-800)' }}>
                    อัปโหลดไฟล์ตัวอย่าง / เอกสารใหม่ (ไม่บังคับ)
                  </label>
                  <input 
                    type="file" 
                    className="form-input-light" 
                    accept=".pdf,.doc,.docx,.zip,.xls,.xlsx"
                    onChange={handleFileChangeForDoc}
                    style={{ padding: '8px' }}
                  />
                  {selectedDocFileName && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--math-green, #077b38)', marginTop: 4, fontWeight: 500 }}>
                      เลือกไฟล์แล้ว: {selectedDocFileName} ({docSize})
                    </div>
                  )}
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2, display: 'block' }}>
                    รองรับไฟล์ PDF, Word, Excel หรือ ZIP (คำนวณขนาดและประเภทให้อัตโนมัติ)
                  </span>
                </div>
              </div>

              <div className="modal-footer">
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  onClick={() => setIsDocModalOpen(false)}
                >
                  ยกเลิก
                </button>
                <button 
                  type="submit" 
                  className="btn btn-primary"
                >
                  {editingDocId ? 'บันทึกการแก้ไข' : 'เพิ่มเอกสาร'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* PRINT PREVIEW MODAL (1. รายชื่อ 2. ใบสมัคร) */}
      {/* ========================================== */}
      {printModalState.isOpen && (
        <div className="modal-backdrop open" style={{ zIndex: 3000, overflowY: 'auto', padding: '20px 10px', alignItems: 'flex-start' }}>
          <div style={{ maxWidth: 940, width: '100%', margin: '20px auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Top Toolbar (no-print) */}
            <div className="no-print print-preview-toolbar" style={{
              background: '#ffffff',
              borderRadius: '12px',
              padding: '12px 20px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              gap: 10,
              boxShadow: '0 10px 25px rgba(0,0,0,0.15)',
              border: '1px solid #e2e8f0',
              position: 'sticky',
              top: 10,
              zIndex: 20
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <span className="print-preview-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.98rem', color: '#111111' }}>
                  {printModalState.type === 'list' ? <Printer size={18} /> : <FileText size={18} />}
                  {printModalState.type === 'list' ? 'รายงานสรุปรายชื่อผู้สมัคร (1. รายชื่อ)' : 'แบบฟอร์มใบสมัครขอรับทุน (2. ใบสมัคร)'}
                </span>

              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => printModalState.type === 'application'
                    ? void handleOpenApplicationPdfFromPreview()
                    : window.print()}
                  disabled={isGeneratingPdf || printModalState.type === 'list'}
                  className="btn btn-primary print-action-button"
                  style={{
                    padding: '8px 22px',
                    fontSize: '0.88rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <Printer size={16} />
                  <span>
                    {isGeneratingPdf
                      ? 'กำลังสร้าง PDF...'
                      : printModalState.type === 'application'
                        ? 'เปิด PDF ในแท็บใหม่'
                        : 'กำลังสร้าง PDF...'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintModalState({ ...printModalState, isOpen: false })}
                  className="btn btn-secondary print-close-button"
                  style={{ padding: '8px 18px', fontSize: '0.88rem' }}
                >
                  ปิด
                </button>
              </div>
            </div>

            {/* Document Paper Container */}
            <div className={`printable-report-area${printModalState.type === 'application' ? ' application-report-stack' : ' list-report-stack'}`}>
              {/* ========================================== */}
              {/* REPORT 1: รายชื่อผู้สมัคร (NAME LIST REPORT) */}
              {/* ========================================== */}
              {printModalState.type === 'list' && (
                <div className="list-report-page">
                  {/* Formal Header */}
                  <div className="list-report-header">
                    <h1>
                      {`รายงานรายชื่อผู้สมัคร${filterType === 'all' ? 'ทุนการศึกษา' : getFilterTypeLabel(filterType)}${filterStudentYear.length === 1 ? ` ชั้นปีที่ ${filterStudentYear[0].replace(/^ปี\s*/, '')}` : ''}`}
                    </h1>
                    <div>ประจำปีการศึกษา 2568 ภาคการศึกษาที่ 1</div>
                  </div>

                  {/* Summary */}
                  <div className="list-report-summary">
                    <div>
                      <strong>เงื่อนไข:</strong> {printListConditions}
                    </div>
                    <div>
                      <strong>จำนวนผู้สมัคร:</strong> {printListApps.length} คน | <strong>วันที่ออกรายงาน:</strong> {new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })}
                    </div>
                  </div>

                  {/* Table */}
                  <table className="list-report-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'center', width: 40 }}>ลำดับ</th>
                        {printListColumns.map(field => (
                          <th key={field.key} style={{ textAlign: field.key === 'scholarshipName' ? 'left' : 'center' }}>
                            {field.heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {printListApps.length === 0 ? (
                        <tr>
                          <td colSpan={printListColumns.length + 1} className="list-report-empty">
                            ไม่พบข้อมูลผู้สมัครตามเงื่อนไขที่ระบุ
                          </td>
                        </tr>
                      ) : (
                        printListApps.map((app, idx) => {
                          const formFullName = [app.formData?.firstName?.trim(), app.formData?.lastName?.trim()]
                            .filter(Boolean)
                            .join(' ');
                          const values: Record<PrintListField, string> = {
                            fullName: formFullName || app.fullName || '-',
                            studentId: app.studentId || '-',
                            year: app.year || '-',
                            scholarshipName: app.scholarshipName || '-'
                          };
                          return (
                            <tr key={app.trackingId}>
                              <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                              {printListColumns.map(field => (
                                <td key={field.key} style={{
                                  textAlign: field.key === 'scholarshipName' ? 'left' : 'center',
                                  fontFamily: field.key === 'studentId' ? 'monospace' : undefined,
                                  fontWeight: field.key === 'studentId' ? 600 : undefined
                                }}>
                                  {values[field.key]}
                                </td>
                              ))}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>

                  {/* Sign-off Blocks */}
                  <div className="list-report-signatures">
                    <div>
                      <div className="list-report-signature-line">ลงชื่อ ........................................................ ผู้จัดทำรายงาน</div>
                      <div>( ........................................................ )</div>
                      <div className="list-report-signature-detail">เจ้าหน้าที่ฝ่ายทุนการศึกษา ภาควิชาคณิตศาสตร์</div>
                      <div className="list-report-signature-detail">วันที่ ......... / ......... / ...............</div>
                    </div>
                    <div>
                      <div className="list-report-signature-line">ลงชื่อ ........................................................ ผู้รับรองรายงาน</div>
                      <div>( ........................................................ )</div>
                      <div className="list-report-signature-detail">หัวหน้าภาควิชาคณิตศาสตร์</div>
                      <div className="list-report-signature-detail">วันที่ ......... / ......... / ...............</div>
                    </div>
                  </div>
                </div>
              )}

              {/* ========================================== */}
              {/* REPORT 2: ใบสมัครขอรับทุน (APPLICATION FORM) */}
              {/* ========================================== */}
              {printModalState.type === 'application' && (
                <div>
                  {(printModalState.targetAppId === 'selected'
                    ? printListApps
                    : printModalState.targetAppId === 'all'
                      ? filteredApps
                      : [filteredApps.find(a => a.trackingId === printModalState.targetAppId) || filteredApps[0]]
                  ).filter(Boolean).map((app, appIdx) => {
                    const fd = app.formData || {} as ApplicationFormData;
                    const fullCurrAddr = getFullAddressText(fd.address);
                    const fullIdCardAddr = fd.isIdCardAddress ? fullCurrAddr : getFullAddressText(fd.idCardAddress);
                    const studentId = normalizeStudentId(app.studentId);
                    const studentAwards = studentId
                      ? applications
                          .filter(award => award.status === 'approved' && normalizeStudentId(award.studentId) === studentId)
                          .sort((a, b) => (b.awardDate || b.submissionDate).localeCompare(a.awardDate || a.submissionDate))
                      : [];

                    return (
                      <div 
                        key={app.trackingId} 
                        className={`application-print-page${appIdx > 0 ? ' page-break' : ''}`}
                        style={{ 
                          fontFamily: "'Sarabun', 'TH Sarabun New', sans-serif",
                          color: '#000000',
                          background: '#ffffff',
                          lineHeight: 1.5,
                          fontSize: '9pt',
                          paddingTop: '8mm',
                          marginBottom: 0
                        }}
                      >
                        {/* ======================================================== */}
                        {/* FORMAL OFFICIAL SCHOLARSHIP APPLICATION FORM             */}
                        {/* ======================================================== */}
                        <div>
                          {/* FORMAL HEADER */}
                          <div className="application-form-header" style={{ textAlign: 'center', marginBottom: 12 }}>
                            <div className="application-form-title" style={{ fontSize: '14pt', fontWeight: 800, color: '#000000' }}>
                              ใบสมัครขอรับทุนการศึกษา
                            </div>
                            <div className="application-form-institution" style={{ fontSize: '10.5pt', fontWeight: 700, color: '#1f2937', marginTop: 2 }}>
                              มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ
                            </div>
                            <div style={{ fontSize: '9pt', color: '#374151', marginTop: 2 }}>
                              ประจำปีการศึกษา {siteSettings.academicYear || '2567'} ภาคการศึกษาที่ {siteSettings.semester || '1'}
                            </div>
                            <div className="application-form-scholarship">
                              {app.scholarshipName}
                            </div>
                            <div className="application-form-document-meta">
                              <span><strong>เลขที่ใบสมัคร:</strong> {app.trackingId}</span>
                              <span><strong>วันที่ยื่นสมัคร:</strong> {formatThaiDate(app.submissionDate)}</span>
                            </div>
                          </div>

                          {/* SECTION ๑: ข้อมูลส่วนบุคคลและการศึกษา */}
                          <div style={{ marginBottom: 12 }}>
                            <div className="application-form-section-title" style={{
                              fontWeight: 800,
                              fontSize: '9.8pt',
                              color: '#0f172a',
                              marginBottom: 4
                            }}>
                              ๑. ข้อมูลส่วนบุคคลและข้อมูลการศึกษา
                            </div>
                            <div className="application-form-personal-info">
                              <div style={{ paddingLeft: '8px', fontSize: '9.2pt', lineHeight: 1.8 }}>
                              <div>
                                <strong>ชื่อ-นามสกุล:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '190px', fontWeight: 600, padding: '0 4px' }}>
                                  {app.fullName}
                                </span>
                                {' '}<strong>ชื่อเล่น:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '60px', textAlign: 'center', padding: '0 4px' }}>
                                  {fd.nickname || '-'}
                                </span>
                                {' '}<strong>รหัสประจำตัวนักศึกษา:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '130px', fontWeight: 600, padding: '0 4px' }}>
                                  {app.studentId}
                                </span>
                              </div>

                              <div>
                                <strong>สาขาวิชา:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '190px', fontWeight: 600, padding: '0 4px' }}>
                                  {formatMajorFullName(app.major)}
                                </span>
                                {' '}<strong>ชั้นปีที่:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '40px', textAlign: 'center', fontWeight: 600, padding: '0 4px' }}>
                                  {app.year}
                                </span>
                                {' '}<strong>เกรดเฉลี่ยสะสม (GPAX):</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '50px', textAlign: 'center', fontWeight: 700, padding: '0 4px' }}>
                                  {app.gpax.toFixed(2)}
                                </span>
                              </div>

                              <div>
                                <strong>เบอร์โทรศัพท์:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '130px', padding: '0 4px' }}>
                                  {app.phone}
                                </span>
                                {' '}<strong>อีเมล:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '230px', padding: '0 4px' }}>
                                  {app.email}
                                </span>
                              </div>

                              <div>
                                <strong>ที่อยู่ปัจจุบัน:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '450px', padding: '0 4px' }}>
                                  {fullCurrAddr}
                                </span>
                              </div>

                              <div>
                                <strong>ที่อยู่ตามภูมิลำเนา (ทะเบียนบ้าน):</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '390px', padding: '0 4px' }}>
                                  {fullIdCardAddr}
                                </span>
                              </div>
                              </div>
                              <div className="application-form-photo" style={{
                                border: '1px dashed #94a3b8',
                                width: '84px',
                                height: '104px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                textAlign: 'center',
                                fontSize: '8.5pt',
                                color: '#64748b',
                                background: '#f8fafc',
                                overflow: 'hidden',
                                boxSizing: 'border-box',
                                flexShrink: 0
                              }}>
                                {app.profilePhoto ? (
                                  <img src={app.profilePhoto} alt="รูปถ่ายนักศึกษา" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                ) : (
                                  <div>
                                    ติดรูปถ่าย<br />1 - 1.5 นิ้ว
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* SECTION ๒: ข้อมูลครอบครัวและภาระทางการเงิน */}
                          <div style={{ marginBottom: 12 }}>
                            <div className="application-form-section-title" style={{
                              fontWeight: 800,
                              fontSize: '9.8pt',
                              color: '#0f172a',
                              marginBottom: 4
                            }}>
                              ๒. ข้อมูลครอบครัวและภาระทางการเงิน
                            </div>
                            <div style={{ paddingLeft: '8px', fontSize: '9.2pt', lineHeight: 1.8 }}>
                              <div>
                                <strong>ข้อมูลบิดา:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '150px', fontWeight: 600, padding: '0 4px' }}>
                                  {fd.fatherName || '-'}
                                </span>
                                {' '}<strong>อาชีพ:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '110px', padding: '0 4px' }}>
                                  {fd.fatherJob || '-'}
                                </span>
                                {' '}<strong>รายได้:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '95px', textAlign: 'right', padding: '0 4px' }}>
                                  {fd.fatherIncome ? `${Number(fd.fatherIncome).toLocaleString()} บาท/ด.` : '-'}
                                </span>
                                {' '}<strong>สถานภาพ:</strong>{' '}
                                [{fd.fatherAlive !== 'deceased' ? '✓' : ' '}] มีชีวิต{' '}
                                [{fd.fatherAlive === 'deceased' ? '✓' : ' '}] ถึงแก่กรรม
                              </div>

                              <div>
                                <strong>ข้อมูลมารดา:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '150px', fontWeight: 600, padding: '0 4px' }}>
                                  {fd.motherName || '-'}
                                </span>
                                {' '}<strong>อาชีพ:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '110px', padding: '0 4px' }}>
                                  {fd.motherJob || '-'}
                                </span>
                                {' '}<strong>รายได้:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '95px', textAlign: 'right', padding: '0 4px' }}>
                                  {fd.motherIncome ? `${Number(fd.motherIncome).toLocaleString()} บาท/ด.` : '-'}
                                </span>
                                {' '}<strong>สถานภาพ:</strong>{' '}
                                [{fd.motherAlive !== 'deceased' ? '✓' : ' '}] มีชีวิต{' '}
                                [{fd.motherAlive === 'deceased' ? '✓' : ' '}] ถึงแก่กรรม
                              </div>

                              <div>
                                <strong>สถานภาพสมรสของบิดา-มารดา:</strong>{' '}
                                [{fd.parentsRelation === 'together' ? '✓' : ' '}] อยู่ด้วยกัน{' '}
                                [{fd.parentsRelation === 'divorced' ? '✓' : ' '}] แยกกันอยู่/หย่าร้าง{' '}
                                [{fd.parentsRelation === 'other' ? '✓' : ' '}] อื่นๆ
                              </div>

                              <div>
                                <strong>จำนวนพี่น้องร่วมบิดามารดา:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '40px', textAlign: 'center', fontWeight: 600, padding: '0 4px' }}>
                                  {fd.siblings || '0'}
                                </span>{' '}คน
                                {' '}<strong>สถานะการกู้ยืมเงินเพื่อการศึกษา:</strong>{' '}
                                [{fd.loanStatus !== 'none' ? '✓' : ' '}] กู้ยืม กยศ.{' '}
                                [{fd.loanStatus === 'none' ? '✓' : ' '}] ไม่ได้กู้ยืม
                              </div>

                              <div>
                                <strong>รายได้รวมของครอบครัวโดยประมาณ:</strong>{' '}
                                <span style={{ borderBottom: '1px dotted #475569', display: 'inline-block', minWidth: '150px', textAlign: 'right', fontWeight: 700, padding: '0 4px' }}>
                                  {app.familyIncome ? `${Number(app.familyIncome).toLocaleString()} บาท/เดือน` : '-'}
                                </span>
                              </div>

                              <div>
                                <strong>ผู้สนับสนุนค่าใช้จ่าย:</strong>{' '}
                                {fd.sponsor?.length
                                  ? [...fd.sponsor.map(person => person === 'father' ? 'บิดา' : person === 'mother' ? 'มารดา' : person), fd.sponsorOther].filter(Boolean).join(', ')
                                  : '-'}
                                {' '}<strong>ยอดกู้ยืมเพื่อการศึกษา:</strong>{' '}
                                {fd.loanAmount ? `${Number(fd.loanAmount).toLocaleString()} บาท` : '-'}
                              </div>

                              <div>
                                <strong>การทำงานระหว่างเรียน:</strong>{' '}
                                {fd.hasPartTimeJob
                                  ? `${fd.partTimeJobLocation || 'มีงานพิเศษ'}${fd.partTimeJobIncome ? ` รายได้ ${Number(fd.partTimeJobIncome).toLocaleString()} บาท/เดือน` : ''}`
                                  : 'ไม่มี'}
                              </div>
                            </div>
                          </div>

                          {/* SECTION ๓: ประวัติทุนที่เคยได้รับ */}
                          <div style={{ marginBottom: 12 }}>
                            <div className="application-form-section-title" style={{
                              fontWeight: 800,
                              fontSize: '9.8pt',
                              color: '#0f172a',
                              marginBottom: 4
                            }}>
                              ๓. ประวัติทุนที่เคยได้รับ
                            </div>
                            <div style={{ paddingLeft: '8px', fontSize: '9.2pt', lineHeight: 1.75 }}>
                              {studentAwards.length > 0 ? (
                                studentAwards.map((award, index) => (
                                  <div key={award.trackingId} style={{ breakInside: 'avoid' }}>
                                    {index + 1}. <strong>{award.scholarshipName}</strong>
                                  </div>
                                ))
                              ) : (
                                <div>ยังไม่มีประวัติการได้รับทุน</div>
                              )}
                            </div>
                          </div>

                          {/* SECTION ๔: ประวัติกิจกรรมและเหตุผลความจำเป็นในการขอรับทุน */}
                          <div style={{ marginBottom: 12 }}>
                            <div className="application-form-section-title" style={{
                              fontWeight: 800,
                              fontSize: '9.8pt',
                              color: '#0f172a',
                              marginBottom: 4
                            }}>
                              ๔. ประวัติกิจกรรมและเหตุผลความจำเป็นในการขอรับทุนการศึกษา
                            </div>
                            <div style={{ paddingLeft: '8px', fontSize: '9.2pt', lineHeight: 1.75 }}>
                              <div>
                                <strong>กิจกรรมที่เคยปฏิบัติ / กิจกรรมจิตอาสา:</strong>{' '}
                                {fd.activityList?.length
                                  ? fd.activityList.map((activity, index) => (
                                      <div key={`${activity.name}-${index}`} style={{ marginTop: 4, breakInside: 'avoid' }}>
                                        <span>
                                          {index + 1}. {activity.name || 'ไม่ระบุชื่อกิจกรรม'}
                                          {activity.role ? ` (${activity.role})` : ''}
                                          {activity.detail ? <span style={{ display: 'block', color: '#475569' }}>{activity.detail}</span> : null}
                                        </span>
                                        {getActivityPhotos(activity).length > 0 && (
                                          <div style={{ display: 'flex', gap: '2mm', marginTop: '1mm' }}>
                                            {getActivityPhotos(activity).map((photo, p) => (
                                              <img key={p} src={photo.src} alt="" style={{ width: '22mm', height: '16mm', objectFit: 'cover', border: '1px solid #cbd5e1', borderRadius: 2 }} />
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    ))
                                  : <span>{fd.activities || 'ไม่มีกิจกรรมระบุ'}{fd.activityRole ? ` (${fd.activityRole})` : ''}</span>}
                                {fd.volunteerHours > 0 && (
                                  <span style={{ marginLeft: 10 }}>
                                    (จำนวนชั่วโมงจิตอาสา: <strong>{fd.volunteerHours}</strong> ชั่วโมง)
                                  </span>
                                )}
                              </div>

                              <div style={{ marginTop: 4 }}>
                                <strong>เหตุผลความจำเป็นในการขอรับทุนการศึกษา:</strong>
                              </div>
                              <div style={{
                                marginTop: 2,
                                textIndent: '20px',
                                lineHeight: 1.7,
                                color: '#1e293b'
                              }}>
                                {fd.reasonsList && fd.reasonsList.length > 0 ? (
                                  fd.reasonsList.map((r, i) => (
                                    <div key={i}>{i + 1}. {r}</div>
                                  ))
                                ) : (
                                  fd.reason || 'มีความจำเป็นต้องใช้ทุนการศึกษาเพื่อแบ่งเบาภาระค่าใช้จ่ายของครอบครัวในการศึกษาเล่าเรียน'
                                )}
                              </div>
                            </div>
                          </div>

                          {/* SECTION ๔: คำรับรองและการลงนาม (เฉพาะผู้สมัคร) */}
                          <div style={{ marginTop: 14 }}>
                            <div className="application-form-section-title" style={{
                              fontWeight: 800,
                              fontSize: '9.8pt',
                              color: '#0f172a',
                              marginBottom: 6
                            }}>
                              ๔. คำรับรองความถูกต้อง
                            </div>
                            <div style={{ paddingLeft: '8px' }}>
                              <div style={{ fontSize: '9pt', textIndent: '28px', textAlign: 'justify', lineHeight: 1.75, marginBottom: 18 }}>
                                "ข้าพเจ้าขอรับรองว่า ข้อความและเอกสารหลักฐานทั้งหมดที่ระบุไว้ในใบสมัครนี้เป็นความจริงทุกประการ หากปรากฏว่าเป็นเท็จ ข้าพเจ้ายินยอมให้ยกเลิกสิทธิ์ในการรับทุนการศึกษาทันที"
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

        </div>
        </div>
    </section>
  );
};
