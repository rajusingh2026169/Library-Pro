import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  FileSpreadsheet,
  Upload,
  Download,
  FileText,
  History,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  RefreshCw,
  Search,
  Filter,
  ShieldAlert,
  Table2,
} from 'lucide-react';
import {
  firestore,
  collection,
  doc,
  onSnapshot,
  query,
  where,
  setDoc,
  writeBatch,
  sanitizeForFirestore,
} from '../../services/firebase';
import { useTenant } from '../../context/TenantContext';
import { useApp } from '../../context/AppContext';
import { useReadingRoom } from '../../context/ReadingRoomContext';
import {
  getFullLibraryName,
  getLibraryContactInfo,
  getLibraryFilenamePrefix,
  drawWrappedLibraryHeaderPdf,
} from '../../lib/libraryBranding';
import {
  BookCategory,
  DataTransferEntity,
  DataTransferFormat,
  DataTransferLog,
  DuplicateHandlingMode,
  PlanType,
  SeatStatus,
  ShiftType,
} from '../../types';

type ActiveTab = 'import' | 'export' | 'history';
type ImportEntity = 'students' | 'books' | 'memberships' | 'seats' | 'fee_balances';
type ExportDataset =
  | 'students'
  | 'books'
  | 'attendance'
  | 'fees'
  | 'pending_dues'
  | 'payments'
  | 'memberships'
  | 'seats';

interface ParsedRowValidation {
  rowNumber: number; // 1-based Excel data row (header = row 1, first data = row 2)
  raw: Record<string, string>;
  errors: string[];
  warnings: string[];
  isDuplicate: boolean;
  duplicateReason?: string;
  existingDocId?: string;
  status: 'valid' | 'duplicate' | 'error';
  normalized: Record<string, any>;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const IMPORT_OPTIONS: { id: ImportEntity; label: string; desc: string }[] = [
  { id: 'students', label: 'Students', desc: 'Reading Room student directory (rr_students)' },
  { id: 'books', label: 'Books', desc: 'Library catalog & copies (books)' },
  { id: 'memberships', label: 'Membership Plans', desc: 'Study hall plans & fees (rr_plans)' },
  { id: 'seats', label: 'Seats', desc: 'Reading room desk layout (rr_seats)' },
  { id: 'fee_balances', label: 'Existing Fee Balances', desc: 'Update fee/paid/due on existing students' },
];

const EXPORT_OPTIONS: { id: ExportDataset; label: string }[] = [
  { id: 'students', label: 'Students' },
  { id: 'books', label: 'Books Catalog' },
  { id: 'attendance', label: 'Attendance Records' },
  { id: 'fees', label: 'Fee Summary (All Students)' },
  { id: 'pending_dues', label: 'Pending Dues Only' },
  { id: 'payments', label: 'Payment History' },
  { id: 'memberships', label: 'Membership Plans' },
  { id: 'seats', label: 'Seat Allocation' },
];

const TEMPLATE_CONFIG: Record<
  ImportEntity,
  { headers: string[]; guideRows: Record<string, string>[] }
> = {
  students: {
    headers: [
      'studentId',
      'name',
      'mobile',
      'email',
      'address',
      'fatherOrGuardianName',
      'shift',
      'joiningDate',
      'expiryDate',
      'planName',
      'feeAmount',
      'paidAmount',
      'status',
      'emergencyContact',
      'notes',
    ],
    guideRows: [
      {
        studentId: 'RR-2026-101 (optional - auto-generated if blank)',
        name: 'Required - Full student name',
        mobile: 'Required - 10-digit Indian mobile e.g. 9876543210',
        email: 'Optional - valid email',
        address: 'Optional - residential address',
        fatherOrGuardianName: 'Optional',
        shift: 'full_day | morning | evening | night',
        joiningDate: 'Optional YYYY-MM-DD (defaults to today)',
        expiryDate: 'Optional YYYY-MM-DD',
        planName: 'Optional - matches existing plan name',
        feeAmount: 'Optional number >= 0',
        paidAmount: 'Optional number >= 0',
        status: 'active | expired | inactive',
        emergencyContact: 'Optional 10-digit number',
        notes: 'Optional notes',
      },
    ],
  },
  books: {
    headers: [
      'title',
      'isbn',
      'author',
      'publisher',
      'publishYear',
      'edition',
      'category',
      'shelfNumber',
      'callNumber',
      'totalCopies',
      'availableCopies',
      'language',
      'description',
      'status',
    ],
    guideRows: [
      {
        title: 'Required - Book title',
        isbn: 'Required - Unique ISBN / Book ID',
        author: 'Required - Author name',
        publisher: 'Optional',
        publishYear: 'Optional 4-digit year e.g. 2024',
        edition: 'Optional',
        category: 'General Reference | Computer Science | Engineering | Mathematics | Physics | Literature & Fiction | Business & Economics | History & Politics | Medical & Health | Arts & Design',
        shelfNumber: 'Optional e.g. A3-Rack4',
        callNumber: 'Optional',
        totalCopies: 'Required integer >= 1',
        availableCopies: 'Optional integer <= totalCopies',
        language: 'Optional e.g. English / Hindi',
        description: 'Optional',
        status: 'available | maintenance | archived',
      },
    ],
  },
  memberships: {
    headers: ['name', 'planType', 'durationDays', 'fee', 'description', 'isActive'],
    guideRows: [
      {
        name: 'Required - Unique Plan Name e.g. Monthly Morning',
        planType: 'daily | monthly | quarterly | half_yearly | yearly | custom',
        durationDays: 'Required integer >= 1',
        fee: 'Required number >= 0',
        description: 'Optional description',
        isActive: 'true | false (defaults to true)',
      },
    ],
  },
  seats: {
    headers: ['seatNumber', 'floor', 'section', 'status', 'hasSocket', 'hasLight'],
    guideRows: [
      {
        seatNumber: 'Required - Unique Seat ID e.g. S-101',
        floor: 'Optional e.g. Ground Floor',
        section: 'Optional e.g. Silent Zone',
        status: 'available | reserved | maintenance (occupied only via student allotment)',
        hasSocket: 'true | false',
        hasLight: 'true | false',
      },
    ],
  },
  fee_balances: {
    headers: ['studentId', 'mobile', 'feeAmount', 'paidAmount', 'notes'],
    guideRows: [
      {
        studentId: 'Student ID (or provide mobile to match existing student)',
        mobile: '10-digit mobile matching existing student',
        feeAmount: 'Required number >= 0',
        paidAmount: 'Required number >= 0',
        notes: 'Optional balance note',
      },
    ],
  },
};

function sanitizeSpreadsheetCell(value: unknown): string | number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (!value) return fallback;
  const v = value.trim().toLowerCase();
  if (['true', 'yes', '1', 'y', 'active'].includes(v)) return true;
  if (['false', 'no', '0', 'n', 'inactive'].includes(v)) return false;
  return fallback;
}

function normalizeExcelDate(val: string | undefined): string {
  if (!val) return '';
  const trimmed = val.trim();
  if (DATE_REGEX.test(trimmed)) return trimmed;
  // Handle Excel serial date numbers
  if (/^\d{5}$/.test(trimmed)) {
    const serial = Number(trimmed);
    const utcMs = (serial - 25569) * 86400 * 1000;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  }
  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().split('T')[0];
  }
  return trimmed;
}

function cleanHeaderKey(key: string): string {
  return key.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getCellValue(raw: Record<string, string>, field: string): string {
  const target = cleanHeaderKey(field);
  for (const k of Object.keys(raw)) {
    if (cleanHeaderKey(k) === target) {
      return String(raw[k] ?? '').trim();
    }
  }
  return '';
}

const VALID_CATEGORIES: BookCategory[] = [
  'Computer Science',
  'Engineering',
  'Mathematics',
  'Physics',
  'Literature & Fiction',
  'Business & Economics',
  'History & Politics',
  'Medical & Health',
  'Arts & Design',
  'General Reference',
];

const VALID_SHIFTS: ShiftType[] = ['full_day', 'morning', 'evening', 'night'];
const VALID_PLAN_TYPES: PlanType[] = ['daily', 'monthly', 'quarterly', 'half_yearly', 'yearly', 'custom'];
const VALID_SEAT_STATUS: SeatStatus[] = ['available', 'occupied', 'reserved', 'maintenance'];

export const ExcelImportExportView: React.FC = () => {
  const { currentLibraryId, currentLibrary, tenantAccess } = useTenant();
  const { books, currentUser, addToast, language, settings } = useApp();
  const { students, seats, plans, payments, attendance } = useReadingRoom();

  const isHindi = language === 'hi';
  const currency = settings.currencySymbol || '₹';

  const [activeTab, setActiveTab] = useState<ActiveTab>('import');

  // Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importEntity, setImportEntity] = useState<ImportEntity>('students');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [validatedRows, setValidatedRows] = useState<ParsedRowValidation[]>([]);
  const [duplicateMode, setDuplicateMode] = useState<DuplicateHandlingMode>('skip');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    success: number;
    skipped: number;
    failed: number;
    errors: string[];
  } | null>(null);

  // Export state
  const [exportDataset, setExportDataset] = useState<ExportDataset>('students');
  const [filterFromDate, setFilterFromDate] = useState('');
  const [filterToDate, setFilterToDate] = useState('');
  const [filterPlanId, setFilterPlanId] = useState('all');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState<'all' | 'paid' | 'due'>('all');
  const [filterStudentStatus, setFilterStudentStatus] = useState<'all' | 'active' | 'expired' | 'inactive'>('all');
  const [filterAttendanceStatus, setFilterAttendanceStatus] = useState<'all' | 'present' | 'half_day' | 'absent'>('all');
  const [exportSearch, setExportSearch] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<Set<string>>(new Set());
  const [isExporting, setIsExporting] = useState(false);

  // Audit history
  const [logs, setLogs] = useState<DataTransferLog[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  useEffect(() => {
    if (!currentLibraryId) {
      setLogs([]);
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    const q = query(
      collection(firestore, 'data_transfer_logs'),
      where('libraryId', '==', currentLibraryId)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as DataTransferLog), id: d.id }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setLogs(list);
        setHistoryLoading(false);
      },
      (err) => {
        console.warn('data_transfer_logs listener warning:', err?.code || err?.message);
        setHistoryLoading(false);
      }
    );
    return () => unsub();
  }, [currentLibraryId]);

  const writeTransferLog = async (payload: Omit<DataTransferLog, 'id' | 'libraryId' | 'createdAt' | 'performedBy' | 'performedByRole'>) => {
    if (!currentLibraryId) return;
    const id = `dtl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const entry: DataTransferLog = {
      ...payload,
      id,
      libraryId: currentLibraryId,
      performedBy: currentUser.displayName || currentUser.email || 'Owner',
      performedByRole: currentUser.role || 'OWNER',
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(firestore, 'data_transfer_logs', id), sanitizeForFirestore(entry));
  };

  const resetImportState = () => {
    setSelectedFileName('');
    setValidatedRows([]);
    setConfirmChecked(false);
    setImportSummary(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // STEP 1: Download Sample Template (.xlsx)
  const handleDownloadTemplate = (entity: ImportEntity) => {
    const cfg = TEMPLATE_CONFIG[entity];
    const headerRow: Record<string, string> = {};
    cfg.headers.forEach((h) => {
      headerRow[h] = '';
    });

    const wb = XLSX.utils.book_new();
    const wsTemplate = XLSX.utils.json_to_sheet([headerRow], { header: cfg.headers });
    // Clear sample blank row so template starts empty with headers only
    XLSX.utils.sheet_add_aoa(wsTemplate, [cfg.headers], { origin: 'A1' });
    wsTemplate['!ref'] = XLSX.utils.encode_range({
      s: { c: 0, r: 0 },
      e: { c: cfg.headers.length - 1, r: 0 },
    });
    wsTemplate['!cols'] = cfg.headers.map((h) => ({ wch: Math.max(16, h.length + 4) }));
    XLSX.utils.book_append_sheet(wb, wsTemplate, 'Template');

    const wsGuide = XLSX.utils.json_to_sheet(cfg.guideRows, { header: cfg.headers });
    wsGuide['!cols'] = cfg.headers.map(() => ({ wch: 28 }));
    XLSX.utils.book_append_sheet(wb, wsGuide, 'Format_Guide');

    const fullLibName = getFullLibraryName(currentLibrary, settings);
    const safePrefix = getLibraryFilenamePrefix(fullLibName, currentLibrary?.code);
    wb.Props = {
      Title: `${fullLibName || 'Library'} - ${entity} Import Template`,
      Author: fullLibName || 'Registered Library',
    };
    XLSX.writeFile(wb, `${safePrefix}_${entity}_Template.xlsx`);
    addToast({
      type: 'success',
      title: isHindi ? 'टेम्पलेट डाउनलोड हो गया' : 'Template Downloaded',
      message: `Fill the "Template" sheet (see "Format_Guide" for rules) and upload it back.`,
    });
  };

  // STEPS 3-5: Parse, Validate & Detect Duplicates (existing + in-file)
  const validateParsedRows = (entity: ImportEntity, rawRows: Record<string, string>[]): ParsedRowValidation[] => {
    const today = new Date().toISOString().split('T')[0];
    const seenKeys = new Set<string>();

    const existingStudentByCode = new Map(students.map((s) => [s.studentId.trim().toLowerCase(), s] as const));
    const existingStudentByMobile = new Map(
      students
        .map((s) => [s.mobile.replace(/\D/g, '').slice(-10), s] as const)
        .filter(([k]) => Boolean(k))
    );
    const existingPlanByName = new Map(plans.map((p) => [p.name.trim().toLowerCase(), p] as const));
    const existingBookByIsbn = new Map(
      books
        .map((b) => [b.isbn.trim().toLowerCase(), b] as const)
        .filter(([k]) => Boolean(k))
    );
    const existingSeatByNumber = new Map(seats.map((s) => [s.seatNumber.trim().toLowerCase(), s] as const));

    return rawRows.map((raw, idx) => {
      const rowNumber = idx + 2; // Excel row number (header is 1)
      const errors: string[] = [];
      const warnings: string[] = [];
      let isDuplicate = false;
      let duplicateReason: string | undefined;
      let existingDocId: string | undefined;
      let normalized: Record<string, any> = {};

      if (entity === 'students') {
        const studentId = getCellValue(raw, 'studentId');
        const name = getCellValue(raw, 'name');
        const mobileRaw = getCellValue(raw, 'mobile');
        const mobileDigits = mobileRaw.replace(/\D/g, '').slice(-10);
        const email = getCellValue(raw, 'email');
        const address = getCellValue(raw, 'address') || 'Not Provided';
        const fatherOrGuardianName = getCellValue(raw, 'fatherOrGuardianName');
        const shiftRaw = (getCellValue(raw, 'shift') || 'full_day').toLowerCase() as ShiftType;
        const joiningDate = normalizeExcelDate(getCellValue(raw, 'joiningDate')) || today;
        const expiryDateRaw = normalizeExcelDate(getCellValue(raw, 'expiryDate'));
        const planNameInput = getCellValue(raw, 'planName');
        const feeRaw = getCellValue(raw, 'feeAmount');
        const paidRaw = getCellValue(raw, 'paidAmount');
        const statusRaw = (getCellValue(raw, 'status') || 'active').toLowerCase();
        const emergencyContact = getCellValue(raw, 'emergencyContact');
        const notes = getCellValue(raw, 'notes');

        if (!name) errors.push('Missing required student name.');
        if (!mobileDigits || mobileDigits.length !== 10) {
          errors.push('Mobile must be a valid 10-digit number.');
        }
        if (email && !EMAIL_REGEX.test(email)) {
          errors.push('Invalid email format.');
        }
        if (!DATE_REGEX.test(joiningDate)) {
          errors.push('joiningDate must be YYYY-MM-DD.');
        }
        if (expiryDateRaw && !DATE_REGEX.test(expiryDateRaw)) {
          errors.push('expiryDate must be YYYY-MM-DD.');
        }

        const feeAmount = feeRaw ? Number(feeRaw) : 0;
        const paidAmount = paidRaw ? Number(paidRaw) : 0;
        if (Number.isNaN(feeAmount) || feeAmount < 0) errors.push('feeAmount must be >= 0.');
        if (Number.isNaN(paidAmount) || paidAmount < 0) errors.push('paidAmount must be >= 0.');
        if (!VALID_SHIFTS.includes(shiftRaw)) {
          warnings.push(`Unknown shift "${shiftRaw}", defaulting to full_day.`);
        }
        const status = (['active', 'expired', 'inactive'].includes(statusRaw)
          ? statusRaw
          : 'active') as 'active' | 'expired' | 'inactive';

        const matchedPlan =
          (planNameInput && existingPlanByName.get(planNameInput.toLowerCase())) ||
          plans[0];
        if (planNameInput && !existingPlanByName.get(planNameInput.toLowerCase())) {
          warnings.push(`Plan "${planNameInput}" not found; keeping label without linked planId.`);
        }

        const computedExpiry =
          expiryDateRaw && DATE_REGEX.test(expiryDateRaw)
            ? expiryDateRaw
            : (() => {
                const d = new Date(joiningDate);
                if (Number.isNaN(d.getTime())) return today;
                d.setDate(d.getDate() + (matchedPlan?.durationDays || 30));
                return d.toISOString().split('T')[0];
              })();

        // Duplicate check: existing + in-file
        const byCode = studentId ? existingStudentByCode.get(studentId.toLowerCase()) : undefined;
        const byMobile = mobileDigits ? existingStudentByMobile.get(mobileDigits) : undefined;
        const existingMatch = byCode || byMobile;
        if (existingMatch) {
          isDuplicate = true;
          existingDocId = existingMatch.id;
          duplicateReason = byCode
            ? `Student ID "${studentId}" already exists`
            : `Mobile "${mobileDigits}" already exists (${existingMatch.studentId})`;
        } else {
          const fileKey = `m:${mobileDigits}`;
          const codeKey = studentId ? `c:${studentId.toLowerCase()}` : '';
          if ((mobileDigits && seenKeys.has(fileKey)) || (codeKey && seenKeys.has(codeKey))) {
            isDuplicate = true;
            duplicateReason = 'Duplicate mobile or studentId inside uploaded file';
          }
          if (mobileDigits) seenKeys.add(fileKey);
          if (codeKey) seenKeys.add(codeKey);
        }

        const finalFee = feeRaw ? feeAmount : matchedPlan?.fee || 0;
        const dueAmount = Math.max(0, finalFee - paidAmount);
        normalized = {
          studentId: studentId || `RR-${new Date().getFullYear()}-${String(students.length + idx + 1).padStart(3, '0')}`,
          name,
          mobile: mobileDigits,
          email,
          address,
          fatherOrGuardianName,
          photoUrl: '',
          shift: VALID_SHIFTS.includes(shiftRaw) ? shiftRaw : 'full_day',
          joiningDate,
          expiryDate: computedExpiry,
          planId: matchedPlan?.id || '',
          planName: planNameInput || matchedPlan?.name || 'Monthly',
          planType: matchedPlan?.planType || 'monthly',
          feeAmount: finalFee,
          paidAmount,
          dueAmount,
          status,
          emergencyContact,
          notes,
        };
      } else if (entity === 'books') {
        const title = getCellValue(raw, 'title');
        const isbn = getCellValue(raw, 'isbn');
        const author = getCellValue(raw, 'author');
        const publisher = getCellValue(raw, 'publisher') || 'Unknown';
        const publishYearRaw = getCellValue(raw, 'publishYear');
        const edition = getCellValue(raw, 'edition');
        const categoryRaw = getCellValue(raw, 'category');
        const shelfNumber = getCellValue(raw, 'shelfNumber') || 'General';
        const callNumber = getCellValue(raw, 'callNumber');
        const totalCopiesRaw = getCellValue(raw, 'totalCopies');
        const availCopiesRaw = getCellValue(raw, 'availableCopies');
        const bookLang = getCellValue(raw, 'language') || 'English';
        const description = getCellValue(raw, 'description');
        const statusRaw = (getCellValue(raw, 'status') || 'available').toLowerCase();

        if (!title) errors.push('Missing required title.');
        if (!isbn) errors.push('Missing required ISBN / Book ID.');
        if (!author) errors.push('Missing required author.');

        const totalCopies = Number(totalCopiesRaw);
        if (!totalCopiesRaw || Number.isNaN(totalCopies) || totalCopies < 1 || !Number.isInteger(totalCopies)) {
          errors.push('totalCopies must be an integer >= 1.');
        }
        const availableCopies = availCopiesRaw ? Number(availCopiesRaw) : totalCopies;
        if (Number.isNaN(availableCopies) || availableCopies < 0 || availableCopies > Math.max(totalCopies, 0)) {
          errors.push('availableCopies must be between 0 and totalCopies.');
        }
        const publishYear = publishYearRaw ? Number(publishYearRaw) : new Date().getFullYear();
        if (publishYearRaw && (Number.isNaN(publishYear) || publishYear < 1800 || publishYear > 2100)) {
          errors.push('publishYear must be a valid 4-digit year.');
        }

        const matchedCategory = VALID_CATEGORIES.find(
          (c) => c.toLowerCase() === categoryRaw.toLowerCase()
        );
        if (categoryRaw && !matchedCategory) {
          warnings.push(`Category "${categoryRaw}" mapped to "General Reference".`);
        }

        const existingBook = isbn ? existingBookByIsbn.get(isbn.toLowerCase()) : undefined;
        if (existingBook) {
          isDuplicate = true;
          existingDocId = existingBook.id;
          duplicateReason = `ISBN "${isbn}" already exists in catalog`;
        } else if (isbn) {
          const key = `isbn:${isbn.toLowerCase()}`;
          if (seenKeys.has(key)) {
            isDuplicate = true;
            duplicateReason = `Duplicate ISBN "${isbn}" inside uploaded file`;
          }
          seenKeys.add(key);
        }

        normalized = {
          title,
          isbn,
          author,
          publisher,
          publishYear,
          edition,
          category: matchedCategory || 'General Reference',
          shelfNumber,
          callNumber,
          totalCopies: Number.isNaN(totalCopies) ? 1 : totalCopies,
          availableCopies: Number.isNaN(availableCopies) ? 1 : availableCopies,
          language: bookLang,
          description,
          status: (['available', 'maintenance', 'archived'].includes(statusRaw)
            ? statusRaw
            : 'available') as 'available' | 'maintenance' | 'archived',
        };
      } else if (entity === 'memberships') {
        const name = getCellValue(raw, 'name');
        const planTypeRaw = (getCellValue(raw, 'planType') || 'monthly').toLowerCase() as PlanType;
        const durationRaw = getCellValue(raw, 'durationDays');
        const feeRaw = getCellValue(raw, 'fee');
        const description = getCellValue(raw, 'description');
        const isActive = parseBool(getCellValue(raw, 'isActive'), true);

        if (!name) errors.push('Missing required plan name.');
        const durationDays = Number(durationRaw);
        if (!durationRaw || Number.isNaN(durationDays) || durationDays < 1) {
          errors.push('durationDays must be a positive number.');
        }
        const fee = Number(feeRaw);
        if (feeRaw === '' || Number.isNaN(fee) || fee < 0) {
          errors.push('fee must be a number >= 0.');
        }
        if (!VALID_PLAN_TYPES.includes(planTypeRaw)) {
          warnings.push(`Unknown planType "${planTypeRaw}", defaulting to custom.`);
        }

        const existingPlan = name ? existingPlanByName.get(name.toLowerCase()) : undefined;
        if (existingPlan) {
          isDuplicate = true;
          existingDocId = existingPlan.id;
          duplicateReason = `Plan "${name}" already exists`;
        } else if (name) {
          const key = `plan:${name.toLowerCase()}`;
          if (seenKeys.has(key)) {
            isDuplicate = true;
            duplicateReason = `Duplicate plan "${name}" inside uploaded file`;
          }
          seenKeys.add(key);
        }

        normalized = {
          name,
          planType: VALID_PLAN_TYPES.includes(planTypeRaw) ? planTypeRaw : 'custom',
          durationDays: Number.isNaN(durationDays) ? 30 : Math.round(durationDays),
          fee: Number.isNaN(fee) ? 0 : fee,
          description,
          isActive,
        };
      } else if (entity === 'seats') {
        const seatNumber = getCellValue(raw, 'seatNumber').toUpperCase();
        const floor = getCellValue(raw, 'floor') || 'Ground Floor';
        const section = getCellValue(raw, 'section') || 'Main Study Hall';
        const statusRaw = (getCellValue(raw, 'status') || 'available').toLowerCase() as SeatStatus;
        const hasSocket = parseBool(getCellValue(raw, 'hasSocket'), true);
        const hasLight = parseBool(getCellValue(raw, 'hasLight'), true);

        if (!seatNumber) errors.push('Missing required seatNumber.');
        if (statusRaw === 'occupied') {
          errors.push('Cannot import seat as "occupied" without student allocation; use "available".');
        } else if (!VALID_SEAT_STATUS.includes(statusRaw)) {
          warnings.push(`Unknown status "${statusRaw}", defaulting to available.`);
        }

        const existingSeat = seatNumber ? existingSeatByNumber.get(seatNumber.toLowerCase()) : undefined;
        if (existingSeat) {
          isDuplicate = true;
          existingDocId = existingSeat.id;
          duplicateReason = `Seat "${seatNumber}" already exists`;
        } else if (seatNumber) {
          const key = `seat:${seatNumber.toLowerCase()}`;
          if (seenKeys.has(key)) {
            isDuplicate = true;
            duplicateReason = `Duplicate seat "${seatNumber}" inside uploaded file`;
          }
          seenKeys.add(key);
        }

        normalized = {
          seatNumber,
          floor,
          section,
          status: VALID_SEAT_STATUS.includes(statusRaw) && statusRaw !== 'occupied' ? statusRaw : 'available',
          hasSocket,
          hasLight,
        };
      } else if (entity === 'fee_balances') {
        const studentId = getCellValue(raw, 'studentId');
        const mobileDigits = getCellValue(raw, 'mobile').replace(/\D/g, '').slice(-10);
        const feeRaw = getCellValue(raw, 'feeAmount');
        const paidRaw = getCellValue(raw, 'paidAmount');
        const notes = getCellValue(raw, 'notes');

        if (!studentId && !mobileDigits) {
          errors.push('Provide studentId or 10-digit mobile to match existing student.');
        }
        const feeAmount = Number(feeRaw);
        const paidAmount = Number(paidRaw);
        if (feeRaw === '' || Number.isNaN(feeAmount) || feeAmount < 0) {
          errors.push('feeAmount must be a number >= 0.');
        }
        if (paidRaw === '' || Number.isNaN(paidAmount) || paidAmount < 0) {
          errors.push('paidAmount must be a number >= 0.');
        }

        const match =
          (studentId ? existingStudentByCode.get(studentId.toLowerCase()) : undefined) ||
          (mobileDigits ? existingStudentByMobile.get(mobileDigits) : undefined);
        if (!match) {
          errors.push('No matching existing student found for this studentId/mobile.');
        } else {
          existingDocId = match.id;
          const dupKey = `fb:${match.id}`;
          if (seenKeys.has(dupKey)) {
            isDuplicate = true;
            duplicateReason = `Multiple rows reference student ${match.studentId}`;
          }
          seenKeys.add(dupKey);
        }

        normalized = {
          studentId: match?.studentId || studentId,
          studentName: match?.name || '',
          feeAmount: Number.isNaN(feeAmount) ? 0 : feeAmount,
          paidAmount: Number.isNaN(paidAmount) ? 0 : paidAmount,
          dueAmount: Math.max(0, (Number.isNaN(feeAmount) ? 0 : feeAmount) - (Number.isNaN(paidAmount) ? 0 : paidAmount)),
          notes,
        };
      }

      const status: ParsedRowValidation['status'] =
        errors.length > 0 ? 'error' : isDuplicate ? 'duplicate' : 'valid';

      return {
        rowNumber,
        raw,
        errors,
        warnings,
        isDuplicate,
        duplicateReason,
        existingDocId,
        status,
        normalized,
      };
    });
  };

  // STEP 2: Handle file upload
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportSummary(null);
    setConfirmChecked(false);

    if (file.size > MAX_UPLOAD_BYTES) {
      addToast({
        type: 'error',
        title: 'File Too Large',
        message: 'Maximum allowed upload size is 5 MB.',
      });
      e.target.value = '';
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !['xlsx', 'xls', 'csv'].includes(ext)) {
      addToast({
        type: 'error',
        title: 'Unsupported File Format',
        message: 'Please upload a valid .xlsx or .csv file.',
      });
      e.target.value = '';
      return;
    }

    setIsParsing(true);
    setSelectedFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', raw: false });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        throw new Error('The uploaded file contains no sheets.');
      }
      const sheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet, {
        defval: '',
        raw: false,
      });

      if (rows.length === 0) {
        setValidatedRows([]);
        addToast({
          type: 'warning',
          title: 'Empty File',
          message: 'No data rows were found under the header row.',
        });
        return;
      }

      if (rows.length > 2000) {
        throw new Error('Maximum 2,000 rows per import batch. Please split the file.');
      }

      const validated = validateParsedRows(importEntity, rows);
      setValidatedRows(validated);
      addToast({
        type: 'info',
        title: 'File Parsed & Validated',
        message: `Found ${validated.length} row(s). Review validation results before importing.`,
      });
    } catch (err: any) {
      console.error('Import parse error:', err);
      setValidatedRows([]);
      addToast({
        type: 'error',
        title: 'Failed to Read File',
        message: err?.message || 'Unable to parse spreadsheet.',
      });
    } finally {
      setIsParsing(false);
    }
  };

  const validationStats = useMemo(() => {
    const valid = validatedRows.filter((r) => r.status === 'valid').length;
    const duplicate = validatedRows.filter((r) => r.status === 'duplicate').length;
    const error = validatedRows.filter((r) => r.status === 'error').length;
    return { total: validatedRows.length, valid, duplicate, error };
  }, [validatedRows]);

  // STEPS 8-10: Confirm & Commit Batch Import
  const handleConfirmImport = async () => {
    if (!currentLibraryId) return;
    if (tenantAccess.isRestricted) {
      addToast({
        type: 'error',
        title: 'Write Restricted',
        message: tenantAccess.restrictionTitle || 'Your subscription is currently read-only.',
      });
      return;
    }

    if (validatedRows.length === 0 || !confirmChecked) return;

    setIsImporting(true);
    let successCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const runtimeErrors: string[] = [];
    const nowIso = new Date().toISOString();

    const ops: Array<{ type: 'set' | 'update'; ref: ReturnType<typeof doc>; data: Record<string, any> }> = [];

    for (const row of validatedRows) {
      if (row.status === 'error') {
        failedCount += 1;
        runtimeErrors.push(`Row ${row.rowNumber}: ${row.errors.join(' ')}`);
        continue;
      }

      if (row.status === 'duplicate') {
        if (importEntity === 'fee_balances' && row.existingDocId && duplicateMode !== 'update') {
          skippedCount += 1;
          continue;
        }
        if (duplicateMode === 'skip' || duplicateMode === 'flag') {
          skippedCount += 1;
          continue;
        }
        if (duplicateMode === 'update' && !row.existingDocId) {
          // In-file duplicate without existing DB doc cannot be updated safely
          skippedCount += 1;
          runtimeErrors.push(`Row ${row.rowNumber}: Skipped in-file duplicate.`);
          continue;
        }
      }

      try {
        if (importEntity === 'students') {
          const isUpdate = Boolean(row.existingDocId && duplicateMode === 'update');
          const id = isUpdate
            ? row.existingDocId!
            : `rr_stu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${row.rowNumber}`;
          const payload = isUpdate
            ? { ...row.normalized, libraryId: currentLibraryId, updatedAt: nowIso }
            : { ...row.normalized, id, libraryId: currentLibraryId, createdAt: nowIso, updatedAt: nowIso };
          ops.push({
            type: isUpdate ? 'update' : 'set',
            ref: doc(firestore, 'rr_students', id),
            data: sanitizeForFirestore(payload),
          });
        } else if (importEntity === 'books') {
          const isUpdate = Boolean(row.existingDocId && duplicateMode === 'update');
          const id = isUpdate
            ? row.existingDocId!
            : `book_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${row.rowNumber}`;
          const payload = isUpdate
            ? { ...row.normalized, libraryId: currentLibraryId, updatedAt: nowIso }
            : { ...row.normalized, id, libraryId: currentLibraryId, createdAt: nowIso, updatedAt: nowIso };
          ops.push({
            type: isUpdate ? 'update' : 'set',
            ref: doc(firestore, 'books', id),
            data: sanitizeForFirestore(payload),
          });
        } else if (importEntity === 'memberships') {
          const isUpdate = Boolean(row.existingDocId && duplicateMode === 'update');
          const id = isUpdate
            ? row.existingDocId!
            : `rr_plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${row.rowNumber}`;
          const payload = { ...row.normalized, id, libraryId: currentLibraryId };
          ops.push({
            type: isUpdate ? 'update' : 'set',
            ref: doc(firestore, 'rr_plans', id),
            data: sanitizeForFirestore(payload),
          });
        } else if (importEntity === 'seats') {
          const isUpdate = Boolean(row.existingDocId && duplicateMode === 'update');
          const id = isUpdate
            ? row.existingDocId!
            : `rr_seat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${row.rowNumber}`;
          const payload = isUpdate
            ? {
                floor: row.normalized.floor,
                section: row.normalized.section,
                status: row.normalized.status,
                hasSocket: row.normalized.hasSocket,
                hasLight: row.normalized.hasLight,
                libraryId: currentLibraryId,
              }
            : { ...row.normalized, id, libraryId: currentLibraryId };
          ops.push({
            type: isUpdate ? 'update' : 'set',
            ref: doc(firestore, 'rr_seats', id),
            data: sanitizeForFirestore(payload),
          });
        } else if (importEntity === 'fee_balances') {
          if (!row.existingDocId) {
            failedCount += 1;
            continue;
          }
          ops.push({
            type: 'update',
            ref: doc(firestore, 'rr_students', row.existingDocId),
            data: sanitizeForFirestore({
              feeAmount: row.normalized.feeAmount,
              paidAmount: row.normalized.paidAmount,
              dueAmount: row.normalized.dueAmount,
              notes: row.normalized.notes || undefined,
              updatedAt: nowIso,
            }),
          });
        }
      } catch (e: any) {
        failedCount += 1;
        runtimeErrors.push(`Row ${row.rowNumber}: ${e?.message || 'Preparation failed.'}`);
      }
    }

    try {
      // Batch writes in chunks of 400 (Firestore max is 500)
      const CHUNK = 400;
      for (let i = 0; i < ops.length; i += CHUNK) {
        const chunk = ops.slice(i, i + CHUNK);
        const batch = writeBatch(firestore);
        for (const op of chunk) {
          if (op.type === 'update') {
            batch.update(op.ref, op.data);
          } else {
            batch.set(op.ref, op.data);
          }
        }
        await batch.commit();
        successCount += chunk.length;
      }

      const ext = selectedFileName.toLowerCase().endsWith('.csv') ? 'csv' : 'xlsx';
      await writeTransferLog({
        type: 'import',
        entity: importEntity as DataTransferEntity,
        format: ext as DataTransferFormat,
        fileName: selectedFileName || `${importEntity}_import.${ext}`,
        totalRows: validatedRows.length,
        successCount,
        skippedCount,
        failedCount,
        duplicateMode,
        notes: runtimeErrors.length > 0 ? runtimeErrors.slice(0, 5).join(' | ') : 'Completed cleanly',
      });

      setImportSummary({
        success: successCount,
        skipped: skippedCount,
        failed: failedCount,
        errors: runtimeErrors,
      });
      setConfirmChecked(false);
      addToast({
        type: failedCount > 0 && successCount === 0 ? 'error' : 'success',
        title: 'Import Completed',
        message: `${successCount} imported, ${skippedCount} skipped, ${failedCount} failed.`,
      });
    } catch (err: any) {
      console.error('Batch import commit error:', err);
      runtimeErrors.push(err?.message || 'Firestore batch write failed.');
      failedCount += ops.length - successCount;
      setImportSummary({
        success: successCount,
        skipped: skippedCount,
        failed: failedCount,
        errors: runtimeErrors,
      });
      addToast({
        type: 'error',
        title: 'Import Error',
        message: err?.message || 'Could not commit records to Firestore.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  // EXPORT: Filtered datasets with row keys for selection
  const exportView = useMemo((): {
    headers: string[];
    rows: Array<{ key: string; cells: Record<string, string | number> }>;
  } => {
    const q = exportSearch.trim().toLowerCase();
    const inDateRange = (dateStr?: string) => {
      if (!dateStr) return true;
      const d = dateStr.split('T')[0];
      if (filterFromDate && d < filterFromDate) return false;
      if (filterToDate && d > filterToDate) return false;
      return true;
    };

    if (exportDataset === 'students') {
      const filtered = students.filter((s) => {
        if (filterStudentStatus !== 'all' && s.status !== filterStudentStatus) return false;
        if (filterPlanId !== 'all' && s.planId !== filterPlanId) return false;
        if (filterPaymentStatus === 'paid' && s.dueAmount > 0) return false;
        if (filterPaymentStatus === 'due' && s.dueAmount <= 0) return false;
        if (!inDateRange(s.joiningDate)) return false;
        if (q && !`${s.name} ${s.studentId} ${s.mobile} ${s.email || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
      return {
        headers: ['Student ID', 'Name', 'Mobile', 'Email', 'Plan', 'Shift', 'Seat', 'Joining', 'Expiry', 'Fee', 'Paid', 'Due', 'Status'],
        rows: filtered.map((s) => ({
          key: s.id,
          cells: {
            'Student ID': s.studentId,
            Name: s.name,
            Mobile: s.mobile,
            Email: s.email || '',
            Plan: s.planName,
            Shift: s.shift,
            Seat: s.allottedSeatNumber || '',
            Joining: s.joiningDate,
            Expiry: s.expiryDate,
            Fee: s.feeAmount,
            Paid: s.paidAmount,
            Due: s.dueAmount,
            Status: s.status,
          },
        })),
      };
    }

    if (exportDataset === 'books') {
      const filtered = books.filter((b) => {
        if (q && !`${b.title} ${b.isbn} ${b.author} ${b.category}`.toLowerCase().includes(q)) return false;
        return true;
      });
      return {
        headers: ['Title', 'ISBN', 'Author', 'Category', 'Publisher', 'Year', 'Shelf', 'Total Copies', 'Available', 'Status'],
        rows: filtered.map((b) => ({
          key: b.id,
          cells: {
            Title: b.title,
            ISBN: b.isbn,
            Author: b.author,
            Category: b.category,
            Publisher: b.publisher,
            Year: b.publishYear,
            Shelf: b.shelfNumber,
            'Total Copies': b.totalCopies,
            Available: b.availableCopies,
            Status: b.status,
          },
        })),
      };
    }

    if (exportDataset === 'attendance') {
      const filtered = attendance.filter((a) => {
        if (filterAttendanceStatus !== 'all' && a.status !== filterAttendanceStatus) return false;
        if (!inDateRange(a.date)) return false;
        if (q && !`${a.studentName} ${a.studentCode} ${a.seatNumber || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
      return {
        headers: ['Date', 'Student ID', 'Student Name', 'Seat', 'Shift', 'Check-In', 'Check-Out', 'Status'],
        rows: filtered.map((a) => ({
          key: a.id,
          cells: {
            Date: a.date,
            'Student ID': a.studentCode,
            'Student Name': a.studentName,
            Seat: a.seatNumber || '',
            Shift: a.shift || '',
            'Check-In': a.checkInTime,
            'Check-Out': a.checkOutTime || '',
            Status: a.status,
          },
        })),
      };
    }

    if (exportDataset === 'fees' || exportDataset === 'pending_dues') {
      const filtered = students.filter((s) => {
        if (exportDataset === 'pending_dues' && s.dueAmount <= 0) return false;
        if (filterStudentStatus !== 'all' && s.status !== filterStudentStatus) return false;
        if (filterPlanId !== 'all' && s.planId !== filterPlanId) return false;
        if (exportDataset === 'fees') {
          if (filterPaymentStatus === 'paid' && s.dueAmount > 0) return false;
          if (filterPaymentStatus === 'due' && s.dueAmount <= 0) return false;
        }
        if (!inDateRange(s.joiningDate)) return false;
        if (q && !`${s.name} ${s.studentId} ${s.mobile}`.toLowerCase().includes(q)) return false;
        return true;
      });
      return {
        headers: ['Student ID', 'Name', 'Mobile', 'Plan', 'Seat', 'Expiry', 'Total Fee', 'Paid', 'Pending Due', 'Status'],
        rows: filtered.map((s) => ({
          key: s.id,
          cells: {
            'Student ID': s.studentId,
            Name: s.name,
            Mobile: s.mobile,
            Plan: s.planName,
            Seat: s.allottedSeatNumber || '',
            Expiry: s.expiryDate,
            'Total Fee': s.feeAmount,
            Paid: s.paidAmount,
            'Pending Due': s.dueAmount,
            Status: s.dueAmount > 0 ? 'Due' : 'Paid',
          },
        })),
      };
    }

    if (exportDataset === 'payments') {
      const filtered = payments.filter((p) => {
        if (filterPlanId !== 'all' && p.planId !== filterPlanId) return false;
        if (!inDateRange(p.paymentDate)) return false;
        if (q && !`${p.receiptNumber} ${p.studentName} ${p.studentCode} ${p.mobile || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
      return {
        headers: ['Receipt No', 'Date', 'Student ID', 'Student Name', 'Plan', 'Amount', 'Discount', 'GST', 'Net Paid', 'Method', 'Collected By'],
        rows: filtered.map((p) => ({
          key: p.id,
          cells: {
            'Receipt No': p.receiptNumber,
            Date: (p.paymentDate || '').split('T')[0],
            'Student ID': p.studentCode,
            'Student Name': p.studentName,
            Plan: p.planName,
            Amount: p.amount,
            Discount: p.discount || 0,
            GST: p.gstAmount || 0,
            'Net Paid': p.netAmount,
            Method: p.paymentMethod,
            'Collected By': p.collectedBy,
          },
        })),
      };
    }

    if (exportDataset === 'memberships') {
      const filtered = plans.filter((p) => {
        if (q && !`${p.name} ${p.planType} ${p.description}`.toLowerCase().includes(q)) return false;
        return true;
      });
      return {
        headers: ['Plan Name', 'Type', 'Duration (Days)', 'Fee', 'Status', 'Description'],
        rows: filtered.map((p) => ({
          key: p.id,
          cells: {
            'Plan Name': p.name,
            Type: p.planType,
            'Duration (Days)': p.durationDays,
            Fee: p.fee,
            Status: p.isActive ? 'Active' : 'Inactive',
            Description: p.description || '',
          },
        })),
      };
    }

    // seats
    const filtered = seats.filter((s) => {
      if (q && !`${s.seatNumber} ${s.floor} ${s.section} ${s.currentStudentName || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return {
      headers: ['Seat Number', 'Floor', 'Section', 'Status', 'Student Name', 'Allotted At', 'Power Socket', 'Desk Light'],
      rows: filtered.map((s) => ({
        key: s.id,
        cells: {
          'Seat Number': s.seatNumber,
          Floor: s.floor,
          Section: s.section,
          Status: s.status,
          'Student Name': s.currentStudentName || '',
          'Allotted At': s.allottedAt ? s.allottedAt.split('T')[0] : '',
          'Power Socket': s.hasSocket ? 'Yes' : 'No',
          'Desk Light': s.hasLight ? 'Yes' : 'No',
        },
      })),
    };
  }, [
    exportDataset,
    students,
    books,
    attendance,
    payments,
    plans,
    seats,
    exportSearch,
    filterFromDate,
    filterToDate,
    filterPlanId,
    filterPaymentStatus,
    filterStudentStatus,
    filterAttendanceStatus,
  ]);

  // Reset selections when switching dataset
  useEffect(() => {
    setSelectedRowKeys(new Set());
  }, [exportDataset]);

  const toggleSelectAll = () => {
    if (selectedRowKeys.size === exportView.rows.length) {
      setSelectedRowKeys(new Set());
    } else {
      setSelectedRowKeys(new Set(exportView.rows.map((r) => r.key)));
    }
  };

  const toggleRowSelection = (key: string) => {
    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleExport = async (format: DataTransferFormat) => {
    const activeRows =
      selectedRowKeys.size > 0
        ? exportView.rows.filter((r) => selectedRowKeys.has(r.key))
        : exportView.rows;

    if (activeRows.length === 0) {
      addToast({
        type: 'warning',
        title: 'Nothing to Export',
        message: 'No records match your current filters.',
      });
      return;
    }

    setIsExporting(true);
    const stamp = new Date().toISOString().split('T')[0];
    const fullLibName = getFullLibraryName(currentLibrary, settings);
    const safeLib = getLibraryFilenamePrefix(fullLibName, currentLibrary?.code);
    const fileName = `${safeLib}_${exportDataset}_${stamp}.${format}`;
    const reportLabel = EXPORT_OPTIONS.find((e) => e.id === exportDataset)?.label || exportDataset;

    try {
      const dataObjects = activeRows.map((r) => {
        const safe: Record<string, string | number> = {};
        exportView.headers.forEach((h) => {
          safe[h] = sanitizeSpreadsheetCell(r.cells[h]);
        });
        return safe;
      });

      if (format === 'xlsx' || format === 'csv') {
        const wb = XLSX.utils.book_new();
        wb.Props = {
          Title: `${fullLibName || 'Library'} - ${reportLabel}`,
          Author: fullLibName || 'Registered Library',
        };
        const ws = XLSX.utils.json_to_sheet(dataObjects, { header: exportView.headers });
        ws['!cols'] = exportView.headers.map((h) => ({ wch: Math.max(14, h.length + 4) }));
        XLSX.utils.book_append_sheet(wb, ws, exportDataset.slice(0, 31));
        XLSX.writeFile(wb, fileName, { bookType: format === 'csv' ? 'csv' : 'xlsx' });
      } else {
        const docPdf = new jsPDF({ orientation: exportView.headers.length > 7 ? 'landscape' : 'portrait' });
        const contact = getLibraryContactInfo(settings, currentLibrary);
        const tableStartY = drawWrappedLibraryHeaderPdf(docPdf, {
          libraryName: fullLibName,
          address: contact.address,
          phone: contact.phone,
          email: contact.email,
          gstNumber: contact.gstNumber,
          reportTitle: reportLabel,
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')} | Records: ${activeRows.length}`,
          marginX: 14,
          startY: 14,
        });

        autoTable(docPdf, {
          startY: tableStartY,
          head: [exportView.headers],
          body: activeRows.map((r) => exportView.headers.map((h) => String(r.cells[h] ?? ''))),
          styles: { fontSize: 7.5, cellPadding: 2 },
          headStyles: { fillColor: [79, 70, 229] },
        });
        docPdf.save(fileName);
      }

      if (!tenantAccess.isRestricted) {
        await writeTransferLog({
          type: 'export',
          entity: exportDataset as DataTransferEntity,
          format,
          fileName,
          totalRows: activeRows.length,
          successCount: activeRows.length,
          skippedCount: 0,
          failedCount: 0,
          notes: selectedRowKeys.size > 0 ? 'Selected rows export' : 'Filtered export',
        });
      }

      addToast({
        type: 'success',
        title: `Exported ${format.toUpperCase()}`,
        message: `${activeRows.length} record(s) downloaded as ${fileName}.`,
      });
    } catch (err: any) {
      console.error('Export error:', err);
      addToast({
        type: 'error',
        title: 'Export Failed',
        message: err?.message || 'Unable to generate export file.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <span>{isHindi ? 'एक्सेल इम्पोर्ट / एक्सपोर्ट' : 'Excel Import / Export'}</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {isHindi
              ? 'छात्र, किताबें, प्लान, सीटें और फीस डेटा को XLSX, CSV और PDF में सुरक्षित रूप से इम्पोर्ट व एक्सपोर्ट करें।'
              : 'Safely import spreadsheets with validation and duplicate checks, or export filtered XLSX, CSV & PDF reports.'}
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center p-1 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-x-auto max-w-full">
          {(
            [
              { id: 'import', label: isHindi ? 'इम्पोर्ट' : 'Import', icon: Upload },
              { id: 'export', label: isHindi ? 'एक्सपोर्ट' : 'Export', icon: Download },
              { id: 'history', label: isHindi ? 'हिस्ट्री' : 'History', icon: History },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  active ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* IMPORT TAB */}
      {activeTab === 'import' && (
        <div className="space-y-5">
          {tenantAccess.isRestricted && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Imports are paused in read-only mode</p>
                <p className="mt-0.5">You can still download templates and export your existing library records.</p>
              </div>
            </div>
          )}

          {/* Step 1 & 2 Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Entity selection */}
              <div className="lg:col-span-5 space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  1. Select Module to Import
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {IMPORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setImportEntity(opt.id);
                        resetImportState();
                      }}
                      className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                        importEntity === opt.id
                          ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600/20'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50/50'
                      }`}
                    >
                      <p className={`text-xs font-bold ${importEntity === opt.id ? 'text-indigo-700' : 'text-slate-800'}`}>
                        {opt.label}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Template & Upload controls */}
              <div className="lg:col-span-7 flex flex-col justify-between gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <p className="text-xs font-bold text-slate-800">
                    2. Download Blank Template (.xlsx)
                  </p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    The workbook includes a blank <span className="font-semibold text-slate-700">Template</span> sheet and a <span className="font-semibold text-slate-700">Format_Guide</span> sheet explaining required columns and valid formats. No sample rows are auto-imported.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate(importEntity)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download {IMPORT_OPTIONS.find((o) => o.id === importEntity)?.label} Template
                  </button>
                </div>

                <div className="p-5 rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50/40 text-center space-y-3 transition">
                  <Upload className="w-7 h-7 text-indigo-600 mx-auto" />
                  <div>
                    <p className="text-xs font-bold text-slate-800">
                      3. Upload Filled Spreadsheet (.xlsx or .csv)
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Max file size: 5 MB • Up to 2,000 rows per batch
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isParsing || tenantAccess.isRestricted}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                    >
                      {isParsing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      {selectedFileName ? 'Re-upload Corrected File' : 'Choose Excel / CSV File'}
                    </button>
                    {selectedFileName && (
                      <button
                        type="button"
                        onClick={resetImportState}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Clear
                      </button>
                    )}
                  </div>
                  {selectedFileName && (
                    <p className="text-[11px] text-indigo-700 font-semibold font-mono truncate">
                      Selected: {selectedFileName}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Summary after commit */}
          {importSummary && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>Import Summary Report</span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <p className="text-[11px] font-semibold text-emerald-700">Success</p>
                  <p className="text-xl font-black text-emerald-800">{importSummary.success}</p>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <p className="text-[11px] font-semibold text-amber-700">Skipped</p>
                  <p className="text-xl font-black text-amber-800">{importSummary.skipped}</p>
                </div>
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                  <p className="text-[11px] font-semibold text-rose-700">Failed</p>
                  <p className="text-xl font-black text-rose-800">{importSummary.failed}</p>
                </div>
              </div>
              {importSummary.errors.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 text-xs text-rose-800 space-y-1 max-h-40 overflow-y-auto">
                  {importSummary.errors.slice(0, 25).map((e, i) => (
                    <p key={i} className="font-mono text-[11px]">• {e}</p>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Validation Preview & Duplicate Handling */}
          {validatedRows.length > 0 && !importSummary && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    4. Validation Preview ({validationStats.total} rows)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Rows are checked for required fields, valid formats, and duplicates before writing to Firestore.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700">
                    {validationStats.valid} Valid
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                    {validationStats.duplicate} Duplicate
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-700">
                    {validationStats.error} Error
                  </span>
                </div>
              </div>

              {/* Duplicate handling mode */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-700">Duplicate Handling Policy:</span>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'skip', label: 'Skip Duplicates (Default)' },
                      { id: 'update', label: 'Update Existing Records' },
                      { id: 'flag', label: 'Flag Only (Do Not Write)' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDuplicateMode(m.id)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        duplicateMode === m.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Preview Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-96">
                <table className="w-full text-left text-xs min-w-[680px]">
                  <thead className="bg-slate-100 text-slate-600 sticky top-0 z-10">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">Row #</th>
                      <th className="py-2.5 px-3 font-bold">Status</th>
                      <th className="py-2.5 px-3 font-bold">Record Summary</th>
                      <th className="py-2.5 px-3 font-bold">Validation Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {validatedRows.slice(0, 150).map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={
                          row.status === 'error'
                            ? 'bg-rose-50/40'
                            : row.status === 'duplicate'
                            ? 'bg-amber-50/40'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-700">{row.rowNumber}</td>
                        <td className="py-2.5 px-3">
                          {row.status === 'valid' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                              <CheckCircle2 className="w-3 h-3" /> Valid
                            </span>
                          )}
                          {row.status === 'duplicate' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                              <AlertTriangle className="w-3 h-3" /> Duplicate
                            </span>
                          )}
                          {row.status === 'error' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[10px]">
                              <XCircle className="w-3 h-3" /> Error
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800 font-medium">
                          {importEntity === 'students' && `${row.normalized.name || '—'} • ${row.normalized.mobile || '—'} • ${row.normalized.planName || ''}`}
                          {importEntity === 'books' && `${row.normalized.title || '—'} • ISBN: ${row.normalized.isbn || '—'} • Copies: ${row.normalized.totalCopies}`}
                          {importEntity === 'memberships' && `${row.normalized.name || '—'} • ${row.normalized.durationDays}d • ${currency}${row.normalized.fee}`}
                          {importEntity === 'seats' && `Seat ${row.normalized.seatNumber || '—'} • ${row.normalized.floor} / ${row.normalized.section}`}
                          {importEntity === 'fee_balances' && `${row.normalized.studentId || '—'} (${row.normalized.studentName || 'Unmatched'}) • Fee ${currency}${row.normalized.feeAmount} / Paid ${currency}${row.normalized.paidAmount}`}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] space-y-0.5">
                          {row.errors.map((er, i) => (
                            <p key={i} className="text-rose-700 font-semibold">Error: {er}</p>
                          ))}
                          {row.duplicateReason && (
                            <p className="text-amber-800 font-semibold">Duplicate: {row.duplicateReason}</p>
                          )}
                          {row.warnings.map((w, i) => (
                            <p key={i} className="text-slate-500">Note: {w}</p>
                          ))}
                          {row.errors.length === 0 && !row.duplicateReason && row.warnings.length === 0 && (
                            <span className="text-emerald-700">Ready to import</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {validatedRows.length > 150 && (
                <p className="text-[11px] text-slate-500">
                  Showing first 150 of {validatedRows.length} rows. All {validatedRows.length} rows will be processed on confirm.
                </p>
              )}

              {/* Explicit Confirmation */}
              <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmChecked}
                    onChange={(e) => setConfirmChecked(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    I reviewed the preview above and confirm importing into <strong>{currentLibrary?.name || currentLibraryId}</strong>.
                  </span>
                </label>

                <button
                  type="button"
                  disabled={!confirmChecked || isImporting || tenantAccess.isRestricted}
                  onClick={handleConfirmImport}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition cursor-pointer shrink-0"
                >
                  {isImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Confirm & Import Records
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* EXPORT TAB */}
      {activeTab === 'export' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-5">
          {/* Dataset Selector */}
          <div className="flex flex-wrap gap-2">
            {EXPORT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setExportDataset(opt.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  exportDataset === opt.id
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Filters */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={exportSearch}
                onChange={(e) => setExportSearch(e.target.value)}
                placeholder="Search records..."
                className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:border-indigo-500"
              />
            </div>

            {['students', 'attendance', 'fees', 'pending_dues', 'payments'].includes(exportDataset) && (
              <>
                <input
                  type="date"
                  value={filterFromDate}
                  onChange={(e) => setFilterFromDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                  aria-label="From date"
                />
                <input
                  type="date"
                  value={filterToDate}
                  onChange={(e) => setFilterToDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                  aria-label="To date"
                />
              </>
            )}

            {['students', 'fees', 'pending_dues', 'payments'].includes(exportDataset) && (
              <select
                value={filterPlanId}
                onChange={(e) => setFilterPlanId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
              >
                <option value="all">All Membership Plans</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            )}

            {['students', 'fees', 'pending_dues'].includes(exportDataset) && (
              <select
                value={filterStudentStatus}
                onChange={(e) => setFilterStudentStatus(e.target.value as any)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
              >
                <option value="all">All Student Status</option>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="inactive">Inactive</option>
              </select>
            )}

            {['students', 'fees'].includes(exportDataset) && (
              <select
                value={filterPaymentStatus}
                onChange={(e) => setFilterPaymentStatus(e.target.value as any)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
              >
                <option value="all">All Payment Status</option>
                <option value="paid">Paid / No Due</option>
                <option value="due">Pending Due</option>
              </select>
            )}

            {exportDataset === 'attendance' && (
              <select
                value={filterAttendanceStatus}
                onChange={(e) => setFilterAttendanceStatus(e.target.value as any)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs"
              >
                <option value="all">All Attendance Status</option>
                <option value="present">Present</option>
                <option value="half_day">Half Day</option>
                <option value="absent">Absent</option>
              </select>
            )}

            <button
              type="button"
              onClick={() => {
                setFilterFromDate('');
                setFilterToDate('');
                setFilterPlanId('all');
                setFilterPaymentStatus('all');
                setFilterStudentStatus('all');
                setFilterAttendanceStatus('all');
                setExportSearch('');
                setSelectedRowKeys(new Set());
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl text-xs font-semibold text-slate-600 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              Reset Filters
            </button>
          </div>

          {/* Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs font-semibold text-slate-600">
              Showing <span className="font-black text-slate-900">{exportView.rows.length}</span> record(s)
              {selectedRowKeys.size > 0 && (
                <span className="ml-2 text-indigo-700 font-bold">
                  ({selectedRowKeys.size} selected for export)
                </span>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isExporting || exportView.rows.length === 0}
                onClick={() => handleExport('xlsx')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel (.xlsx)
              </button>
              <button
                type="button"
                disabled={isExporting || exportView.rows.length === 0}
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                <Table2 className="w-3.5 h-3.5" />
                CSV (.csv)
              </button>
              <button
                type="button"
                disabled={isExporting || exportView.rows.length === 0}
                onClick={() => handleExport('pdf')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                PDF (.pdf)
              </button>
            </div>
          </div>

          {/* Data Preview Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-96">
            <table className="w-full text-left text-xs min-w-[720px]">
              <thead className="bg-slate-100 text-slate-600 sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3 w-10">
                    <input
                      type="checkbox"
                      checked={exportView.rows.length > 0 && selectedRowKeys.size === exportView.rows.length}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 text-indigo-600"
                      aria-label="Select all rows"
                    />
                  </th>
                  {exportView.headers.map((h) => (
                    <th key={h} className="py-2.5 px-3 font-bold whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {exportView.rows.length === 0 ? (
                  <tr>
                    <td colSpan={exportView.headers.length + 1} className="py-10 text-center text-slate-400">
                      No records found for this dataset and filter selection.
                    </td>
                  </tr>
                ) : (
                  exportView.rows.slice(0, 100).map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50">
                      <td className="py-2 px-3">
                        <input
                          type="checkbox"
                          checked={selectedRowKeys.has(row.key)}
                          onChange={() => toggleRowSelection(row.key)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                      </td>
                      {exportView.headers.map((h) => (
                        <td key={h} className="py-2 px-3 text-slate-700 whitespace-nowrap">
                          {String(row.cells[h] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {exportView.rows.length > 100 && (
            <p className="text-[11px] text-slate-500">
              Previewing first 100 of {exportView.rows.length} rows. Exports include all matching records.
            </p>
          )}
        </div>
      )}

      {/* HISTORY TAB */}
      {activeTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900">Import / Export Audit History</h3>
            <span className="text-xs text-slate-500 font-semibold">{logs.length} log(s)</span>
          </div>

          {historyLoading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading transfer logs...
            </div>
          ) : logs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No imports or exports recorded yet for this library.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs min-w-[720px]">
                <thead className="bg-slate-100 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 font-bold">Date</th>
                    <th className="py-2.5 px-3 font-bold">Type</th>
                    <th className="py-2.5 px-3 font-bold">Module</th>
                    <th className="py-2.5 px-3 font-bold">File</th>
                    <th className="py-2.5 px-3 font-bold">Results</th>
                    <th className="py-2.5 px-3 font-bold">By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            log.type === 'import'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {log.type} ({log.format})
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800 capitalize">
                        {log.entity.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 max-w-[200px] truncate">
                        {log.fileName}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] whitespace-nowrap">
                        <span className="text-emerald-700 font-bold">{log.successCount} ok</span>
                        {log.skippedCount > 0 && (
                          <span className="text-amber-700 font-bold ml-2">{log.skippedCount} skip</span>
                        )}
                        {log.failedCount > 0 && (
                          <span className="text-rose-700 font-bold ml-2">{log.failedCount} fail</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {log.performedBy}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
