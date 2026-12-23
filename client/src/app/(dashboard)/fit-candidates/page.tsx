'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  ClipboardList, Loader2, MoreVertical, CheckCircle, Trash2, Edit3, Eye, UserCheck,
  Download, ChevronDown, FileText, Image as ImageIcon, FileDown, X, AlertCircle,
  Flag, LayoutTemplate, Check, AlertTriangle, Lock
} from 'lucide-react';
import Badge from '@/components/ui/Badge';
import { api } from '@/lib/api';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import MultiSelect from '@/components/ui/MultiSelect';
import { Candidate } from '@/types';

import { useQueryClient } from '@tanstack/react-query';
import { useCandidates, clearCandidatesCache } from '@/hooks/useCandidates';
import { syncCandidatePatchAcrossCaches, useCvCountriesQuery } from '@/hooks/useQueryHooks';
import { filterTemplatesForCountry, matchesCountryFilter } from '@/lib/cvCountries';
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
import { authClient } from '@/lib/auth-client';

// Import CV templates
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

const AGENCIES = [
  { id: 'all', name: 'All' },
  { id: 'ussus', name: 'USSUS' },
  { id: 'ku2', name: 'KHUZAM' },
  { id: 'ka7', name: 'KHAAFAAT' },
  { id: 'alm', name: 'ALMERSAH' },
  { id: 'almala', name: 'ALMALA' },
  { id: 'arous', name: 'AROUS' },
  { id: 'darbasel', name: 'Darbasel' },
  { id: 'dubai-daera', name: 'Dubai Daera' },
  { id: 'kuwait-daera', name: 'Kuwait Daera' },
  { id: 'al-shablan', name: 'AL-Shablan' },
  { id: 'al-shablan-2', name: 'AL-Shablan 2' },
  { id: 'ma', name: 'MA Standard' },
  { id: 'ra', name: 'RAYAAT' },
  { id: 'rs', name: 'RS' },
  { id: 'vision', name: 'Vision Layout' },
];

export default function FitCandidatesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const isSuperAdmin = (session?.user as any)?.role === 'super_admin';
  const { candidates: allCandidates, isLoading, mutate } = useCandidates();
  const { data: cvCountriesData } = useCvCountriesQuery();
  const deploymentCountries = useMemo(() => cvCountriesData?.countries || [], [cvCountriesData]);
  const [searchQuery, setSearchQuery] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [religionFilter, setReligionFilter] = useState('');
  const [experienceFilter, setExperienceFilter] = useState('');
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [flaggedFilter, setFlaggedFilter] = useState('unflagged');
  const [agencyFilter, setAgencyFilter] = useState('all');
  const [visaFilter, setVisaFilter] = useState<'visa-selected' | 'pending'>('pending');
  const [officeCategory, setOfficeCategory] = useState<'new' | 'old'>('new');

  // Same Old/New classification logic as Generated CVs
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

  const isNewActiveCandidate = (c: Candidate): boolean => {
    return !isOldLeaderName((c as any).broker?.leader?.name);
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

    allCandidates.filter(c => c.personalInfo.medicalStatus === 'Fit').forEach(c => {
      const langs = c.personalInfo?.languages || (c as any).languages;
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
  }, [allCandidates]);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number } | null>(null);

  // Mark CV status helpers
  const markAsCvDownloaded = async (id: string) => {
    try {
      const res = await api(`/api/candidates/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cvDownloaded: true }),
      });
      if (!res.ok) throw new Error();
      mutate(prev => prev.map(c => c.id === id ? { ...c, cvDownloaded: true } : c));
    } catch (err) {
      console.error('Failed to mark CV as downloaded:', err);
    }
  };

  const markAsCvAvailable = async (id: string) => {
    try {
      const res = await api(`/api/candidates/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cvDownloaded: false }),
      });
      if (!res.ok) throw new Error();
      mutate(prev => prev ? prev.map(c => c.id === id ? { ...c, cvDownloaded: false } : c) : prev);
      showToast('Candidate marked as CV Available');
    } catch (err) {
      console.error('Failed to mark CV as available:', err);
      showToast('Failed to mark CV as available', 'error');
    }
  };

  const handleBulkMarkAsCvAvailable = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to mark ${selectedIds.length} selected candidates as CV Available?`)) return;

    setActionLoading(true);
    try {
      const res = await api('/api/candidates/bulk-cv-downloaded', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidateIds: selectedIds, cvDownloaded: false }),
      });
      if (!res.ok) throw new Error('Failed to update candidates');
      
      showToast(`${selectedIds.length} candidates marked as CV Available`);
      
      // Update local state
      mutate(prev => prev ? prev.map(c => selectedIds.includes(c.id) ? { ...c, cvDownloaded: false } : c) : prev);
      setSelectedIds([]);
    } catch (err: any) {
      console.error(err);
      showToast(err.message || 'Failed to update candidates', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Selection & Modal states
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewCv, setPreviewCv] = useState<any | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [downloadAllOpen, setDownloadAllOpen] = useState(false);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [downloadingCv, setDownloadingCv] = useState<any | null>(null);
  const [downloadFormat, setDownloadFormat] = useState<'pdf' | 'jpg' | 'doc' | null>(null);
  const [downloadIncludeVideo, setDownloadIncludeVideo] = useState<boolean>(true);
  const [downloadOptionPrompt, setDownloadOptionPrompt] = useState<CvDownloadPromptState | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const cvRenderRef = useRef<HTMLDivElement>(null);
  const [dlFaceB64, setDlFaceB64] = useState<string | null>(null);
  const [dlBodyB64, setDlBodyB64] = useState<string | null>(null);
  const [isDlPreloading, setIsDlPreloading] = useState(false);
  const [bulkB64Images, setBulkB64Images] = useState<Record<string, { face: string | null; body: string | null }>>({});
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [renderingCandidates, setRenderingCandidates] = useState<any[]>([]);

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

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  // Template Change States
  const [changeTarget, setChangeTarget] = useState<any | null>(null); // Candidate object or 'bulk'
  const [actionLoading, setActionLoading] = useState(false);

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

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (menuRef.current && menuRef.current.contains(target)) ||
        (dropdownRef.current && dropdownRef.current.contains(target))
      ) {
        return;
      }
      setOpenMenuId(null);
      setMenuCoords(null);
    };

    const handleScrollOrResize = () => {
      setOpenMenuId(null);
      setMenuCoords(null);
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, []);

  // Filter candidates list
  const fitCandidates = useMemo(() => {
    return allCandidates.filter(c => c.personalInfo.medicalStatus === 'Fit');
  }, [allCandidates]);

  const newFitCount = useMemo(
    () => fitCandidates.filter(c => isNewActiveCandidate(c)).length,
    [fitCandidates]
  );

  const oldFitCount = useMemo(
    () => fitCandidates.filter(c => !isNewActiveCandidate(c)).length,
    [fitCandidates]
  );

  // Helper to extract candidate template ID
  const getNormalizedTemplateId = (c: Candidate) => {
    const cvs = c.generatedCVs || [];
    const firstCV = cvs[0];
    if (!firstCV) return null;
    const templateId = typeof firstCV === 'string' ? firstCV : firstCV.templateId;
    return templateId ? templateId.replace('tmpl-', '').toLowerCase() : null;
  };

  const filtered = useMemo(() => {
    return fitCandidates.filter(c => {
      // 1. Search Query
      const name = `${c.passportData.givenNames} ${c.passportData.surname}`.toLowerCase();
      const passport = c.passportData.passportNumber.toLowerCase();
      const shelfId = (c.shelfId || '').toLowerCase();
      const query = searchQuery.toLowerCase();
      const matchesSearch = name.includes(query) || passport.includes(query) || shelfId.includes(query);

      // 2. Religion Filter
      let matchesReligion = true;
      if (religionFilter) {
        const rel = (c.personalInfo.religion || '').toLowerCase().trim().replace('-', ' ');
        const filterVal = religionFilter.toLowerCase().trim().replace('-', ' ');
        if (filterVal === 'muslim') {
          matchesReligion = rel === 'muslim' || rel === 'islam';
        } else if (filterVal === 'non muslim') {
          matchesReligion = rel !== 'muslim' && rel !== 'islam' && rel !== '';
        } else {
          matchesReligion = rel === filterVal;
        }
      }

      // 3. Experience Filter
      let matchesExperience = true;
      if (experienceFilter) {
        const exps = c.personalInfo?.workExperience || (c as any).workExperience;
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
        matchesExperience = experienceFilter === 'experienced' ? hasExp : !hasExp;
      }

      // 4. Multi-Select Language Filter
      let matchesLanguage = true;
      if (selectedLanguages.length > 0) {
        const raw = c.personalInfo?.languages || (c as any).languages;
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
        matchesLanguage = normSelected.some((sl) => candidateLangs.includes(sl));
      }

      // 5. Flagged Filter
      let matchesFlagged = true;
      if (flaggedFilter === 'flagged') {
        matchesFlagged = Boolean(c.isFlagged);
      } else if (flaggedFilter === 'unflagged') {
        matchesFlagged = !c.isFlagged;
      }

      // 6. Agency (template) Filter
      const matchesAgency = agencyFilter === 'all'
        ? true
        : getNormalizedTemplateId(c) === agencyFilter.toLowerCase();

      // 7. Visa Status Filter
      const matchesVisa = visaFilter === 'visa-selected'
        ? c.visaSelected === true
        : c.visaSelected !== true;

      // 8. Country Filter
      const matchesCountry = matchesCountryFilter(
        c.deploymentCountry || c.personalInfo?.deploymentCountry,
        countryFilter,
        deploymentCountries
      );

      // 9. Office Category (New / Old) Filter — matches Generated CVs logic
      const matchesCategory = officeCategory === 'new'
        ? isNewActiveCandidate(c)
        : !isNewActiveCandidate(c);

      return matchesSearch && matchesReligion && matchesExperience && matchesLanguage && matchesFlagged && matchesAgency && matchesVisa && matchesCountry && matchesCategory;
    });
  }, [fitCandidates, searchQuery, religionFilter, experienceFilter, selectedLanguages, flaggedFilter, agencyFilter, visaFilter, countryFilter, deploymentCountries, officeCategory]);

  // Reset to page 1 on filter changes
  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds([]);
  }, [searchQuery, religionFilter, experienceFilter, selectedLanguages, flaggedFilter, agencyFilter, visaFilter, countryFilter, officeCategory]);

  const deleteCandidate = async (id: string) => {
    setOpenMenuId(null);
    if (!confirm('Are you sure you want to delete this candidate?')) return;
    try {
      const res = await api(`/api/candidates/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      mutate(prev => prev.filter(c => c.id !== id));
      setSelectedIds(prev => prev.filter(v => v !== id));
      showToast('Candidate deleted successfully');
    } catch {
      showToast('Failed to delete candidate', 'error');
    }
  };

  const isCallingCandidate = (c: any) => {
    if (!c) return false;
    return c.broker?.name === 'Calling' || c.broker?.isLocked === true || c.isLocked === true || c.personalInfo?.job === 'Calling' || c.job === 'Calling';
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(filtered.filter(c => !isCallingCandidate(c)).map(c => c.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelect = (candidateOrId: any, checked: boolean) => {
    const cand = typeof candidateOrId === 'string' ? fitCandidates.find(c => c.id === candidateOrId) : candidateOrId;
    if (cand && isCallingCandidate(cand)) return;
    const id = typeof candidateOrId === 'string' ? candidateOrId : candidateOrId?.id;
    if (checked) {
      setSelectedIds(prev => [...prev, id]);
    } else {
      setSelectedIds(prev => prev.filter(v => v !== id));
    }
  };

  const toggleFlag = async (id: string, current: boolean) => {
    setOpenMenuId(null);
    try {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['candidates'] }),
        queryClient.cancelQueries({ queryKey: ['generatedCVs'] }),
        queryClient.cancelQueries({ queryKey: ['broker-candidates'] }),
      ]);
      const res = await api(`/api/candidates/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isFlagged: !current }),
      });
      if (!res.ok) throw new Error();
      await syncCandidatePatchAcrossCaches(queryClient, id, {
        isFlagged: !current,
        flaggedAt: !current ? new Date().toISOString() : null,
      });
      showToast(!current ? 'Candidate Flagged' : 'Candidate Unflagged');
    } catch {
      showToast('Failed to update flag status', 'error');
    }
  };

  const handleOpenCV = async (candidate: Candidate) => {
    setOpenMenuId(null);
    const templateId = getNormalizedTemplateId(candidate) || 'alm';

    try {
      setIsPreviewLoading(true);
      const res = await api(`/api/candidates/${candidate.id}`);
      if (!res.ok) throw new Error('Failed to fetch details');
      const fullCandidate = await res.json();

      setPreviewCv({
        id: candidate.id,
        templateId,
        facePhotoUrl: candidate.facePhotoUrl,
        fullBodyPhotoUrl: candidate.fullBodyPhotoUrl,
        candidate: fullCandidate
      });
    } catch (err) {
      console.error(err);
      showToast('Failed to load candidate CV', 'error');
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const startDownload = (cv: any, format: 'pdf' | 'jpg' | 'doc', includeVideoOverride?: boolean) => {
    if (cv?.candidate?.isLocked || cv?.candidate?.broker?.isLocked || cv?.isLocked) {
      showToast('Locked candidates cannot be downloaded', 'error');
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

    const given = cv?.candidate?.passportData?.givenNames || cv?.candidate?.givenNames || cv?.givenNames || '';
    const sur = cv?.candidate?.passportData?.surname || cv?.candidate?.surname || cv?.surname || '';
    setDownloadOptionPrompt({
      format,
      candidateName: `${given} ${sur}`.trim() || undefined,
      count: 1,
      onConfirm: execute,
    });
  };

  // Single CV template changing
  const handleConfirmChange = async (newTemplateId: string) => {
    if (!changeTarget) return;
    setActionLoading(true);
    try {
      const isBulk = changeTarget === 'bulk';
      if (isBulk) {
        let successCount = 0;
        for (const id of selectedIds) {
          const cand = fitCandidates.find(c => c.id === id);
          if (!cand) continue;
          const cv = cand.generatedCVs?.[0];
          const cvId = typeof cv === 'object' ? cv?.id : null;

          try {
            if (cvId) {
              await api(`/api/generated-cvs/${cvId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ templateId: newTemplateId }),
              });
            } else {
              await api('/api/generated-cvs', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  candidateId: cand.id,
                  templateId: newTemplateId,
                  facePhotoUrl: cand.facePhotoUrl,
                  fullBodyPhotoUrl: cand.fullBodyPhotoUrl,
                }),
              });
            }
            successCount++;
          } catch (err) {
            console.error(err);
          }
        }
        clearCandidatesCache();
        await mutate();
        showToast(`Successfully updated templates for ${successCount} candidates`);
        setSelectedIds([]);
        setChangeTarget(null);
      } else {
        const cv = changeTarget.generatedCVs?.[0];
        const cvId = typeof cv === 'object' ? cv?.id : null;

        if (cvId) {
          const res = await api(`/api/generated-cvs/${cvId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ templateId: newTemplateId }),
          });
          if (!res.ok) throw new Error();
        } else {
          const res = await api('/api/generated-cvs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              candidateId: changeTarget.id,
              templateId: newTemplateId,
              facePhotoUrl: changeTarget.facePhotoUrl,
              fullBodyPhotoUrl: changeTarget.fullBodyPhotoUrl,
            }),
          });
          if (!res.ok) throw new Error();
        }
        clearCandidatesCache();
        await mutate();
        showToast('Template updated successfully');
        setChangeTarget(null);
      }
    } catch (err) {
      console.error(err);
      showToast('Failed to update template', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Pre-load images as Base64 for the single downloading CV
  useEffect(() => {
    if (!downloadingCv) {
      setDlFaceB64(null);
      setDlBodyB64(null);
      setIsDlPreloading(false);
      return;
    }

    let active = true;
    (async () => {
      setIsDlPreloading(true);
      const faceUrl = downloadingCv.facePhotoUrl || downloadingCv.candidate?.facePhotoUrl || downloadingCv.candidate?.passportImageUrl;
      const bodyUrl = downloadingCv.fullBodyPhotoUrl || downloadingCv.candidate?.fullBodyPhotoUrl || faceUrl;

      const [face, body] = await Promise.all([
        convertImageToBase64(faceUrl),
        convertImageToBase64(bodyUrl)
      ]);

      if (active) {
        setDlFaceB64(face);
        setDlBodyB64(body);
        setIsDlPreloading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [downloadingCv]);

  // Single CV download capturing handler
  useEffect(() => {
    if (!downloadingCv || !downloadFormat || !cvRenderRef.current || isDlPreloading) return;
    const el = cvRenderRef.current;
    let cancelled = false;

    (async () => {
      setIsDownloading(true);
      try {
        const htmlToImage = await import('html-to-image');
        const tmplPart = downloadingCv.templateId ? downloadingCv.templateId.replace(/^tmpl-/i, '').toUpperCase() : '';
        const fileName = buildCvFileName({
          candidate: downloadingCv.candidate,
          templateLabel: tmplPart,
        });

        const origH = el.style.height; const origO = el.style.overflow;
        el.style.height = 'auto'; el.style.overflow = 'visible';
        const dataUrl = await htmlToImage.toJpeg(el, {
          quality: 0.95,
          backgroundColor: '#ffffff',
          pixelRatio: 1.5,
          fontEmbedCSS: '',
          imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
        });
        el.style.height = origH; el.style.overflow = origO;

        if (cancelled) return;

        if (downloadFormat === 'doc') {
          const payload = {
            candidateId: downloadingCv.candidateId || downloadingCv.id,
            templateId: `tmpl-${downloadingCv.templateId}`,
            format: 'doc',
            deadline: downloadingCv.candidate.cvDeadline || new Date().toISOString().split('T')[0],
            facePhoto: getFileUrl(downloadingCv.facePhotoUrl || downloadingCv.candidate.facePhotoUrl || downloadingCv.candidate.passportImageUrl),
            fullBodyPhoto: getFileUrl(downloadingCv.fullBodyPhotoUrl || downloadingCv.candidate.fullBodyPhotoUrl || downloadingCv.facePhotoUrl || downloadingCv.candidate.facePhotoUrl || downloadingCv.candidate.passportImageUrl)
          };

          const response = await api('/api/cv/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });

          if (!response.ok) throw new Error('Failed to generate DOCX');

          const blob = await response.blob();
          const { downloadedVideo } = await downloadCvWithVideo({
            cvBlob: blob,
            baseFileName: fileName,
            cvExtension: 'docx',
            candidate: downloadingCv.candidate,
            includeVideo: downloadIncludeVideo,
            isCancelled: () => cancelled,
          });
          showToast(downloadedVideo ? 'Editable DOCX & Video Downloaded!' : 'Editable DOCX Downloaded!');
        } else if (downloadFormat === 'jpg') {
          const { downloadedVideo } = await downloadCvWithVideo({
            cvBlob: dataUrlToBlob(dataUrl),
            baseFileName: fileName,
            cvExtension: 'jpg',
            candidate: downloadingCv.candidate,
            includeVideo: downloadIncludeVideo,
            isCancelled: () => cancelled,
          });
          showToast(downloadedVideo ? 'Downloaded as JPG + Video' : 'Downloaded as JPG');
        } else {
          const { jsPDF } = await import('jspdf');
          const pdf = new jsPDF('p', 'mm', 'a4');
          const pdfW = pdf.internal.pageSize.getWidth();
          const props = pdf.getImageProperties(dataUrl);
          const totalH = props.height / (props.width / pdfW);
          pdf.addImage(dataUrl, 'JPEG', 0, 0, pdfW, totalH);
          if (totalH > pdf.internal.pageSize.getHeight() + 10) {
            pdf.addPage(); pdf.addImage(dataUrl, 'JPEG', 0, -297, pdfW, totalH);
          }
          const { downloadedVideo } = await downloadCvWithVideo({
            cvBlob: pdf.output('blob'),
            baseFileName: fileName,
            cvExtension: 'pdf',
            candidate: downloadingCv.candidate,
            includeVideo: downloadIncludeVideo,
            isCancelled: () => cancelled,
          });
          showToast(downloadedVideo ? 'Downloaded as PDF + Video' : 'Downloaded as PDF');
        }

        const candidateId = downloadingCv.candidate?.id || downloadingCv.candidateId || downloadingCv.id;
        if (candidateId) {
          await markAsCvDownloaded(candidateId);
        }
      } catch (e) {
        if (!cancelled) showToast('Download failed', 'error');
      } finally {
        if (!cancelled) { setIsDownloading(false); setDownloadingCv(null); setDownloadFormat(null); }
      }
    })();

    return () => { cancelled = true; };
  }, [downloadingCv, downloadFormat, isDlPreloading, downloadIncludeVideo]);

  // Bulk ZIP CV download handler
  const handleBulkDownload = async (format: 'pdf' | 'jpg' | 'doc', includeVideoOverride?: boolean) => {
    if (selectedIds.length === 0) return;

    const downloadableIds = selectedIds.filter(id => {
      const c = fitCandidates.find(cand => cand.id === id);
      return c && !isCallingCandidate(c);
    });
    if (downloadableIds.length === 0) {
      showToast('Selected candidates cannot be downloaded (locked or calling candidates)', 'error');
      return;
    }

    const executeBulk = async (includeVideo: boolean) => {
    setIsDownloadingAll(true);
    setDownloadAllOpen(false);
    isCancelledRef.current = false;

    setDownloadTask({
      type: 'bulk',
      format,
      includeVideo,
      progress: 0,
      total: downloadableIds.length,
      status: 'pending',
      message: 'Initializing bulk export...',
      candidateIds: downloadableIds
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
          body: JSON.stringify({ candidateIds: downloadableIds, format, includeVideo })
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
        a.download = `Fit_Candidates_CVs_DOC.zip`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { document.body.removeChild(a); window.URL.revokeObjectURL(url); }, 2000);
        setDownloadTask(prev => prev ? { ...prev, progress: downloadableIds.length, status: 'complete', message: 'Download complete!' } : null);
      } else {
        // PDF and JPG format download via optimized client zipping
        setDownloadTask(prev => prev ? { ...prev, status: 'processing', message: 'Fetching candidate details in batch...' } : null);
        const batchRes = await api('/api/cv/candidates-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ candidateIds: downloadableIds })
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
        const failedCandidates: { name: string; reason: string }[] = [];
        let renderedCount = 0;

        let nextChunkImagesPromise: Promise<Record<string, any>> | null =
          candidatesData.length > 0
            ? preloadCandidateBatchImages(candidatesData.slice(0, CHUNK_SIZE), b64Cache)
            : null;

        for (let i = 0; i < candidatesData.length; i += CHUNK_SIZE) {
          if (isCancelledRef.current) throw new Error('Cancelled');
          const chunk = candidatesData.slice(i, i + CHUNK_SIZE);

          const preloadedForChunk = await (nextChunkImagesPromise ||
            preloadCandidateBatchImages(chunk, b64Cache));

          const nextChunk = candidatesData.slice(i + CHUNK_SIZE, i + CHUNK_SIZE * 2);
          nextChunkImagesPromise =
            nextChunk.length > 0
              ? preloadCandidateBatchImages(nextChunk, b64Cache)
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
        a.download = `Fit_Candidates_CVs_${format.toUpperCase()}.zip`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { document.body.removeChild(a); window.URL.revokeObjectURL(url); }, 2000);
        setDownloadTask(prev => prev ? { ...prev, status: 'complete', message: 'Download complete!' } : null);

        // Update cvDownloaded status on server
        await api('/api/candidates/bulk-cv-downloaded', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ candidateIds: downloadableIds, cvDownloaded: true }),
        });
      }

      // Local state updates
      mutate(prev => prev ? prev.map(c => downloadableIds.includes(c.id) ? { ...c, cvDownloaded: true } : c) : prev);
      setSelectedIds([]);
    } catch (err: any) {
      console.error(err);
      if (isCancelledRef.current || err.message === 'Cancelled') {
        setDownloadTask(prev => prev ? { ...prev, status: 'cancelled', message: 'Download cancelled.' } : null);
      } else {
        showToast(err.message || 'Failed to download CVs', 'error', true);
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
      count: downloadableIds.length,
      onConfirm: (includeVideo) => { void executeBulk(includeVideo); },
    });
  };

  // Pagination Slice
  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const paginatedCandidates = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filtered.slice(start, start + ITEMS_PER_PAGE);
  }, [filtered, currentPage]);

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      {/* Hidden container for optimized bulk rendering */}
      <div style={{ position: 'fixed', top: -9999, left: -9999, width: '210mm', zIndex: -1 }}>
        {renderingCandidates.map(c => {
          const firstCv = c.generatedCVs?.[0];
          const rawTemplateId = firstCv ? (typeof firstCv === 'string' ? firstCv : firstCv.templateId) : 'alm';
          const templateId = rawTemplateId.replace('tmpl-', '').toLowerCase();
          const FolderTemplate = TEMPLATES.find(t => t.id === templateId)?.component || ALMTemplate;

          return (
            <div key={c.id} id={`bulk-render-${c.id}`} style={{ width: '210mm', backgroundColor: '#ffffff' }}>
              <FolderTemplate
                candidate={c}
                facePhoto={bulkB64Images[c.id]?.face || getFileUrl(c.facePhotoUrl || c.passportImageUrl)}
                fullBodyPhoto={bulkB64Images[c.id]?.body || getFileUrl(c.fullBodyPhotoUrl || c.facePhotoUrl || c.passportImageUrl)}
              />
            </div>
          );
        })}
      </div>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-50"><UserCheck size={22} className="text-emerald-600" /></div>
            Fit Candidates
          </h1>
          <p className="text-text-secondary mt-1 ml-12">Candidates who are marked as Medically Fit</p>
        </div>

        {/* Counter */}
        {!isLoading && (
          <div className="flex items-center gap-2 px-4 py-2 bg-emerald-50 rounded-xl border border-emerald-100 self-start md:self-auto">
            <span className="text-2xl font-black text-emerald-600 leading-none">{filtered.length}</span>
            <div className="flex flex-col">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600/70 leading-none mb-0.5">Showing</span>
              <span className="text-xs font-semibold text-emerald-600 leading-none">Fit Candidates</span>
            </div>
            {filtered.length !== fitCandidates.length && (
              <div className="ml-3 pl-3 border-l border-emerald-200">
                <span className="text-[10px] font-bold text-emerald-600/60 uppercase tracking-wider">Total Fit</span>
                <p className="text-sm font-black text-emerald-600/80 leading-none">{fitCandidates.length}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Filters Container */}
      <div className="bg-surface rounded-[2rem] border border-border/30 shadow-[0_8px_30px_rgb(0,0,0,0.02)] p-5 space-y-4">
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="w-full md:flex-1 md:max-w-md">
            <Input placeholder="Search by name, passport, or ID..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0 w-full md:w-auto">
            {/* New / Old Office Category Toggle (matches Generated CVs) */}
            <div className="bg-gray-100 p-1.5 rounded-2xl flex items-center gap-1 shadow-inner">
              <button
                type="button"
                onClick={() => setOfficeCategory('new')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-black transition-all uppercase tracking-widest cursor-pointer flex items-center gap-1.5",
                  officeCategory === 'new'
                    ? "bg-white text-primary shadow-md"
                    : "text-text-tertiary hover:bg-white/50"
                )}
              >
                <span>New</span>
                <span className={cn(
                  "px-1.5 py-0.5 rounded-full text-[10px] font-bold",
                  officeCategory === 'new' ? "bg-primary/10 text-primary" : "bg-gray-200/80 text-text-secondary"
                )}>
                  {newFitCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setOfficeCategory('old')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-black transition-all uppercase tracking-widest cursor-pointer flex items-center gap-1.5",
                  officeCategory === 'old'
                    ? "bg-white text-text-primary shadow-md"
                    : "text-text-tertiary hover:bg-white/50"
                )}
              >
                <span>Old</span>
                <span className={cn(
                  "px-1.5 py-0.5 rounded-full text-[10px] font-bold",
                  officeCategory === 'old' ? "bg-gray-200 text-text-primary" : "bg-gray-200/80 text-text-secondary"
                )}>
                  {oldFitCount}
                </span>
              </button>
            </div>

            {/* Visa Status Filter Tabs */}
            <div className="bg-gray-100 p-1.5 rounded-2xl flex items-center gap-1 shadow-inner">
              <button
                type="button"
                onClick={() => setVisaFilter('pending')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-black transition-all uppercase tracking-widest cursor-pointer",
                  visaFilter === 'pending'
                    ? "bg-white text-text-primary shadow-md"
                    : "text-text-tertiary hover:bg-white/50"
                )}
              >
                Available
              </button>
              <button
                type="button"
                onClick={() => setVisaFilter('visa-selected')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-black transition-all uppercase tracking-widest cursor-pointer",
                  visaFilter === 'visa-selected'
                    ? "bg-white text-text-primary shadow-md"
                    : "text-text-tertiary hover:bg-white/50"
                )}
              >
                Visa Selected
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap gap-3 items-center justify-between border-t border-border pt-4">
          <div className="flex flex-wrap w-full sm:w-auto items-center gap-3">
            <div className="w-full sm:w-36">
              <Select
                placeholder="All Religion"
                value={religionFilter}
                onChange={setReligionFilter}
                options={[
                  { value: '', label: 'All Religions' },
                  { value: 'muslim', label: 'Muslim' },
                  { value: 'non-muslim', label: 'Non-Muslim' }
                ]}
              />
            </div>
            <div className="w-full sm:w-40">
              <Select
                placeholder="All Experience"
                value={experienceFilter}
                onChange={setExperienceFilter}
                options={[
                  { value: '', label: 'All Experience' },
                  { value: 'experienced', label: 'Experienced' },
                  { value: 'no_experience', label: 'No Experience' }
                ]}
              />
            </div>
            <div className="w-full sm:w-52">
              <MultiSelect
                placeholder="Select Languages"
                options={availableLanguages}
                value={selectedLanguages}
                onChange={setSelectedLanguages}
                searchable={true}
              />
            </div>
            <div className="w-full sm:w-40">
              <Select
                placeholder="All Candidates"
                value={flaggedFilter}
                onChange={setFlaggedFilter}
                options={[
                  { value: '', label: 'All Candidates' },
                  { value: 'flagged', label: 'Flagged Only' },
                  { value: 'unflagged', label: 'Unflagged Only' }
                ]}
              />
            </div>
            <div className="w-full sm:w-44">
              <Select
                placeholder="All Countries"
                value={countryFilter}
                onChange={setCountryFilter}
                options={[
                  { value: '', label: 'All Countries' },
                  ...deploymentCountries.map(c => ({ value: c.name, label: c.name }))
                ]}
              />
            </div>
          </div>

          {(searchQuery || religionFilter || countryFilter || experienceFilter || selectedLanguages.length > 0 || flaggedFilter !== 'unflagged' || agencyFilter !== 'all') && (
            <button
              onClick={() => { setSearchQuery(''); setReligionFilter(''); setCountryFilter(''); setExperienceFilter(''); setSelectedLanguages([]); setFlaggedFilter('unflagged'); setAgencyFilter('all'); }}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-[10px] font-black text-red-500 uppercase tracking-widest hover:bg-red-50 transition-colors flex items-center justify-center gap-2 border border-red-200 cursor-pointer"
            >
              <Trash2 size={12} /> Clear All Filters
            </button>
          )}
        </div>

        {/* Agency Template Filter Tabs Bar */}
        <div className="border-t border-border pt-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            <span className="text-xs font-bold text-text-tertiary uppercase tracking-wider mr-2 hidden md:inline-block">Agency CV:</span>
            {AGENCIES.map(agency => {
              const isActive = agencyFilter === agency.id;
              return (
                <button
                  key={agency.id}
                  onClick={() => setAgencyFilter(agency.id)}
                  className={cn(
                    "px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap cursor-pointer border",
                    isActive
                      ? "bg-primary text-white border-primary shadow-sm"
                      : "bg-surface text-text-secondary border-border hover:bg-gray-50/50 hover:text-text-primary"
                  )}
                >
                  {agency.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Table Card Container */}
      <div className="bg-surface rounded-[2rem] border border-border/30 shadow-[0_8px_30px_rgb(0,0,0,0.02)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/50 border-b border-border/30 text-[10px] uppercase tracking-wider font-bold text-text-tertiary/90">
                <th className="px-6 py-4 w-12 text-center">
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded border-border text-primary focus:ring-primary accent-primary cursor-pointer"
                    checked={filtered.length > 0 && filtered.every(c => selectedIds.includes(c.id))}
                    onChange={handleSelectAll}
                  />
                </th>
                <th className="px-6 py-4 font-semibold">Shelf ID</th>
                <th className="px-6 py-4 font-semibold">Candidate</th>
                <th className="px-6 py-4 font-semibold">Passport No.</th>
                <th className="px-6 py-4 font-semibold">Medical Status</th>
                <th className="px-6 py-4 font-semibold hidden xl:table-cell">Active Template</th>
                {flaggedFilter === 'flagged' && (
                  <th className="px-6 py-4 font-semibold text-center text-[#ff3333]">Date Flagged</th>
                )}
                <th className="px-6 py-4 font-semibold text-center w-24">Preview</th>
                <th className="px-6 py-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/20">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <Loader2 size={32} className="text-primary animate-spin" />
                      <p className="text-sm font-medium text-text-tertiary">Loading candidates...</p>
                    </div>
                  </td>
                </tr>
              ) : paginatedCandidates.length > 0 ? (
                paginatedCandidates.map(c => {
                  const activeTmpl = getNormalizedTemplateId(c);
                  return (
                    <tr key={c.id} className="hover:bg-gray-50/30 transition-colors">
                      <td className="px-6 py-4 text-center">
                        <input
                          type="checkbox"
                          disabled={isCallingCandidate(c)}
                          title={isCallingCandidate(c) ? "Calling candidate - cannot be downloaded" : ""}
                          className="w-4 h-4 rounded border-border text-primary focus:ring-primary accent-primary cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          checked={selectedIds.includes(c.id)}
                          onChange={(e) => handleSelect(c, e.target.checked)}
                        />
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 bg-gray-100 text-gray-700 rounded-lg text-xs font-mono font-bold inline-block border border-gray-200/60 shadow-sm">
                          {c.shelfId || 'UNASSIGNED'}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-emerald-50 flex items-center justify-center shrink-0 border border-emerald-100">
                            <span className="text-emerald-600 font-bold text-sm">
                              {c.passportData.givenNames.charAt(0)}{c.passportData.surname.charAt(0)}
                            </span>
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-text-primary text-sm">
                                {c.passportData.givenNames} {c.passportData.surname}
                              </span>
                              {c.isFlagged && (
                                <Flag size={14} className="text-red-500 fill-red-500 animate-pulse" />
                              )}
                            </div>
                            <span className="text-xs text-text-tertiary hidden sm:block">{c.personalInfo.phone || 'No Phone'}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-text-primary">
                        {c.passportData.passportNumber}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Fit
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap hidden xl:table-cell">
                        {activeTmpl ? (
                          <span className="px-2.5 py-1 text-[10px] uppercase font-bold bg-blue-50 text-blue-700 border border-blue-100 rounded-lg">
                            {activeTmpl}
                          </span>
                        ) : (
                          <span className="text-xs text-text-tertiary">No Template</span>
                        )}
                      </td>

                      {flaggedFilter === 'flagged' && (() => {
                        const targetDate = c.flaggedAt ? new Date(c.flaggedAt) : null;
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
                          <td className="px-6 py-4 whitespace-nowrap text-center text-sm font-medium">
                            {targetDate ? (
                              <div className="flex flex-col items-center gap-1">
                                <span className="text-text-secondary">{targetDate.toLocaleDateString()}</span>
                                <span className="inline-flex items-center px-2 py-0.5 bg-red-50 text-red-700 border border-red-100 rounded text-[10px] font-bold">
                                  {daysAgoText}
                                </span>
                              </div>
                            ) : (
                              <span className="text-text-tertiary">—</span>
                            )}
                          </td>
                        );
                      })()}

                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        <button
                          onClick={() => handleOpenCV(c)}
                          className="p-1.5 text-text-tertiary hover:text-primary hover:bg-gray-50 rounded-lg transition-colors border border-border/30 inline-flex items-center justify-center cursor-pointer"
                          title="Preview CV"
                        >
                          <Eye size={16} />
                        </button>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                        <div className="relative inline-block" ref={openMenuId === c.id ? menuRef : null}>
                          <button
                            onClick={(e) => {
                              const isOpen = openMenuId === c.id;
                              if (isOpen) {
                                setOpenMenuId(null);
                                setMenuCoords(null);
                              } else {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setMenuCoords({
                                  top: rect.bottom + 4,
                                  left: Math.max(16, rect.right - 208)
                                });
                                setOpenMenuId(c.id);
                              }
                            }}
                            className="text-text-tertiary hover:text-primary transition-colors p-1.5 rounded-lg hover:bg-gray-100"
                          >
                            <MoreVertical size={16} />
                          </button>
                          {openMenuId === c.id && menuCoords && typeof window !== 'undefined' && createPortal(
                            <div
                              ref={dropdownRef}
                              className="fixed w-52 bg-white border border-border rounded-xl shadow-2xl z-[9999] py-1 animate-fade-in text-left"
                              style={{
                                top: menuCoords.top,
                                left: menuCoords.left,
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isSuperAdmin && (
                                <button
                                  onClick={() => { setOpenMenuId(null); setMenuCoords(null); setChangeTarget(c); }}
                                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-gray-50 transition-colors text-left text-text-primary font-semibold cursor-pointer"
                                >
                                  <LayoutTemplate size={16} className="text-text-secondary" />
                                  <span>Change Template</span>
                                </button>
                              )}

                              <button
                                onClick={() => { setOpenMenuId(null); setMenuCoords(null); toggleFlag(c.id, c.isFlagged || false); }}
                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-gray-50 transition-colors text-left text-text-primary font-semibold cursor-pointer"
                              >
                                <Flag size={16} className={cn("text-text-secondary", c.isFlagged && "text-red-500 fill-red-500")} />
                                <span>{c.isFlagged ? 'Unflag Candidate' : 'Flag Candidate'}</span>
                              </button>

                              {c.cvDownloaded && (
                                <button
                                  onClick={() => { setOpenMenuId(null); setMenuCoords(null); markAsCvAvailable(c.id); }}
                                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-gray-50 transition-colors text-left text-emerald-600 font-semibold cursor-pointer"
                                >
                                  <CheckCircle size={16} className="text-emerald-600" />
                                  <span>Mark as CV Available</span>
                                </button>
                              )}

                              <div className="border-t border-border/60 my-1" />

                              <button
                                onClick={() => { setOpenMenuId(null); setMenuCoords(null); deleteCandidate(c.id); }}
                                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-red-50 transition-colors text-left text-red-600 font-semibold cursor-pointer"
                              >
                                <Trash2 size={16} />
                                <span>Delete</span>
                              </button>
                            </div>,
                            document.body
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-text-tertiary text-sm">
                    No fit candidates found matching the filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination component */}
      {!isLoading && totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 py-4">
          <button
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-border text-text-secondary hover:bg-primary hover:text-white hover:border-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all font-bold cursor-pointer"
          >
            ‹
          </button>

          {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => {
            if (page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1) {
              return (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`w-9 h-9 flex items-center justify-center rounded-xl text-sm font-bold transition-all border cursor-pointer ${page === currentPage
                      ? 'bg-primary text-white border-primary shadow-md'
                      : 'border-border text-text-secondary hover:bg-primary/10 hover:border-primary/30'
                    }`}
                >
                  {page}
                </button>
              );
            }
            if (page === currentPage - 2 || page === currentPage + 2) {
              return <span key={page} className="text-text-tertiary px-1 font-bold">…</span>;
            }
            return null;
          })}

          <button
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-border text-text-secondary hover:bg-primary hover:text-white hover:border-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all font-bold cursor-pointer"
          >
            ›
          </button>
        </div>
      )}

      {/* Floating Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-40 bg-surface/90 backdrop-blur-md border border-border/80 rounded-2xl shadow-2xl px-6 py-4 flex items-center gap-4 animate-in slide-in-from-bottom-6 duration-300">
          <span className="text-sm font-bold text-text-primary">
            {selectedIds.length} Selected
          </span>
          <div className="h-6 w-px bg-border" />

          {/* Change template bulk */}
          <button
            onClick={() => setChangeTarget('bulk')}
            className="px-4 py-2.5 bg-white border border-border text-text-primary hover:bg-gray-50 text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer"
          >
            <LayoutTemplate size={14} className="text-primary" />
            Change Template
          </button>



          <div className="relative">
            <button
              onClick={() => setDownloadAllOpen(prev => !prev)}
              disabled={isDownloadingAll}
              className="px-5 py-2.5 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary-dark transition-all flex items-center gap-2 shadow-md disabled:opacity-50 cursor-pointer"
            >
              {isDownloadingAll ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              Download CVs
              <ChevronDown size={12} className={`transition-transform duration-200 ${downloadAllOpen ? 'rotate-180' : ''}`} />
            </button>

            {downloadAllOpen && (
              <div className="absolute bottom-full right-0 mb-2 w-48 bg-white border border-border rounded-xl shadow-xl overflow-hidden z-50 animate-in fade-in slide-in-from-bottom-2">
                <button
                  onClick={() => handleBulkDownload('pdf')}
                  className="w-full flex items-center gap-2 px-4 py-3 text-xs text-text-primary hover:bg-surface transition-colors font-semibold cursor-pointer text-left"
                >
                  <FileDown size={14} className="text-red-500" /> As PDF
                </button>
                <button
                  onClick={() => handleBulkDownload('jpg')}
                  className="w-full flex items-center gap-2 px-4 py-3 text-xs text-text-primary hover:bg-surface transition-colors border-t border-border font-semibold cursor-pointer text-left"
                >
                  <ImageIcon size={14} className="text-emerald-500" /> As JPG
                </button>
                <button
                  onClick={() => handleBulkDownload('doc')}
                  className="w-full flex items-center gap-2 px-4 py-3 text-xs text-text-primary hover:bg-surface transition-colors border-t border-border font-semibold cursor-pointer text-left"
                >
                  <FileText size={14} className="text-blue-500" /> As DOCX
                </button>
              </div>
            )}
          </div>

          <button
            onClick={() => setSelectedIds([])}
            className="px-4 py-2.5 bg-gray-100 text-text-secondary text-xs font-bold rounded-xl hover:bg-gray-200 transition-all cursor-pointer"
          >
            Deselect
          </button>
        </div>
      )}

      {/* Hidden full-resolution CV render for download capture */}
      {downloadingCv && (() => {
        const DlTemplate = TEMPLATES.find(t => t.id === downloadingCv.templateId)?.component || ALMTemplate;
        return (
          <div style={{ position: 'fixed', top: '-9999px', left: '-9999px', width: 800, zIndex: -1 }}>
            <div ref={cvRenderRef}>
              <DlTemplate
                candidate={downloadingCv.candidate}
                facePhoto={dlFaceB64 || getFileUrl(downloadingCv.facePhotoUrl || downloadingCv.candidate.facePhotoUrl || downloadingCv.candidate.passportImageUrl)}
                fullBodyPhoto={dlBodyB64 || getFileUrl(downloadingCv.fullBodyPhotoUrl || downloadingCv.candidate.fullBodyPhotoUrl || downloadingCv.facePhotoUrl || downloadingCv.candidate.facePhotoUrl || downloadingCv.candidate.passportImageUrl)}
              />
            </div>
          </div>
        );
      })()}

      {/* Preview CV Modal */}
      {previewCv && (() => {
        const PrevTemplate = TEMPLATES.find(t => t.id === previewCv.templateId)?.component || ALMTemplate;
        return (
          <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto" onClick={() => setPreviewCv(null)}>
            <div className="relative my-8 bg-white rounded-xl shadow-2xl flex flex-col items-center max-w-full" onClick={e => e.stopPropagation()}>
              <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
                {!isCallingCandidate(previewCv.candidate) && (
                  <div className="flex items-center gap-1 bg-black/50 p-1.5 rounded-xl backdrop-blur-md">
                    <button
                      onClick={() => startDownload(previewCv, 'pdf')}
                      disabled={isDownloading}
                      className="text-xs font-semibold text-white flex items-center gap-1 hover:bg-white/20 px-2.5 py-1.5 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <FileDown size={14} className="text-red-400" /> PDF
                    </button>
                    <span className="text-white/30 font-light">|</span>
                    <button
                      onClick={() => startDownload(previewCv, 'jpg')}
                      disabled={isDownloading}
                      className="text-xs font-semibold text-white flex items-center gap-1 hover:bg-white/20 px-2.5 py-1.5 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <ImageIcon size={14} className="text-emerald-400" /> JPG
                    </button>
                    <span className="text-white/30 font-light">|</span>
                    <button
                      onClick={() => startDownload(previewCv, 'doc')}
                      disabled={isDownloading}
                      className="text-xs font-semibold text-white flex items-center gap-1 hover:bg-white/20 px-2.5 py-1.5 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <FileText size={14} className="text-blue-400" /> DOCX
                    </button>
                  </div>
                )}

                <button onClick={() => setPreviewCv(null)} className="w-10 h-10 bg-black/50 text-white rounded-full flex items-center justify-center hover:bg-black transition-colors backdrop-blur-md cursor-pointer">
                  <X size={20} />
                </button>
              </div>

              <div className="w-[800px] max-w-full shrink-0 bg-white shadow-xl relative mt-16 rounded-b-xl overflow-hidden animate-in zoom-in-95 duration-200">
                <PrevTemplate
                  candidate={previewCv.candidate}
                  facePhoto={getFileUrl(previewCv.facePhotoUrl || previewCv.candidate.facePhotoUrl || previewCv.candidate.passportImageUrl)}
                  fullBodyPhoto={getFileUrl(previewCv.fullBodyPhotoUrl || previewCv.candidate.fullBodyPhotoUrl || previewCv.facePhotoUrl || previewCv.candidate.facePhotoUrl || previewCv.candidate.passportImageUrl)}
                />
              </div>
            </div>
          </div>
        );
      })()}

      {/* Change Template Modal */}
      {changeTarget && (() => {
        const isBulk = changeTarget === 'bulk';
        const currentTmpl = isBulk ? '' : (getNormalizedTemplateId(changeTarget) || '');

        return (
          <ChangeTemplateModal
            candidate={isBulk ? { passportData: { givenNames: 'Selected', surname: 'Candidates' } } : changeTarget}
            currentTemplateId={currentTmpl}
            onChange={handleConfirmChange}
            onClose={() => setChangeTarget(null)}
            isLoading={actionLoading}
          />
        );
      })()}

      {/* Preview Loading Spinner */}
      {isPreviewLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px]">
          <div className="bg-white rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-3">
            <Loader2 size={32} className="text-primary animate-spin" />
            <p className="text-xs font-bold text-text-secondary uppercase tracking-widest">Fetching CV Details...</p>
          </div>
        </div>
      )}

      {/* Toast Alert */}
      {toast && <Toast msg={toast.msg} type={toast.type} />}

      {/* CV Download Progress Panel */}
      {downloadTask && (
        <div className="fixed bottom-6 right-6 z-[120] w-80 bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-gray-100 p-4.5 animate-in slide-in-from-bottom-5 duration-300">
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
                    handleBulkDownload(downloadTask.format, downloadTask.includeVideo);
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
      <CvDownloadOptionModal
        prompt={downloadOptionPrompt}
        onClose={() => setDownloadOptionPrompt(null)}
      />
    </div>
  );
}

// ── Change-Template Modal ─────────────────────────────────────────────────────
function ChangeTemplateModal({
  candidate,
  currentTemplateId,
  onChange,
  onClose,
  isLoading,
}: {
  candidate: any;
  currentTemplateId: string;
  onChange: (newTemplateId: string) => void;
  onClose: () => void;
  isLoading: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const { data: cvCountriesData } = useCvCountriesQuery();
  const countriesList = cvCountriesData?.countries || [];
  const candidateDeploymentCountry =
    candidate?.deploymentCountry || candidate?.personalInfo?.deploymentCountry || null;
  const { matchedCountry, templates: others } = filterTemplatesForCountry(
    TEMPLATES,
    candidateDeploymentCountry,
    countriesList
  );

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
        className="bg-white rounded-[2rem] shadow-2xl w-full max-w-4xl max-h-[85vh] overflow-hidden flex flex-col scale-in"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-border bg-gray-50">
          <div>
            <h2 className="text-lg font-bold text-text-primary">Change CV Template</h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Select a new design layout for <strong>{candidate.passportData?.givenNames} {candidate.passportData?.surname}</strong>
              {matchedCountry && (
                <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-semibold">
                  Country: {matchedCountry.name}
                </span>
              )}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-200 transition-colors text-text-tertiary hover:text-text-primary">
            <X size={20} />
          </button>
        </div>

        {/* Template Grid */}
        <div className="flex-1 overflow-y-auto p-6 bg-gray-50/30">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {others.map(template => {
              const TC = template.component;
              const isSelected = selected === template.id;
              const isCurrent = template.id === currentTemplateId;

              return (
                <button
                  key={template.id}
                  onClick={() => setSelected(template.id)}
                  disabled={isCurrent}
                  className={cn(
                    'relative rounded-2xl border-2 overflow-hidden transition-all text-left flex flex-col cursor-pointer bg-white group',
                    isCurrent && 'opacity-65 cursor-not-allowed border-gray-200 bg-gray-50',
                    isSelected
                      ? 'border-primary shadow-lg shadow-primary/10 scale-[1.02]'
                      : 'border-border/60 hover:border-primary/40'
                  )}
                >
                  <div className="h-44 bg-gray-100 overflow-hidden relative border-b border-border/40 shrink-0">
                    <div className="origin-top-left scale-[0.22] w-[800px] absolute top-0 left-0 pointer-events-none">
                      <TC
                        candidate={candidate.id ? candidate : {
                          passportData: { givenNames: 'FIRSTNAME', surname: 'LASTNAME', passportNumber: 'AB123456', nationality: 'NATIONALITY', gender: 'F', placeOfBirth: 'BIRTHPLACE', dateOfBirth: '1995-01-01', dateOfIssue: '2020-01-01', dateOfExpiry: '2030-01-01', issuingCountry: 'COUNTRY' },
                          personalInfo: { idNumber: '1234567890', job: 'HOUSEMAID', maritalStatus: 'Single', numberOfChildren: 0, religion: 'Christian', phone: '0501234567', languages: ['English', 'Somali'], workExperience: [], skills: [] }
                        }}
                        facePhoto="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
                        fullBodyPhoto="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
                      />
                    </div>
                    {isSelected && (
                      <div className="absolute top-2 right-2 w-6 h-6 bg-primary rounded-full flex items-center justify-center shadow z-10">
                        <Check size={12} className="text-white" strokeWidth={3} />
                      </div>
                    )}
                    {isCurrent && (
                      <div className="absolute inset-0 bg-white/70 flex items-center justify-center z-10">
                        <span className="bg-gray-800 text-white text-[10px] font-bold px-2 py-1 rounded-md uppercase tracking-wider">Active</span>
                      </div>
                    )}
                  </div>
                  <div className="px-3 py-2 flex items-center gap-2 mt-auto">
                    <span className={cn('w-2 h-2 rounded-full shrink-0', template.color)} />
                    <span className="text-xs font-bold text-text-primary truncate">{template.name}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border bg-gray-50">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-medium text-text-secondary hover:bg-gray-100 transition-colors border border-border">
            Cancel
          </button>
          <button
            onClick={() => selected && onChange(selected)}
            disabled={!selected || isLoading}
            className="flex items-center gap-2 px-6 py-2.5 bg-primary text-white text-sm font-bold hover:bg-primary-dark transition-colors disabled:opacity-50 rounded-xl cursor-pointer shadow-md hover:shadow-lg"
          >
            {isLoading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <LayoutTemplate size={16} />
            )}
            {isLoading ? 'Changing…' : 'Change Template'}
          </button>
        </div>
      </div>
    </div>
  );
}

// Toast Component
function Toast({ msg, type }: { msg: string; type: 'success' | 'error' }) {
  return (
    <div className="fixed bottom-6 right-6 z-[100] animate-in fade-in slide-in-from-bottom-3">
      <div className={cn(
        "flex items-center gap-3 px-5 py-3 rounded-xl shadow-2xl text-white text-sm font-medium",
        type === 'success' ? 'bg-gray-900' : 'bg-red-600'
      )}>
        {type === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
        {msg}
      </div>
    </div>
  );
}
