import { supabase } from '../lib/supabase';

export interface ParsedScholarshipText {
  title?: string;
  amount?: string | null;
  totalSlots?: number;
  minGPAX?: number;
  targetYears?: string[];
  scope?: 'internal' | 'external';
  term?: string;
  startDate?: string;
  deadline?: string;
  description?: string;
  requirements?: string[];
  documents?: string[];
  fundingSource?: string;
}

const VALID_YEARS = ['ปี 1', 'ปี 2', 'ปี 3', 'ปี 4'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const normalizeText = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const normalizeDate = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return undefined;
  const date = value.trim();
  const year = Number(date.slice(0, 4));
  return year > 2400 ? `${year - 543}${date.slice(4)}` : date;
};

const normalizeList = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const items = value.filter((item): item is string => typeof item === 'string')
    .map(item => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
};

const normalizeParsedData = (value: unknown): ParsedScholarshipText | undefined => {
  if (!isRecord(value)) return undefined;

  const totalSlots = typeof value.totalSlots === 'number'
    ? value.totalSlots
    : typeof value.totalSlots === 'string' ? Number(value.totalSlots) : NaN;
  const minGPAX = typeof value.minGPAX === 'number'
    ? value.minGPAX
    : typeof value.minGPAX === 'string' ? Number(value.minGPAX) : NaN;
  const targetYears = normalizeList(value.targetYears)?.filter(year => VALID_YEARS.includes(year));

  return {
    title: normalizeText(value.title),
    amount: value.amount === null ? null : normalizeText(value.amount),
    totalSlots: Number.isInteger(totalSlots) && totalSlots > 0 ? totalSlots : undefined,
    minGPAX: Number.isFinite(minGPAX) && minGPAX >= 0 && minGPAX <= 4 ? minGPAX : undefined,
    targetYears: targetYears && targetYears.length > 0 ? targetYears : undefined,
    scope: value.scope === 'internal' || value.scope === 'external' ? value.scope : undefined,
    term: normalizeText(value.term),
    startDate: normalizeDate(value.startDate),
    deadline: normalizeDate(value.deadline),
    description: normalizeText(value.description),
    requirements: normalizeList(value.requirements),
    documents: normalizeList(value.documents),
    fundingSource: normalizeText(value.fundingSource)
  };
};

const getFunctionError = async (error: Error): Promise<string> => {
  if ('context' in error && error.context instanceof Response) {
    const body: unknown = await error.context.clone().json().catch(() => null);
    if (isRecord(body) && typeof body.error === 'string') return body.error;
  }
  return error.message;
};

export const scholarshipAiService = {
  async parseScholarshipText(
    text: string,
    email: string,
    password: string
  ): Promise<{ ok: boolean; data?: ParsedScholarshipText; error?: string }> {
    try {
      const { data, error } = await supabase.functions.invoke('parse-scholarship-text', {
        body: { text, email, password }
      });

      if (error) return { ok: false, error: await getFunctionError(error) };
      if (!isRecord(data) || data.ok !== true) {
        return {
          ok: false,
          error: isRecord(data) && typeof data.error === 'string'
            ? data.error
            : 'AI ไม่สามารถวิเคราะห์ข้อความจาก PDF ได้'
        };
      }

      const parsed = normalizeParsedData(data.data);
      if (!parsed) return { ok: false, error: 'AI ส่งข้อมูลกลับมาในรูปแบบที่ไม่ถูกต้อง' };
      return { ok: true, data: parsed };
    } catch (error) {
      console.error('เรียก AI วิเคราะห์ข้อความประกาศทุนไม่สำเร็จ:', error);
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'เชื่อมต่อ AI ไม่สำเร็จ'
      };
    }
  }
};
