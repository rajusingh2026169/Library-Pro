import React from 'react';
import { MapPin, Phone, Mail } from 'lucide-react';
import { LibraryProLogo } from './LibraryProLogo';
import {
  getFullLibraryName,
  getLibrarySubtitle,
  getLibraryContactInfo,
  getResponsiveTitleSizeClass,
  type TitleVariant,
} from '../../lib/libraryBranding';
import type { LibrarySettings, LibraryTenant } from '../../types';

interface PrintableLibraryHeaderProps {
  currentLibrary?: Partial<LibraryTenant> | null;
  settings?: Partial<LibrarySettings> | null;
  /** Direct overrides when used inside Student Portal or standalone views */
  libraryNameOverride?: string;
  libraryCodeOverride?: string;
  variant?: TitleVariant;
  theme?: 'light' | 'dark';
  align?: 'center' | 'left';
  showLogo?: boolean;
  showGst?: boolean;
  showBranchCode?: boolean;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Shared dynamic library header for every printable document, receipt, bill,
 * ID card, membership card, admission form, and report.
 * Always renders strictly from the active tenant's Firebase profile/settings:
 * - Official Library Logo
 * - Complete Registered Library Name (never truncated or replaced with "LibraryPro")
 * - Address, Contact Number, Email (only when actually present — zero dummy info)
 */
export const PrintableLibraryHeader: React.FC<PrintableLibraryHeaderProps> = ({
  currentLibrary,
  settings,
  libraryNameOverride,
  libraryCodeOverride,
  variant = 'receipt',
  theme = 'light',
  align = 'center',
  showLogo = true,
  showGst = true,
  showBranchCode = false,
  className = '',
  children,
}) => {
  const fullName =
    (libraryNameOverride || '').trim() ||
    getFullLibraryName(
      currentLibrary as Pick<LibraryTenant, 'id' | 'name'> | null | undefined,
      settings as Pick<LibrarySettings, 'libraryId' | 'libraryName' | 'institutionName'> | null | undefined
    );

  const subtitle = getLibrarySubtitle(
    fullName,
    settings as Pick<LibrarySettings, 'libraryId' | 'libraryName' | 'institutionName'> | null | undefined,
    currentLibrary as Pick<LibraryTenant, 'id' | 'name'> | null | undefined
  );

  const contact = getLibraryContactInfo(settings, currentLibrary);
  const branchCode = contact.branchCode || (libraryCodeOverride || '').trim();
  const isDark = theme === 'dark';
  const isCenter = align === 'center';

  const logoSize =
    variant === 'report' ? 'md' : variant === 'tag' ? 'xs' : variant === 'card' ? 'sm' : 'md';

  const hasContactRow = Boolean(contact.address || contact.phone || contact.email || (showBranchCode && branchCode));

  return (
    <div className={`${isCenter ? 'text-center' : 'text-left'} ${className}`}>
      <div
        className={`flex ${
          isCenter ? 'flex-col items-center justify-center' : 'items-start'
        } gap-2.5 min-w-0`}
      >
        {showLogo && (
          <LibraryProLogo
            size={logoSize}
            alt={fullName || 'Library Logo'}
            className={`shrink-0 ${
              isDark
                ? 'bg-white shadow-sm'
                : 'bg-white border border-slate-200'
            }`}
          />
        )}

        <div className="min-w-0 flex-1 w-full">
          {fullName && (
            <h2
              className={`font-black tracking-tight uppercase ${getResponsiveTitleSizeClass(
                fullName,
                variant
              )} ${isDark ? 'text-white' : 'text-slate-900'}`}
            >
              {fullName}
            </h2>
          )}

          {subtitle && (
            <p
              className={`font-semibold mt-0.5 break-words whitespace-normal [overflow-wrap:anywhere] ${
                variant === 'card' || variant === 'tag' ? 'text-[9px]' : 'text-xs'
              } ${isDark ? 'text-indigo-200' : 'text-indigo-700'}`}
            >
              {subtitle}
            </p>
          )}

          {hasContactRow && (
            <div
              className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 ${
                isCenter ? 'justify-center' : 'justify-start'
              } ${
                variant === 'card' || variant === 'tag' ? 'text-[8.5px] leading-tight' : 'text-[10.5px] leading-snug'
              } ${isDark ? 'text-slate-200/90' : 'text-slate-600'}`}
            >
              {contact.address && (
                <span className="inline-flex items-start gap-1 break-words whitespace-normal [overflow-wrap:anywhere]">
                  <MapPin className="w-2.5 h-2.5 shrink-0 mt-0.5 opacity-80" />
                  <span>{contact.address}</span>
                </span>
              )}
              {contact.phone && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Phone className="w-2.5 h-2.5 shrink-0 opacity-80" />
                  <span>{contact.phone}</span>
                </span>
              )}
              {contact.email && (
                <span className="inline-flex items-center gap-1 break-all">
                  <Mail className="w-2.5 h-2.5 shrink-0 opacity-80" />
                  <span>{contact.email}</span>
                </span>
              )}
              {showBranchCode && branchCode && (
                <span className="font-mono font-semibold opacity-85 whitespace-nowrap">
                  Code: {branchCode}
                </span>
              )}
            </div>
          )}

          {showGst && contact.gstNumber && (
            <p
              className={`text-[9.5px] font-mono font-bold mt-1 ${
                isDark ? 'text-amber-200' : 'text-slate-600'
              }`}
            >
              GSTIN: {contact.gstNumber}
            </p>
          )}

          {children}
        </div>
      </div>
    </div>
  );
};
