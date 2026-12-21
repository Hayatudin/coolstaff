'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Users, UserPlus, FileText, CheckCircle, Clock, Search, MoreVertical, Edit3, Trash2, ShieldAlert, Eye, Loader2, Link as LinkIcon, Flag, Filter, Lock, ArrowRight, Video, Copy, Plus, FileSpreadsheet, Check } from 'lucide-react';
import * as XLSX from 'xlsx';
import Badge from '@/components/ui/Badge';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import MultiSelect from '@/components/ui/MultiSelect';
import { Candidate } from '@/types';
import { cn, getFileUrl, getApiBaseUrl } from '@/lib/utils';
import { api } from '@/lib/api';
import { TableSkeleton } from '@/components/ui/TableSkeleton';
import { authClient } from '@/lib/auth-client';
import { useQueryClient } from '@tanstack/react-query';

import { useCandidates } from '@/hooks/useCandidates';
import { syncCandidatePatchAcrossCaches, useCvCountriesQuery } from '@/hooks/useQueryHooks';
import { matchesCountryFilter } from '@/lib/cvCountries';

const TEMPLATES = [
  { id: 'ussus', name: 'USSUS' },
  { id: 'al-shablan', name: 'AL-Shablan' },
  { id: 'al-shablan-2', name: 'AL-Shablan 2' },
  { id: 'alm', name: 'ALMERSAH' },
  { id: 'almala', name: 'ALMALA' },
  { id: 'arous', name: 'AROUS' },
  { id: 'darbasel', name: 'Darbasel' },
  { id: 'dubai-daera', name: 'Dubai Daera' },
  { id: 'kuwait-daera', name: 'Kuwait Daera' },
  { id: 'ka7', name: 'KAAFAAT' },
  { id: 'ku2', name: 'KHUZAM' },
  { id: 'ma', name: 'MA Standard' },
  { id: 'ra', name: 'RAYAAT' },
  { id: 'rs', name: 'RS' },
  { id: 'vision', name: 'Vision Layout' },
];

export default function CandidatesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const userRole = (session?.user as any)?.role ?? 'user';
  const isSuperAdmin = userRole === 'super_admin';
  const { candidates, isLoading, error, mutate: setCandidates } = useCandidates();
  const { data: cvCountriesData } = useCvCountriesQuery();
  const deploymentCountries = cvCountriesData?.countries || [];
  const [searchQuery, setSearchQuery] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortOrder, setSortOrder] = useState('new_to_old');
  const [customDate, setCustomDate] = useState('');
  const [jobFilter, setJobFilter] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [religionFilter, setReligionFilter] = useState('');
  const [experienceFilter, setExperienceFilter] = useState('');
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [missingFileFilter, setMissingFileFilter] = useState('');
  const [agencyFilter, setAgencyFilter] = useState('all');
  const [callingFilter, setCallingFilter] = useState(false);
  const [regTabFilter, setRegTabFilter] = useState<'all' | 'new' | 'flagged'>('all');
  const [isExporting, setIsExporting] = useState(false);

  // All candidates who are unflagged and whose visa status is not selected
  const exportableCandidates = useMemo(() => {
    return candidates.filter(
      (c) => !c.isFlagged && !c.isRequested && !c.visaSelected && c.status !== 'visa selected'
    );
  }, [candidates]);

  const handleExportExcel = () => {
    if (exportableCandidates.length === 0) {
      alert('No candidates found matching the export criteria (unflagged with no visa selected).');
      return;
    }

    try {
      setIsExporting(true);

      // Sort consistently (newest first or based on current sortOrder)
      const sorted = [...exportableCandidates].sort((a, b) => {
        const dA = new Date(a.registeredAt).getTime(), dB = new Date(b.registeredAt).getTime();
        return sortOrder === 'new_to_old' ? dB - dA : dA - dB;
      });

      const rows = sorted.map((c, index) => {
        const fullName = `${c.passportData?.givenNames || ''} ${c.passportData?.surname || ''}`.trim().toUpperCase();
        return {
          'Number': index + 1,
          'Name': fullName,
          'Passport number': c.passportData?.passportNumber || '',
        };
      });

      const ws = XLSX.utils.json_to_sheet(rows);

      // Calculate maximum length of names to ensure ample width with no truncation
      const maxNameLength = rows.reduce((max, r) => Math.max(max, (r['Name'] || '').length), 0);

      // Column widths:
      // Number (roll number): 12
      // Name: Math.max(35, maxNameLength + 6) -> increased width so it never cuts off any names
      // Passport number: 22
      ws['!cols'] = [
        { wch: 12 },
        { wch: Math.max(35, maxNameLength + 6) },
        { wch: 22 },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Candidates');

      const dateStr = new Date().toISOString().split('T')[0];
      XLSX.writeFile(wb, `candidates_unflagged_pending_visa_${dateStr}.xlsx`);
    } catch (err) {
      console.error('Export to Excel error:', err);
      alert('Failed to export to Excel. Please try again.');
    } finally {
      setIsExporting(false);
    }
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

    candidates.forEach(c => {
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
  }, [candidates]);
  const REGISTRATION_CUTOFF = useMemo(() => new Date('2026-07-09T06:40:00.000Z'), []);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number } | null>(null);
  const menuBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [viewDoc, setViewDoc] = useState<string | null>(null);
  const [visaModalId, setVisaModalId] = useState<string | null>(null);
  const [visaNumberInput, setVisaNumberInput] = useState('');
  const [cancelVisaModalId, setCancelVisaModalId] = useState<string | null>(null);
  const [cancelVisaNumberInput, setCancelVisaNumberInput] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  const [selectedCandidateForAgency, setSelectedCandidateForAgency] = useState<string | null>(null);
  const [isSettingAgency, setIsSettingAgency] = useState(false);

  const [insertLaborIdModalId, setInsertLaborIdModalId] = useState<string | null>(null);
  const [insertLaborIdInput, setInsertLaborIdInput] = useState('');
  const [isSavingLaborId, setIsSavingLaborId] = useState(false);
  const [copiedLaborId, setCopiedLaborId] = useState<string | null>(null);

  const handleSaveLaborId = async () => {
    if (!insertLaborIdModalId) return;
    setIsSavingLaborId(true);
    try {
      const res = await api(`/api/candidates/${insertLaborIdModalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          laborID: insertLaborIdInput.trim()
        }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to save Labor ID');
      }
      setCandidates((prev: any) => prev.map((c: any) => c.id === insertLaborIdModalId ? {
        ...c,
        laborID: insertLaborIdInput.trim()
      } : c));
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
      queryClient.invalidateQueries({ queryKey: ['candidate', insertLaborIdModalId] });
      setInsertLaborIdModalId(null);
      setInsertLaborIdInput('');
      // Trigger refresh
      window.dispatchEvent(new Event('app-refresh'));
    } catch (err: any) {
      alert(err.message || 'Failed to save Labor ID');
    } finally {
      setIsSavingLaborId(false);
    }
  };

  const [insertVideoModalId, setInsertVideoModalId] = useState<string | null>(null);
  const [insertVideoInput, setInsertVideoInput] = useState('');
  const [isSavingVideo, setIsSavingVideo] = useState(false);

  const handleSaveVideoPath = async () => {
    if (!insertVideoModalId) return;
    setIsSavingVideo(true);
    try {
      const res = await api(`/api/candidates/${insertVideoModalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          videoUrl: insertVideoInput.trim(),
          allowVideo: true
        }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to save video path');
      }
      setCandidates(prev => prev.map(c => c.id === insertVideoModalId ? {
        ...c,
        videoUrl: insertVideoInput.trim(),
        allowVideo: true
      } : c));
      setInsertVideoModalId(null);
      setInsertVideoInput('');
      // Trigger refresh
      window.dispatchEvent(new Event('app-refresh'));
    } catch (err: any) {
      alert(err.message || 'Failed to save video path');
    } finally {
      setIsSavingVideo(false);
    }
  };

  const handleSetAgency = async (candidateId: string, templateId: string) => {
    setIsSettingAgency(true);
    try {
      const cand = candidates.find(c => c.id === candidateId);
      const res = await fetch(`${getApiBaseUrl()}/api/generated-cvs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateId,
          templateId,
          facePhotoUrl: cand?.facePhotoUrl || null,
          fullBodyPhotoUrl: cand?.fullBodyPhotoUrl || null
        })
      });
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Failed to set agency');
      }
      
      // Optimistically update local state so the select reflects the change immediately
      setCandidates((prev: any) => prev.map((c: any) => c.id === candidateId ? { ...c, latestCVTemplate: templateId } : c));
      setSelectedCandidateForAgency(null);
      // Also trigger a background refetch
      window.dispatchEvent(new Event('app-refresh'));
    } catch (err: any) {
      alert(err.message || 'Error setting agency');
    } finally {
      setIsSettingAgency(false);
    }
  };

  // Close menu on outside click, scroll, or resize
  useEffect(() => {
    if (!openMenuId) return;
    function close(e: Event) {
      const target = e.target as HTMLElement;
      if (e.type === 'mousedown' && target.closest('[data-action-menu]')) return;
      setOpenMenuId(null);
      setMenuCoords(null);
    }
    window.addEventListener('mousedown', close, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close, true);
    return () => {
      window.removeEventListener('mousedown', close, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close, true);
    };
  }, [openMenuId]);

  // Toggle Visa Selected
  const toggleRequested = async (id: string, current: boolean, visaNum?: string) => {
    setOpenMenuId(null);
    setVisaModalId(null);
    setVisaNumberInput('');
    setCancelVisaModalId(null);
    setCancelVisaNumberInput('');

    const cand = candidates.find(c => c.id === id);
    if (!current && cand && (!cand.generatedCVs || cand.generatedCVs.length === 0) && cand.personalInfo?.job !== 'Calling') {
      alert("Generate CV first. The candidate must have a Generated CV to be marked as Visa Selected.");
      return;
    }

    try {
      const bodyPayload: any = { 
        isRequested: !current,
        visaSelected: !current,
        status: !current ? 'visa selected' : 'pending'
      };
      if (!current && visaNum) {
        bodyPayload.visaOrContractNumber = visaNum;
      } else if (current) {
        bodyPayload.visaOrContractNumber = null; // Clear if cancelled
        bodyPayload.cancelVisa = true;
      }

      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['candidates'] }),
        queryClient.cancelQueries({ queryKey: ['generatedCVs'] }),
        queryClient.cancelQueries({ queryKey: ['broker-candidates'] }),
      ]);

      const res = await api(`/api/candidates/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to update status');
      }
      const updatedCandidate = await res.json().catch(() => null);
      const nextVisaSelected = updatedCandidate?.visaSelected !== undefined ? Boolean(updatedCandidate.visaSelected) : !current;
      const nextIsRequested = updatedCandidate?.isRequested !== undefined ? Boolean(updatedCandidate.isRequested) : !current;
      const nextStatus = updatedCandidate?.status || (nextVisaSelected ? 'visa selected' : 'pending');
      const nextVisaNum =
        updatedCandidate?.visaOrContractNumber !== undefined
          ? updatedCandidate.visaOrContractNumber
          : bodyPayload.visaOrContractNumber;

      await syncCandidatePatchAcrossCaches(queryClient, id, {
        isRequested: nextIsRequested,
        visaSelected: nextVisaSelected,
        status: nextStatus,
        visaDate: updatedCandidate?.visaDate ?? (nextVisaSelected ? new Date().toISOString() : null),
        visaOrContractNumber: nextVisaNum,
      });
    } catch (err: any) { 
      console.error(err);
      alert(err.message || 'Failed to update status'); 
    }
  };

  // Update Medical Status
  const updateMedicalStatus = async (id: string, newStatus: string) => {
    try {
      const res = await api(`/api/candidates/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ medicalStatus: newStatus }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to update medical status');
      }
      setCandidates(prev => prev.map(c => c.id === id ? {
        ...c,
        personalInfo: { ...c.personalInfo, medicalStatus: newStatus as any }
      } : c));
    } catch (err: any) { 
      console.error(err);
      alert(err.message || 'Failed to update medical status'); 
    }
  };

  // Toggle Flag Status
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
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to update flag status');
      }
      await syncCandidatePatchAcrossCaches(queryClient, id, {
        isFlagged: !current,
        flaggedAt: !current ? new Date().toISOString() : null,
      });
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to update flag status');
    }
  };

  // Delete candidate
  const deleteCandidate = async (id: string) => {
    setOpenMenuId(null);
    if (!confirm('Are you sure you want to delete this candidate? This action cannot be undone.')) return;
    try {
      const res = await api(`/api/candidates/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setCandidates(prev => prev.filter(c => c.id !== id));
    } catch { alert('Failed to delete candidate'); }
  };

  const uniqueJobs = useMemo(() => {
    const jobs = new Set(candidates.map(c => c.personalInfo.job).filter(Boolean));
    return Array.from(jobs).map(j => ({ value: j as string, label: j as string }));
  }, [candidates]);

  // Filter and sort
  const filtered = useMemo(() => {
    let result = candidates.filter((c) => {
      const name = `${c.passportData.givenNames} ${c.passportData.surname}`.toLowerCase();
      const passport = c.passportData.passportNumber.toLowerCase();
      const shelfId = (c.shelfId || '').toLowerCase();
      const query = searchQuery.toLowerCase();
      const matchesSearch = name.includes(query) || passport.includes(query) || shelfId.includes(query);
      const matchesStatus = statusFilter ? c.status === statusFilter : true;
      let matchesDate = true;
      if (customDate) matchesDate = c.registeredAt.split('T')[0] === customDate;

      const matchesJob = jobFilter ? c.personalInfo.job === jobFilter : true;
      const matchesGender = genderFilter ? c.passportData.gender?.toLowerCase() === genderFilter.toLowerCase() : true;
      let matchesReligion = true;
      if (religionFilter) {
        const rel = (c.personalInfo.religion || '').toLowerCase().trim().replace('-', ' ').replace('_', ' ');
        const filterVal = religionFilter.toLowerCase().trim().replace('-', ' ').replace('_', ' ');
        const isMuslim = rel.includes('islam') || rel.includes('muslim');
        if (filterVal === 'muslim') {
          matchesReligion = isMuslim;
        } else if (filterVal === 'non muslim') {
          matchesReligion = !isMuslim;
        } else {
          matchesReligion = rel === filterVal;
        }
      }
      const matchesAgency = agencyFilter === 'all' ? true : (c.agency?.toLowerCase() === agencyFilter.toLowerCase());
      const matchesCalling = callingFilter ? c.broker?.name === 'Calling' : true;
      const matchesCountry = matchesCountryFilter(
        c.deploymentCountry || c.personalInfo?.deploymentCountry,
        countryFilter,
        deploymentCountries
      );
      const matchesRegistrationTab = true;

      let matchesMissingFile = true;
      if (missingFileFilter === 'COC') matchesMissingFile = !c.cocDocumentUrl;
      else if (missingFileFilter === 'Medical') matchesMissingFile = !c.medicalDocumentUrl;
      else if (missingFileFilter === 'Passport') matchesMissingFile = !c.passportImageUrl;
      else if (missingFileFilter === 'FacePhoto') matchesMissingFile = !c.facePhotoUrl;
      else if (missingFileFilter === 'FullBody') matchesMissingFile = !c.fullBodyPhotoUrl;

      // Experience Filter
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

      // Multi-Select Language Filter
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

      return matchesSearch && matchesStatus && matchesDate && matchesJob && matchesGender && matchesReligion && matchesMissingFile && matchesAgency && matchesCalling && matchesCountry && matchesRegistrationTab && matchesExperience && matchesLanguage;
    });
    result.sort((a, b) => {
      const dA = new Date(a.registeredAt).getTime(), dB = new Date(b.registeredAt).getTime();
      return sortOrder === 'new_to_old' ? dB - dA : dA - dB;
    });
    return result;
  }, [candidates, searchQuery, statusFilter, sortOrder, customDate, jobFilter, genderFilter, religionFilter, missingFileFilter, agencyFilter, callingFilter, countryFilter, deploymentCountries, regTabFilter, REGISTRATION_CUTOFF, experienceFilter, selectedLanguages]);

  // Reset to page 1 whenever filters change
  React.useEffect(() => { setCurrentPage(1); }, [searchQuery, statusFilter, sortOrder, customDate, jobFilter, genderFilter, religionFilter, missingFileFilter, agencyFilter, callingFilter, countryFilter, regTabFilter, experienceFilter, selectedLanguages]);

  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const paginatedCandidates = filtered.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-50"><Users size={22} className="text-primary" /></div>
            Candidates Directory
          </h1>
          <p className="text-text-secondary mt-1 ml-12">Manage and track all registered candidates</p>
        </div>
        
        {/* Actions & Dynamic Counter */}
        {!isLoading && !error && (
          <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
            {/* Export to Excel Button */}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExporting || exportableCandidates.length === 0}
              className="flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold px-4 py-2.5 rounded-xl shadow-md shadow-emerald-600/20 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer text-xs"
              title="Download all candidates who are unflagged and whose visa status is not selected"
            >
              {isExporting ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />}
              <span>Export to Excel</span>
              <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 text-[10px] font-black rounded-full bg-white/20 text-white">
                {exportableCandidates.length}
              </span>
            </button>

            <div className="flex items-center gap-2 px-4 py-2 bg-primary/5 rounded-xl border border-primary/10">
              <span className="text-2xl font-black text-primary leading-none">{filtered.length}</span>
              <div className="flex flex-col">
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary/60 leading-none mb-0.5">Showing</span>
                <span className="text-xs font-semibold text-primary leading-none">Candidates</span>
              </div>
              {filtered.length !== candidates.length && (
                <div className="ml-3 pl-3 border-l border-primary/20">
                  <span className="text-[10px] font-bold text-primary/60 uppercase tracking-wider">Total</span>
                  <p className="text-sm font-black text-primary/80 leading-none">{candidates.length}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>


      {/* Agency & Calling filter capsules */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'all', label: 'All Agencies', color: 'border-gray-200 text-gray-700 hover:bg-gray-50', activeColor: 'bg-gray-900 border-gray-900 text-white' },
            { key: 'daera', label: 'Daera', color: 'border-blue-200 text-blue-700 hover:bg-blue-50/55', activeColor: 'bg-blue-600 border-blue-600 text-white' },
            { key: 'coolstaff', label: 'Coolstaff', color: 'border-teal-200 text-teal-700 hover:bg-teal-50/55', activeColor: 'bg-teal-600 border-teal-600 text-white' },
            { key: 'boss', label: 'Boss', color: 'border-purple-200 text-purple-700 hover:bg-purple-50/55', activeColor: 'bg-purple-600 border-purple-600 text-white' },
          ].map((btn) => {
            const isActive = agencyFilter === btn.key;
            const count = candidates.filter(c => btn.key === 'all' ? true : c.agency?.toLowerCase() === btn.key).length;
            return (
              <button
                key={btn.key}
                onClick={() => setAgencyFilter(btn.key)}
                className={`flex items-center gap-2 px-4 py-1.5 rounded-full border text-xs font-bold transition-all duration-200 cursor-pointer active:scale-95 ${
                  isActive ? btn.activeColor : btn.color
                }`}
              >
                <span>{btn.label}</span>
                <span className={`inline-flex items-center justify-center min-w-5 h-5 px-1 text-[10px] font-black rounded-full ${
                  isActive ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Separator */}
        <div className="hidden sm:block w-px h-6 bg-border" />

        {/* Calling Filter Capsule */}
        <button
          onClick={() => setCallingFilter(!callingFilter)}
          className={cn(
            "flex items-center gap-2 px-4 py-1.5 rounded-full border text-xs font-bold transition-all duration-200 cursor-pointer active:scale-95",
            callingFilter
              ? "bg-teal-600 border-teal-600 text-white"
              : "border-teal-200 text-teal-700 hover:bg-teal-50/55"
          )}
        >
          <span>Calling Candidates</span>
          <span className={cn(
            "inline-flex items-center justify-center min-w-5 h-5 px-1 text-[10px] font-black rounded-full",
            callingFilter ? "bg-white/20 text-white" : "bg-teal-55 text-teal-700 border border-teal-200"
          )}>
            {candidates.filter(c => c.broker?.name === 'Calling').length}
          </span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-surface rounded-[1.5rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-5 space-y-4">
        {/* Top Row: Search and Basic Filters */}
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="w-full md:w-96">
            <Input placeholder="Search by Name, Passport, or ID..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
          </div>
          <div className="flex w-full md:w-auto items-center gap-3">
            <div className="w-full md:w-40"><Input type="date" value={customDate} onChange={(e) => setCustomDate(e.target.value)} /></div>
            <div className="w-full md:w-40">
              <Select value={statusFilter} onChange={(v) => setStatusFilter(v)} options={[
                { value: '', label: 'All Statuses' }, 
                { value: 'approved', label: 'Approved' }, 
                { value: 'pending', label: 'Pending' }, 
                { value: 'rejected', label: 'Rejected' },
                { value: 'visa selected', label: 'Visa Selected' }
              ]} />
            </div>
            <div className="w-full md:w-40">
              <Select value={sortOrder} onChange={(v) => setSortOrder(v)} options={[{ value: 'new_to_old', label: 'Newest First' }, { value: 'old_to_new', label: 'Oldest First' }]} />
            </div>
          </div>
        </div>

        {/* Bottom Row: Advanced Filters */}
        <div className="flex flex-col md:flex-row flex-wrap gap-4 items-center justify-start border-t border-border pt-4">
          <div className="w-full md:w-44">
            <Select placeholder="All Jobs" value={jobFilter} onChange={setJobFilter} options={[{ value: '', label: 'All Jobs' }, ...uniqueJobs]} searchable={true} />
          </div>
          <div className="w-full md:w-36">
            <Select placeholder="All Genders" value={genderFilter} onChange={setGenderFilter} options={[{ value: '', label: 'All Genders' }, { value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }]} />
          </div>
          <div className="w-full md:w-36">
            <Select placeholder="All Religions" value={religionFilter} onChange={setReligionFilter} options={[{ value: '', label: 'All Religions' }, { value: 'muslim', label: 'Muslim' }, { value: 'non_muslim', label: 'Non-Muslim' }]} />
          </div>
          <div className="w-full md:w-44">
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
          <div className="w-full md:w-40">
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
          <div className="w-full md:w-52">
            <MultiSelect
              placeholder="Select Languages"
              options={availableLanguages}
              value={selectedLanguages}
              onChange={setSelectedLanguages}
              searchable={true}
            />
          </div>
          <div className="w-full md:w-44">
            <Select 
              placeholder="Missing Documents" 
              value={missingFileFilter} 
              onChange={setMissingFileFilter} 
              options={[
                { value: '', label: 'All Documents' },
                { value: 'COC', label: 'Missing COC' },
                { value: 'Medical', label: 'Missing Medical' },
                { value: 'Passport', label: 'Missing Passport' },
                { value: 'FacePhoto', label: 'Missing Face Photo' },
                { value: 'FullBody', label: 'Missing Full Body' }
              ]} 
            />
          </div>
          {(jobFilter || genderFilter || religionFilter || countryFilter || experienceFilter || selectedLanguages.length > 0 || statusFilter || customDate || searchQuery || missingFileFilter || agencyFilter !== 'all' || callingFilter) && (
            <button onClick={() => { setJobFilter(''); setGenderFilter(''); setReligionFilter(''); setCountryFilter(''); setExperienceFilter(''); setSelectedLanguages([]); setStatusFilter(''); setCustomDate(''); setSearchQuery(''); setMissingFileFilter(''); setAgencyFilter('all'); setCallingFilter(false); }} className="text-sm text-text-tertiary hover:text-danger font-medium px-3 transition-colors">
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-surface rounded-[2rem] border border-border/30 shadow-[0_8px_30px_rgb(0,0,0,0.02)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/50 border-b border-border/30 text-[10px] uppercase tracking-wider font-bold text-text-tertiary/90">
                <th className="px-6 py-4 font-semibold">Shelf ID</th>
                <th className="px-6 py-4 font-semibold">Candidate</th>
                <th className="px-6 py-4 font-semibold">Passport No.</th>
                <th className="px-6 py-4 font-semibold">Labor ID</th>
                <th className="px-6 py-4 font-semibold">CV Agency</th>
                <th className="px-6 py-4 font-semibold">Broker</th>
                <th className="px-6 py-4 font-semibold">Visa Status</th>
                {isSuperAdmin && <th className="px-6 py-4 font-semibold whitespace-nowrap">Registrar</th>}
                <th className="px-6 py-4 font-semibold whitespace-nowrap">COC</th>
                <th className="px-6 py-4 font-semibold">Medical</th>
                <th className="px-6 py-4 font-semibold">Open</th>
                <th className="px-6 py-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/20">
              {isLoading ? (
                <TableSkeleton rows={8} cols={11} />
              ) : error ? (
                <tr><td colSpan={11} className="px-3 xl:px-6 py-10 text-center text-danger">Error: {error}</td></tr>
              ) : filtered.length > 0 ? (
                paginatedCandidates.map((candidate) => (
                  <tr key={candidate.id} className="hover:bg-gray-50/30 transition-colors">
                    {/* Shelf ID */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="px-2.5 py-1 bg-gray-100 text-gray-700 rounded-lg text-xs font-mono font-bold inline-block border border-gray-200 shadow-sm">
                        {candidate.shelfId || 'UNASSIGNED'}
                      </div>
                    </td>

                    {/* Candidate */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary-50 flex items-center justify-center shrink-0 border border-primary-100">
                          <span className="text-primary font-bold text-sm">{candidate.passportData.givenNames.charAt(0)}{candidate.passportData.surname.charAt(0)}</span>
                        </div>
                        <div>
                          <p className="font-semibold text-text-primary text-sm flex items-center gap-1.5">
                            {candidate.passportData.givenNames} {candidate.passportData.surname}
                            {candidate.isFlagged && <Flag size={13} className="text-red-500 fill-red-500" />}
                            {candidate.broker?.isLocked && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-red-50 border border-red-200 rounded-md text-red-500" title={`Broker "${candidate.broker.name}" is locked`}>
                                <Lock size={11} />
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-text-tertiary">{candidate.personalInfo.email}</p>
                        </div>
                      </div>
                    </td>

                    {/* Passport */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <p className="text-sm font-medium text-text-primary">{candidate.passportData.passportNumber}</p>
                      <p className="text-xs text-text-tertiary">Exp: {new Date(candidate.passportData.dateOfExpiry).toLocaleDateString()}</p>
                    </td>

                    {/* Labor ID */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      {(() => {
                        const displayLaborId = candidate.laborID || (candidate.personalInfo as any)?.laborID || null;
                        const isCopied = copiedLaborId === candidate.id;
                        const laborDocUrl = candidate.labourIdUrl || (candidate.personalInfo as any)?.labourIdUrl;

                        if (displayLaborId) {
                          return (
                            <div className="flex items-center gap-1.5 group/copy">
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigator.clipboard.writeText(displayLaborId);
                                  setCopiedLaborId(candidate.id);
                                  setTimeout(() => setCopiedLaborId(prev => prev === candidate.id ? null : prev), 2000);
                                }}
                                className="text-sm font-semibold text-text-primary font-mono select-all cursor-pointer hover:text-primary transition-colors py-0.5 px-1.5 rounded hover:bg-primary/5"
                                title="Click to copy Labor ID"
                              >
                                {displayLaborId}
                              </span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigator.clipboard.writeText(displayLaborId);
                                  setCopiedLaborId(candidate.id);
                                  setTimeout(() => setCopiedLaborId(prev => prev === candidate.id ? null : prev), 2000);
                                }}
                                className={cn(
                                  "p-1 rounded transition-all cursor-pointer",
                                  isCopied ? "text-emerald-600 bg-emerald-50" : "text-text-tertiary hover:bg-gray-100 hover:text-primary"
                                )}
                                title={isCopied ? "Copied!" : "Copy Labor ID"}
                              >
                                {isCopied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                              </button>
                              {laborDocUrl && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setViewDoc(laborDocUrl);
                                  }}
                                  className="p-1 rounded text-primary hover:bg-primary/10 transition-all cursor-pointer"
                                  title="View Labor ID Image"
                                >
                                  <Eye size={14} />
                                </button>
                              )}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setInsertLaborIdModalId(candidate.id);
                                  setInsertLaborIdInput(displayLaborId);
                                }}
                                className="p-1 rounded text-text-tertiary hover:bg-gray-100 hover:text-primary transition-all cursor-pointer opacity-0 group-hover/copy:opacity-100 focus:opacity-100"
                                title="Edit Labor ID"
                              >
                                <Edit3 size={12} />
                              </button>
                            </div>
                          );
                        }

                        if (laborDocUrl) {
                          return (
                            <div className="flex items-center gap-2 group/labor">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewDoc(laborDocUrl);
                                }}
                                className="p-1.5 rounded-lg border shadow-sm inline-flex items-center transition-all text-primary bg-primary/10 hover:bg-primary hover:text-white border-primary/20 cursor-pointer"
                                title="View Labor ID Image"
                              >
                                <Eye size={16} />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setInsertLaborIdModalId(candidate.id);
                                  setInsertLaborIdInput('');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-text-secondary hover:text-primary hover:bg-primary/5 border border-dashed border-border hover:border-primary/30 transition-all cursor-pointer"
                                title="Add Text Labor ID"
                              >
                                <Plus size={12} />
                                <span className="text-[11px]">Add Text</span>
                              </button>
                            </div>
                          );
                        }

                        return (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setInsertLaborIdModalId(candidate.id);
                              setInsertLaborIdInput('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-primary bg-primary/10 hover:bg-primary hover:text-white border border-primary/20 transition-all shadow-sm hover:shadow cursor-pointer"
                            title="Add Labor ID"
                          >
                            <Plus size={13} />
                            <span>Add Labor ID</span>
                          </button>
                        );
                      })()}
                    </td>

                    {/* CV Agency */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      {candidate.latestCVTemplate ? (
                        <span className="inline-flex items-center px-2.5 py-1 text-[10px] font-black uppercase rounded-lg bg-gray-50 text-text-primary border border-border shadow-sm">
                          {TEMPLATES.find(t => t.id === candidate.latestCVTemplate?.replace('tmpl-', '').toLowerCase())?.name || candidate.latestCVTemplate.replace('tmpl-', '').toUpperCase()}
                        </span>
                      ) : (
                        <span className="text-text-tertiary font-medium text-xs">—</span>
                      )}
                    </td>

                    {/* Broker */}
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-text-secondary">
                      {candidate.broker?.name || '—'}
                    </td>

                    {/* Visa Selected */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      {(candidate.visaSelected || candidate.isRequested) ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Visa Selected
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-slate-50 text-slate-700 border border-slate-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                          Pending Visa
                        </span>
                      )}
                      {(candidate.visaSelected || candidate.isRequested) && candidate.visaOrContractNumber && (
                        <p className="text-[10px] text-text-tertiary mt-1 max-w-[100px] truncate" title={candidate.visaOrContractNumber}>No: {candidate.visaOrContractNumber}</p>
                      )}
                    </td>

                    {/* Registrar (Super Admin only) */}
                    {isSuperAdmin && (
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-bold">
                            {candidate.registeredBy ? candidate.registeredBy.charAt(0).toUpperCase() : 'A'}
                          </div>
                          <span className="text-sm font-medium text-text-primary">{candidate.registeredBy || 'Admin'}</span>
                        </div>
                      </td>
                    )}

                    {/* COC */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      {candidate.cocDocumentUrl ? (
                        <button onClick={() => setViewDoc(candidate.cocDocumentUrl!)} className="text-sm text-primary hover:underline font-medium flex items-center gap-1"><Eye size={13} /> View</button>
                      ) : (
                        <span className="text-xs text-text-tertiary">—</span>
                      )}
                    </td>

                    {/* Medical */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <select
                          value={candidate.personalInfo.medicalStatus || 'Pending'}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => updateMedicalStatus(candidate.id, e.target.value)}
                          className={cn(
                            "text-xs font-semibold px-3 py-1.5 rounded-full border appearance-none outline-none cursor-pointer shadow-sm transition-all text-center min-w-[80px]",
                            "bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20width%3D%2210%22%20height%3D%2210%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23999%22%20stroke-width%3D%223%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpolyline%20points%3D%226%209%2012%2015%2018%209%22%3E%3C%2Fpolyline%3E%3C%2Fsvg%3E')] bg-[length:10px] bg-[right_8px_center] bg-no-repeat pr-7 bg-white",
                            candidate.personalInfo.medicalStatus === 'Fit' ? "text-[#34C759] border-[#34C759]/30 bg-emerald-50/30" :
                            candidate.personalInfo.medicalStatus === 'Unfit' ? "text-[#FF3B30] border-[#FF3B30]/30 bg-red-50/30" :
                            candidate.personalInfo.medicalStatus === 'New' ? "text-blue-600 border-blue-200 bg-blue-50/30" :
                            "text-[#8E8E93] border-gray-200"
                          )}
                        >
                          <option value="Pending">Pending</option>
                          <option value="Fit">Fit</option>
                          <option value="Unfit">Unfit</option>
                          <option value="New">New</option>
                        </select>
                        {candidate.medicalDocumentUrl && (
                          <button onClick={(e) => { e.stopPropagation(); setViewDoc(candidate.medicalDocumentUrl!); }} className="text-primary hover:bg-primary-50 p-1.5 rounded-lg transition-colors" title="View Medical Doc">
                            <Eye size={15} />
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Open Details Button */}
                    <td className="px-6 py-4 whitespace-nowrap">
                      <button
                        onClick={() => router.push(`/candidates/${candidate.id}`)}
                        className="px-3 py-1.5 text-xs font-bold bg-primary/10 text-primary hover:bg-primary hover:text-white border border-primary/20 rounded-xl flex items-center gap-1 transition-all cursor-pointer shadow-sm hover:shadow-primary/20"
                      >
                        Open
                        <ArrowRight size={10} />
                      </button>
                    </td>

                    {/* Actions */}
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="relative inline-block" data-action-menu>
                        <button
                          ref={(el) => { menuBtnRefs.current[candidate.id] = el; }}
                          onClick={() => {
                            if (openMenuId === candidate.id) {
                              setOpenMenuId(null);
                              setMenuCoords(null);
                            } else {
                              const btn = menuBtnRefs.current[candidate.id];
                              if (btn) {
                                const rect = btn.getBoundingClientRect();
                                setMenuCoords({ top: rect.bottom + 4, left: rect.right - 192 });
                              }
                              setOpenMenuId(candidate.id);
                            }
                          }}
                          className="text-text-tertiary hover:text-primary transition-colors p-1.5 rounded-lg hover:bg-gray-100"
                        >
                          <MoreVertical size={16} />
                        </button>
                        {openMenuId === candidate.id && menuCoords && createPortal(
                          <div
                            className="w-48 bg-white border border-border rounded-xl shadow-xl py-1 animate-fade-in"
                            style={{ position: 'fixed', top: menuCoords.top, left: menuCoords.left, zIndex: 9999 }}
                            data-action-menu
                          >
                            {(candidate.visaSelected || candidate.isRequested) ? (
                              <button onClick={(e) => { e.stopPropagation(); setOpenMenuId(null); setMenuCoords(null); setCancelVisaModalId(candidate.id); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-gray-50 transition-colors text-left">
                                <CheckCircle size={16} className="text-amber-500" />
                                <span>Cancel Visa Selected</span>
                              </button>
                            ) : (
                              <button onClick={(e) => { e.stopPropagation(); setOpenMenuId(null); setMenuCoords(null); setVisaModalId(candidate.id); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-gray-50 transition-colors text-left">
                                <CheckCircle size={16} className="text-text-tertiary" />
                                <span>Visa Selected</span>
                              </button>
                            )}
                            {(userRole !== 'calling' ||
                              candidate.broker?.name?.trim().toUpperCase() === 'CALLING' ||
                              candidate.personalInfo?.job?.trim().toUpperCase() === 'CALLING') && (
                              <button onClick={() => { setOpenMenuId(null); setMenuCoords(null); router.push(`/registration?edit=${candidate.id}`); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-gray-50 transition-colors text-left">
                                <Edit3 size={16} className="text-text-tertiary" />
                                <span>Edit</span>
                              </button>
                            )}
                            <button onClick={(e) => { e.stopPropagation(); setOpenMenuId(null); setMenuCoords(null); setInsertVideoModalId(candidate.id); setInsertVideoInput(candidate.videoUrl || ''); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-gray-50 transition-colors text-left">
                              <Video size={16} className="text-text-tertiary" />
                              <span>Insert Video</span>
                            </button>
                            <button onClick={(e) => { e.stopPropagation(); toggleFlag(candidate.id, candidate.isFlagged || false); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-red-50 transition-colors text-left">
                              <Flag size={16} className={candidate.isFlagged ? "text-red-500 fill-red-500" : "text-text-tertiary"} />
                              <span className={candidate.isFlagged ? "text-red-600 font-medium" : "text-text-primary"}>
                                {candidate.isFlagged ? 'Unflag Candidate' : 'Flag Candidate'}
                              </span>
                            </button>
                            <div className="border-t border-border my-1" />
                            <button onClick={() => { setOpenMenuId(null); setMenuCoords(null); deleteCandidate(candidate.id); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-red-50 transition-colors text-left text-red-600">
                              <Trash2 size={16} />
                              <span>Delete</span>
                            </button>
                          </div>,
                          document.body
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={11} className="px-3 xl:px-6 py-10 text-center text-text-tertiary">No candidates found matching your search or filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {!isLoading && !error && totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 py-4">
          {/* Prev arrow */}
          <button
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-border text-text-secondary hover:bg-primary hover:text-white hover:border-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all font-bold"
          >
            ‹
          </button>

          {/* Page numbers */}
          {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => {
            // Show first, last, current, current±1
            if (page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1) {
              return (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`w-9 h-9 flex items-center justify-center rounded-xl text-sm font-bold transition-all border ${
                    page === currentPage
                      ? 'bg-primary text-white border-primary shadow-md'
                      : 'border-border text-text-secondary hover:bg-primary/10 hover:border-primary/30'
                  }`}
                >
                  {page}
                </button>
              );
            }
            // Show ellipsis
            if (page === currentPage - 2 || page === currentPage + 2) {
              return <span key={page} className="text-text-tertiary px-1 font-bold">…</span>;
            }
            return null;
          })}

          {/* Next arrow */}
          <button
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-border text-text-secondary hover:bg-primary hover:text-white hover:border-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all font-bold"
          >
            ›
          </button>
        </div>
      )}

      {/* Document Viewer Modal */}
      {viewDoc && (() => {
        const displayDoc = viewDoc.startsWith('ENC-') ? getFileUrl(viewDoc) : viewDoc;
        return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setViewDoc(null)}>
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl max-h-[90vh] w-full overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h3 className="font-semibold text-text-primary">Document Preview</h3>
              <button onClick={() => setViewDoc(null)} className="text-text-tertiary hover:text-text-primary text-xl font-bold px-2">✕</button>
            </div>
            <div className="p-4 flex items-center justify-center overflow-auto max-h-[80vh]">
              {displayDoc.startsWith('data:image') || (displayDoc.startsWith('http') && !displayDoc.toLowerCase().endsWith('.pdf')) ? (
                <img src={displayDoc} alt="Document" className="max-w-full max-h-[70vh] object-contain rounded-lg" />
              ) : displayDoc.startsWith('data:application/pdf') ? (
                <iframe src={displayDoc} className="w-full h-[70vh] rounded-lg" />
              ) : displayDoc.startsWith('http') && displayDoc.toLowerCase().endsWith('.pdf') ? (
                <div className="flex flex-col items-center w-full">
                  <img src={displayDoc.replace(/\.pdf$/i, '.jpg')} alt="Document Preview" className="max-w-full max-h-[65vh] object-contain rounded-lg shadow-sm border border-border mb-3" />
                  <a href={displayDoc} target="_blank" rel="noreferrer" className="text-primary hover:underline text-sm font-medium flex items-center gap-2 bg-primary-50 px-4 py-2 rounded-lg">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                    Open Original PDF
                  </a>
                </div>
              ) : (
                <div className="text-center">
                  <p className="text-text-tertiary mb-2">Cannot preview this document type.</p>
                  <a href={displayDoc} target="_blank" rel="noreferrer" className="text-primary hover:underline">Open in new tab</a>
                </div>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* Visa Selected Modal */}
      {visaModalId && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setVisaModalId(null)}>
          <div className="bg-white rounded-[1.5rem] shadow-2xl max-w-md w-full overflow-hidden scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-border bg-gray-50">
              <h3 className="font-bold text-text-primary text-lg flex items-center gap-2">
                <CheckCircle className="text-green-600" size={20} /> Insert Visa / Contract Details
              </h3>
              <button onClick={() => setVisaModalId(null)} className="text-text-tertiary hover:text-text-primary p-1 rounded-lg hover:bg-gray-200 transition-colors">✕</button>
            </div>
            <div className="p-6">
              <label className="block text-sm font-semibold text-text-primary mb-2">Insert contract number or visa number</label>
              <Input 
                autoFocus
                placeholder="e.g. VIS-123456 or CON-7890" 
                value={visaNumberInput} 
                onChange={(e) => setVisaNumberInput(e.target.value)} 
                className="w-full"
              />
            </div>
            <div className="p-5 border-t border-border flex justify-end gap-3 bg-gray-50">
              <button onClick={() => setVisaModalId(null)} className="px-4 py-2 text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors">
                Cancel
              </button>
              <button 
                disabled={!visaNumberInput.trim()}
                onClick={() => toggleRequested(visaModalId, false, visaNumberInput.trim())}
                className="px-6 py-2 text-sm font-bold text-white bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-all shadow-md hover:shadow-lg"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Visa Modal */}
      {cancelVisaModalId && (() => {
        const candidate = candidates.find(c => c.id === cancelVisaModalId);
        return (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setCancelVisaModalId(null)}>
            <div className="bg-white rounded-[1.5rem] shadow-2xl max-w-md w-full overflow-hidden scale-in" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between p-5 border-b border-border bg-gray-50">
                <h3 className="font-bold text-text-primary text-lg flex items-center gap-2">
                  <Flag className="text-red-500" size={20} /> Cancel Visa Selection
                </h3>
                <button onClick={() => setCancelVisaModalId(null)} className="text-text-tertiary hover:text-text-primary p-1 rounded-lg hover:bg-gray-200 transition-colors">✕</button>
              </div>
              <div className="p-6 space-y-4">
                <p className="text-sm text-text-secondary">
                  Are you sure you want to cancel the visa selection for <strong className="text-text-primary">{candidate ? `${candidate.passportData.givenNames} ${candidate.passportData.surname}` : 'this candidate'}</strong>?
                </p>
                <div>
                  <label className="block text-sm font-semibold text-text-primary mb-2">
                    Please provide a reason for cancellation:
                  </label>
                  <Input 
                    autoFocus
                    placeholder="Enter reason for cancellation" 
                    value={cancelVisaNumberInput} 
                    onChange={(e) => setCancelVisaNumberInput(e.target.value)} 
                    className="w-full"
                  />
                </div>
              </div>
              <div className="p-5 border-t border-border flex justify-end gap-3 bg-gray-50">
                <button onClick={() => setCancelVisaModalId(null)} className="px-4 py-2 text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors">
                  Cancel
                </button>
                <button 
                  disabled={!cancelVisaNumberInput.trim()}
                  onClick={() => toggleRequested(cancelVisaModalId, true)}
                  className="px-6 py-2 text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-all shadow-md hover:shadow-lg"
                >
                  Confirm Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Insert Video Modal */}
      {insertVideoModalId && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setInsertVideoModalId(null)}>
          <div className="bg-white rounded-[1.5rem] shadow-2xl max-w-md w-full overflow-hidden scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-border bg-gray-50">
              <h3 className="font-bold text-text-primary text-lg flex items-center gap-2">
                <Video className="text-primary" size={20} /> Insert Video Path / URL
              </h3>
              <button onClick={() => setInsertVideoModalId(null)} className="text-text-tertiary hover:text-text-primary p-1 rounded-lg hover:bg-gray-200 transition-colors">✕</button>
            </div>
            <div className="p-6">
              <label className="block text-sm font-semibold text-text-primary mb-2">Paste copied video path or token here:</label>
              <Input 
                autoFocus
                placeholder="e.g. ENC-xxxx or http://..." 
                value={insertVideoInput} 
                onChange={(e) => setInsertVideoInput(e.target.value)} 
                className="w-full"
              />
            </div>
            <div className="p-5 border-t border-border flex justify-end gap-3 bg-gray-50">
              <button onClick={() => setInsertVideoModalId(null)} className="px-4 py-2 text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors">
                Cancel
              </button>
              <button 
                disabled={isSavingVideo || !insertVideoInput.trim()}
                onClick={handleSaveVideoPath}
                className="px-6 py-2 text-sm font-bold text-white bg-primary hover:bg-primary/95 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-all shadow-md hover:shadow-lg flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingVideo ? <Loader2 size={13} className="animate-spin" /> : null}
                Save Video
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Insert Labor ID Modal */}
      {insertLaborIdModalId && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setInsertLaborIdModalId(null)}>
          <div className="bg-white rounded-[1.5rem] shadow-2xl max-w-md w-full overflow-hidden scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-border bg-gray-50">
              <h3 className="font-bold text-text-primary text-lg flex items-center gap-2">
                <FileText className="text-primary" size={20} /> Add Labor ID
              </h3>
              <button onClick={() => setInsertLaborIdModalId(null)} className="text-text-tertiary hover:text-text-primary p-1 rounded-lg hover:bg-gray-200 transition-colors">✕</button>
            </div>
            <div className="p-6">
              <label className="block text-sm font-semibold text-text-primary mb-2">Enter the candidate's Labor ID:</label>
              <Input 
                autoFocus
                placeholder="e.g. LAB-123456" 
                value={insertLaborIdInput} 
                onChange={(e) => setInsertLaborIdInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && insertLaborIdInput.trim() && !isSavingLaborId) {
                    e.preventDefault();
                    handleSaveLaborId();
                  }
                }}
                className="w-full"
              />
            </div>
            <div className="p-5 border-t border-border flex justify-end gap-3 bg-gray-50">
              <button onClick={() => setInsertLaborIdModalId(null)} className="px-4 py-2 text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors">
                Cancel
              </button>
              <button 
                disabled={isSavingLaborId || !insertLaborIdInput.trim()}
                onClick={handleSaveLaborId}
                className="px-6 py-2 text-sm font-bold text-white bg-primary hover:bg-primary/95 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-all shadow-md hover:shadow-lg flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingLaborId ? <Loader2 size={13} className="animate-spin" /> : null}
                Save Labor ID
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
