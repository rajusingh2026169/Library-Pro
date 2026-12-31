import type jsPDF from 'jspdf';
import type { LibrarySettings, LibraryTenant } from '../types';

const PLATFORM_PLACEHOLDER_NAMES = new Set([
  'librarypro',
  'library pro',
  'librarypro saas',
  'librarypro saas cloud',
  'librarypro saas cloud pvt. ltd.',
  'librarypro modern study hall',
  'librarypro management system',
  'librarypro desk',
]);

const HARDCODED_LEGACY_DEFAULTS = new Set([
  'metropolitan central library',
  'institute of science & technology',
  'central library',
  'central study library',
  'central reading room & digital library',
  'central higher academic institution',
  'central higher education & academic institution',
  'central library & learning resource center',
  'central library & information resource center',
]);

function normalizeText(value?: string | null): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function isPlatformName(value: string): boolean {
  const lower = value.toLowerCase();
  return PLATFORM_PLACEHOLDER_NAMES.has(lower);
}

function isLegacyDefault(value: string): boolean {
  return HARDCODED_LEGACY_DEFAULTS.has(value.toLowerCase());
}

/**
 * Resolves the complete, full registered library name for the active tenant.
 * Priority:
 *  1. Registered tenant name (`currentLibrary.name` from Firestore `libraries/{id}`)
 *  2. Tenant library settings `libraryName` (if matching the tenant and not a platform placeholder)
 *  3. Tenant library settings `institutionName` (if not a platform placeholder)
 * Never returns "LibraryPro" or truncates the name.
 */
export function getFullLibraryName(
  currentLibrary?: Pick<LibraryTenant, 'id' | 'name'> | null,
  settings?: Pick<LibrarySettings, 'libraryId' | 'libraryName' | 'institutionName'> | null
): string {
  const registeredName = normalizeText(currentLibrary?.name);
  if (registeredName && !isPlatformName(registeredName)) {
    return registeredName;
  }

  const settingsMatchTenant =
    !currentLibrary?.id ||
    !settings?.libraryId ||
    settings.libraryId === currentLibrary.id;

  if (settingsMatchTenant) {
    const libName = normalizeText(settings?.libraryName);
    if (libName && !isPlatformName(libName) && !isLegacyDefault(libName)) {
      return libName;
    }

    const instName = normalizeText(settings?.institutionName);
    if (instName && !isPlatformName(instName) && !isLegacyDefault(instName)) {
      return instName;
    }

    // If the library legitimately kept one of the old default names in Firestore settings,
    // still return it rather than returning empty when no registered name exists.
    if (libName && !isPlatformName(libName)) return libName;
    if (instName && !isPlatformName(instName)) return instName;
  }

  return registeredName && !isPlatformName(registeredName) ? registeredName : '';
}

/**
 * Returns a secondary institution/branch subtitle ONLY if it adds real context
 * beyond the full registered library name and is not a platform placeholder.
 */
export function getLibrarySubtitle(
  fullName: string,
  settings?: Pick<LibrarySettings, 'libraryId' | 'libraryName' | 'institutionName'> | null,
  currentLibrary?: Pick<LibraryTenant, 'id' | 'name'> | null
): string {
  const settingsMatchTenant =
    !currentLibrary?.id ||
    !settings?.libraryId ||
    settings.libraryId === currentLibrary.id;
  if (!settingsMatchTenant) return '';

  const baseLower = normalizeText(fullName).toLowerCase();
  const candidates = [
    normalizeText(settings?.institutionName),
    normalizeText(settings?.libraryName),
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (candidate.toLowerCase() === baseLower) continue;
    if (isPlatformName(candidate)) continue;
    if (isLegacyDefault(candidate) && baseLower) continue;
    return candidate;
  }
  return '';
}

export function getLibraryContactInfo(
  settings?: Partial<Pick<LibrarySettings, 'libraryId' | 'address' | 'phone' | 'email' | 'branchCode' | 'studentGstNumber'>> | null,
  currentLibrary?: Partial<Pick<LibraryTenant, 'id' | 'address' | 'city' | 'phone' | 'ownerEmail' | 'code'>> | null
): {
  address: string;
  phone: string;
  email: string;
  branchCode: string;
  gstNumber: string;
} {
  const settingsMatchTenant =
    !currentLibrary?.id ||
    !settings?.libraryId ||
    settings.libraryId === currentLibrary.id;

  const settingsAddress = settingsMatchTenant ? normalizeText(settings?.address) : '';
  const tenantAddress = normalizeText(currentLibrary?.address) || normalizeText(currentLibrary?.city);

  const settingsPhone = settingsMatchTenant ? normalizeText(settings?.phone) : '';
  const tenantPhone = normalizeText(currentLibrary?.phone);

  const settingsEmail = settingsMatchTenant ? normalizeText(settings?.email) : '';
  const tenantEmail = normalizeText(currentLibrary?.ownerEmail);

  const settingsCode = settingsMatchTenant ? normalizeText(settings?.branchCode) : '';
  const tenantCode = normalizeText(currentLibrary?.code);

  return {
    address: settingsAddress || tenantAddress,
    phone: settingsPhone || tenantPhone,
    email: settingsEmail || tenantEmail,
    branchCode: tenantCode || settingsCode,
    gstNumber: settingsMatchTenant ? normalizeText(settings?.studentGstNumber) : '',
  };
}

/**
 * Produces a filesystem-safe prefix from the registered library name/code
 * for CSV, Excel, PDF, and receipt downloads.
 */
export function getLibraryFilenamePrefix(fullName: string, code?: string | null): string {
  const raw = normalizeText(code) || normalizeText(fullName);
  const cleaned = raw
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'Library';
}

export type TitleVariant = 'report' | 'receipt' | 'card' | 'tag';

/**
 * Adaptive typography classes for rendering full, untruncated registered library names.
 * Automatically steps down font size as the name grows longer while always allowing wrapping.
 */
export function getResponsiveTitleSizeClass(name: string, variant: TitleVariant = 'receipt'): string {
  const len = normalizeText(name).length;

  const base = 'whitespace-normal break-words [overflow-wrap:anywhere] leading-tight';

  if (variant === 'report') {
    if (len > 95) return `${base} text-sm sm:text-base`;
    if (len > 65) return `${base} text-base sm:text-lg`;
    if (len > 40) return `${base} text-lg sm:text-xl`;
    return `${base} text-xl sm:text-2xl`;
  }

  if (variant === 'receipt') {
    if (len > 95) return `${base} text-xs sm:text-sm`;
    if (len > 65) return `${base} text-sm sm:text-base`;
    if (len > 40) return `${base} text-base`;
    return `${base} text-base sm:text-lg`;
  }

  if (variant === 'card') {
    if (len > 95) return `${base} text-[9px]`;
    if (len > 65) return `${base} text-[10px]`;
    if (len > 40) return `${base} text-[11px]`;
    return `${base} text-xs`;
  }

  // 'tag' (compact book asset QR label)
  if (len > 85) return `${base} text-[7.5px]`;
  if (len > 55) return `${base} text-[8.5px]`;
  if (len > 35) return `${base} text-[9px]`;
  return `${base} text-[10px]`;
}

/**
 * Wraps text into lines that fit within `maxWidth` on an HTML5 Canvas 2D context.
 */
function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = normalizeText(text).split(' ').filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      current = '';
    }

    // Handle a single extraordinarily long token by splitting across characters
    if (ctx.measureText(word).width > maxWidth) {
      let chunk = '';
      for (const ch of word) {
        const nextChunk = chunk + ch;
        if (ctx.measureText(nextChunk).width <= maxWidth || !chunk) {
          chunk = nextChunk;
        } else {
          lines.push(chunk);
          chunk = ch;
        }
      }
      current = chunk;
    } else {
      current = word;
    }
  }

  if (current) lines.push(current);
  return lines;
}

/**
 * Draws the complete registered library name on an HTML5 Canvas (e.g. PNG ID card)
 * with adaptive font shrinking and multi-line wrapping so nothing is ever cut off.
 * Returns the bottom Y baseline after the last drawn line.
 */
export function drawWrappedLibraryNameOnCanvas(
  ctx: CanvasRenderingContext2D,
  name: string,
  opts: {
    x: number;
    y: number;
    maxWidth: number;
    maxLines?: number;
    initialFontSize?: number;
    minFontSize?: number;
    color?: string;
    weight?: string;
    fontFamily?: string;
  }
): { bottomY: number; fontSize: number; lines: string[] } {
  const clean = normalizeText(name).toUpperCase();
  const maxLines = opts.maxLines ?? 4;
  const initialFontSize = opts.initialFontSize ?? 18;
  const minFontSize = opts.minFontSize ?? 10;
  const weight = opts.weight ?? 'bold';
  const fontFamily = opts.fontFamily ?? 'sans-serif';

  let fontSize = initialFontSize;
  let lines: string[] = [];

  while (fontSize >= minFontSize) {
    ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
    lines = wrapCanvasText(ctx, clean, opts.maxWidth);
    if (lines.length <= maxLines) break;
    fontSize -= 1;
  }

  ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
  if (opts.color) ctx.fillStyle = opts.color;

  const lineHeight = Math.round(fontSize * 1.28);
  lines.forEach((line, idx) => {
    ctx.fillText(line, opts.x, opts.y + idx * lineHeight);
  });

  const bottomY = opts.y + Math.max(0, lines.length - 1) * lineHeight;
  return { bottomY, fontSize, lines };
}

/**
 * Draws a full, wrapped registered library header in jsPDF documents and returns
 * the Y coordinate where subsequent content/tables should begin.
 */
export function drawWrappedLibraryHeaderPdf(
  doc: jsPDF,
  opts: {
    libraryName: string;
    reportTitle: string;
    subtitle?: string;
    address?: string;
    phone?: string;
    email?: string;
    gstNumber?: string;
    marginX?: number;
    startY?: number;
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = opts.marginX ?? 14;
  const maxWidth = pageWidth - marginX * 2;
  let cursorY = opts.startY ?? 14;

  const fullName = normalizeText(opts.libraryName);
  if (fullName) {
    const titleFontSize =
      fullName.length > 100 ? 10.5 : fullName.length > 70 ? 11.5 : fullName.length > 45 ? 12.5 : 14;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(titleFontSize);
    doc.setTextColor(15, 23, 42);
    const wrappedName = doc.splitTextToSize(fullName, maxWidth) as string[];
    const nameLineHeight = titleFontSize * 0.44;
    doc.text(wrappedName, marginX, cursorY);
    cursorY += wrappedName.length * nameLineHeight + 1.2;
  }

  const contactParts = [
    normalizeText(opts.address),
    normalizeText(opts.phone) ? `Tel: ${normalizeText(opts.phone)}` : '',
    normalizeText(opts.email) ? `Email: ${normalizeText(opts.email)}` : '',
    normalizeText(opts.gstNumber) ? `GSTIN: ${normalizeText(opts.gstNumber)}` : '',
  ].filter(Boolean);

  if (contactParts.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const wrappedContact = doc.splitTextToSize(contactParts.join('  |  '), maxWidth) as string[];
    doc.text(wrappedContact, marginX, cursorY);
    cursorY += wrappedContact.length * 3.5 + 1.5;
  }

  const cleanReportTitle = normalizeText(opts.reportTitle);
  if (cleanReportTitle) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(67, 56, 202);
    const wrappedTitle = doc.splitTextToSize(cleanReportTitle, maxWidth) as string[];
    doc.text(wrappedTitle, marginX, cursorY);
    cursorY += wrappedTitle.length * 4.4 + 1;
  }

  const cleanSubtitle = normalizeText(opts.subtitle);
  if (cleanSubtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    const wrappedSub = doc.splitTextToSize(cleanSubtitle, maxWidth) as string[];
    doc.text(wrappedSub, marginX, cursorY);
    cursorY += wrappedSub.length * 3.8 + 1.5;
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  return cursorY + 4;
}

