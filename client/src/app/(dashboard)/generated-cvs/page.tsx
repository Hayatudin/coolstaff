'use client';

import React, { useState, useEffect, useRef, useCallback, useLayoutEffect, useMemo } from 'react';
import ReactDOM from 'react-dom';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  FolderOpen, FileText, ChevronRight, ArrowLeft, Download,
  RefreshCw, Trash2, MoreVertical, LayoutTemplate, X, Check, AlertTriangle,
  FileDown, Image as ImageIcon, ChevronDown, PackageOpen, Flag, Eye, Search, Lock,
  Loader2, Video, ArrowRightLeft, FileSpreadsheet, Globe, Plus, FolderInput, Clock
} from 'lucide-react';
import LeaderPickerList from '@/components/ui/LeaderPickerList';
import * as XLSX from 'xlsx';
import { cn, getFileUrl, convertImageToBase64 } from '@/lib/utils';
import {
  buildCvFileName,
  dataUrlToBlob,
  downloadBlob,
  downloadCvWithVideo,
  FAST_ZIP_FILE_OPTIONS,
  FAST_ZIP_GENERATE_OPTIONS,
  fetchCandidateVideoAsset,
  inlineOffscreenElementImages,
  preloadCandidateBatchImages,
} from '@/lib/cvDownload';
import CvDownloadOptionModal, { CvDownloadPromptState } from '@/components/modals/CvDownloadOptionModal';
import { api } from '@/lib/api';
import Button from '@/components/ui/Button';
import MultiSelect from '@/components/ui/MultiSelect';
import ALMTemplate from '@/components/cv/templates/ALMTemplate';
import AlmalaTemplate from '@/components/cv/templates/AlmalaTemplate';
import ArousTemplate from '@/components/cv/templates/ArousTemplate';
import DarbaselTemplate from '@/components/cv/templates/DarbaselTemplate';
import DubaiDaeraTemplate from '@/components/cv/templates/DubaiDaeraTemplate';
import KuwaitDaeraTemplate from '@/components/cv/templates/KuwaitDaeraTemplate';
import KA7Template from '@/components/cv/templates/KA7Template';
import KU2Template from '@/components/cv/templates/KU2Template';
import MATemplate from '@/components/cv/templates/MATemplate';
import RATemplate from '@/components/cv/templates/RATemplate';
import RSTemplate from '@/components/cv/templates/RSTemplate';
import AlShablanTemplate from '@/components/cv/templates/AlShablanTemplate';
import AlShablan2Template from '@/components/cv/templates/AlShablan2Template';
import UssusTemplate from '@/components/cv/templates/UssusTemplate';
import VisionTemplate from '@/components/cv/templates/VisionTemplate';
import { clearCandidatesCache } from '@/hooks/useCandidates';
import { authClient } from '@/lib/auth-client';
import {
  resolveCandidateNationality,
  getTemplateAssignedDate,
  getCvTemplateIntervalDays,
} from '@/lib/cvHelpers';

const TEMPLATES = [
  { id: 'ussus', name: 'USSUS', category: 'Minimal', color: 'bg-cyan-500', textColor: 'text-cyan-600', bgLight: 'bg-cyan-50', component: UssusTemplate },
  { id: 'al-shablan', name: 'AL-Shablan', category: 'Classic', color: 'bg-yellow-500', textColor: 'text-yellow-600', bgLight: 'bg-yellow-50', component: AlShablanTemplate },
  { id: 'al-shablan-2', name: 'AL-Shablan 2', category: 'Classic', color: 'bg-violet-500', textColor: 'text-violet-700', bgLight: 'bg-violet-50', component: AlShablan2Template },
  { id: 'alm', name: 'ALMERSAH', category: 'Classic', color: 'bg-blue-500', textColor: 'text-blue-600', bgLight: 'bg-blue-50', component: ALMTemplate },
  { id: 'almala', name: 'ALMALA', category: 'Classic', color: 'bg-teal-500', textColor: 'text-teal-600', bgLight: 'bg-teal-50', component: AlmalaTemplate },
  { id: 'arous', name: 'AROUS', category: 'Classic', color: 'bg-amber-600', textColor: 'text-amber-700', bgLight: 'bg-amber-50', component: ArousTemplate },
  { id: 'darbasel', name: 'Darbasel', category: 'Classic', color: 'bg-yellow-600', textColor: 'text-yellow-700', bgLight: 'bg-yellow-50', component: DarbaselTemplate },
  { id: 'dubai-daera', name: 'Dubai Daera', category: 'Classic', color: 'bg-purple-600', textColor: 'text-purple-700', bgLight: 'bg-purple-50', component: DubaiDaeraTemplate },
  { id: 'kuwait-daera', name: 'Kuwait Daera', category: 'Classic', color: 'bg-sky-600', textColor: 'text-sky-700', bgLight: 'bg-sky-50', component: KuwaitDaeraTemplate },
  { id: 'ka7', name: 'KAAFAAT', category: 'Professional', color: 'bg-emerald-500', textColor: 'text-emerald-600', bgLight: 'bg-emerald-50', component: KA7Template },
  { id: 'ku2', name: 'KHUZAM', category: 'Minimal', color: 'bg-indigo-500', textColor: 'text-indigo-600', bgLight: 'bg-indigo-50', component: KU2Template },
  { id: 'ma', name: 'MA Standard', category: 'Modern', color: 'bg-orange-500', textColor: 'text-orange-600', bgLight: 'bg-orange-50', component: MATemplate },
  { id: 'ra', name: 'RAYAAT', category: 'Elegant', color: 'bg-purple-500', textColor: 'text-purple-600', bgLight: 'bg-purple-50', component: RATemplate },
  { id: 'rs', name: 'RS', category: 'Classic', color: 'bg-sky-700', textColor: 'text-sky-800', bgLight: 'bg-sky-50', component: RSTemplate },
  { id: 'vision', name: 'Vision Layout', category: 'Premium', color: 'bg-[#0a5c4e]', textColor: 'text-[#0a5c4e]', bgLight: 'bg-[#e8f5e9]', component: VisionTemplate },
];

type ExcelColumnDef = {
  id: string;
  label: string;
  header: string;
  defaultSelected: boolean;
  minWidth: number;
};

const EXCEL_EXPORT_COLUMNS: ExcelColumnDef[] = [
  // 7 Default Columns matching the Excel layout
  { id: 'name', label: 'Full Name', header: 'NAME', defaultSelected: true, minWidth: 28 },
  { id: 'passportNumber', label: 'Passport Number (EP NO)', header: 'EP NO', defaultSelected: true, minWidth: 15 },
  { id: 'laborID', label: 'Labour ID', header: 'LABOUR ID', defaultSelected: true, minWidth: 16 },
  { id: 'religion', label: 'Religion', header: 'RELIGION', defaultSelected: true, minWidth: 14 },
  { id: 'maritalStatus', label: 'Marital Status', header: 'MARITAL STATUS', defaultSelected: true, minWidth: 18 },
  { id: 'age', label: 'Age', header: 'AGE', defaultSelected: true, minWidth: 8 },
  { id: 'language', label: 'Language', header: 'LANGUAGE', defaultSelected: true, minWidth: 18 },

  // Additional Selectable Candidate Columns
  { id: 'broker', label: 'Broker', header: 'BROKER', defaultSelected: false, minWidth: 18 },
  { id: 'experience', label: 'Experience', header: 'EXPERIENCE', defaultSelected: false, minWidth: 20 },
  { id: 'phone', label: 'Phone Number', header: 'PHONE', defaultSelected: false, minWidth: 16 },
  { id: 'deploymentCountry', label: 'Deployment Country', header: 'COUNTRY', defaultSelected: false, minWidth: 16 },
  { id: 'cvAgency', label: 'CV Agency', header: 'CV AGENCY', defaultSelected: false, minWidth: 16 },
  { id: 'dateOfBirth', label: 'Date of Birth', header: 'DATE OF BIRTH', defaultSelected: false, minWidth: 15 },
  { id: 'dateOfExpiry', label: 'Passport Expiry', header: 'PASSPORT EXPIRY', defaultSelected: false, minWidth: 16 },
  { id: 'placeOfBirth', label: 'Place of Birth', header: 'PLACE OF BIRTH', defaultSelected: false, minWidth: 18 },
  { id: 'gender', label: 'Gender', header: 'GENDER', defaultSelected: false, minWidth: 10 },
  { id: 'nationality', label: 'Nationality', header: 'NATIONALITY', defaultSelected: false, minWidth: 16 },
  { id: 'educationLevel', label: 'Education Level', header: 'EDUCATION', defaultSelected: false, minWidth: 16 },
  { id: 'numberOfChildren', label: 'Number of Children', header: 'CHILDREN', defaultSelected: false, minWidth: 12 },
  { id: 'height', label: 'Height', header: 'HEIGHT', defaultSelected: false, minWidth: 10 },
  { id: 'weight', label: 'Weight', header: 'WEIGHT', defaultSelected: false, minWidth: 10 },
  { id: 'salary', label: 'Salary', header: 'SALARY', defaultSelected: false, minWidth: 12 },
  { id: 'shelfId', label: 'Shelf ID', header: 'SHELF ID', defaultSelected: false, minWidth: 12 },
  { id: 'medicalStatus', label: 'Medical Status', header: 'MEDICAL STATUS', defaultSelected: false, minWidth: 16 },
  { id: 'emergencyContact', label: 'Emergency Contact', header: 'EMERGENCY CONTACT', defaultSelected: false, minWidth: 24 },
  { id: 'registeredAt', label: 'Registered Date', header: 'REGISTERED DATE', defaultSelected: false, minWidth: 16 },
  { id: 'templateDays', label: 'Date Interval (Days)', header: 'DAYS IN TEMPLATE', defaultSelected: false, minWidth: 18 },
];

const DEFAULT_EXCEL_COLUMN_IDS = EXCEL_EXPORT_COLUMNS
  .filter(col => col.defaultSelected)
  .map(col => col.id);

const getYouTubeEmbedUrl = (url: string) => {
  if (!url) return '';
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
  const match = url.match(regExp);
  if (match && match[2].length === 11) {
    return `https://www.youtube.com/embed/${match[2]}`;
  }
  if (url.includes('youtube.com/embed/')) return url;
  return url;
};

// ── Action Dropdown — portal with fixed positioning so it escapes overflow:hidden ──
function ActionMenu({
  currentTemplateId,
  onDelete,
  onChangeTemplate,
  isFlagged,
  onToggleFlag,
  cvDownloaded,
  onMarkAsCvAvailable,
  isSuperAdmin = true,
  onOpenMoveLeader,
  isMovingCategory = false,
}: {
  cvId: string;
  currentTemplateId: string;
  onDelete: () => void;
  onChangeTemplate: () => void;
  isFlagged: boolean;
  onToggleFlag: () => void;
  cvDownloaded?: boolean;
  onMarkAsCvAvailable?: () => void;
  isSuperAdmin?: boolean;
  onOpenMoveLeader?: () => void;
  isMovingCategory?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0 });

  useLayoutEffect(() => {
    if (open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + window.scrollY + 4, right: window.innerWidth - r.right });
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (btnRef.current && !btnRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const dropdown = open ? ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', top: pos.top, right: pos.right, zIndex: 9999 }}
      className="w-48 bg-white border border-border rounded-xl shadow-2xl overflow-hidden"
      onMouseDown={e => e.stopPropagation()}
    >
      {isSuperAdmin && (
        <button onClick={() => { setOpen(false); onChangeTemplate(); }}
          className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-text-primary hover:bg-surface transition-colors"
        >
          <LayoutTemplate size={14} className="text-primary" /> Change Template
        </button>
      )}

      {onOpenMoveLeader && (
        <button
          onClick={() => {
            setOpen(false);
            onOpenMoveLeader();
          }}
          disabled={isMovingCategory}
          className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-text-primary hover:bg-surface transition-colors disabled:opacity-50"
        >
          {isMovingCategory ? (
            <Loader2 size={14} className="animate-spin text-primary" />
          ) : (
            <ArrowRightLeft size={14} className="text-blue-600" />
          )}
          Move to Leader
        </button>
      )}

      <button onClick={() => { setOpen(false); onToggleFlag(); }}
        className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-text-primary hover:bg-red-50 transition-colors"
      >
        <Flag size={14} className={isFlagged ? "text-red-500 fill-red-500" : "text-text-tertiary"} /> 
        {isFlagged ? 'Unflag Candidate' : 'Flag Candidate'}
      </button>

      {cvDownloaded && onMarkAsCvAvailable && (
        <button onClick={() => { setOpen(false); onMarkAsCvAvailable(); }}
          className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-emerald-600 hover:bg-emerald-50 transition-colors font-semibold"
        >
          <Check size={14} className="text-emerald-600" /> Mark as CV Available
        </button>
      )}

      <div className="border-t border-border" />
      <button onClick={() => { setOpen(false); onDelete(); }}
        className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-red-600 hover:bg-red-50 transition-colors"
      >
        <Trash2 size={14} /> Delete CV
      </button>
    </div>,
    document.body
  ) : null;

  return (
    <div className="relative">
      <button ref={btnRef} onClick={(e) => { e.stopPropagation(); setOpen(p => !p); }}
        onMouseDown={(e) => e.stopPropagation()}
        className="p-1.5 rounded-lg text-text-tertiary hover:text-text-primary hover:bg-surface-hover transition-colors"
        title="Actions"
      >
        <MoreVertical size={16} />
      </button>
      {dropdown}
    </div>
  );
}

// ── Change-Template Modal ─────────────────────────────────────────────────────
function ChangeTemplateModal({
  cv,
  currentTemplateId,
  onChange,
  onClose,
  isLoading,
}: {
  cv: any;
  currentTemplateId: string;
  onChange: (newTemplateId: string) => void;
  onClose: () => void;
  isLoading: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const { data: cvCountriesData } = useCvCountriesQuery();
  const countriesList = cvCountriesData?.countries || [];
  const candidateDeploymentCountry =
    cv?.candidate?.deploymentCountry || cv?.candidate?.personalInfo?.deploymentCountry || null;
  const { matchedCountry, templates: allowedByCountry } = filterTemplatesForCountry(
    TEMPLATES,
    candidateDeploymentCountry,
    countriesList
  );
  const others = allowedByCountry.filter(t => t.id !== currentTemplateId);

  // Add Enter key trigger
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && selected && !isLoading) {
        onChange(selected);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selected, isLoading, onChange]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col scale-in"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div>
            <h2 className="text-lg font-bold text-text-primary">Change Template</h2>
            <p className="text-sm text-text-secondary mt-0.5">
              Select a new template for <strong>{cv.candidate.passportData?.givenNames} {cv.candidate.passportData?.surname}</strong>
              {matchedCountry && (
                <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                  Country: {matchedCountry.name}
                </span>
              )}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-surface transition-colors text-text-tertiary hover:text-text-primary">
            <X size={20} />
          </button>
        </div>

        {/* Template grid with live previews */}
        <div className="flex-1 overflow-y-auto p-6">
          {others.length === 0 ? (
            <div className="py-12 text-center text-sm text-text-tertiary">
              {matchedCountry
                ? `No other CV templates are assigned to ${matchedCountry.name}.`
                : 'No other templates available.'}
            </div>
          ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {others.map(template => {
              const TC = template.component;
              const isSelected = selected === template.id;
              return (
                <button
                  key={template.id}
                  onClick={() => setSelected(template.id)}
                  className={cn(
                    'relative rounded-xl border-2 overflow-hidden transition-all text-left group cursor-pointer',
                    isSelected
                      ? 'border-primary shadow-lg shadow-primary/20 scale-[1.02]'
                      : 'border-border hover:border-primary/40 hover:shadow-md'
                  )}
                >
                  <div className="h-44 bg-gray-100 overflow-hidden relative">
                    <div className="origin-top-left scale-[0.22] w-[800px] absolute top-0 left-0 pointer-events-none">
                      <TC
                        candidate={cv.candidate}
                        facePhoto={getFileUrl(cv.facePhotoUrl || cv.candidate.facePhotoUrl || cv.candidate.passportImageUrl)}
                        fullBodyPhoto={getFileUrl(cv.fullBodyPhotoUrl || cv.candidate.fullBodyPhotoUrl || cv.facePhotoUrl || cv.candidate.facePhotoUrl || cv.candidate.passportImageUrl)}
                      />
                    </div>
                    {isSelected && (
                      <div className="absolute top-2 right-2 w-6 h-6 bg-primary rounded-full flex items-center justify-center shadow z-10">
                        <Check size={12} className="text-white" strokeWidth={3} />
                      </div>
                    )}
                  </div>
                  <div className={cn('px-3 py-2 flex items-center gap-2', isSelected ? 'bg-primary/5' : 'bg-white')}>
                    <span className={cn('w-2 h-2 rounded-full shrink-0', template.color)} />
                    <span className="text-sm font-medium text-text-primary truncate">{template.name}</span>
                  </div>
                </button>
              );
            })}
          </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border bg-gray-50/50">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium text-text-secondary hover:bg-surface transition-colors border border-border">
            Cancel
          </button>
          <button
            onClick={() => selected && onChange(selected)}
            disabled={!selected || isLoading}
            className="flex items-center gap-2 px-6 py-2 bg-primary text-white text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50 rounded-xl"
          >
            {isLoading
              ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              : <LayoutTemplate size={15} />}
            {isLoading ? 'Changing…' : 'Change Template'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Delete Confirm Modal ──────────────────────────────────────────────────────
function DeleteModal({
  cv,
  bulkCount,
  onConfirm,
  onClose,
  isLoading,
}: {
  cv?: any;
  bulkCount?: number;
  onConfirm: () => void;
  onClose: () => void;
  isLoading: boolean;
}) {
  // Add Enter key trigger
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !isLoading) {
        onConfirm();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLoading, onConfirm]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-6 text-center">
          <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle size={28} className="text-red-500" />
          </div>
          <h2 className="text-lg font-bold text-text-primary mb-2">
            {bulkCount ? `Delete ${bulkCount} Generated CVs?` : 'Delete Generated CV?'}
          </h2>
          <p className="text-sm text-text-secondary">
            {bulkCount ? (
              <>This will permanently remove <strong>{bulkCount} selected CVs</strong> from the database.</>
            ) : (
              <>This will permanently remove the generated CV record for <strong>{cv?.candidate.givenNames} {cv?.candidate.surname}</strong> from the database.</>
            )}
            <br/>This action cannot be undone.
          </p>
        </div>
        <div className="flex items-center gap-3 px-6 pb-6">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 rounded-xl text-sm font-medium text-text-secondary hover:bg-surface transition-colors border border-border"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={isLoading}
            className="flex-1 px-4 py-2.5 rounded-xl text-sm font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <Trash2 size={14} />
            )}
            {isLoading ? 'Deleting…' : 'Yes, Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}

import { useGeneratedCVsQuery, useLeadersQuery, useInvalidateQueries, useCvCountriesQuery, QUERY_KEYS, syncCandidatePatchAcrossCaches } from '@/hooks/useQueryHooks';
import { filterTemplatesForCountry, DeploymentCountryItem } from '@/lib/cvCountries';

// ── Main Content ──────────────────────────────────────────────────────────────
function GeneratedCVsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const userRole = (session?.user as any)?.role;
  const isSuperAdmin = userRole === 'super_admin';

  const { data: fetchedCVs = [], isLoading: isQueryLoading, refetch } = useGeneratedCVsQuery();
  const { data: fetchedLeaders = [] } = useLeadersQuery();
  const { data: cvCountriesData } = useCvCountriesQuery();
  const invalidateQueries = useInvalidateQueries();
  const countriesList = useMemo(() => cvCountriesData?.countries || [], [cvCountriesData]);
  const templateCountryMap = cvCountriesData?.templateCountryMap || {};
  const [selectedCountryId, setSelectedCountryId] = useState<string | null>(null);
  const [createCountryOpen, setCreateCountryOpen] = useState(false);
  const [newCountryName, setNewCountryName] = useState('');
  const [isCreatingCountry, setIsCreatingCountry] = useState(false);
  const [folderMenuId, setFolderMenuId] = useState<string | null>(null);
  const [moveCountryTarget, setMoveCountryTarget] = useState<{ id: string; name: string } | null>(null);
  const [movingCountryTemplateId, setMovingCountryTemplateId] = useState<string | null>(null);
  const [deletingCountryId, setDeletingCountryId] = useState<string | null>(null);
  const [cvs, setCvs] = useState<any[]>([]);
  const sortedLeaders = useMemo(() => {
    const arr = Array.isArray(fetchedLeaders) ? [...fetchedLeaders] : [];
    return arr.sort((a: any, b: any) =>
      (a?.name || '').trim().localeCompare((b?.name || '').trim(), 'en', {
        sensitivity: 'base',
        numeric: true,
      })
    );
  }, [fetchedLeaders]);

  const isCvLocked = (cv: any): boolean =>
    Boolean(
      cv?.candidate?.isLocked === true ||
      cv?.candidate?.isLocked === 1 ||
      cv?.candidate?.broker?.isLocked === true ||
      cv?.candidate?.broker?.isLocked === 1
    );

  useEffect(() => {
    if (fetchedCVs) {
      setCvs(fetchedCVs.filter((c: any) => 
        c?.candidate &&
        !c.candidate.isRequested && 
        c.candidate.personalInfo?.medicalStatus !== 'Unfit' && 
        c.candidate.medicalStatus !== 'Unfit' && 
        !c.candidate.visaSelected &&
        !c.candidate.isFlagged &&
        !isCvLocked(c)
      ));
    }
  }, [fetchedCVs]);

  const isLoading = isQueryLoading && cvs.length === 0;

  // "Old" / "New" category toggle + optional specific Leader filter
  const [officeCategory, setOfficeCategory] = useState<'new' | 'old'>('new');
  const [selectedLeaderFilter, setSelectedLeaderFilter] = useState<string>('all');

  const isOldLeaderName = (name?: string | null): boolean => {
    const upper = (name || '').toUpperCase().trim();
    if (!upper) return false;
    return (
      upper === 'DAERA OFFICE' ||
      upper === 'DAIRA OFFICE' ||
      upper.startsWith('OLD') ||
      /\bOLD\b/.test(upper)
    );
  };

  const isNewActiveLeader = (cv: any): boolean => {
    return !isOldLeaderName(cv.candidate?.broker?.leader?.name);
  };

  // Filter CVs based on selected Leader filter or New/Old toggle (always excluding locked candidates/brokers)
  const categorizedCvs = useMemo(() => {
    const unlockedCvs = cvs.filter(cv => !isCvLocked(cv));
    if (selectedLeaderFilter !== 'all') {
      return unlockedCvs.filter(cv => {
        const lid = cv.candidate?.broker?.leaderId || cv.candidate?.broker?.leader?.id || '';
        return lid === selectedLeaderFilter;
      });
    }
    if (officeCategory === 'new') {
      return unlockedCvs.filter(cv => isNewActiveLeader(cv));
    } else {
      return unlockedCvs.filter(cv => !isNewActiveLeader(cv));
    }
  }, [cvs, officeCategory, selectedLeaderFilter]);

  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [religionFilter, setReligionFilter] = useState<string>('');
  const [experienceFilter, setExperienceFilter] = useState<string>('');
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [flagFilter, setFlagFilter] = useState<'all' | 'flagged' | 'unflagged'>('all');
  const [minAgeFilter, setMinAgeFilter] = useState<string>('');
  const [maxAgeFilter, setMaxAgeFilter] = useState<string>('');
  const [minIntervalDaysFilter, setMinIntervalDaysFilter] = useState<string>('');

  const clearFolderFilters = (includeSearch = false) => {
    setReligionFilter('');
    setExperienceFilter('');
    setSelectedLanguages([]);
    setFlagFilter('all');
    setMinAgeFilter('');
    setMaxAgeFilter('');
    setMinIntervalDaysFilter('');
    if (includeSearch) setSearchQuery('');
  };

const normalizeLanguageName = (lang: string): string => {
  if (!lang) return '';
  const upper = lang.trim().toUpperCase();
  if (
    upper === 'AFAN OROMO' ||
    upper === 'AFAAN OROMO' ||
    upper === 'OROMIFFA' ||
    upper === 'OROMIFA' ||
    upper === 'OROMOO' ||
    upper === 'OROMO'
  ) {
    return 'AFAN OROMO';
  }
  return upper;
};

  const availableLanguages = useMemo(() => {
    const langSet = new Set<string>();

    const addLang = (val: any) => {
      if (typeof val !== 'string') return;
      let clean = val.trim().toUpperCase();
      if (!clean) return;
      if (
        clean.includes('CHILD') ||
        clean.includes('NUMBER') ||
        clean.includes('NONE') ||
        clean.includes('N/A') ||
        clean.includes('NULL') ||
        clean.includes('UNDEFINED') ||
        clean.includes('STATUS') ||
        clean.includes(':') ||
        /^\d+$/.test(clean)
      ) {
        return;
      }
      clean = normalizeLanguageName(clean);
      langSet.add(clean);
    };

    categorizedCvs.forEach(c => {
      const langs = c.candidate?.personalInfo?.languages || c.candidate?.languages;
      if (Array.isArray(langs)) {
        langs.forEach(addLang);
      } else if (langs) {
        const s = String(langs);
        try {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) {
            parsed.forEach(addLang);
          } else {
            s.split(',').forEach(addLang);
          }
        } catch {
          s.split(',').forEach(addLang);
        }
      }
    });

    const defaults = ['ENGLISH', 'ARABIC', 'AMHARIC', 'AFAN OROMO', 'TIGRINYA'];
    defaults.forEach(d => langSet.add(d));

    return Array.from(langSet).sort().map(l => ({ value: l, label: l }));
  }, [categorizedCvs]);
  const [downloadAllOpen, setDownloadAllOpen] = useState(false);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [exportExcelOpen, setExportExcelOpen] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [excelModalState, setExcelModalState] = useState<{ open: boolean; onlySelected: boolean }>({
    open: false,
    onlySelected: false,
  });
  const [selectedExcelColumns, setSelectedExcelColumns] = useState<string[]>(DEFAULT_EXCEL_COLUMN_IDS);
  const [includeExcelRowNumber, setIncludeExcelRowNumber] = useState<boolean>(true);
  const [previewCv, setPreviewCv] = useState<any | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [cvStatusFilter, setCvStatusFilter] = useState<'cv-available' | 'cv-downloaded'>('cv-available');
  const [previewFullImageUrl, setPreviewFullImageUrl] = useState<string | null>(null);
  const [playVideoUrl, setPlayVideoUrl] = useState<string | null>(null);

  const getAge = (dateOfBirthStr: string | null | undefined): number | null => {
    if (!dateOfBirthStr) return null;
    const dob = new Date(dateOfBirthStr);
    if (isNaN(dob.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
      age--;
    }
    return age;
  };

  const getExperienceDisplay = (workExperience: any): string => {
    const exps = Array.isArray(workExperience) ? workExperience : [];
    if (exps.length === 0) {
      return 'First-Timer (جديد)';
    }
    return 'Experienced';
  };

  const markAsCvDownloaded = async (candidateId: string) => {
    try {
      const res = await api(`/api/candidates/${candidateId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cvDownloaded: true }),
      });
      if (!res.ok) throw new Error();
      await syncCandidatePatchAcrossCaches(queryClient, candidateId, { cvDownloaded: true });
      setCvs(prev => prev.map(c =>
        c.candidateId === candidateId
          ? { ...c, candidate: { ...c.candidate, cvDownloaded: true } }
          : c
      ));
      clearCandidatesCache();
    } catch (err) {
      console.error('Failed to mark CV as downloaded:', err);
    }
  };

  const markAsCvAvailable = async (candidateId: string) => {
    try {
      const res = await api(`/api/candidates/${candidateId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cvDownloaded: false }),
      });
      if (!res.ok) throw new Error();
      await syncCandidatePatchAcrossCaches(queryClient, candidateId, { cvDownloaded: false });
      setCvs(prev => prev.map(c =>
        c.candidateId === candidateId
          ? { ...c, candidate: { ...c.candidate, cvDownloaded: false } }
          : c
      ));
      clearCandidatesCache();
      showToast('Candidate marked as CV Available');
    } catch (err) {
      console.error('Failed to mark CV as available:', err);
      showToast('Failed to mark CV as available', 'error');
    }
  };

  useEffect(() => {
    const folder = searchParams.get('folder');
    const search = searchParams.get('search');
    if (folder) {
      setSelectedFolder(folder);
      const mappedCountryId = templateCountryMap[folder.toLowerCase()]?.countryId;
      if (mappedCountryId) setSelectedCountryId(mappedCountryId);
    }
    if (search) setSearchQuery(search);
  }, [searchParams, templateCountryMap]);

  const handleCreateCountry = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCountryName.trim();
    if (!cleanName) return;

    setIsCreatingCountry(true);
    try {
      const res = await api('/api/settings/cv-countries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to create country');
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cvCountries });
      setCreateCountryOpen(false);
      setNewCountryName('');
      showToast(`Created "${cleanName}" country folder!`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to create country', 'error');
    } finally {
      setIsCreatingCountry(false);
    }
  };

  const handleMoveTemplateToCountry = async (templateId: string, targetCountryId: string) => {
    setMovingCountryTemplateId(templateId);
    try {
      const res = await api('/api/settings/cv-countries/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId, countryId: targetCountryId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to move CV agency to country');
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cvCountries });
      const targetCountryName = countriesList.find((c) => c.id === targetCountryId)?.name || targetCountryId;
      const tmplName = TEMPLATES.find((t) => t.id === templateId)?.name || templateId;
      showToast(`Moved "${tmplName}" to ${targetCountryName} folder`);
      setMoveCountryTarget(null);
      setFolderMenuId(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to move CV agency', 'error');
    } finally {
      setMovingCountryTemplateId(null);
    }
  };

  const handleDeleteCountry = async (country: DeploymentCountryItem) => {
    if (!window.confirm(`Delete "${country.name}" country folder? Any CV templates inside it will be moved to another country.`)) {
      return;
    }
    setDeletingCountryId(country.id);
    try {
      const res = await api(`/api/settings/cv-countries/${encodeURIComponent(country.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to delete country');
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cvCountries });
      if (selectedCountryId === country.id) setSelectedCountryId(null);
      showToast(`Deleted "${country.name}" folder`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete country', 'error');
    } finally {
      setDeletingCountryId(null);
    }
  };

  // Modals
  const [changeTarget, setChangeTarget] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Bulk select
  const [selectedCVIds, setSelectedCVIds] = useState<Set<string>>(new Set());
  const [bulkChangeOpen, setBulkChangeOpen] = useState(false);

  // Download state
  const [downloadingCv, setDownloadingCv] = useState<any | null>(null);
  const [downloadFormat, setDownloadFormat] = useState<'pdf' | 'jpg' | 'doc' | null>(null);
  const [downloadIncludeVideo, setDownloadIncludeVideo] = useState<boolean>(true);
  const [downloadOptionPrompt, setDownloadOptionPrompt] = useState<CvDownloadPromptState | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [renderingCandidates, setRenderingCandidates] = useState<any[]>([]);
  const cvRenderRef = useRef<HTMLDivElement>(null);

  // States for preloading download images as Base64 data URLs
  const [dlFaceB64, setDlFaceB64] = useState<string | null>(null);
  const [dlBodyB64, setDlBodyB64] = useState<string | null>(null);
  const [dlPassportB64, setDlPassportB64] = useState<string | null>(null);
  const [isDlPreloading, setIsDlPreloading] = useState(false);
  const [bulkB64Images, setBulkB64Images] = useState<Record<string, { face: string | null; body: string | null; passport: string | null }>>({});

  // Download task progress control
  const [downloadTask, setDownloadTask] = useState<{
    type: 'single' | 'bulk';
    format: 'pdf' | 'jpg' | 'doc';
    includeVideo?: boolean;
    progress: number;
    total: number;
    status: 'pending' | 'processing' | 'generating_zip' | 'complete' | 'failed' | 'cancelled';
    message: string;
    candidateIds?: string[];
    singleCv?: any;
  } | null>(null);
  const isCancelledRef = useRef(false);

  const toastTimeoutRef = useRef<any>(null);
  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success', autoClose = true) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToast({ msg, type });
    if (autoClose) {
      toastTimeoutRef.current = setTimeout(() => setToast(null), 3000);
    }
  }, []);

  const fetchCVs = async (showLoading = false) => {
    try {
      invalidateQueries('generatedCVs');
      await refetch();
      if (showLoading) setSelectedCVIds(new Set());
    } catch {
      if (showLoading) showToast('Failed to load CVs', 'error');
    }
  };

  useEffect(() => { 
    fetchCVs(false);
  }, []);

  useEffect(() => {
    setSelectedCVIds(new Set());
  }, [selectedFolder, cvStatusFilter]);

  // ── Delete ─────────────────────────────────────────────────────────────────
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionLoading(true);
    
    if (deleteTarget === 'bulk') {
      try {
        const ids = Array.from(selectedCVIds);
        for (const id of ids) {
          await api(`/api/generated-cvs/${id}`, { method: 'DELETE' });
        }
        setCvs(prev => prev.filter(c => !selectedCVIds.has(c.id)));
        setSelectedCVIds(new Set());
        showToast(`Deleted ${ids.length} CVs successfully`);
      } catch (err) {
        showToast('Failed to delete some CVs', 'error');
      } finally {
        setActionLoading(false);
        setDeleteTarget(null);
      }
    } else {
      try {
        const res = await api(`/api/generated-cvs/${deleteTarget.id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Failed');
        setCvs(prev => prev.filter(c => c.id !== deleteTarget.id));
        showToast('CV record deleted successfully');
      } catch {
        showToast('Failed to delete CV record', 'error');
      } finally {
        setActionLoading(false);
        setDeleteTarget(null);
      }
    }
  };

  // ── Change Template ────────────────────────────────────────────────────────

  const handleConfirmChange = async (newTemplateId: string) => {
    if (!changeTarget) return;
    setActionLoading(true);
    try {
      const res = await api(`/api/generated-cvs/${changeTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId: newTemplateId }),
      });
      
      if (res.status === 409) {
        showToast('Candidate already generated in that template', 'error');
        setChangeTarget(null);
        return;
      }
      
      if (!res.ok) throw new Error('Failed');
      const updatedCV = await res.json().catch(() => null);
      const nextAssignedAt = updatedCV?.templateAssignedAt || new Date().toISOString();
      const newTemplateName = TEMPLATES.find(t => t.id === newTemplateId)?.name;
      setCvs(prev => prev.map(c => c.id === changeTarget.id ? {
        ...c,
        ...(updatedCV?.id ? { id: updatedCV.id } : {}),
        ...(updatedCV?.createdAt ? { createdAt: updatedCV.createdAt } : {}),
        templateAssignedAt: nextAssignedAt,
        templateId: newTemplateId,
        candidate: c.candidate ? { ...c.candidate, cvDownloaded: false } : c.candidate,
      } : c));
      invalidateQueries('generatedCVs');
      clearCandidatesCache();
      showToast(`Moved to "${newTemplateName}" folder`);
      setChangeTarget(null);
      setSelectedFolder(newTemplateId); // jump to new folder
      const nextCid = templateCountryMap[newTemplateId.toLowerCase()]?.countryId || null;
      if (nextCid) setSelectedCountryId(nextCid);
    } catch {
      showToast('Failed to change template', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleBulkMarkAsCvAvailable = async () => {
    if (selectedCVIds.size === 0) return;
    if (!window.confirm(`Are you sure you want to mark ${selectedCVIds.size} selected CVs as CV Available?`)) return;

    setActionLoading(true);
    try {
      const selectedCvsList = cvs.filter(c => selectedCVIds.has(c.id));
      const candidateIds = selectedCvsList.map(c => c.candidateId).filter(Boolean);

      const res = await api('/api/candidates/bulk-cv-downloaded', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidateIds, cvDownloaded: false }),
      });
      if (!res.ok) throw new Error('Failed to update candidates');
      
      showToast(`${candidateIds.length} candidates marked as CV Available`);
      
      // Update local state
      setCvs(prev => prev.map(c =>
        candidateIds.includes(c.candidateId)
          ? { ...c, candidate: { ...c.candidate, cvDownloaded: false } }
          : c
      ));
      clearCandidatesCache();
      setSelectedCVIds(new Set());
    } catch (err: any) {
      console.error(err);
      showToast(err.message || 'Failed to update candidates', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // ── Move Candidates to a Selected Leader ─────────────────────────────────
  const [movingCandidateIds, setMovingCandidateIds] = useState<Set<string>>(new Set());
  const [moveLeaderTarget, setMoveLeaderTarget] = useState<{
    candidateIds: string[];
    label: string;
    currentLeaderId?: string | null;
    currentLeaderName?: string | null;
  } | null>(null);
  const [leaderSearchQuery, setLeaderSearchQuery] = useState('');
  const [movingToLeaderId, setMovingToLeaderId] = useState<string | null>(null);

  const openMoveLeaderModal = (
    candidateIds: string[],
    label: string,
    currentLeaderId?: string | null,
    currentLeaderName?: string | null
  ) => {
    const validIds = candidateIds.filter(Boolean);
    if (validIds.length === 0) return;
    invalidateQueries('leaders');
    setLeaderSearchQuery('');
    setMoveLeaderTarget({
      candidateIds: validIds,
      label,
      currentLeaderId: currentLeaderId || null,
      currentLeaderName: currentLeaderName || null,
    });
  };

  const handleMoveToLeader = async (candidateIds: string[], targetLeader: { id: string; name: string }) => {
    const validIds = candidateIds.filter(Boolean);
    if (validIds.length === 0 || !targetLeader?.id) return;

    setMovingToLeaderId(targetLeader.id);
    setMovingCandidateIds(prev => {
      const next = new Set(prev);
      validIds.forEach(id => next.add(id));
      return next;
    });

    try {
      const res = await api('/api/leaders/move-candidates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidateIds: validIds, targetLeaderId: targetLeader.id }),
      });

      const resultData = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(resultData.error || 'Failed to move candidates');
      }

      const succeededIds: string[] = Array.isArray(resultData.succeededIds)
        ? resultData.succeededIds
        : validIds;
      const failedIds: string[] = Array.isArray(resultData.failedIds)
        ? resultData.failedIds
        : [];
      const brokerByCandidate = new Map<string, { targetBrokerId?: string; brokerName?: string }>();
      if (Array.isArray(resultData.results)) {
        for (const r of resultData.results) {
          if (r.success && r.candidateId) {
            brokerByCandidate.set(r.candidateId, r);
          }
        }
      }

      if (succeededIds.length > 0) {
        setCvs(prev =>
          prev.map(c => {
            if (succeededIds.includes(c.candidateId)) {
              const currentBroker = c.candidate?.broker || {
                id: 'b-temp',
                name: 'Independent',
              };
              const movedInfo = brokerByCandidate.get(c.candidateId);
              return {
                ...c,
                candidate: c.candidate
                  ? {
                      ...c.candidate,
                      brokerId: movedInfo?.targetBrokerId || c.candidate.brokerId,
                      broker: {
                        ...currentBroker,
                        id: movedInfo?.targetBrokerId || currentBroker.id,
                        name: movedInfo?.brokerName || currentBroker.name,
                        leaderId: targetLeader.id,
                        leader: {
                          id: targetLeader.id,
                          name: targetLeader.name,
                        },
                      },
                    }
                  : c.candidate,
              };
            }
            return c;
          })
        );

        setSelectedCVIds(prev => {
          const next = new Set(prev);
          cvs.forEach(c => {
            if (succeededIds.includes(c.candidateId)) {
              next.delete(c.id);
            }
          });
          return next;
        });
      }

      clearCandidatesCache();
      invalidateQueries(['generatedCVs', 'candidates', 'brokers', 'leaders']);
      refetch();

      setMoveLeaderTarget(null);
      setLeaderSearchQuery('');

      if (failedIds.length > 0) {
        showToast(
          `Moved ${succeededIds.length} candidate${succeededIds.length !== 1 ? 's' : ''} to ${targetLeader.name}, but ${failedIds.length} failed.`,
          'error'
        );
      } else {
        showToast(
          `${succeededIds.length} candidate${succeededIds.length !== 1 ? 's' : ''} moved to ${targetLeader.name}`
        );
      }
    } catch (err: any) {
      console.error('[GENERATED-CVS] Error moving candidates to leader:', err);
      showToast(err.message || 'Failed to move candidates', 'error');
    } finally {
      setMovingToLeaderId(null);
      setMovingCandidateIds(prev => {
        const next = new Set(prev);
        validIds.forEach(id => next.delete(id));
        return next;
      });
    }
  };

  // ── Bulk Change Template ───────────────────────────────────────────────────
  const handleBulkChangeTemplate = async (newTemplateId: string) => {
    if (selectedCVIds.size === 0) return;

    const ids = Array.from(selectedCVIds);
    setActionLoading(true);
    setBulkChangeOpen(false);

    let successCount = 0;
    for (const id of ids) {
      try {
        const res = await api(`/api/generated-cvs/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ templateId: newTemplateId }),
        });
        if (res.ok) {
          successCount++;
          const updatedCV = await res.json().catch(() => null);
          const nextAssignedAt = updatedCV?.templateAssignedAt || new Date().toISOString();
          setCvs(prev => prev.map(c => c.id === id ? {
            ...c,
            ...(updatedCV?.id ? { id: updatedCV.id } : {}),
            ...(updatedCV?.createdAt ? { createdAt: updatedCV.createdAt } : {}),
            templateAssignedAt: nextAssignedAt,
            templateId: newTemplateId,
            candidate: c.candidate ? { ...c.candidate, cvDownloaded: false } : c.candidate,
          } : c));
        }
      } catch { /* continue */ }
    }
    invalidateQueries('generatedCVs');
    clearCandidatesCache();
    setSelectedCVIds(new Set());
    setActionLoading(false);

    const newTemplateName = TEMPLATES.find(t => t.id === newTemplateId)?.name;
    showToast(`${successCount} CV${successCount !== 1 ? 's' : ''} moved to "${newTemplateName}"`);
    if (successCount > 0) {
      setSelectedFolder(newTemplateId);
      const nextCid = templateCountryMap[newTemplateId.toLowerCase()]?.countryId || null;
      if (nextCid) setSelectedCountryId(nextCid);
    }
  };



  const handleBulkDelete = () => {
    if (selectedCVIds.size === 0) return;
    setDeleteTarget('bulk');
  };

  // ── Toggle Flag ────────────────────────────────────────────────────────────
  const toggleFlag = async (cvId: string, candidateId: string, currentFlagStatus: boolean) => {
    try {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: QUERY_KEYS.generatedCVs }),
        queryClient.cancelQueries({ queryKey: QUERY_KEYS.candidates }),
      ]);
      const res = await api(`/api/candidates/${candidateId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isFlagged: !currentFlagStatus }),
      });
      if (!res.ok) throw new Error('Failed');

      await syncCandidatePatchAcrossCaches(queryClient, candidateId, {
        isFlagged: !currentFlagStatus,
        flaggedAt: !currentFlagStatus ? new Date().toISOString() : null,
      });

      // Update local state immediately (removing flagged candidate from active Generated CVs view)
      setCvs(prev =>
        !currentFlagStatus
          ? prev.filter(c => c.candidateId !== candidateId)
          : prev.map(c =>
              c.candidateId === candidateId
                ? { ...c, candidate: { ...c.candidate, isFlagged: false } }
                : c
            )
      );
      showToast(currentFlagStatus ? 'Candidate Unflagged' : 'Candidate Flagged');
    } catch {
      showToast('Failed to update flag status', 'error');
    }
  };

  // Pre-load images as Base64 for the single downloading CV
  useEffect(() => {
    if (!downloadingCv) {
      setDlFaceB64(null);
      setDlBodyB64(null);
      setDlPassportB64(null);
      setIsDlPreloading(false);
      return;
    }

    let active = true;
    (async () => {
      setIsDlPreloading(true);
      const faceUrl = downloadingCv.facePhotoUrl || downloadingCv.candidate?.facePhotoUrl || downloadingCv.candidate?.passportImageUrl;
      const bodyUrl = downloadingCv.fullBodyPhotoUrl || downloadingCv.candidate?.fullBodyPhotoUrl || faceUrl;
      const passportUrl = downloadingCv.candidate?.passportImageUrl || faceUrl;

      const [face, body, passport] = await Promise.all([
        convertImageToBase64(faceUrl),
        convertImageToBase64(bodyUrl),
        convertImageToBase64(passportUrl)
      ]);

      if (active) {
        setDlFaceB64(face);
        setDlBodyB64(body);
        setDlPassportB64(passport);
        setIsDlPreloading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [downloadingCv]);

  // ── Inline Download ────────────────────────────────────────────────────────
  // Trigger download after downloadingCv state is set & hidden div is rendered
  useEffect(() => {
    if (!downloadingCv || !downloadFormat || !cvRenderRef.current || isDlPreloading) return;
    const el = cvRenderRef.current;
    let cancelled = false;

    (async () => {
      setIsDownloading(true);
      try {
        if (isCancelledRef.current) throw new Error('Cancelled');
        const htmlToImage = await import('html-to-image');
        const tmplPart = downloadingCv.templateId ? downloadingCv.templateId.replace(/^tmpl-/i, '').toUpperCase() : '';
        const fileName = buildCvFileName({
          candidate: downloadingCv.candidate,
          templateLabel: tmplPart,
        });

        const origH = el.style.height; const origO = el.style.overflow;
        el.style.height = 'auto'; el.style.overflow = 'visible';
        
        if (isCancelledRef.current) throw new Error('Cancelled');
        const dataUrl = await htmlToImage.toJpeg(el, { 
          quality: 0.95, 
          backgroundColor: '#ffffff', 
          pixelRatio: 1.5,
          fontEmbedCSS: '',
          imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
        });
        el.style.height = origH; el.style.overflow = origO;

        if (cancelled || isCancelledRef.current) throw new Error('Cancelled');

        if (downloadFormat === 'doc') {
          const payload = {
            candidateId: downloadingCv.candidateId,
            templateId: `tmpl-${downloadingCv.templateId}`,
            format: 'doc',
            deadline: downloadingCv.candidate.cvDeadline || new Date().toISOString().split('T')[0],
            facePhoto: getFileUrl(downloadingCv.facePhotoUrl || downloadingCv.candidate?.facePhotoUrl || downloadingCv.candidate?.passportImageUrl),
            fullBodyPhoto: getFileUrl(downloadingCv.fullBodyPhotoUrl || downloadingCv.candidate?.fullBodyPhotoUrl || downloadingCv.facePhotoUrl || downloadingCv.candidate?.facePhotoUrl || downloadingCv.candidate?.passportImageUrl)
          };

          const response = await api('/api/cv/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });

          if (isCancelledRef.current) throw new Error('Cancelled');
          if (!response.ok) throw new Error('Failed to generate DOCX');

          const blob = await response.blob();
          const { downloadedVideo } = await downloadCvWithVideo({
            cvBlob: blob,
            baseFileName: fileName,
            cvExtension: 'docx',
            candidate: downloadingCv.candidate,
            includeVideo: downloadIncludeVideo,
            isCancelled: () => cancelled || isCancelledRef.current,
          });
          showToast(downloadedVideo ? 'Editable DOCX & Video Downloaded!' : 'Editable DOCX Downloaded!');
        } else if (downloadFormat === 'jpg') {
          if (isCancelledRef.current) throw new Error('Cancelled');
          const { downloadedVideo } = await downloadCvWithVideo({
            cvBlob: dataUrlToBlob(dataUrl),
            baseFileName: fileName,
            cvExtension: 'jpg',
            candidate: downloadingCv.candidate,
            includeVideo: downloadIncludeVideo,
            isCancelled: () => cancelled || isCancelledRef.current,
          });
          showToast(downloadedVideo ? 'Downloaded as JPG + Video' : 'Downloaded as JPG');
        } else {
          const { jsPDF } = await import('jspdf');
          if (isCancelledRef.current) throw new Error('Cancelled');
          const pdf = new jsPDF('p', 'mm', 'a4');
          const pdfW = pdf.internal.pageSize.getWidth();
          const props = pdf.getImageProperties(dataUrl);
          const totalH = props.height / (props.width / pdfW);
          pdf.addImage(dataUrl, 'JPEG', 0, 0, pdfW, totalH);
          if (totalH > pdf.internal.pageSize.getHeight() + 10) {
            pdf.addPage(); pdf.addImage(dataUrl, 'JPEG', 0, -297, pdfW, totalH);
          }
          if (isCancelledRef.current) throw new Error('Cancelled');
          const { downloadedVideo } = await downloadCvWithVideo({
            cvBlob: pdf.output('blob'),
            baseFileName: fileName,
            cvExtension: 'pdf',
            candidate: downloadingCv.candidate,
            includeVideo: downloadIncludeVideo,
            isCancelled: () => cancelled || isCancelledRef.current,
          });
          showToast(downloadedVideo ? 'Downloaded as PDF + Video' : 'Downloaded as PDF');
        }

        const candidateId = downloadingCv.candidate?.id || downloadingCv.candidateId;
        if (candidateId) {
          await markAsCvDownloaded(candidateId);
        }
        setDownloadTask(prev => prev ? { ...prev, progress: 1, status: 'complete', message: 'Download complete!' } : null);
      } catch (e: any) {
        if (cancelled || isCancelledRef.current || e.message === 'Cancelled') {
          setDownloadTask(prev => prev ? { ...prev, status: 'cancelled', message: 'Download cancelled.' } : null);
        } else {
          showToast('Download failed', 'error');
          setDownloadTask(prev => prev ? { ...prev, status: 'failed', message: e.message || 'Download failed.' } : null);
        }
      } finally {
        if (!cancelled) { setIsDownloading(false); setDownloadingCv(null); setDownloadFormat(null); }
      }
    })();

    return () => { cancelled = true; };
  }, [downloadingCv, downloadFormat, isDlPreloading, downloadIncludeVideo]);

  const startDownload = (cv: any, format: 'pdf' | 'jpg' | 'doc', includeVideoOverride?: boolean) => {
    if (isCvLocked(cv)) {
      showToast('Locked candidates cannot be downloaded', 'error');
      return;
    }
    if (cv.candidate?.personalInfo?.medicalStatus?.toLowerCase() === 'fit') {
      showToast('Fit candidates can only be downloaded from the Fit Candidates page', 'error');
      return;
    }
    const execute = (includeVideo: boolean) => {
      isCancelledRef.current = false;
      setDownloadIncludeVideo(includeVideo);
      setDownloadTask({
        type: 'single',
        format,
        includeVideo,
        progress: 0,
        total: 1,
        status: 'processing',
        message: 'Generating file...',
        singleCv: cv
      });
      setDownloadingCv(cv);
      setDownloadFormat(format);
    };

    if (typeof includeVideoOverride === 'boolean') {
      execute(includeVideoOverride);
      return;
    }

    const given = cv.candidate?.passportData?.givenNames || cv.candidate?.givenNames || '';
    const sur = cv.candidate?.passportData?.surname || cv.candidate?.surname || '';
    setDownloadOptionPrompt({
      format,
      candidateName: `${given} ${sur}`.trim() || undefined,
      count: 1,
      onConfirm: execute,
    });
  };

  // Helper to check if a CV matches the search query (by candidate name or passport number)
  const cvMatchesSearch = useCallback((cv: any, query: string) => {
    if (!query) return true;
    const q = query.toLowerCase().trim();
    const givenNames = (cv.candidate?.passportData?.givenNames || cv.candidate?.givenNames || '').toLowerCase();
    const surname = (cv.candidate?.passportData?.surname || cv.candidate?.surname || '').toLowerCase();
    const fullName = `${givenNames} ${surname}`;
    const passportNumber = (cv.candidate?.passportData?.passportNumber || cv.candidate?.passportNumber || '').toLowerCase();
    return fullName.includes(q) || passportNumber.includes(q);
  }, []);

  // ── Group by template and filter out locked candidate/broker CVs ─────────
  const processedFolders = TEMPLATES.map(t => {
    const folderCvs = categorizedCvs.filter(c => c.templateId === t.id && !isCvLocked(c));
    return {
      ...t,
      cvs: folderCvs,
    };
  });

  const displayedFolders = processedFolders;

  const someSelected = selectedCVIds.size > 0;

  // ── Keyboard Shortcuts ──────────────────────────────────────────────────
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Delete' && selectedCVIds.size > 0 && !deleteTarget) {
        setDeleteTarget('bulk');
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [selectedCVIds, deleteTarget]);

  // ── Folder View ───────────────────────────────────────────────────────────
  if (!selectedFolder) {
    const activeCountry = selectedCountryId
      ? countriesList.find((c) => c.id === selectedCountryId) || null
      : null;

    const assignedFolderList = activeCountry
      ? displayedFolders.filter((f) =>
          activeCountry.templateIds.some((tid) => tid.toLowerCase() === f.id.toLowerCase())
        )
      : [];

    const unassignedFolders = displayedFolders.filter(
      (f) => !templateCountryMap[f.id.toLowerCase()]
    );

    const renderTemplateFolderCard = (folder: (typeof displayedFolders)[number]) => {
      const isMenuOpen = folderMenuId === folder.id;
      return (
        <div
          key={folder.id}
          onClick={() => setSelectedFolder(folder.id)}
          className="bg-surface border border-border/50 rounded-[1.5rem] p-5 cursor-pointer shadow-[0_4px_20px_rgb(0,0,0,0.03)] hover:shadow-[0_8px_30px_rgb(0,0,0,0.08)] transition-all group relative"
        >
          <div className={cn('absolute top-0 inset-x-0 h-1 rounded-t-2xl', folder.color)} />
          <div className="flex items-start justify-between mb-4 pt-1 gap-2">
            <div className={cn('p-2.5 rounded-xl', folder.bgLight)}>
              {folder.id === '__backup__' ? <Lock size={22} className={folder.textColor} /> : <FolderOpen size={22} className={folder.textColor} />}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold px-2 py-1 rounded-full bg-surface-hover border border-border text-text-secondary">
                {folder.cvs.length}
              </span>
              {isSuperAdmin && folder.id !== '__backup__' && (
                <div className="relative" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setFolderMenuId(isMenuOpen ? null : folder.id)}
                    className="p-1.5 rounded-lg hover:bg-gray-100 text-text-tertiary hover:text-text-primary transition-colors cursor-pointer"
                    title="CV agency options"
                  >
                    <MoreVertical size={16} />
                  </button>
                  {isMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-48 bg-white border border-border rounded-xl shadow-xl py-1.5 z-30">
                      <button
                        type="button"
                        onClick={() => {
                          setFolderMenuId(null);
                          setMoveCountryTarget({ id: folder.id, name: folder.name });
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-text-primary hover:bg-primary/5 hover:text-primary flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <FolderInput size={14} className="text-primary" />
                        Move to Country
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <p className="font-bold text-text-primary mb-0.5">{folder.name}</p>
          <p className="text-xs text-text-tertiary mb-4">{folder.category} layout</p>
          <div className="flex -space-x-2">
            {folder.cvs.slice(0, 4).map(cv => (
              <div key={cv.id} className="w-7 h-7 rounded-full ring-2 ring-surface overflow-hidden bg-gray-100 flex items-center justify-center text-xs font-semibold text-gray-500">
                {(cv.facePhotoUrl || cv.candidate.facePhotoUrl || cv.candidate.passportImageUrl)
                  ? <img src={getFileUrl(cv.facePhotoUrl || cv.candidate.facePhotoUrl || cv.candidate.passportImageUrl)} alt="" className="w-full h-full object-cover" crossOrigin="anonymous" />
                  : cv.candidate.passportData?.givenNames?.charAt(0) || ''}
              </div>
            ))}
            {folder.cvs.length > 4 && (
              <div className="w-7 h-7 rounded-full ring-2 ring-surface bg-gray-200 flex items-center justify-center text-[10px] font-bold text-gray-600">
                +{folder.cvs.length - 4}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 text-primary text-xs font-medium mt-4 opacity-0 group-hover:opacity-100 transition-opacity">
            Open <ChevronRight size={12} />
          </div>
        </div>
      );
    };

    return (
      <>
        {folderMenuId && (
          <div className="fixed inset-0 z-20" onClick={() => setFolderMenuId(null)} />
        )}
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {activeCountry && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCountryId(null);
                    setFolderMenuId(null);
                  }}
                  className="p-2 rounded-xl hover:bg-surface border border-border transition-colors text-text-secondary hover:text-text-primary cursor-pointer"
                  title="Back to Deployment Countries"
                >
                  <ArrowLeft size={18} />
                </button>
              )}
              <div>
                {activeCountry && (
                  <div className="flex items-center gap-1.5 text-xs text-text-tertiary mb-0.5">
                    <span
                      className="hover:text-primary cursor-pointer"
                      onClick={() => {
                        setSelectedCountryId(null);
                        setFolderMenuId(null);
                      }}
                    >
                      Countries
                    </span>
                    <ChevronRight size={12} />
                    <span className="text-text-primary font-medium">{activeCountry.name}</span>
                  </div>
                )}
                <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-primary-50">
                    {activeCountry ? <Globe size={22} className="text-primary" /> : <FolderOpen size={22} className="text-primary" />}
                  </div>
                  {activeCountry ? activeCountry.name : 'Generated CVs'}
                </h1>
                {!activeCountry && (
                  <p className="text-text-secondary mt-1 ml-12">
                    Select a deployment country folder to view its CV templates
                  </p>
                )}
              </div>
            </div>
            {isSuperAdmin && (
              <Button
                type="button"
                onClick={() => {
                  setNewCountryName('');
                  setCreateCountryOpen(true);
                }}
                className="flex items-center gap-2"
              >
                <Plus size={16} /> Create a Country
              </Button>
            )}
          </div>

          {/* Old / New Category Toggle & Leader Filter */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-surface-hover border border-border rounded-xl w-fit">
              <button
                onClick={() => { setSelectedLeaderFilter('all'); setOfficeCategory('new'); }}
                className={cn(
                  'px-5 py-2 rounded-lg text-sm font-semibold transition-all duration-200 cursor-pointer',
                  selectedLeaderFilter === 'all' && officeCategory === 'new'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary hover:bg-surface'
                )}
              >
                New
              </button>
              <button
                onClick={() => { setSelectedLeaderFilter('all'); setOfficeCategory('old'); }}
                className={cn(
                  'px-5 py-2 rounded-lg text-sm font-semibold transition-all duration-200 cursor-pointer',
                  selectedLeaderFilter === 'all' && officeCategory === 'old'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary hover:bg-surface'
                )}
              >
                Old
              </button>
            </div>

            {sortedLeaders.length > 0 && (
              <select
                value={selectedLeaderFilter}
                onChange={e => setSelectedLeaderFilter(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-border bg-surface text-text-primary text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary cursor-pointer"
                title="Filter by Leader"
              >
                <option value="all">Filter by Leader: {officeCategory === 'new' ? 'All New Leaders' : 'All Old Leaders'}</option>
                {sortedLeaders
                  .filter((l: any) => (officeCategory === 'new' ? !isOldLeaderName(l?.name) : isOldLeaderName(l?.name)))
                  .map((l: any) => (
                    <option key={l.id} value={l.id}>
                      Leader: {l.name}
                    </option>
                  ))}
              </select>
            )}
          </div>

          {isLoading ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
            </div>
          ) : activeCountry ? (
            assignedFolderList.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
                {assignedFolderList.map(renderTemplateFolderCard)}
              </div>
            ) : (
              <div className="bg-surface border border-dashed border-border rounded-[1.5rem] p-12 text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                  <Globe size={26} />
                </div>
                <h3 className="text-base font-bold text-text-primary">No CV Agencies in {activeCountry.name} Yet</h3>
                <p className="text-xs text-text-secondary max-w-md mx-auto">
                  Open any CV template inside another country (or outside a folder) and use the three-dot menu to move it into {activeCountry.name}.
                </p>
              </div>
            )
          ) : (
            <div className="space-y-8">
              {/* Deployment Country Folders */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {countriesList.map((country) => {
                  const countryTemplates = displayedFolders.filter((f) =>
                    country.templateIds.some((tid) => tid.toLowerCase() === f.id.toLowerCase())
                  );
                  const totalCountryCvs = countryTemplates.reduce((acc, f) => acc + f.cvs.length, 0);
                  const previewCvs = countryTemplates.flatMap((f) => f.cvs).slice(0, 4);

                  return (
                    <div
                      key={country.id}
                      onClick={() => {
                        setFolderMenuId(null);
                        setSelectedCountryId(country.id);
                      }}
                      className="bg-surface border border-border/50 rounded-[1.5rem] p-5 cursor-pointer shadow-[0_4px_20px_rgb(0,0,0,0.03)] hover:shadow-[0_8px_30px_rgb(0,0,0,0.08)] transition-all group relative overflow-hidden"
                    >
                      <div className="absolute top-0 inset-x-0 h-1 rounded-t-2xl bg-primary" />
                      <div className="flex items-start justify-between mb-4 pt-1">
                        <div className="p-2.5 rounded-xl bg-primary-50 text-primary">
                          <Globe size={22} />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-surface-hover border border-border text-text-secondary">
                            {totalCountryCvs}
                          </span>
                          {isSuperAdmin && countriesList.length > 1 && (
                            <button
                              type="button"
                              disabled={deletingCountryId === country.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteCountry(country);
                              }}
                              className="p-1.5 rounded-lg text-text-tertiary hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              title={`Delete ${country.name}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="font-bold text-text-primary text-base mb-0.5">{country.name}</p>
                      <p className="text-xs text-text-tertiary mb-3">
                        {countryTemplates.length} CV {countryTemplates.length === 1 ? 'Agency' : 'Agencies'}
                      </p>

                      {countryTemplates.length > 0 ? (
                        <div className="flex flex-wrap gap-1 mb-4">
                          {countryTemplates.slice(0, 4).map((t) => (
                            <span
                              key={t.id}
                              className="px-2 py-0.5 rounded-md bg-gray-100 text-text-secondary text-[10px] font-semibold"
                            >
                              {t.name}
                            </span>
                          ))}
                          {countryTemplates.length > 4 && (
                            <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-semibold">
                              +{countryTemplates.length - 4} more
                            </span>
                          )}
                        </div>
                      ) : (
                        <p className="text-[11px] italic text-text-tertiary mb-4">Empty folder</p>
                      )}

                      <div className="flex items-center justify-between">
                        <div className="flex -space-x-2 min-h-[28px]">
                          {previewCvs.map((cv) => (
                            <div key={cv.id} className="w-7 h-7 rounded-full ring-2 ring-surface overflow-hidden bg-gray-100 flex items-center justify-center text-xs font-semibold text-gray-500">
                              {(cv.facePhotoUrl || cv.candidate.facePhotoUrl || cv.candidate.passportImageUrl)
                                ? <img src={getFileUrl(cv.facePhotoUrl || cv.candidate.facePhotoUrl || cv.candidate.passportImageUrl)} alt="" className="w-full h-full object-cover" crossOrigin="anonymous" />
                                : cv.candidate.passportData?.givenNames?.charAt(0) || ''}
                            </div>
                          ))}
                          {totalCountryCvs > 4 && (
                            <div className="w-7 h-7 rounded-full ring-2 ring-surface bg-gray-200 flex items-center justify-center text-[10px] font-bold text-gray-600">
                              +{totalCountryCvs - 4}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-primary text-xs font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                          Open <ChevronRight size={12} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Any CV templates outside all country folders */}
              {unassignedFolders.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-border/50">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-text-tertiary">
                      Unassigned CV Agencies
                    </h2>
                    <span className="text-xs text-text-tertiary">
                      Use the three-dot menu to move these into a country folder
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
                    {unassignedFolders.map(renderTemplateFolderCard)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Create Country Modal */}
        {createCountryOpen && (
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[75] flex items-center justify-center p-4 animate-fade-in"
            onClick={() => !isCreatingCountry && setCreateCountryOpen(false)}
          >
            <div
              className="bg-white border border-border rounded-[2rem] w-full max-w-md shadow-2xl p-7 relative animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => !isCreatingCountry && setCreateCountryOpen(false)}
                className="absolute right-6 top-6 text-text-tertiary hover:text-text-primary hover:bg-gray-100 p-2 rounded-xl transition-all cursor-pointer"
              >
                <X size={20} />
              </button>

              <div className="flex items-start gap-4 mb-5">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                  <Globe size={22} />
                </div>
                <div className="pr-8">
                  <h3 className="text-lg font-bold text-text-primary">Create a Country</h3>
                  <p className="text-xs text-text-secondary mt-1">
                    Add a deployment country folder so you can organize CV agencies inside it.
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateCountry} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-secondary mb-1.5">
                    Deployment Country Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newCountryName}
                    onChange={(e) => setNewCountryName(e.target.value)}
                    placeholder="e.g. Qatar, Oman, Bahrain, Jordan..."
                    className="w-full px-4 py-3 rounded-xl border border-border text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isCreatingCountry}
                    onClick={() => setCreateCountryOpen(false)}
                    className="flex-1 h-11 rounded-xl"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isCreatingCountry || !newCountryName.trim()}
                    className="flex-1 h-11 rounded-xl"
                  >
                    {isCreatingCountry ? 'Creating...' : 'Create Folder'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Move CV Agency to Country Modal */}
        {moveCountryTarget && (
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[75] flex items-center justify-center p-4 animate-fade-in"
            onClick={() => !movingCountryTemplateId && setMoveCountryTarget(null)}
          >
            <div
              className="bg-white border border-border rounded-[2rem] w-full max-w-md shadow-2xl p-7 relative animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => !movingCountryTemplateId && setMoveCountryTarget(null)}
                className="absolute right-6 top-6 text-text-tertiary hover:text-text-primary hover:bg-gray-100 p-2 rounded-xl transition-all cursor-pointer"
              >
                <X size={20} />
              </button>

              <div className="flex items-start gap-4 mb-5">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                  <FolderInput size={22} />
                </div>
                <div className="pr-8">
                  <h3 className="text-lg font-bold text-text-primary">Move to Country</h3>
                  <p className="text-xs text-text-secondary mt-1">
                    Select which country folder should contain{' '}
                    <span className="font-bold text-text-primary">{moveCountryTarget.name}</span>.
                  </p>
                </div>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto mb-5">
                {countriesList.map((country) => {
                  const currentCountryId = templateCountryMap[moveCountryTarget.id.toLowerCase()]?.countryId;
                  const isCurrent = currentCountryId === country.id;
                  const isMovingThis = movingCountryTemplateId === moveCountryTarget.id;

                  return (
                    <button
                      key={country.id}
                      type="button"
                      disabled={isCurrent || Boolean(isMovingThis)}
                      onClick={() => handleMoveTemplateToCountry(moveCountryTarget.id, country.id)}
                      className={cn(
                        'w-full flex items-center justify-between px-4 py-3 rounded-xl border text-left transition-all',
                        isCurrent
                          ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800 cursor-not-allowed'
                          : 'border-border bg-white hover:border-primary hover:bg-primary/5 text-text-primary cursor-pointer'
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Globe size={16} className={isCurrent ? 'text-emerald-600 shrink-0' : 'text-primary shrink-0'} />
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{country.name}</p>
                          <p className="text-[11px] text-text-tertiary">
                            {country.templateIds.length} CV {country.templateIds.length === 1 ? 'Agency' : 'Agencies'}
                          </p>
                        </div>
                      </div>
                      {isCurrent ? (
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 shrink-0">
                          Current
                        </span>
                      ) : (
                        <ChevronRight size={16} className="text-text-tertiary shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  disabled={Boolean(movingCountryTemplateId)}
                  onClick={() => setMoveCountryTarget(null)}
                  className="w-full h-11 rounded-xl"
                >
                  Cancel
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Bulk Action Bar removed from top level page view to let the inside-folder one take care of it */}

        {/* Move Candidates to Leader Modal */}
      {moveLeaderTarget && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => { if (!movingToLeaderId) { setMoveLeaderTarget(null); setLeaderSearchQuery(''); } }}
        >
          <div
            className="bg-white border border-border rounded-[2rem] w-full max-w-md shadow-2xl p-7 relative animate-scale-in"
            onClick={e => e.stopPropagation()}
          >
            <button
              onClick={() => { if (!movingToLeaderId) { setMoveLeaderTarget(null); setLeaderSearchQuery(''); } }}
              className="absolute right-6 top-6 text-text-tertiary hover:text-text-primary hover:bg-gray-100 p-2 rounded-xl transition-all cursor-pointer"
            >
              <X size={20} />
            </button>

            <div className="flex items-start gap-4 mb-5">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 shrink-0">
                <ArrowRightLeft size={22} />
              </div>
              <div className="pr-8">
                <h3 className="text-lg font-bold text-text-primary">Move to Leader</h3>
                <p className="text-xs text-text-secondary mt-1">
                  Click a leader below to move <span className="font-bold text-text-primary">{moveLeaderTarget.label}</span>.
                </p>
              </div>
            </div>

            <div className="mb-5">
              <LeaderPickerList
                leaders={sortedLeaders}
                searchQuery={leaderSearchQuery}
                onSearchChange={setLeaderSearchQuery}
                currentLeaderId={moveLeaderTarget.currentLeaderId}
                currentLeaderName={moveLeaderTarget.currentLeaderName}
                movingToLeaderId={movingToLeaderId}
                onSelectLeader={leader => handleMoveToLeader(moveLeaderTarget.candidateIds, leader)}
                placeholder="Search leaders..."
                maxHeightClassName="max-h-72"
              />
            </div>

            <div className="flex justify-end">
              <Button
                variant="outline"
                disabled={Boolean(movingToLeaderId)}
                onClick={() => { setMoveLeaderTarget(null); setLeaderSearchQuery(''); }}
                className="w-full h-11 rounded-xl"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {toast && <Toast msg={toast.msg} type={toast.type} />}
      </>
    );
  }

  // ── Folder Detail View ────────────────────────────────────────────────────
  const isBackupFolder = selectedFolder === '__backup__';
  const activeTemplate = isBackupFolder
    ? {
        id: '__backup__',
        name: 'Back-up CVs',
        category: 'Archive',
        color: 'bg-rose-500',
        textColor: 'text-rose-600',
        bgLight: 'bg-rose-50',
      }
    : TEMPLATES.find(t => t.id === selectedFolder)!;

  const allFolderCVs = isBackupFolder
    ? categorizedCvs.filter(c => isCvLocked(c))
    : categorizedCvs.filter(c => c.templateId === selectedFolder && !isCvLocked(c));

  const activeCVs = allFolderCVs.filter(cv => {
    const matchesCvStatus = cvStatusFilter === 'cv-downloaded'
      ? cv.candidate?.cvDownloaded === true
      : cv.candidate?.cvDownloaded !== true;
    if (!matchesCvStatus) return false;

    if (religionFilter) {
      const rel = (cv.candidate?.personalInfo?.religion || cv.candidate?.religion || '').toLowerCase().trim().replace('-', ' ');
      const filterVal = religionFilter.toLowerCase().trim().replace('-', ' ');
      if (filterVal === 'muslim' && rel !== 'muslim' && rel !== 'islam') return false;
      if (filterVal === 'non muslim' && (rel === 'muslim' || rel === 'islam' || rel === '')) return false;
    }

    if (experienceFilter) {
      const exps = cv.candidate?.personalInfo?.workExperience || cv.candidate?.workExperience;
      let hasExp = false;
      if (Array.isArray(exps) && exps.length > 0) {
        hasExp = exps.some((e: any) => {
          if (typeof e === 'string') return e.trim().length > 0 && !e.toLowerCase().includes('no exp') && !e.toLowerCase().includes('first') && !e.toLowerCase().includes('new');
          if (typeof e === 'object' && e !== null) {
            if (e.experienceStatus === 'Have experience' || e.experienceStatus === 'Experienced') return true;
            if (e.experienceStatus === 'No experience' || e.experienceStatus === 'New' || e.experienceStatus === 'First-Timer') return false;
            if (e.country && e.country.trim().length > 0) return true;
            if (e.yearsOfExperience && String(e.yearsOfExperience).trim() !== '0' && String(e.yearsOfExperience).trim() !== '') return true;
          }
          return false;
        });
      } else if (exps) {
        const s = String(exps).trim().toLowerCase();
        hasExp = Boolean(s && s !== 'no' && !s.includes('no exp') && !s.includes('first') && s !== 'new');
      }
      const matchesExp = experienceFilter === 'experienced' ? hasExp : !hasExp;
      if (!matchesExp) return false;
    }

    if (selectedLanguages.length > 0) {
      const raw = cv.candidate?.personalInfo?.languages || cv.candidate?.languages;
      let candidateLangs: string[] = [];
      if (Array.isArray(raw)) {
        candidateLangs = raw.map((l: any) => normalizeLanguageName(String(l)));
      } else if (raw) {
        const s = String(raw);
        try {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) {
            candidateLangs = parsed.map((l: any) => normalizeLanguageName(String(l)));
          } else {
            candidateLangs = s.split(',').map((l) => normalizeLanguageName(l));
          }
        } catch {
          candidateLangs = s.split(',').map((l) => normalizeLanguageName(l));
        }
      }
      const normSelected = selectedLanguages.map(normalizeLanguageName);
      const matchesLang = normSelected.some((sl) => candidateLangs.includes(sl));
      if (!matchesLang) return false;
    }
    if (flagFilter === 'flagged' && !cv.candidate.isFlagged) return false;
    if (flagFilter === 'unflagged' && cv.candidate.isFlagged) return false;

    const min = minAgeFilter ? parseInt(minAgeFilter) : null;
    const max = maxAgeFilter ? parseInt(maxAgeFilter) : null;
    if (min !== null || max !== null) {
      if (!cv.candidate.passportData?.dateOfBirth) return false;
      const age = new Date().getFullYear() - new Date(cv.candidate.passportData.dateOfBirth).getFullYear();
      if (min !== null && age < min) return false;
      if (max !== null && age > max) return false;
    }

    const parsedMinInterval =
      minIntervalDaysFilter.trim() !== '' ? Number(minIntervalDaysFilter.trim()) : null;
    if (parsedMinInterval !== null && Number.isFinite(parsedMinInterval) && parsedMinInterval >= 0) {
      const daysInTemplate = getCvTemplateIntervalDays(cv);
      if (daysInTemplate < parsedMinInterval) return false;
    }

    if (searchQuery && !cvMatchesSearch(cv, searchQuery)) return false;

    return true;
  });

  const hasActiveFolderFilters = Boolean(
    religionFilter ||
    experienceFilter ||
    selectedLanguages.length > 0 ||
    flagFilter !== 'all' ||
    minAgeFilter ||
    maxAgeFilter ||
    minIntervalDaysFilter.trim() ||
    searchQuery.trim()
  );

  const allSelected = activeCVs.length > 0 && activeCVs.every(cv => selectedCVIds.has(cv.id));

  // ── Export Candidates to Excel ─────────────────────────────────────────────
  const openExcelExportModal = (onlySelected = false) => {
    setExportExcelOpen(false);
    const targetCount = onlySelected && selectedCVIds.size > 0
      ? activeCVs.filter(c => selectedCVIds.has(c.id)).length
      : activeCVs.length;
    if (targetCount === 0) {
      showToast('No candidates available to export', 'error');
      return;
    }
    setExcelModalState({
      open: true,
      onlySelected: Boolean(onlySelected && selectedCVIds.size > 0),
    });
  };

  const toggleExcelColumn = (columnId: string) => {
    setSelectedExcelColumns(prev =>
      prev.includes(columnId)
        ? prev.filter(id => id !== columnId)
        : [...prev, columnId]
    );
  };

  const getExcelCellValue = (colId: string, cv: any): string | number => {
    const cand = cv.candidate || {};
    const pData = cand.passportData || {};
    const pInfo = cand.personalInfo || {};

    switch (colId) {
      case 'name': {
        const givenNames = String(pData.givenNames || cand.givenNames || '').trim();
        const surname = String(pData.surname || cand.surname || '').trim();
        return `${givenNames} ${surname}`.trim().toUpperCase();
      }
      case 'passportNumber':
        return String(pData.passportNumber || cand.passportNumber || '').trim().toUpperCase();
      case 'laborID':
        return String(cand.laborID || pInfo.laborID || '').trim().toUpperCase();
      case 'religion': {
        const raw = String(pInfo.religion || cand.religion || '').trim().toUpperCase();
        if (!raw) return '';
        if (raw.includes('NON')) return 'NON MUSLIM';
        if (raw === 'MUSLIM' || raw === 'ISLAM' || raw.includes('MUSLIM') || raw.includes('ISLAM')) return 'MUSLIM';
        return raw;
      }
      case 'maritalStatus':
        return String(pInfo.maritalStatus || cand.maritalStatus || '').trim().toUpperCase();
      case 'age': {
        const ageVal = getAge(pData.dateOfBirth || cand.dateOfBirth);
        return ageVal !== null ? ageVal : '';
      }
      case 'language': {
        const rawLangs = pInfo.languages ?? cand.languages;
        let list: string[] = [];
        if (Array.isArray(rawLangs)) {
          list = rawLangs.map((l: any) => String(l));
        } else if (rawLangs) {
          const s = String(rawLangs);
          try {
            const parsed = JSON.parse(s);
            list = Array.isArray(parsed) ? parsed.map((l: any) => String(l)) : s.split(',');
          } catch {
            list = s.split(',');
          }
        }
        const cleaned = Array.from(
          new Set(
            list
              .map(l => normalizeLanguageName(l))
              .filter(l => l && !['NONE', 'N/A', 'NULL', 'UNDEFINED'].includes(l))
          )
        );
        return cleaned.join(', ');
      }
      case 'broker':
        return String(cand.broker?.name || cand.brokerName || '').trim().toUpperCase();
      case 'experience': {
        const rawExp = pInfo.workExperience ?? cand.workExperience;
        let entries: any[] = [];
        if (Array.isArray(rawExp)) entries = rawExp;
        else if (typeof rawExp === 'string' && rawExp.trim()) {
          try {
            const parsed = JSON.parse(rawExp);
            if (Array.isArray(parsed)) entries = parsed;
          } catch {
            return rawExp.trim().toUpperCase();
          }
        }
        const expParts: string[] = [];
        for (const e of entries) {
          if (typeof e === 'string' && e.trim()) {
            const lower = e.toLowerCase();
            if (!lower.includes('no exp') && !lower.includes('first') && lower !== 'new') {
              expParts.push(e.trim().toUpperCase());
            }
          } else if (e && typeof e === 'object') {
            const status = String(e.experienceStatus || '').toLowerCase();
            const country = String(e.country || '').trim().toUpperCase();
            const years = String(e.yearsOfExperience || '').trim();
            const hasExp =
              status === 'have experience' ||
              status === 'experienced' ||
              Boolean(country) ||
              (Boolean(years) && years !== '0');
            if (hasExp) {
              const detail = country && years ? `${country} (${years}Y)` : (country || (years ? `${years}Y` : 'EXPERIENCED'));
              expParts.push(detail);
            }
          }
        }
        return expParts.length > 0 ? expParts.join(', ') : 'NEW';
      }
      case 'phone': {
        const phones = [
          pInfo.phone || cand.phone,
          ...(Array.isArray(pInfo.additionalPhones) ? pInfo.additionalPhones : []),
        ]
          .map(p => String(p || '').trim())
          .filter(Boolean);
        return phones.join(' / ');
      }
      case 'deploymentCountry':
        return String(cand.deploymentCountry || pInfo.deploymentCountry || '').trim().toUpperCase();
      case 'cvAgency':
        return String(TEMPLATES.find(t => t.id === cv.templateId)?.name || cv.templateId || '').trim().toUpperCase();
      case 'dateOfBirth':
        return pData.dateOfBirth ? String(pData.dateOfBirth).split('T')[0] : '';
      case 'dateOfExpiry':
        return pData.dateOfExpiry ? String(pData.dateOfExpiry).split('T')[0] : '';
      case 'placeOfBirth':
        return String(pData.placeOfBirth || cand.placeOfBirth || '').trim().toUpperCase();
      case 'gender':
        return String(pData.gender || cand.gender || '').trim().toUpperCase();
      case 'nationality':
        return String(pData.nationality || cand.nationality || resolveCandidateNationality(cand) || '').trim().toUpperCase();
      case 'educationLevel':
        return String(pInfo.educationLevel || cand.educationLevel || '').trim().toUpperCase();
      case 'numberOfChildren': {
        const val = pInfo.numberOfChildren ?? cand.numberOfChildren;
        return val !== undefined && val !== null && val !== '' ? Number(val) : 0;
      }
      case 'height':
        return String(pInfo.height || cand.height || '').trim().toUpperCase();
      case 'weight':
        return String(pInfo.weight || cand.weight || '').trim().toUpperCase();
      case 'salary':
        return String(pInfo.salary || cand.salary || '').trim().toUpperCase();
      case 'shelfId':
        return String(cand.shelfId || '').trim().toUpperCase();
      case 'medicalStatus':
        return String(pInfo.medicalStatus || cand.medicalStatus || '').trim().toUpperCase();
      case 'emergencyContact':
        return [
          pInfo.emergencyContactName,
          pInfo.emergencyContactRelation ? `(${pInfo.emergencyContactRelation})` : '',
          pInfo.emergencyContactPhone,
        ]
          .map(s => String(s || '').trim())
          .filter(Boolean)
          .join(' ')
          .toUpperCase();
      case 'registeredAt':
        return cand.registeredAt ? String(cand.registeredAt).split('T')[0] : '';
      case 'templateDays':
        return getCvTemplateIntervalDays(cv);
      default:
        return '';
    }
  };

  const handleExportExcel = (onlySelected = false) => {
    const activeColumns = EXCEL_EXPORT_COLUMNS.filter(col => selectedExcelColumns.includes(col.id));
    if (!includeExcelRowNumber && activeColumns.length === 0) {
      showToast('Please select at least one column to export', 'error');
      return;
    }

    try {
      setIsExportingExcel(true);
      const targetCvs = onlySelected && selectedCVIds.size > 0
        ? activeCVs.filter(c => selectedCVIds.has(c.id))
        : activeCVs;

      if (targetCvs.length === 0) {
        showToast('No candidates available to export', 'error');
        return;
      }

      const headers = [
        ...(includeExcelRowNumber ? ['NO'] : []),
        ...activeColumns.map(col => col.header),
      ];

      const rows = targetCvs.map((cv, index) => {
        const row: Record<string, string | number> = {};
        if (includeExcelRowNumber) {
          row['NO'] = index + 1;
        }
        for (const col of activeColumns) {
          row[col.header] = getExcelCellValue(col.id, cv);
        }
        return row;
      });

      const ws = XLSX.utils.json_to_sheet(rows, { header: headers });

      const columnDefs = [
        ...(includeExcelRowNumber ? [{ header: 'NO', minWidth: 7 }] : []),
        ...activeColumns.map(col => ({ header: col.header, minWidth: col.minWidth })),
      ];

      ws['!cols'] = columnDefs.map(col => {
        let maxLength = col.header.length;
        for (const row of rows) {
          const val = row[col.header];
          if (val !== undefined && val !== null) {
            const len = String(val).length;
            if (len > maxLength) {
              maxLength = len;
            }
          }
        }
        return { wch: Math.max(col.minWidth, maxLength + 4) };
      });

      const wb = XLSX.utils.book_new();
      const sheetName = cvStatusFilter === 'cv-downloaded' ? 'CV Downloaded' : 'CV Available';
      XLSX.utils.book_append_sheet(wb, ws, sheetName);

      const safeTemplateName = activeTemplate.name.replace(/[^a-zA-Z0-9_-]/g, '_');
      const statusLabel = cvStatusFilter === 'cv-downloaded' ? 'CV_Downloaded' : 'CV_Available';
      const categoryLabel = officeCategory === 'new' ? 'New' : 'Old';
      const dateStr = new Date().toISOString().split('T')[0];
      const selectionSuffix = onlySelected && selectedCVIds.size > 0 ? `_Selected_${selectedCVIds.size}` : '';
      const filename = `${safeTemplateName}_${statusLabel}_${categoryLabel}${selectionSuffix}_${dateStr}.xlsx`;

      XLSX.writeFile(wb, filename);
      setExcelModalState(prev => ({ ...prev, open: false }));
      showToast(`Exported ${rows.length} candidate${rows.length !== 1 ? 's' : ''} to Excel`, 'success');
    } catch (err: any) {
      console.error('Failed to export to Excel:', err);
      showToast('Failed to export to Excel. Please try again.', 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  // ── Download All as ZIP ────────────────────────────────────────────────────
  const handleDownloadAll = async (format: 'pdf' | 'jpg' | 'doc', includeVideoOverride?: boolean) => {
    let cvsToDownload = selectedCVIds.size > 0 
      ? activeCVs.filter(c => selectedCVIds.has(c.id)) 
      : activeCVs;

    // Filter out locked candidates and Fit medical candidates
    cvsToDownload = cvsToDownload.filter(
      c => c.candidate?.personalInfo?.medicalStatus?.toLowerCase() !== 'fit' && !isCvLocked(c)
    );

    if (cvsToDownload.length === 0) {
      showToast('No downloadable candidates found (Locked or Fit candidates cannot be downloaded here)', 'error');
      return;
    }
    
    if (cvsToDownload.length === 1) {
      setDownloadAllOpen(false);
      startDownload(cvsToDownload[0], format, includeVideoOverride);
      return;
    }

    const executeBulk = async (includeVideo: boolean) => {
      setIsDownloadingAll(true);
      setDownloadAllOpen(false);
      isCancelledRef.current = false;

      const candidateIds = cvsToDownload.map(c => c.candidateId).filter(Boolean);
      if (candidateIds.length === 0) {
        setIsDownloadingAll(false);
        return;
      }

      setDownloadTask({
        type: 'bulk',
        format,
        includeVideo,
        progress: 0,
        total: candidateIds.length,
        status: 'pending',
        message: 'Initializing bulk export...',
        candidateIds
      });

      const timerWorker = (() => {
        const workerCode = `
          self.onmessage = function(e) {
            setTimeout(function() {
              self.postMessage('tick');
            }, e.data);
          };
        `;
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        return new Worker(URL.createObjectURL(blob));
      })();
      const bgWait = (ms: number) => new Promise<void>(resolve => {
        timerWorker.onmessage = () => resolve();
        timerWorker.postMessage(ms);
      });

      try {
        if (isCancelledRef.current) throw new Error('Cancelled');

        if (format === 'doc') {
          // DOCX is fast and functional on the server
          const initRes = await api('/api/cv/bulk-generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ candidateIds, format, includeVideo })
          });
        
        if (isCancelledRef.current) throw new Error('Cancelled');
        if (!initRes.ok) throw new Error('Failed to initialize bulk generation');
        const { jobId } = await initRes.json();

        let status = 'processing';
        while (status === 'processing' || status === 'pending') {
          if (isCancelledRef.current) throw new Error('Cancelled');
          await bgWait(500);
          if (isCancelledRef.current) throw new Error('Cancelled');
          const statusRes = await api(`/api/cv/bulk-generate/status/${jobId}`);
          if (!statusRes.ok) throw new Error('Failed to fetch processing status');
          const progressData = await statusRes.json();
          
          status = progressData.status;
          if (status === 'failed') {
            throw new Error(progressData.error || 'Server-side bulk generation failed');
          }

          setDownloadTask(prev => prev ? {
            ...prev,
            progress: progressData.progress,
            total: progressData.total,
            status: 'processing',
            message: `Generating CVs: ${progressData.progress}/${progressData.total} (${Math.round((progressData.progress / progressData.total) * 100)}%)`
          } : null);
        }

        if (isCancelledRef.current) throw new Error('Cancelled');
        setDownloadTask(prev => prev ? { ...prev, status: 'generating_zip', message: 'Downloading ZIP archive...' } : null);
        const downloadRes = await api(`/api/cv/bulk-generate/download/${jobId}`);
        if (isCancelledRef.current) throw new Error('Cancelled');
        if (!downloadRes.ok) throw new Error('Failed to download ZIP file');
        const blob = await downloadRes.blob();

        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${activeTemplate.name.replace(/\s+/g, '_')}_CVs${selectedCVIds.size > 0 ? '_Selected' : ''}${religionFilter ? '_' + religionFilter : ''}.zip`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { document.body.removeChild(a); window.URL.revokeObjectURL(url); }, 2000);
        setDownloadTask(prev => prev ? { ...prev, progress: candidateIds.length, status: 'complete', message: 'Download complete!' } : null);
      } else {
        // PDF and JPG format download via optimized client zipping
        setDownloadTask(prev => prev ? { ...prev, status: 'processing', message: 'Fetching candidate details in batch...' } : null);
        const batchRes = await api('/api/cv/candidates-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ candidateIds })
        });
        if (isCancelledRef.current) throw new Error('Cancelled');
        if (!batchRes.ok) throw new Error('Failed to fetch candidate details');
        const candidatesData = await batchRes.json();

        const JSZip = (await import('jszip')).default;
        const htmlToImage = await import('html-to-image');
        const { jsPDF } = await import('jspdf');
        const zip = new JSZip();

        const CHUNK_SIZE = 8;
        const b64Cache = new Map<string, Promise<string | null>>();
        const cvByCandidateId = new Map<string, any>();
        for (const cv of cvs) {
          if (cv.candidateId && !cvByCandidateId.has(cv.candidateId)) {
            cvByCandidateId.set(cv.candidateId, cv);
          }
        }
        const photoOptions = {
          includePassport: true,
          getCvOverride: (candidate: any) => cvByCandidateId.get(candidate.id),
        };
        const failedCandidates: { name: string; reason: string }[] = [];
        let renderedCount = 0;

        let nextChunkImagesPromise: Promise<Record<string, any>> | null =
          candidatesData.length > 0
            ? preloadCandidateBatchImages(candidatesData.slice(0, CHUNK_SIZE), b64Cache, photoOptions)
            : null;

        for (let i = 0; i < candidatesData.length; i += CHUNK_SIZE) {
          if (isCancelledRef.current) throw new Error('Cancelled');
          const chunk = candidatesData.slice(i, i + CHUNK_SIZE);

          const preloadedForChunk = await (nextChunkImagesPromise ||
            preloadCandidateBatchImages(chunk, b64Cache, photoOptions));

          const nextChunk = candidatesData.slice(i + CHUNK_SIZE, i + CHUNK_SIZE * 2);
          nextChunkImagesPromise =
            nextChunk.length > 0
              ? preloadCandidateBatchImages(nextChunk, b64Cache, photoOptions)
              : null;

          setBulkB64Images(prev => ({ ...prev, ...preloadedForChunk }));
          setRenderingCandidates(chunk);
          await bgWait(25);

          await Promise.all(chunk.map(async (candidate: any) => {
            if (isCancelledRef.current) return;
            const pData = candidate.passportData || {};
            const givenNames = pData.givenNames || candidate.givenNames || '';
            const surname = pData.surname || candidate.surname || '';
            const candidateName = `${givenNames} ${surname}`.trim() || `Candidate ID ${candidate.id}`;

            try {
              const element = document.getElementById(`bulk-render-${candidate.id}`);
              if (!element) {
                throw new Error('CV template layout element not found in DOM.');
              }

              const rawTemplateId = candidate.latestCVTemplate || candidate.generatedCVs?.[0]?.templateId || 'alm';
              const templateId = rawTemplateId.replace('tmpl-', '').toLowerCase();
              const templateObj = TEMPLATES.find(t => t.id === templateId);
              const templateName = (templateObj ? templateObj.name.replace(/\s+/g, '_') : 'ALMERSAH').replace(/[^a-zA-Z0-9_]/g, '');

              const safeName = buildCvFileName({
                candidate,
                templateLabel: templateName,
                fallbackPassport: candidate.id.slice(-6),
              });

              if (isCancelledRef.current) return;
              const videoAssetPromise = includeVideo ? fetchCandidateVideoAsset(candidate) : Promise.resolve(null);
              await inlineOffscreenElementImages(element, b64Cache);
              const dataUrl = await htmlToImage.toJpeg(element, {
                quality: 0.90,
                backgroundColor: '#ffffff',
                pixelRatio: 1.0,
                fontEmbedCSS: '',
                cacheBust: false,
                imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
              });

              if (isCancelledRef.current) return;
              if (format === 'jpg') {
                zip.file(`${safeName}.jpg`, dataUrlToBlob(dataUrl), FAST_ZIP_FILE_OPTIONS);
              } else {
                const pdf = new jsPDF('p', 'mm', 'a4');
                const pdfW = pdf.internal.pageSize.getWidth();
                const props = pdf.getImageProperties(dataUrl);
                const totalH = props.height / (props.width / pdfW);
                pdf.addImage(dataUrl, 'JPEG', 0, 0, pdfW, totalH);
                if (totalH > pdf.internal.pageSize.getHeight() + 10) {
                  pdf.addPage();
                  pdf.addImage(dataUrl, 'JPEG', 0, -297, pdfW, totalH);
                }
                zip.file(`${safeName}.pdf`, pdf.output('blob'), FAST_ZIP_FILE_OPTIONS);
              }

              const videoAsset = await videoAssetPromise;
              if (includeVideo && !isCancelledRef.current && videoAsset) {
                zip.file(`${safeName}.${videoAsset.ext}`, videoAsset.blob, FAST_ZIP_FILE_OPTIONS);
              }
            } catch (err: any) {
              console.error(`Failed rendering CV for ${candidateName}:`, err);
              let friendlyMessage = 'Unable to render the candidate CV layout.';
              const errMsg = String(err.message || err);
              if (errMsg.includes('CORS') || errMsg.includes('fetch') || errMsg.includes('Failed to fetch')) {
                friendlyMessage = 'Unable to load candidate images from network due to connection security.';
              } else if (errMsg.includes('element') || errMsg.includes('not found')) {
                friendlyMessage = 'CV layout element was missing in the browser rendering container.';
              }
              failedCandidates.push({ name: candidateName, reason: friendlyMessage });
            }
          }));

          renderedCount += chunk.length;
          setDownloadTask(prev => {
            if (!prev) return null;
            return {
              ...prev,
              progress: Math.min(renderedCount, prev.total),
              status: 'processing',
              message: `Rendering CVs: ${Math.min(renderedCount, prev.total)}/${prev.total}`
            };
          });
        }

        if (failedCandidates.length > 0) {
          const names = failedCandidates.map(f => `• ${f.name}: ${f.reason}`).join('\n');
          alert(`Some CVs failed to render, but the remaining CVs were processed successfully:\n\n${names}`);
        }

        if (isCancelledRef.current) throw new Error('Cancelled');
        setRenderingCandidates([]);
        setDownloadTask(prev => prev ? { ...prev, status: 'generating_zip', message: 'Generating ZIP file...' } : null);
        const zipBlob = await zip.generateAsync(FAST_ZIP_GENERATE_OPTIONS);
        
        if (isCancelledRef.current) throw new Error('Cancelled');
        const url = window.URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${activeTemplate.name.replace(/\s+/g, '_')}_CVs_${format.toUpperCase()}.zip`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { document.body.removeChild(a); window.URL.revokeObjectURL(url); }, 2000);
        setDownloadTask(prev => prev ? { ...prev, status: 'complete', message: 'Download complete!' } : null);

        // Update cvDownloaded status on server
        await api('/api/candidates/bulk-cv-downloaded', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ candidateIds, cvDownloaded: true }),
        });
      }

      // Local state updates
      setCvs(prev => prev.map(c =>
        candidateIds.includes(c.candidateId)
          ? { ...c, candidate: { ...c.candidate, cvDownloaded: true } }
          : c
      ));
      clearCandidatesCache();
      setSelectedCVIds(new Set());
    } catch (err: any) {
      console.error(err);
      if (isCancelledRef.current || err.message === 'Cancelled') {
        setDownloadTask(prev => prev ? { ...prev, status: 'cancelled', message: 'Download cancelled.' } : null);
      } else {
        showToast(err.message || 'Failed to download CVs', 'error');
        setDownloadTask(prev => prev ? { ...prev, status: 'failed', message: err.message || 'Download failed.' } : null);
      }
    } finally {
      setIsDownloadingAll(false);
      setRenderingCandidates([]);
      timerWorker.terminate();
    }
    };

    if (typeof includeVideoOverride === 'boolean') {
      await executeBulk(includeVideoOverride);
      return;
    }

    setDownloadAllOpen(false);
    setDownloadOptionPrompt({
      format,
      count: cvsToDownload.length,
      onConfirm: (includeVideo) => { void executeBulk(includeVideo); },
    });
  };

  return (
    <>
      {/* Hidden container for optimized bulk rendering */}
      <div style={{ position: 'fixed', top: -9999, left: -9999, width: '210mm', zIndex: -1 }}>
        {renderingCandidates.map(c => {
          const correspondingCv = cvs.find(cv => cv.candidateId === c.id);
          const rawTemplateId = correspondingCv ? correspondingCv.templateId : 'alm';
          const templateId = rawTemplateId.replace('tmpl-', '').toLowerCase();
          const FolderTemplate = TEMPLATES.find(t => t.id === templateId)?.component || ALMTemplate;
          const facePhoto = bulkB64Images[c.id]?.face || getFileUrl(correspondingCv?.facePhotoUrl || c.facePhotoUrl || c.passportImageUrl);
          const fullBodyPhoto = bulkB64Images[c.id]?.body || getFileUrl(correspondingCv?.fullBodyPhotoUrl || c.fullBodyPhotoUrl || correspondingCv?.facePhotoUrl || c.facePhotoUrl || c.passportImageUrl);
          const candidateWithPassport = {
            ...c,
            passportImageUrl: bulkB64Images[c.id]?.passport || getFileUrl(c.passportImageUrl)
          };

          return (
            <div key={c.id} id={`bulk-render-${c.id}`} style={{ width: '210mm', backgroundColor: '#ffffff' }}>
              <FolderTemplate
                candidate={candidateWithPassport}
                facePhoto={facePhoto}
                fullBodyPhoto={fullBodyPhoto}
              />
            </div>
          );
        })}
      </div>
      <div className="space-y-6">
        {/* Breadcrumb + Actions Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => { setSelectedFolder(null); clearFolderFilters(true); }} className="p-2 rounded-xl hover:bg-surface border border-border transition-colors text-text-secondary hover:text-text-primary cursor-pointer">
              <ArrowLeft size={18} />
            </button>
            <div>
              <div className="flex items-center gap-1.5 text-xs text-text-tertiary mb-0.5">
                <span
                  className="hover:text-primary cursor-pointer"
                  onClick={() => {
                    setSelectedCountryId(null);
                    setSelectedFolder(null);
                    clearFolderFilters();
                  }}
                >
                  Countries
                </span>
                {templateCountryMap[activeTemplate.id.toLowerCase()] && (
                  <>
                    <ChevronRight size={12} />
                    <span
                      className="hover:text-primary cursor-pointer"
                      onClick={() => {
                        setSelectedCountryId(templateCountryMap[activeTemplate.id.toLowerCase()].countryId);
                        setSelectedFolder(null);
                        clearFolderFilters();
                      }}
                    >
                      {templateCountryMap[activeTemplate.id.toLowerCase()].countryName}
                    </span>
                  </>
                )}
                <ChevronRight size={12} />
                <span className="text-text-primary font-medium">{activeTemplate.name}</span>
              </div>
              <h1 className="text-2xl font-bold text-text-primary flex items-center gap-2">
                {activeTemplate.name}
                <span className={cn('text-sm font-semibold px-2.5 py-0.5 rounded-full', activeTemplate.bgLight, activeTemplate.textColor)}>
                  {activeCVs.length} CV{activeCVs.length !== 1 ? 's' : ''}
                </span>
              </h1>
            </div>

            {/* CV Status Filter Tabs */}
            <div className="bg-gray-100 p-1.5 rounded-2xl flex items-center gap-1 shadow-inner ml-0 sm:ml-2">
              <button
                type="button"
                onClick={() => setCvStatusFilter('cv-available')}
                className={cn(
                  "px-3.5 py-2 rounded-xl text-xs font-black transition-all uppercase tracking-wider cursor-pointer",
                  cvStatusFilter === 'cv-available'
                    ? "bg-white text-text-primary shadow-sm"
                    : "text-text-tertiary hover:bg-white/50"
                )}
              >
                CV Available
              </button>
              <button
                type="button"
                onClick={() => setCvStatusFilter('cv-downloaded')}
                className={cn(
                  "px-3.5 py-2 rounded-xl text-xs font-black transition-all uppercase tracking-wider cursor-pointer",
                  cvStatusFilter === 'cv-downloaded'
                    ? "bg-white text-text-primary shadow-sm"
                    : "text-text-tertiary hover:bg-white/50"
                )}
              >
                CV Downloaded
              </button>
            </div>

            {/* Old / New Category Toggle */}
            <div className="flex items-center gap-1 p-1 bg-surface-hover border border-border rounded-xl ml-0 sm:ml-2">
              <button
                type="button"
                onClick={() => setOfficeCategory('new')}
                className={cn(
                  'px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 cursor-pointer',
                  officeCategory === 'new'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary hover:bg-surface'
                )}
              >
                New
              </button>
              <button
                type="button"
                onClick={() => setOfficeCategory('old')}
                className={cn(
                  'px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 cursor-pointer',
                  officeCategory === 'old'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary hover:bg-surface'
                )}
              >
                Old
              </button>
            </div>
          </div>

          {/* Download & Export Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Export as Excel Button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (selectedCVIds.size > 0) {
                    setExportExcelOpen(p => !p);
                  } else {
                    openExcelExportModal(false);
                  }
                }}
                disabled={activeCVs.length === 0 || isExportingExcel}
                className={cn(
                  'flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all border shadow-sm cursor-pointer whitespace-nowrap',
                  activeCVs.length > 0
                    ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20 active:scale-98'
                    : 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                )}
                title={
                  selectedCVIds.size > 0
                    ? `Click to choose export option (${selectedCVIds.size} selected)`
                    : `Export all ${cvStatusFilter === 'cv-downloaded' ? 'CV Downloaded' : 'CV Available'} candidates to Excel`
                }
              >
                {isExportingExcel ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <FileSpreadsheet size={16} />
                )}
                {selectedCVIds.size > 0
                  ? `Export Excel (${selectedCVIds.size})`
                  : 'Export as Excel'}
                {selectedCVIds.size > 0 && (
                  <ChevronDown size={14} className={cn('transition-transform', exportExcelOpen && 'rotate-180')} />
                )}
              </button>
              {selectedCVIds.size > 0 && exportExcelOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setExportExcelOpen(false)} />
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white border border-border rounded-xl shadow-2xl overflow-hidden z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setExportExcelOpen(false);
                        openExcelExportModal(false);
                      }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-text-primary hover:bg-surface transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <FileSpreadsheet size={14} className="text-emerald-600 shrink-0" />
                      Export All in {cvStatusFilter === 'cv-downloaded' ? 'Downloaded' : 'Available'} ({activeCVs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportExcelOpen(false);
                        openExcelExportModal(true);
                      }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-text-primary hover:bg-surface transition-colors border-t border-border whitespace-nowrap cursor-pointer"
                    >
                      <Check size={14} className="text-emerald-600 shrink-0" />
                      Export Selected Only ({selectedCVIds.size})
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="relative">
              <button
                onClick={() => setDownloadAllOpen(p => !p)}
                disabled={activeCVs.length === 0 || isDownloadingAll}
                className={cn(
                  'flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all border shadow-sm cursor-pointer whitespace-nowrap',
                  activeCVs.length > 0
                    ? 'bg-primary text-white border-primary hover:bg-primary/90 shadow-primary/20'
                    : 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                )}
              >
                {isDownloadingAll ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <PackageOpen size={16} />
                )}
                {isDownloadingAll 
                  ? 'Creating ZIP...' 
                  : selectedCVIds.size > 0 
                    ? `Download Selected (${selectedCVIds.size})` 
                    : `Download All (${activeCVs.length})`
                }
                <ChevronDown size={14} className={cn('transition-transform', downloadAllOpen && 'rotate-180')} />
              </button>
              {downloadAllOpen && (
                <div className="absolute right-0 top-full mt-2 w-52 bg-white border border-border rounded-xl shadow-2xl overflow-hidden z-50">
                  <button
                    onClick={() => handleDownloadAll('pdf')}
                    className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-text-primary hover:bg-surface transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FileDown size={14} className="text-red-500 shrink-0" /> {selectedCVIds.size > 0 ? 'Selected as PDF' : 'All as PDF'}
                  </button>
                  <button
                    onClick={() => handleDownloadAll('jpg')}
                    className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-text-primary hover:bg-surface transition-colors border-t border-border whitespace-nowrap cursor-pointer"
                  >
                    <ImageIcon size={14} className="text-emerald-500 shrink-0" /> {selectedCVIds.size > 0 ? 'Selected as JPG' : 'All as JPG'}
                  </button>
                  <button
                    onClick={() => handleDownloadAll('doc')}
                    className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-text-primary hover:bg-surface transition-colors border-t border-border whitespace-nowrap cursor-pointer"
                  >
                    <FileText size={14} className="text-blue-500 shrink-0" /> {selectedCVIds.size > 0 ? 'Selected as DOCX' : 'All as DOCX'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Filter and Control Toolbar Panel */}
        <div className="bg-surface rounded-2xl border border-border/60 p-4 space-y-3 shadow-sm">
          {/* Top Row: Search & Bulk Action Bar */}
          <div className="flex flex-col sm:flex-row items-center gap-3 justify-between">
            {/* Search Input */}
            <div className="w-full sm:w-72 relative">
              <input
                type="text"
                placeholder="Search candidates..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-border bg-surface text-text-primary text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all font-medium"
              />
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" size={14} />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-tertiary hover:text-text-primary p-0.5 rounded-lg hover:bg-surface-hover transition-all cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Bulk Action Bar if items selected */}
            {someSelected && (
              <div className="flex flex-wrap items-center gap-2 bg-primary/5 border border-primary/20 rounded-xl px-3 py-1.5 w-full sm:w-auto">
                <span className="text-xs font-bold text-primary">{selectedCVIds.size} selected</span>
                <button
                  type="button"
                  onClick={() => openExcelExportModal(true)}
                  disabled={actionLoading || isExportingExcel}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
                  title="Export selected candidates to Excel"
                >
                  <FileSpreadsheet size={13} /> Export to Excel
                </button>
                <button
                  onClick={() => setBulkChangeOpen(true)}
                  disabled={actionLoading || isBackupFolder}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white rounded-lg text-xs font-bold hover:bg-primary/90 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <LayoutTemplate size={13} /> Change Template
                </button>

                <button
                  onClick={() => {
                    const selectedCvsList = cvs.filter(c => selectedCVIds.has(c.id));
                    const candIds = selectedCvsList.map(c => c.candidateId).filter(Boolean);
                    openMoveLeaderModal(
                      candIds,
                      `${candIds.length} selected candidate${candIds.length !== 1 ? 's' : ''}`
                    );
                  }}
                  disabled={actionLoading || isBackupFolder}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer text-white bg-blue-600 hover:bg-blue-700"
                  title="Move selected candidates to a chosen leader"
                >
                  <ArrowRightLeft size={13} /> Move to Leader
                </button>

                {cvStatusFilter === 'cv-downloaded' && (
                  <button
                    onClick={handleBulkMarkAsCvAvailable}
                    disabled={actionLoading || isBackupFolder}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 transition-colors disabled:opacity-50 font-semibold cursor-pointer"
                  >
                    <Check size={13} /> Mark as CV Available
                  </button>
                )}
                <button
                  onClick={() => setSelectedCVIds(new Set())}
                  className="p-1 rounded-lg text-text-tertiary hover:text-text-primary hover:bg-surface transition-colors cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>

          {/* Bottom Row: Wrapped Filter Dropdowns */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-border/40">
            {/* Religion Filter */}
            <div className="w-32 sm:w-36">
              <select
                value={religionFilter}
                onChange={e => setReligionFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-surface text-text-primary text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all cursor-pointer font-medium"
              >
                <option value="">All Religions</option>
                <option value="muslim">Muslim</option>
                <option value="non-muslim">Non-Muslim</option>
              </select>
            </div>

            {/* Experience Filter */}
            <div className="w-32 sm:w-36">
              <select
                value={experienceFilter}
                onChange={e => setExperienceFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-surface text-text-primary text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all cursor-pointer font-medium"
              >
                <option value="">All Experience</option>
                <option value="experienced">Experienced</option>
                <option value="no_experience">No Experience</option>
              </select>
            </div>

            {/* Language MultiSelect Filter */}
            <div className="w-36 sm:w-44">
              <MultiSelect
                placeholder="Languages"
                options={availableLanguages}
                value={selectedLanguages}
                onChange={setSelectedLanguages}
                searchable={true}
              />
            </div>

            {/* Flag Filter */}
            <div className="w-32 sm:w-36">
              <select
                value={flagFilter}
                onChange={e => setFlagFilter(e.target.value as any)}
                className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-surface text-text-primary text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all cursor-pointer font-medium"
              >
                <option value="all">All Status</option>
                <option value="flagged">Flagged Only</option>
                <option value="unflagged">Unflagged Only</option>
              </select>
            </div>

            {/* Age Filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-text-secondary">Age:</span>
              <div className="flex items-center gap-1 w-28 bg-surface border border-border rounded-xl px-1.5">
                <input
                  type="number"
                  placeholder="Min"
                  value={minAgeFilter}
                  onChange={e => setMinAgeFilter(e.target.value)}
                  className="w-full py-1 bg-transparent text-text-primary text-xs focus:outline-none text-center font-medium"
                />
                <span className="text-text-tertiary text-xs">-</span>
                <input
                  type="number"
                  placeholder="Max"
                  value={maxAgeFilter}
                  onChange={e => setMaxAgeFilter(e.target.value)}
                  className="w-full py-1 bg-transparent text-text-primary text-xs focus:outline-none text-center font-medium"
                />
              </div>
            </div>

            {/* Date Interval Filter */}
            <div
              className="flex items-center gap-1.5"
              title="Show CVs in this template for at least this many days (>=)"
            >
              <span className="text-xs font-semibold text-text-secondary whitespace-nowrap">
                Date Interval (Days ≥):
              </span>
              <div className="flex items-center w-24 bg-surface border border-border rounded-xl px-2">
                <input
                  type="number"
                  min={0}
                  step={1}
                  placeholder="Days"
                  aria-label="Date interval minimum days"
                  value={minIntervalDaysFilter}
                  onChange={e => setMinIntervalDaysFilter(e.target.value)}
                  className="w-full py-1 bg-transparent text-text-primary text-xs focus:outline-none text-center font-medium"
                />
              </div>
            </div>

            {/* Clear Filters Button */}
            {(religionFilter || experienceFilter || selectedLanguages.length > 0 || flagFilter !== 'all' || minAgeFilter || maxAgeFilter || minIntervalDaysFilter.trim()) && (
              <button
                onClick={() => clearFolderFilters()}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-red-500 hover:bg-red-50 transition-colors flex items-center gap-1 border border-red-200 cursor-pointer"
              >
                <X size={12} /> Clear
              </button>
            )}
          </div>
        </div>

        {activeCVs.length === 0 ? (
          <div className="bg-surface rounded-2xl border border-border p-16 flex flex-col items-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-gray-50 border border-gray-100 flex items-center justify-center mb-4">
              <FileText size={28} className="text-gray-300" />
            </div>
            <h3 className="text-base font-semibold text-text-primary mb-1">{hasActiveFolderFilters ? 'No matching candidates' : 'This folder is empty'}</h3>
            <p className="text-sm text-text-tertiary mb-6 max-w-xs">{hasActiveFolderFilters ? `No matching candidates found in ${activeTemplate.name} for the selected filters.` : isBackupFolder ? 'No locked candidates\' CVs found.' : `No CVs generated with ${activeTemplate.name} yet.`}</p>
            {hasActiveFolderFilters ? (
              <Button onClick={() => clearFolderFilters(true)}>Clear Filters</Button>
            ) : isBackupFolder ? (
              <p className="text-xs text-text-tertiary">All candidate folders are operating normally.</p>
            ) : (
              <Link href="/cv-generator"><Button>Generate a CV</Button></Link>
            )}
          </div>
        ) : (
          <>
            {/* Select All row */}
            <div className="flex items-center gap-3 pb-2">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => {
                    if (allSelected) {
                      setSelectedCVIds(prev => {
                        const next = new Set(prev);
                        activeCVs.forEach(cv => next.delete(cv.id));
                        return next;
                      });
                    } else {
                      setSelectedCVIds(prev => {
                        const next = new Set(prev);
                        activeCVs.forEach(cv => next.add(cv.id));
                        return next;
                      });
                    }
                  }}
                  className="w-4 h-4 accent-primary rounded cursor-pointer"
                />
                <span className="text-sm font-medium text-text-secondary">
                  {allSelected ? 'Deselect All' : 'Select All'}
                </span>
              </label>
              {someSelected && (
                <span className="text-xs text-primary font-semibold bg-primary/10 px-2 py-0.5 rounded-full">
                  {selectedCVIds.size} of {activeCVs.length} selected
                </span>
              )}
            </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {activeCVs.map(cv => {
              const isSelected = selectedCVIds.has(cv.id);
              const CardTemplate = TEMPLATES.find(t => t.id === cv.templateId)?.component || ALMTemplate;
              const isLocked = cv.candidate.isLocked || cv.candidate.broker?.isLocked;
              return (
              <div 
                key={cv.id} 
                className={`bg-white border-2 rounded-3xl p-5 shadow-sm hover:shadow-md transition-shadow relative flex flex-col ${
                  isSelected 
                    ? 'border-[#00A4EF] ring-2 ring-[#00A4EF]/20 bg-blue-50/5' 
                    : isLocked 
                      ? 'border-red-300 bg-red-50/5' 
                      : 'border-[#e2315a]'
                }`}
              >
                {/* Selection Checkbox */}
                <div className="absolute top-4 left-4 z-10">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => {
                      setSelectedCVIds(prev => {
                        const next = new Set(prev);
                        if (next.has(cv.id)) {
                          next.delete(cv.id);
                        } else {
                          next.add(cv.id);
                        }
                        return next;
                      });
                    }}
                    className="w-5 h-5 border-2 border-slate-350 rounded accent-[#e2315a] cursor-pointer"
                  />
                </div>

                {/* Age Badge */}
                <div className="absolute top-4 right-4 bg-white border border-[#e2315a] text-[#e2315a] text-[11px] font-black px-2.5 py-1 rounded-lg shadow-sm">
                  {getAge(cv.candidate.passportData?.dateOfBirth) ? `${getAge(cv.candidate.passportData?.dateOfBirth)} Years` : '—'}
                </div>

                {/* Avatar and Full Image Button */}
                <div className="flex items-center gap-4 mt-6">
                  <div className="w-20 h-20 rounded-full border-4 border-[#e2315a] overflow-hidden shrink-0 shadow-sm">
                    <img
                      src={getFileUrl(cv.facePhotoUrl || cv.candidate.facePhotoUrl || cv.candidate.passportImageUrl || '')}
                      alt={cv.candidate.passportData?.givenNames}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        const initial = cv.candidate?.passportData?.givenNames?.charAt(0) || '?';
                        (e.target as HTMLImageElement).src = 'https://placehold.co/150x150/f472b6/ffffff?text=' + encodeURIComponent(initial);
                      }}
                    />
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewFullImageUrl(getFileUrl(cv.fullBodyPhotoUrl || cv.candidate?.fullBodyPhotoUrl || cv.facePhotoUrl || cv.candidate?.facePhotoUrl || cv.candidate?.passportImageUrl || ''));
                      }}
                      className="flex items-center gap-1.5 bg-[#e2315a] hover:bg-[#c9244c] text-white text-[11px] font-black px-3.5 py-1.5 rounded-full transition-all active:scale-95 shadow-sm shadow-pink-200 cursor-pointer"
                    >
                      <ImageIcon size={12} className="shrink-0" />
                      Full image
                    </button>
                  </div>
                </div>

                {/* Candidate Name, Move Category Button & Action Menu */}
                <div className="flex items-start justify-between gap-2 mt-4">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-black text-[#1e293b] text-[15px] uppercase leading-snug font-sans tracking-wide truncate">
                      {cv.candidate.passportData?.givenNames} {cv.candidate.passportData?.surname}
                      {cv.candidate.isFlagged && <Flag size={14} className="text-red-500 fill-red-500 inline-block ml-1 shrink-0" />}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const fullName = `${cv.candidate.passportData?.givenNames || ''} ${cv.candidate.passportData?.surname || ''}`.trim() || 'Candidate';
                        openMoveLeaderModal(
                          [cv.candidateId],
                          fullName,
                          cv.candidate?.broker?.leaderId || cv.candidate?.broker?.leader?.id || null,
                          cv.candidate?.broker?.leader?.name || null
                        );
                      }}
                      disabled={movingCandidateIds.has(cv.candidateId) || isLocked}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200"
                      title={
                        cv.candidate?.broker?.leader?.name
                          ? `Current leader: ${cv.candidate.broker.leader.name} — Click to move to another leader`
                          : 'Move candidate to a leader'
                      }
                    >
                      {movingCandidateIds.has(cv.candidateId) ? (
                        <Loader2 size={12} className="animate-spin shrink-0" />
                      ) : (
                        <ArrowRightLeft size={12} className="shrink-0" />
                      )}
                      <span>Move</span>
                    </button>

                    {isLocked ? (
                      <div className="p-1.5 text-red-500 bg-red-50 rounded-lg shrink-0 border border-red-100" title={cv.candidate.isLocked ? "Candidate is locked. No actions allowed." : `Broker "${cv.candidate.broker?.name}" is locked. No actions allowed.`}>
                        <Lock size={14} />
                      </div>
                    ) : (
                      <ActionMenu
                        cvId={cv.id}
                        currentTemplateId={cv.templateId}
                        onDelete={() => setDeleteTarget(cv)}
                        onChangeTemplate={() => setChangeTarget(cv)}
                        isFlagged={cv.candidate.isFlagged || false}
                        onToggleFlag={() => toggleFlag(cv.id, cv.candidateId, cv.candidate.isFlagged || false)}
                        cvDownloaded={cv.candidate?.cvDownloaded}
                        onMarkAsCvAvailable={() => markAsCvAvailable(cv.candidateId)}
                        isSuperAdmin={isSuperAdmin}
                        onOpenMoveLeader={() => {
                          const fullName = `${cv.candidate.passportData?.givenNames || ''} ${cv.candidate.passportData?.surname || ''}`.trim() || 'Candidate';
                          openMoveLeaderModal(
                            [cv.candidateId],
                            fullName,
                            cv.candidate?.broker?.leaderId || cv.candidate?.broker?.leader?.id || null,
                            cv.candidate?.broker?.leader?.name || null
                          );
                        }}
                        isMovingCategory={movingCandidateIds.has(cv.candidateId)}
                      />
                    )}
                  </div>
                </div>

                {/* Details list (two columns grid) */}
                <div className="mt-4 pt-4 border-t border-dashed border-pink-100 flex flex-col gap-2.5 text-[12px] text-slate-700">
                  <div className="flex justify-between items-start gap-4">
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">Passport No : </span>
                      <span className="font-extrabold text-slate-800">{cv.candidate.passportData?.passportNumber}</span>
                    </div>
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">Job : </span>
                      <span className="font-extrabold text-slate-800">{cv.candidate.personalInfo?.job || '—'}</span>
                    </div>
                  </div>
                  <div className="flex justify-between items-start gap-4">
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">Nationality : </span>
                      <span className="font-extrabold text-slate-800">{resolveCandidateNationality(cv.candidate)}</span>
                    </div>
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">Experience : </span>
                      <span className="font-extrabold text-slate-800">
                        {getExperienceDisplay(cv.candidate.personalInfo?.workExperience)}
                      </span>
                    </div>
                  </div>
                  <div className="flex justify-between items-start gap-4">
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">Religion : </span>
                      <span className="font-extrabold text-slate-800">{cv.candidate.personalInfo?.religion || '—'}</span>
                    </div>
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">City : </span>
                      <span className="font-extrabold text-slate-800">{cv.candidate.personalInfo?.city || '—'}</span>
                    </div>
                  </div>
                  {(() => {
                    const assignedDate = getTemplateAssignedDate(cv);
                    const daysCount = getCvTemplateIntervalDays(cv);
                    return (
                      <div className="flex justify-between items-center gap-2 pt-1.5 mt-0.5 border-t border-pink-50">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Clock size={12} className="text-[#e2315a] shrink-0" />
                          <span className="text-slate-400 font-medium">Date Interval : </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[#e2315a] font-extrabold text-[11px]">
                            Day {daysCount}
                          </span>
                        </div>
                        {assignedDate && (
                          <span className="text-[11px] font-medium text-slate-400 shrink-0">
                            Since {assignedDate.toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                  {flagFilter === 'flagged' && (() => {
                    const targetDate = cv.candidate.flaggedAt ? new Date(cv.candidate.flaggedAt) : null;
                    let daysAgoText = '-';
                    if (targetDate) {
                      const now = new Date();
                      now.setHours(0, 0, 0, 0);
                      const selected = new Date(targetDate);
                      selected.setHours(0, 0, 0, 0);
                      const diffTime = now.getTime() - selected.getTime();
                      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
                      if (diffDays <= 0) daysAgoText = 'Today';
                      else if (diffDays === 1) daysAgoText = '1 day ago';
                      else daysAgoText = `${diffDays} days ago`;
                    }
                    return (
                      <div className="flex justify-between items-start gap-4">
                        <div className="flex-1 truncate">
                          <span className="text-red-400 font-medium">Flagged : </span>
                          <span className="font-extrabold text-red-600">
                            {targetDate ? `${targetDate.toLocaleDateString()} (${daysAgoText})` : '—'}
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Watch Video / Preview CV and download format picker */}
                <div className="mt-auto pt-4 border-t border-dashed border-pink-100 flex flex-col gap-3">
                  {(() => {
                    const hasVideo = !!cv.candidate.videoUrl && cv.candidate.allowVideo === true;
                    if (hasVideo) {
                      return (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setPreviewCv(cv); }}
                            className="flex-1 bg-[#00A4EF] hover:bg-[#008bcb] text-white text-[12px] font-black py-2.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Eye size={14} />
                            Preview CV
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setPlayVideoUrl(cv.candidate.videoUrl); }}
                            className="flex-1 bg-[#e2315a] hover:bg-[#c9244c] text-white text-[12px] font-black py-2.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Video size={14} />
                            Watch Video
                          </button>
                        </div>
                      );
                    } else {
                      return (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setPreviewCv(cv); }}
                            className="w-full bg-[#00A4EF] hover:bg-[#008bcb] text-white text-[12px] font-black py-2.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Eye size={14} />
                            Preview CV
                          </button>
                        </div>
                      );
                    }
                  })()}

                  {/* Format Pickers / Downloads & Date */}
                  <div className="flex items-center justify-between text-xs text-text-tertiary">
                    <span>
                      {new Date(cv.createdAt).toLocaleDateString()}
                    </span>
                    {cv.candidate?.personalInfo?.medicalStatus?.toLowerCase() === 'fit' ? (
                      <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-100 uppercase tracking-wider">
                        Medical: Fit
                      </span>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={(e) => { e.stopPropagation(); startDownload(cv, 'pdf'); }}
                          onMouseDown={(e) => e.stopPropagation()}
                          disabled={isDownloading}
                          className="text-xs font-medium text-primary flex items-center gap-1 hover:underline disabled:opacity-50 px-1.5 py-1 rounded hover:bg-primary/5 cursor-pointer"
                          title="Download as PDF"
                        >
                          <FileDown size={12} /> PDF
                        </button>
                        <span className="text-border">|</span>
                        <button
                          onClick={(e) => { e.stopPropagation(); startDownload(cv, 'jpg'); }}
                          onMouseDown={(e) => e.stopPropagation()}
                          disabled={isDownloading}
                          className="text-xs font-medium text-primary flex items-center gap-1 hover:underline disabled:opacity-50 px-1.5 py-1 rounded hover:bg-primary/5 cursor-pointer"
                          title="Download as JPG"
                        >
                          <ImageIcon size={12} /> JPG
                        </button>
                        <span className="text-border">|</span>
                        <button
                          onClick={(e) => { e.stopPropagation(); startDownload(cv, 'doc'); }}
                          onMouseDown={(e) => e.stopPropagation()}
                          disabled={isDownloading}
                          className="text-xs font-medium text-primary flex items-center gap-1 hover:underline disabled:opacity-50 px-1.5 py-1 rounded hover:bg-primary/5 cursor-pointer"
                          title="Download as DOCX"
                        >
                          <FileText size={12} /> DOCX
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
          </>
        )}

        {/* Hidden full-resolution CV render for download capture */}
        {downloadingCv && (() => {
          const DlTemplate = TEMPLATES.find(t => t.id === downloadingCv.templateId)?.component || ALMTemplate;
          const candidateWithB64Passport = {
            ...downloadingCv.candidate,
            passportImageUrl: dlPassportB64 || getFileUrl(downloadingCv.candidate.passportImageUrl)
          };
          return (
            <div style={{ position: 'fixed', top: '-9999px', left: '-9999px', width: 800, zIndex: -1 }}>
              <div ref={cvRenderRef}>
                <DlTemplate
                  candidate={candidateWithB64Passport}
                  facePhoto={dlFaceB64 || getFileUrl(downloadingCv.facePhotoUrl || downloadingCv.candidate?.facePhotoUrl || downloadingCv.candidate?.passportImageUrl)}
                  fullBodyPhoto={dlBodyB64 || getFileUrl(downloadingCv.fullBodyPhotoUrl || downloadingCv.candidate?.fullBodyPhotoUrl || downloadingCv.facePhotoUrl || downloadingCv.candidate?.facePhotoUrl || downloadingCv.candidate?.passportImageUrl)}
                />
              </div>
            </div>
          );
        })()}

        {/* Sticky Floating Delete Selected Button */}
        {someSelected && (
          <button
            onClick={handleBulkDelete}
            disabled={actionLoading || isBackupFolder}
            className="fixed bottom-8 right-8 z-50 flex items-center gap-2 px-5 py-3 bg-red-600 hover:bg-red-700 text-white rounded-full text-sm font-bold shadow-lg shadow-red-500/30 hover:scale-[1.03] active:scale-[0.97] transition-all disabled:opacity-50"
          >
            <Trash2 size={16} /> Delete Selected ({selectedCVIds.size})
          </button>
        )}
      </div>

      {/* Modals */}
      {changeTarget && (
        <ChangeTemplateModal
          cv={changeTarget}
          currentTemplateId={changeTarget.templateId}
          onChange={handleConfirmChange}
          onClose={() => !actionLoading && setChangeTarget(null)}
          isLoading={actionLoading}
        />
      )}
      {/* Bulk Change Template Modal */}
      {bulkChangeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setBulkChangeOpen(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <div>
                <h2 className="text-lg font-bold text-text-primary">Bulk Change Template</h2>
                <p className="text-sm text-text-secondary mt-0.5">Move <strong>{selectedCVIds.size} selected CV{selectedCVIds.size !== 1 ? 's' : ''}</strong> to a new template</p>
              </div>
              <button onClick={() => setBulkChangeOpen(false)} className="p-2 rounded-lg hover:bg-surface transition-colors text-text-tertiary hover:text-text-primary"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {(() => {
                  const sampleCv = activeCVs.find(c => selectedCVIds.has(c.id));
                  const sampleCountry =
                    sampleCv?.candidate?.deploymentCountry || sampleCv?.candidate?.personalInfo?.deploymentCountry || null;
                  const bulkAllowed = filterTemplatesForCountry(
                    TEMPLATES,
                    sampleCountry,
                    cvCountriesData?.countries || []
                  ).templates;
                  return bulkAllowed.filter(t => t.id !== selectedFolder).map(template => {
                  const TC = template.component;
                  return (
                    <button
                      key={template.id}
                      onClick={() => handleBulkChangeTemplate(template.id)}
                      disabled={actionLoading}
                      className="relative rounded-xl border-2 border-border overflow-hidden hover:border-primary hover:shadow-md transition-all text-left group cursor-pointer disabled:opacity-50"
                    >
                      <div className="h-36 bg-gray-100 overflow-hidden relative">
                        {sampleCv && (
                          <div className="origin-top-left scale-[0.22] w-[800px] absolute top-0 left-0 pointer-events-none">
                            <TC
                              candidate={sampleCv.candidate}
                              facePhoto={getFileUrl(sampleCv.facePhotoUrl || sampleCv.candidate.facePhotoUrl || sampleCv.candidate.passportImageUrl)}
                              fullBodyPhoto={getFileUrl(sampleCv.fullBodyPhotoUrl || sampleCv.candidate.fullBodyPhotoUrl || sampleCv.facePhotoUrl || sampleCv.candidate.facePhotoUrl || sampleCv.candidate.passportImageUrl)}
                            />
                          </div>
                        )}
                      </div>
                      <div className="px-3 py-2 flex items-center gap-2 bg-white">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${template.color}`} />
                        <span className="text-sm font-medium text-text-primary truncate">{template.name}</span>
                      </div>
                    </button>
                  );
                });
                })()}
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border bg-gray-50/50">
              <button onClick={() => setBulkChangeOpen(false)} className="px-4 py-2 rounded-lg text-sm font-medium text-text-secondary hover:bg-surface transition-colors border border-border">Cancel</button>
              <p className="text-xs text-text-tertiary">Click a template above to move all selected CVs</p>
            </div>
          </div>
        </div>
      )}
        {/* Delete Modal */}
      {deleteTarget && (
        <DeleteModal
          cv={deleteTarget === 'bulk' ? undefined : deleteTarget}
          bulkCount={deleteTarget === 'bulk' ? selectedCVIds.size : undefined}
          isLoading={actionLoading}
          onConfirm={handleConfirmDelete}
          onClose={() => setDeleteTarget(null)}
        />
      )}
      {/* Preview Modal */}
      {previewCv && (() => {
        const PrevTemplate = TEMPLATES.find(t => t.id === previewCv.templateId)?.component || ALMTemplate;
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={() => setPreviewCv(null)}>
            <div className="relative max-h-[95vh] overflow-auto bg-white rounded-xl shadow-2xl flex items-start justify-center" onClick={e => e.stopPropagation()}>
              <button onClick={() => setPreviewCv(null)} className="absolute top-4 right-4 z-10 w-10 h-10 bg-black/50 text-white rounded-full flex items-center justify-center hover:bg-black transition-colors backdrop-blur-md">
                <X size={20} />
              </button>
              <div className="w-[800px] shrink-0 bg-white shadow-xl relative">
                <PrevTemplate
                  candidate={previewCv.candidate}
                  facePhoto={getFileUrl(previewCv.facePhotoUrl || previewCv.candidate?.facePhotoUrl || previewCv.candidate?.passportImageUrl)}
                  fullBodyPhoto={getFileUrl(previewCv.fullBodyPhotoUrl || previewCv.candidate?.fullBodyPhotoUrl || previewCv.facePhotoUrl || previewCv.candidate?.facePhotoUrl || previewCv.candidate?.passportImageUrl)}
                />
              </div>
            </div>
          </div>
        );
      })()}

      {/* Move Candidates to Leader Modal */}
      {moveLeaderTarget && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => { if (!movingToLeaderId) { setMoveLeaderTarget(null); setLeaderSearchQuery(''); } }}
        >
          <div
            className="bg-white border border-border rounded-[2rem] w-full max-w-md shadow-2xl p-7 relative animate-scale-in"
            onClick={e => e.stopPropagation()}
          >
            <button
              onClick={() => { if (!movingToLeaderId) { setMoveLeaderTarget(null); setLeaderSearchQuery(''); } }}
              className="absolute right-6 top-6 text-text-tertiary hover:text-text-primary hover:bg-gray-100 p-2 rounded-xl transition-all cursor-pointer"
            >
              <X size={20} />
            </button>

            <div className="flex items-start gap-4 mb-5">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 shrink-0">
                <ArrowRightLeft size={22} />
              </div>
              <div className="pr-8">
                <h3 className="text-lg font-bold text-text-primary">Move to Leader</h3>
                <p className="text-xs text-text-secondary mt-1">
                  Click a leader below to move <span className="font-bold text-text-primary">{moveLeaderTarget.label}</span>.
                </p>
              </div>
            </div>

            <div className="mb-5">
              <LeaderPickerList
                leaders={sortedLeaders}
                searchQuery={leaderSearchQuery}
                onSearchChange={setLeaderSearchQuery}
                currentLeaderId={moveLeaderTarget.currentLeaderId}
                currentLeaderName={moveLeaderTarget.currentLeaderName}
                movingToLeaderId={movingToLeaderId}
                onSelectLeader={leader => handleMoveToLeader(moveLeaderTarget.candidateIds, leader)}
                placeholder="Search leaders..."
                maxHeightClassName="max-h-72"
              />
            </div>

            <div className="flex justify-end">
              <Button
                variant="outline"
                disabled={Boolean(movingToLeaderId)}
                onClick={() => { setMoveLeaderTarget(null); setLeaderSearchQuery(''); }}
                className="w-full h-11 rounded-xl"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {toast && <Toast msg={toast.msg} type={toast.type} />}

      {/* CV Download Progress Panel */}
      {downloadTask && (
        <div className="fixed bottom-6 right-6 z-50 w-80 bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-gray-100 p-4.5 animate-in slide-in-from-bottom-5 duration-300">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-black uppercase tracking-wider text-[#464479] flex items-center gap-1.5">
              {downloadTask.status === 'processing' || downloadTask.status === 'pending' || downloadTask.status === 'generating_zip' ? (
                <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
              ) : downloadTask.status === 'complete' ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : downloadTask.status === 'cancelled' ? (
                <X className="w-3.5 h-3.5 text-slate-505" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
              )}
              {downloadTask.type === 'bulk' ? 'Bulk Export' : 'Single Export'}
            </span>
            <button 
              onClick={() => setDownloadTask(null)}
              className="text-text-tertiary hover:text-text-primary p-1 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <X size={14} />
            </button>
          </div>

          <p className="text-xs font-semibold text-text-primary mb-2.5 leading-normal">
            {downloadTask.message}
          </p>

          {(downloadTask.status === 'processing' || downloadTask.status === 'pending' || downloadTask.status === 'generating_zip') && (
            <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden mb-4">
              <div 
                className="h-full bg-[#464479] transition-all duration-300 rounded-full" 
                style={{ width: `${downloadTask.total > 0 ? (downloadTask.progress / downloadTask.total) * 100 : 0}%` }}
              />
            </div>
          )}

          <div className="flex gap-2">
            {(downloadTask.status === 'processing' || downloadTask.status === 'pending' || downloadTask.status === 'generating_zip') ? (
              <button
                onClick={() => {
                  isCancelledRef.current = true;
                  setDownloadTask(prev => prev ? { ...prev, status: 'cancelled', message: 'Cancelling export task...' } : null);
                }}
                className="flex-1 py-2 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold rounded-xl border border-red-100 transition-colors cursor-pointer"
              >
                Cancel Download
              </button>
            ) : (
              <button
                onClick={() => {
                  if (downloadTask.type === 'bulk' && downloadTask.candidateIds) {
                    handleDownloadAll(downloadTask.format, downloadTask.includeVideo);
                  } else if (downloadTask.type === 'single' && downloadTask.singleCv) {
                    startDownload(downloadTask.singleCv, downloadTask.format, downloadTask.includeVideo);
                  }
                }}
                className="flex-1 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 text-xs font-bold rounded-xl border border-indigo-100 transition-colors cursor-pointer"
              >
                Restart Download
              </button>
            )}
          </div>
        </div>
      )}

      {/* Video Player Modal */}
      {playVideoUrl && (
        <div 
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[70] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setPlayVideoUrl(null)}
        >
          <div 
            className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col animate-scale-in"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4.5 border-b border-border bg-gray-50/50">
              <h3 className="font-extrabold text-text-primary text-sm flex items-center gap-2">
                <Video size={18} className="text-rose-600" />
                Watch Candidate Video
              </h3>
              <button 
                onClick={() => setPlayVideoUrl(null)}
                className="text-text-tertiary hover:text-text-primary p-2 rounded-lg hover:bg-gray-100 font-bold transition-all text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            
            <div className="p-6 bg-slate-900 flex items-center justify-center aspect-video relative">
              {(() => {
                const isYouTube = playVideoUrl.includes('youtube.com') || playVideoUrl.includes('youtu.be');
                if (isYouTube) {
                  return (
                    <iframe
                      src={getYouTubeEmbedUrl(playVideoUrl)}
                      className="absolute inset-0 w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  );
                } else {
                  return (
                    <video
                      src={getFileUrl(playVideoUrl)}
                      controls
                      autoPlay
                      className="max-w-full max-h-full rounded-xl"
                    />
                  );
                }
              })()}
            </div>
            
            <div className="p-4 border-t border-border bg-gray-50/50 flex justify-end">
              <button 
                onClick={() => setPlayVideoUrl(null)}
                className="px-5 py-2 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-750 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Body Image Overlay Modal */}
      {previewFullImageUrl && (
        <div 
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[70] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setPreviewFullImageUrl(null)}
        >
          <div 
            className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col animate-scale-in"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4.5 border-b border-border bg-gray-50/50">
              <h3 className="font-extrabold text-text-primary text-sm flex items-center gap-2">
                <ImageIcon size={18} className="text-[#e2315a]" />
                Candidate Full Image
              </h3>
              <button 
                onClick={() => setPreviewFullImageUrl(null)}
                className="text-text-tertiary hover:text-text-primary p-2 rounded-lg hover:bg-gray-100 font-bold transition-all text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            
            <div className="p-6 bg-slate-50 flex items-center justify-center max-h-[70vh] overflow-y-auto relative">
              <img
                src={previewFullImageUrl}
                alt="Full Candidate"
                className="max-w-full max-h-[60vh] object-contain rounded-lg shadow-sm"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = 'https://placehold.co/300x450/f472b6/ffffff?text=Full+Photo+Unavailable';
                }}
              />
            </div>
            
            <div className="p-4 border-t border-border bg-gray-50/50 flex justify-end">
              <button 
                onClick={() => setPreviewFullImageUrl(null)}
                className="px-5 py-2 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-750 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      <CvDownloadOptionModal
        prompt={downloadOptionPrompt}
        onClose={() => setDownloadOptionPrompt(null)}
      />

      {/* Export Excel Column Selector Modal */}
      {excelModalState.open && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[75] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => { if (!isExportingExcel) setExcelModalState(prev => ({ ...prev, open: false })); }}
        >
          <div
            className="bg-white border border-border rounded-[2rem] w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-scale-in"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-border bg-emerald-50/50">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-600/10 border border-emerald-600/20 flex items-center justify-center text-emerald-700 shrink-0">
                  <FileSpreadsheet size={22} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-text-primary">Export Candidates to Excel</h3>
                  <p className="text-xs text-text-secondary mt-0.5">
                    Select which columns to include for{' '}
                    <span className="font-bold text-text-primary">
                      {excelModalState.onlySelected && selectedCVIds.size > 0
                        ? `${activeCVs.filter(c => selectedCVIds.has(c.id)).length} selected candidate${activeCVs.filter(c => selectedCVIds.has(c.id)).length !== 1 ? 's' : ''}`
                        : `${activeCVs.length} candidate${activeCVs.length !== 1 ? 's' : ''}`}
                    </span>. Column widths adjust automatically.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExcelModalState(prev => ({ ...prev, open: false }))}
                disabled={isExportingExcel}
                className="p-2 rounded-xl text-text-tertiary hover:text-text-primary hover:bg-white transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Scope & Quick Selection Bar */}
            <div className="px-6 py-3.5 border-b border-border/60 bg-gray-50/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIncludeExcelRowNumber(v => !v)}
                  className={cn(
                    'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer',
                    includeExcelRowNumber
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300 shadow-xs'
                      : 'bg-white text-text-secondary border-border hover:bg-gray-50'
                  )}
                >
                  <span
                    className={cn(
                      'w-4 h-4 rounded flex items-center justify-center border transition-colors',
                      includeExcelRowNumber ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-gray-300 bg-white'
                    )}
                  >
                    {includeExcelRowNumber && <Check size={11} strokeWidth={3} />}
                  </span>
                  Row No. (NO)
                </button>

                {selectedCVIds.size > 0 && (
                  <div className="inline-flex items-center bg-white border border-border rounded-xl p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setExcelModalState(prev => ({ ...prev, onlySelected: false }))}
                      className={cn(
                        'px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer',
                        !excelModalState.onlySelected
                          ? 'bg-emerald-600 text-white'
                          : 'text-text-secondary hover:text-text-primary'
                      )}
                    >
                      All ({activeCVs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setExcelModalState(prev => ({ ...prev, onlySelected: true }))}
                      className={cn(
                        'px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer',
                        excelModalState.onlySelected
                          ? 'bg-emerald-600 text-white'
                          : 'text-text-secondary hover:text-text-primary'
                      )}
                    >
                      Selected ({selectedCVIds.size})
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExcelColumns(DEFAULT_EXCEL_COLUMN_IDS);
                    setIncludeExcelRowNumber(true);
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-bold rounded-lg bg-white border border-border text-text-secondary hover:text-emerald-700 hover:border-emerald-300 transition-colors cursor-pointer"
                >
                  Default (7)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExcelColumns(EXCEL_EXPORT_COLUMNS.map(c => c.id));
                    setIncludeExcelRowNumber(true);
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-bold rounded-lg bg-white border border-border text-text-secondary hover:text-primary hover:border-primary/40 transition-colors cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedExcelColumns([])}
                  className="px-2.5 py-1.5 text-[11px] font-bold rounded-lg bg-white border border-border text-text-secondary hover:text-red-600 hover:border-red-300 transition-colors cursor-pointer"
                >
                  Clear Fields
                </button>
              </div>
            </div>

            {/* Selectable Fields Grid */}
            <div className="p-6 overflow-y-auto flex-1 space-y-5">
              {[
                {
                  key: 'default',
                  title: 'Default Columns (Selected by Default)',
                  titleClass: 'text-emerald-700',
                  showCount: true,
                  cols: EXCEL_EXPORT_COLUMNS.filter(col => col.defaultSelected),
                },
                {
                  key: 'additional',
                  title: 'Additional Candidate Fields',
                  titleClass: 'text-text-tertiary',
                  showCount: false,
                  cols: EXCEL_EXPORT_COLUMNS.filter(col => !col.defaultSelected),
                },
              ].map((section, idx) => (
                <div key={section.key} className={idx > 0 ? 'pt-4 border-t border-border/60' : undefined}>
                  <div className="flex items-center justify-between mb-2.5">
                    <p className={cn('text-[11px] font-extrabold uppercase tracking-wider', section.titleClass)}>
                      {section.title}
                    </p>
                    {section.showCount && (
                      <span className="text-[11px] font-bold text-text-tertiary">
                        {selectedExcelColumns.length} of {EXCEL_EXPORT_COLUMNS.length} fields selected
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {section.cols.map(col => {
                      const isChecked = selectedExcelColumns.includes(col.id);
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => toggleExcelColumn(col.id)}
                          className={cn(
                            'flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer',
                            isChecked
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-900 shadow-xs'
                              : 'bg-white border-border text-text-secondary hover:border-gray-300 hover:bg-gray-50'
                          )}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{col.label}</div>
                            <div className="text-[10px] font-mono font-semibold text-text-tertiary truncate">
                              {col.header}
                            </div>
                          </div>
                          <span
                            className={cn(
                              'w-4 h-4 rounded shrink-0 flex items-center justify-center border transition-colors',
                              isChecked ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-gray-300 bg-white'
                            )}
                          >
                            {isChecked && <Check size={11} strokeWidth={3} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-border bg-gray-50/60 flex items-center justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setExcelModalState(prev => ({ ...prev, open: false }))}
                disabled={isExportingExcel}
              >
                Cancel
              </Button>
              <button
                type="button"
                onClick={() => handleExportExcel(excelModalState.onlySelected)}
                disabled={isExportingExcel || (!includeExcelRowNumber && selectedExcelColumns.length === 0)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                {isExportingExcel ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <FileSpreadsheet size={15} />
                )}
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function GeneratedCVsPage() {
  return (
    <React.Suspense fallback={
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
    }>
      <GeneratedCVsContent />
    </React.Suspense>
  );
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function Toast({ msg, type }: { msg: string; type: 'success' | 'error' }) {
  return (
    <div className="fixed bottom-6 right-6 z-[60] animate-in fade-in slide-in-from-bottom-3">
      <div className={cn(
        'flex items-center gap-3 px-5 py-3 rounded-xl shadow-2xl text-white text-sm font-medium',
        type === 'success' ? 'bg-gray-900' : 'bg-red-600'
      )}>
        {type === 'success' ? <Check size={16} /> : <AlertTriangle size={16} />}
        {msg}
      </div>
    </div>
  );
}
