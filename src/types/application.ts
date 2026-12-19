export type ApplicationStatus = 
  | 'submitted'
  | 'interview'
  | 'approved'
  | 'rejected';

export interface Application {
  trackingId: string;
  scholarshipId: string;
  scholarshipName: string;
  studentId: string;
  fullName: string;
  major: string;
  year: string;
  gpax: number;
  familyIncome: number;
  phone: string;
  email: string;
  submissionDate: string;
  status: ApplicationStatus;
  awardDate?: string;
  interviewDate: string;
  /** สถานที่สัมภาษณ์ (เมื่อสถานะเป็น interview) */
  interviewLocation?: string;
  /** หมายเหตุถึงนักศึกษา เช่น เอกสารที่ต้องนำมา หรือลิงก์ประชุมออนไลน์ */
  interviewNote?: string;
  score: number | null;
  committeeNotes: string;
  documents: string[];
  profilePhoto?: string | null;
  formData?: ApplicationFormData;
  systemRating?: number;
  systemComment?: string;
}

/** รูปภาพประกอบกิจกรรม (ย่อขนาดแล้ว เก็บเป็น data URL) */
export interface ActivityPhoto {
  src: string;
  name: string;
}

/** กิจกรรมที่นักศึกษาเคยเข้าร่วม (สูงสุด 5 กิจกรรมต่อใบสมัคร กิจกรรมละไม่เกิน 3 รูป) */
export interface ActivityEntry {
  name: string;
  role: string;
  detail?: string;
  /** รูปทั้งหมดของกิจกรรม (สูงสุด 3 รูป) */
  photos?: ActivityPhoto[];
  /** รูปแรก (เก็บไว้ให้ข้อมูลเดิมที่มีรูปเดียวยังใช้ได้) */
  photoBase64: string | null;
  photoName?: string;
}

export interface Address {
  houseNo: string;
  moo: string;
  soi: string;
  road: string;
  subDistrict: string;
  district: string;
  province: string;
  zipCode: string;
}

export interface ApplicationFormData {
  // 1. Student Info
  scholarshipId: string;
  studentId: string;
  fullName: string;
  firstName: string;
  lastName: string;
  nickname: string;
  major: string;
  year: string;
  gpax: number | string;
  phone: string;
  email: string;
  address: Address;
  isIdCardAddress: boolean;
  idCardAddress: Address;

  // 2. Family Info
  fatherName: string;
  fatherPhone: string;
  fatherJob: string;
  fatherIncome: number | string;
  fatherAlive: 'alive' | 'deceased';
  
  motherName: string;
  motherPhone: string;
  motherJob: string;
  motherIncome: number | string;
  motherAlive: 'alive' | 'deceased';
  
  parentsRelation: 'together' | 'divorced' | 'other';
  familyIncome: number | string; // Keep for backward compatibility/summary
  siblings: number | string;

  // 3. Sponsors & Loan
  sponsor: string[]; // e.g., ['father', 'mother', 'other']
  sponsorOther: string;
  loanStatus: 'none' | 'กยศ' | 'กรอ';
  loanAmount: number | string;

  // 4. Job & Activities
  hasPartTimeJob: boolean;
  partTimeJobLocation: string;
  partTimeJobIncome: number | string;
  
  hasActivities: boolean;
  activities: string; // Used as summary or combined string
  activityRole: string; // Specific role/duty in activity
  volunteerHours: number; // Keep for backward compatibility
  activityList?: ActivityEntry[];
  
  // 5. General
  reason: string;
  reasonsList?: string[];
  consent: boolean;
  systemRating: number; // 1-5 star rating for satisfaction
  systemComment: string; // User feedback comment
}

export interface UploadedFiles {
  doc1: string | null;
  doc2: string | null;
  doc3: string | null;
  profilePhoto: string | null;
}
