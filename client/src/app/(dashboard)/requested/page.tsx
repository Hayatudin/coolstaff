'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { ClipboardList, Loader2, MoreVertical, CheckCircle, Trash2, Edit3, Eye, Search, Flag, CalendarDays, X } from 'lucide-react';
import Badge from '@/components/ui/Badge';
import { api } from '@/lib/api';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import MultiSelect from '@/components/ui/MultiSelect';
import { Candidate } from '@/types';
import { TableSkeleton } from '@/components/ui/TableSkeleton';
import { cn, getFileUrl, getApiBaseUrl } from '@/lib/utils';

import { useCandidates } from '@/hooks/useCandidates';
import { syncCandidatePatchAcrossCaches, useCvCountriesQuery } from '@/hooks/useQueryHooks';
import { matchesCountryFilter } from '@/lib/cvCountries';
import { useQueryClient } from '@tanstack/react-query';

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

const TEMPLATES = [
  { id: 'ussus', name: 'USSUS' },
  { id: 'al-shablan-2', name: 'AL-Shablan 2' },
  { id: 'alm', name: 'ALMERSAH' },
  { id: 'almala', name: 'ALMADAR' },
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

const TEMPLATE_NAME_BY_ID: Record<string, string> = Object.fromEntries(
  TEMPLATES.map(t => [t.id, t.name])
);

const getCandidateAgencyTemplateId = (c: Candidate): string => {
  const firstCv = c.generatedCVs?.[0];
  const fromGeneratedCvs = typeof firstCv === 'string' ? firstCv : firstCv?.templateId;
  const raw = (c.latestCVTemplate || fromGeneratedCvs || '')
    .replace(/^tmpl-/i, '')
    .trim()
    .toLowerCase();
  if (raw) return raw;

  const rawAgency = (c.agency || '').replace(/^tmpl-/i, '').trim().toLowerCase();
  if (rawAgency && !['daera', 'coolstaff', 'boss'].includes(rawAgency)) {
    return rawAgency;
  }
  return '';
};

export default function RequestedPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { candidates: allCandidates, isLoading, mutate } = useCandidates();
  const { data: cvCountriesData } = useCvCountriesQuery();
  const deploymentCountries = cvCountriesData?.countries || [];
  const [searchQuery, setSearchQuery] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [agencyFilter, setAgencyFilter] = useState('');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'Available' | 'Arrived'>('Available');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number } | null>(null);
  const [viewDoc, setViewDoc] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [deployDateModal, setDeployDateModal] = useState<{ candidateId: string; name: string; currentDate: string } | null>(null);
  const [deployDateValue, setDeployDateValue] = useState('');
  const [cancelVisaModalId, setCancelVisaModalId] = useState<string | null>(null);
  const [cancelVisaReason, setCancelVisaReason] = useState('');

  const [selectedCandidateForAgency, setSelectedCandidateForAgency] = useState<string | null>(null);
  const [isSettingAgency, setIsSettingAgency] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [religionFilter, setReligionFilter] = useState('');
  const [minAgeFilter, setMinAgeFilter] = useState('');
  const [maxAgeFilter, setMaxAgeFilter] = useState('');
  const [experienceFilter, setExperienceFilter] = useState('');
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);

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

    allCandidates.filter(c => Boolean(c.visaSelected || c.isRequested)).forEach(c => {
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

  const agencyOptions = useMemo(() => {
    const seen = new Set<string>();
    const items: { value: string; label: string }[] = [{ value: '', label: 'All Agencies' }];
    for (const t of TEMPLATES) {
      seen.add(t.id);
      items.push({ value: t.id, label: t.name });
    }
    for (const c of allCandidates) {
      if (!c.visaSelected && !c.isRequested) continue;
      const tmplId = getCandidateAgencyTemplateId(c);
      if (tmplId && !seen.has(tmplId)) {
        seen.add(tmplId);
        items.push({ value: tmplId, label: tmplId.toUpperCase() });
      }
    }
    return items;
  }, [allCandidates]);

  const handleSetAgency = async (candidateId: string, templateId: string) => {
    setIsSettingAgency(true);
    try {
      const cand = allCandidates.find(c => c.id === candidateId);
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
      mutate((prev: any) => prev?.map((c: any) => c.id === candidateId ? { ...c, latestCVTemplate: templateId } : c));
      setSelectedCandidateForAgency(null);
      // Also trigger a background refetch
      window.dispatchEvent(new Event('app-refresh'));
    } catch (err: any) {
      alert(err.message || 'Error setting agency');
    } finally {
      setIsSettingAgency(false);
    }
  };

  const handleGenerateReport = async () => {
    const targetCandidates = selectedIds.length > 0
      ? candidates.filter(c => selectedIds.includes(c.id))
      : candidates;

    if (targetCandidates.length === 0) {
      alert("No candidates to generate report.");
      return;
    }
    setIsGenerating(true);
    try {
      const html2pdf = (await import('html2pdf.js')).default;

      // Create element container
      const element = document.createElement('div');
      element.style.padding = '20px';
      element.style.fontFamily = 'Inter, system-ui, sans-serif';
      element.style.color = '#1e293b';
      element.style.backgroundColor = '#ffffff';

      // Header Banner - COOL STAFF
      const header = document.createElement('div');
      header.style.backgroundColor = '#2563eb';
      header.style.color = '#ffffff';
      header.style.textAlign = 'center';
      header.style.padding = '14px 20px';
      header.style.fontSize = '24px';
      header.style.fontWeight = '800';
      header.style.letterSpacing = '0.05em';
      header.style.borderRadius = '8px 8px 0 0';
      header.style.border = '2px solid #2563eb';
      header.innerText = 'COOL STAFF';
      element.appendChild(header);

      // Table container
      const table = document.createElement('table');
      table.style.width = '100%';
      table.style.borderCollapse = 'collapse';
      table.style.marginTop = '0px';
      table.style.border = '2px solid #cbd5e1';

      // Table Header Row
      const thead = document.createElement('thead');
      const headerRow = document.createElement('tr');
      headerRow.style.backgroundColor = '#1b4332'; // Forest green
      headerRow.style.color = '#ffffff';
      headerRow.style.fontSize = '12px';
      headerRow.style.fontWeight = 'bold';
      headerRow.style.textAlign = 'left';

      const columns = ['NO', 'NAME', 'DATE', 'MEDICAL', 'COC', 'TICKET', 'AGENT'];
      columns.forEach((col) => {
        const th = document.createElement('th');
        th.style.padding = '12px 10px';
        th.style.border = '1px solid #cbd5e1';
        th.style.fontSize = '11px';
        th.style.fontWeight = '800';
        th.style.textTransform = 'uppercase';
        th.style.letterSpacing = '0.05em';
        if (col === 'NO' || col === 'DATE' || col === 'MEDICAL') {
          th.style.textAlign = 'center';
        } else {
          th.style.textAlign = 'left';
        }
        th.innerText = col;
        headerRow.appendChild(th);
      });
      thead.appendChild(headerRow);
      table.appendChild(thead);

      // Table Body
      const tbody = document.createElement('tbody');
      targetCandidates.forEach((c, index) => {
        const row = document.createElement('tr');
        row.style.fontSize = '11px';
        row.style.borderBottom = '1px solid #cbd5e1';
        row.style.backgroundColor = index % 2 === 0 ? '#ffffff' : '#f8fafc';

        // 1. NO
        const tdNo = document.createElement('td');
        tdNo.style.padding = '10px';
        tdNo.style.border = '1px solid #cbd5e1';
        tdNo.style.textAlign = 'center';
        tdNo.style.fontWeight = '600';
        tdNo.style.color = '#475569';
        tdNo.innerText = String(index + 1);
        row.appendChild(tdNo);

        // 2. NAME (in uppercase)
        const tdName = document.createElement('td');
        tdName.style.padding = '10px';
        tdName.style.border = '1px solid #cbd5e1';
        tdName.style.fontWeight = '700';
        tdName.style.color = '#1e3a8a';

        const medStatus = (c.personalInfo.medicalStatus || 'Pending').toUpperCase();
        if (medStatus === 'FIT') {
          tdName.style.backgroundColor = '#ecfdf5';
        } else if (medStatus === 'UNFIT') {
          tdName.style.backgroundColor = '#fef2f2';
        } else {
          tdName.style.backgroundColor = '#fffbeb';
        }
        tdName.innerText = `${c.passportData.givenNames} ${c.passportData.surname}`.toUpperCase();
        row.appendChild(tdName);

        // 3. DATE
        const tdDate = document.createElement('td');
        tdDate.style.padding = '10px';
        tdDate.style.border = '1px solid #cbd5e1';
        tdDate.style.textAlign = 'center';
        tdDate.style.color = '#334155';
        tdDate.innerText = c.visaDate
          ? new Date(c.visaDate).toLocaleDateString()
          : c.registeredAt
            ? new Date(c.registeredAt).toLocaleDateString()
            : '—';
        row.appendChild(tdDate);

        // 4. MEDICAL
        const tdMedical = document.createElement('td');
        tdMedical.style.padding = '10px';
        tdMedical.style.border = '1px solid #cbd5e1';
        tdMedical.style.textAlign = 'center';
        tdMedical.style.fontWeight = '800';
        if (medStatus === 'FIT') {
          tdMedical.style.color = '#059669';
          tdMedical.innerText = 'FIT';
        } else if (medStatus === 'UNFIT') {
          tdMedical.style.color = '#dc2626';
          tdMedical.innerText = 'NO';
        } else {
          tdMedical.style.color = '#d97706';
          tdMedical.innerText = 'PROGRESS';
        }
        row.appendChild(tdMedical);

        // 5. COC
        const tdCoc = document.createElement('td');
        tdCoc.style.padding = '10px';
        tdCoc.style.border = '1px solid #cbd5e1';
        tdCoc.style.color = '#475569';
        tdCoc.innerText = c.cocDocumentUrl ? 'YES' : '—';
        row.appendChild(tdCoc);

        // 6. TICKET
        const tdTicket = document.createElement('td');
        tdTicket.style.padding = '10px';
        tdTicket.style.border = '1px solid #cbd5e1';
        tdTicket.style.color = '#475569';
        tdTicket.innerText = c.visaOrContractNumber || '—';
        row.appendChild(tdTicket);

        // 7. AGENT
        const tdAgent = document.createElement('td');
        tdAgent.style.padding = '10px';
        tdAgent.style.border = '1px solid #cbd5e1';
        tdAgent.style.fontWeight = '600';
        tdAgent.style.color = '#334155';
        tdAgent.innerText = c.broker?.name || '—';
        row.appendChild(tdAgent);

        tbody.appendChild(row);
      });
      table.appendChild(tbody);
      element.appendChild(table);

      // Footer notice
      const footer = document.createElement('div');
      footer.style.textAlign = 'right';
      footer.style.fontSize = '9px';
      footer.style.color = '#94a3b8';
      footer.style.marginTop = '15px';
      footer.innerText = `Generated on ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()} • Page 1 of 1`;
      element.appendChild(footer);

      const opt = {
        margin: 10,
        filename: `coolstaff-visa-selected-report-${new Date().toISOString().split('T')[0]}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, letterRendering: true },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      } as any;

      await html2pdf().from(element).set(opt).save();
    } catch (err) {
      console.error(err);
      alert("Failed to download PDF report. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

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

  const candidates = allCandidates
    .filter(c => Boolean(c.visaSelected || c.isRequested))
    .sort((a, b) => {
      const dateA = a.visaDate ? new Date(a.visaDate).getTime() : (a.registeredAt ? new Date(a.registeredAt).getTime() : 0);
      const dateB = b.visaDate ? new Date(b.visaDate).getTime() : (b.registeredAt ? new Date(b.registeredAt).getTime() : 0);
      return dateB - dateA;
    });

  const tabCounts = {
    available: candidates.filter(c => c.agencyStatus !== 'Arrived').length,
    arrived: candidates.filter(c => c.agencyStatus === 'Arrived').length,
  };

  const handleCancelVisaClick = (c: any) => {
    setOpenMenuId(null);
    if (c.isInvoiceDelivered) {
      alert("This candidate's invoice is already delivered. You cannot cancel the visa.");
      return;
    }
    if (c.hasInvoice) {
      alert("An invoice has already been generated for this candidate. You cannot cancel the visa.");
      return;
    }
    setCancelVisaModalId(c.id);
    setCancelVisaReason('');
  };

  const cancelVisa = async (id: string) => {
    try {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['candidates'] }),
        queryClient.cancelQueries({ queryKey: ['generatedCVs'] }),
        queryClient.cancelQueries({ queryKey: ['broker-candidates'] }),
      ]);
      const res = await api(`/api/candidates/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isRequested: false,
          visaSelected: false,
          visaOrContractNumber: null,
          status: 'pending',
          cancelVisa: true,
        }),
      });
      if (!res.ok) throw new Error();
      await syncCandidatePatchAcrossCaches(queryClient, id, {
        isRequested: false,
        visaSelected: false,
        visaOrContractNumber: null,
        visaDate: null,
        status: 'pending',
      });
      setCancelVisaModalId(null);
      setCancelVisaReason('');
    } catch { alert('Failed to update status'); }
  };

  const deleteCandidate = async (id: string) => {
    setOpenMenuId(null);
    if (!confirm('Are you sure you want to delete this candidate?')) return;
    try {
      const res = await api(`/api/candidates/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      mutate(prev => prev.filter(c => c.id !== id));
    } catch { alert('Failed to delete candidate'); }
  };

  const openDeployDateModal = (c: Candidate) => {
    setOpenMenuId(null);
    const currentDate = c.deployedDate ? new Date(c.deployedDate).toISOString().split('T')[0] : '';
    setDeployDateValue(currentDate);
    setDeployDateModal({
      candidateId: c.id,
      name: `${c.passportData.givenNames} ${c.passportData.surname}`,
      currentDate,
    });
  };

  const saveDeployedDate = async () => {
    if (!deployDateModal) return;
    try {
      const res = await api(`/api/candidates/${deployDateModal.candidateId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deployedDate: deployDateValue || null }),
      });
      if (!res.ok) throw new Error();
      mutate(prev => prev.map(cand => cand.id === deployDateModal.candidateId ? { ...cand, deployedDate: deployDateValue || null } : cand));
      setDeployDateModal(null);
    } catch {
      alert('Failed to save deployment date');
    }
  };

  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  const filtered = candidates.filter(c => {
    const name = `${c.passportData.givenNames} ${c.passportData.surname}`.toLowerCase();
    const matchesSearch = name.includes(searchQuery.toLowerCase()) || c.passportData.passportNumber.toLowerCase().includes(searchQuery.toLowerCase());

    const isArrived = c.agencyStatus === 'Arrived';
    const matchesTab = activeTab === 'Arrived' ? isArrived : !isArrived;

    let matchesDate = true;
    if (dateFilter && dateFilter !== 'all') {
      const targetDate = c.visaDate ? new Date(c.visaDate) : (c.registeredAt ? new Date(c.registeredAt) : null);
      if (targetDate) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const diffTime = today.getTime() - targetDate.getTime();
        const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
        if (dateFilter === '1week' && diffDays > 7) matchesDate = false;
        else if (dateFilter === '2weeks' && diffDays > 14) matchesDate = false;
        else if (dateFilter === '1month' && diffDays > 30) matchesDate = false;
      } else {
        matchesDate = false;
      }
    }

    // Religion Filter: Muslim vs Non-Muslim
    let matchesReligion = true;
    if (religionFilter) {
      const rel = (c.personalInfo?.religion || '').toLowerCase().trim().replace('-', ' ').replace('_', ' ');
      const isMuslim = rel.includes('islam') || rel.includes('muslim');
      const filterVal = religionFilter.toLowerCase().trim().replace('-', ' ').replace('_', ' ');
      if (filterVal === 'muslim') {
        matchesReligion = isMuslim;
      } else if (filterVal === 'non muslim') {
        matchesReligion = !isMuslim;
      }
    }

    // Age Interval Filter
    let matchesAge = true;
    const minAge = minAgeFilter ? parseInt(minAgeFilter, 10) : null;
    const maxAge = maxAgeFilter ? parseInt(maxAgeFilter, 10) : null;
    if (minAge !== null || maxAge !== null) {
      if (!c.passportData?.dateOfBirth) {
        matchesAge = false;
      } else {
        const dob = new Date(c.passportData.dateOfBirth);
        const age = new Date().getFullYear() - dob.getFullYear();
        if (minAge !== null && age < minAge) matchesAge = false;
        if (maxAge !== null && age > maxAge) matchesAge = false;
      }
    }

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
            if (e.years && String(e.years).trim().length > 0) return true;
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

    const matchesCountry = matchesCountryFilter(
      c.deploymentCountry || c.personalInfo?.deploymentCountry,
      countryFilter,
      deploymentCountries
    );

    const candidateAgencyTemplate = getCandidateAgencyTemplateId(c);
    const matchesAgency = !agencyFilter || candidateAgencyTemplate === agencyFilter.toLowerCase();

    return matchesSearch && matchesTab && matchesDate && matchesReligion && matchesAge && matchesExperience && matchesLanguage && matchesCountry && matchesAgency;
  });

  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds([]);
  }, [searchQuery, dateFilter, activeTab, religionFilter, minAgeFilter, maxAgeFilter, experienceFilter, selectedLanguages, countryFilter, agencyFilter]);

  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const paginated = filtered.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
            <div className="p-2 rounded-xl bg-green-50"><ClipboardList size={22} className="text-green-600" /></div>
            Requested Candidates
          </h1>
          <p className="text-text-secondary mt-1 ml-12">Candidates marked as requested remove to unrequest</p>
        </div>

        {/* Generate Report Button */}
        <button
          disabled={isGenerating}
          onClick={handleGenerateReport}
          className="flex items-center justify-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-500 hover:from-blue-700 hover:to-indigo-600 disabled:from-blue-400 disabled:to-indigo-400 text-white font-bold px-5 py-3 rounded-2xl shadow-lg shadow-blue-600/20 transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:scale-100 disabled:cursor-not-allowed shrink-0"
        >
          {isGenerating ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              <span>Generating PDF...</span>
            </>
          ) : (
            <>
              <ClipboardList size={18} />
              <span>{selectedIds.length > 0 ? `Generate Report (${selectedIds.length})` : 'Generate Report'}</span>
            </>
          )}
        </button>
      </div>

      {/* Stats Counter Box */}
      {!isLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-surface rounded-2xl border border-border/30 p-5 flex items-center gap-4 shadow-[0_8px_30px_rgb(0,0,0,0.02)]">
            <div className="p-3 bg-green-50 rounded-xl border border-green-100">
              <ClipboardList className="text-green-600" size={24} />
            </div>
            <div>
              <p className="text-xs font-bold text-text-tertiary uppercase tracking-wider">Total Candidates</p>
              <p className="text-2xl font-black text-text-primary mt-0.5">{candidates.length}</p>
            </div>
          </div>
        </div>
      )}

      {/* KPI filter capsules */}
      <div className="flex items-center gap-2">
        {[
          { key: 'Available', count: tabCounts.available, color: 'border-amber-200 text-amber-700 hover:bg-amber-50/50', activeColor: 'bg-amber-500 border-amber-500 text-white' },
          { key: 'Arrived', count: tabCounts.arrived, color: 'border-emerald-200 text-emerald-700 hover:bg-emerald-50/50', activeColor: 'bg-emerald-600 border-emerald-600 text-white' },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as 'Available' | 'Arrived')}
              className={`flex items-center gap-2 px-4.5 py-2 rounded-full border text-xs font-bold transition-all duration-200 cursor-pointer active:scale-95 ${isActive ? tab.activeColor : tab.color
                }`}
            >
              <span>{tab.key}</span>
              <span className={`inline-flex items-center justify-center min-w-5 h-5 px-1 text-[10px] font-black rounded-full ${isActive ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                }`}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="relative z-20 flex flex-col gap-4 bg-white/60 backdrop-blur-md p-4 rounded-3xl border border-white/20 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center gap-4">
          <div className="flex-1">
            <Input placeholder="Search by name or passport..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-text-secondary uppercase shrink-0">Date Filter:</span>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="bg-white px-4 py-2.5 rounded-2xl border border-gray-200/80 text-xs font-bold text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
            >
              <option value="all">All time</option>
              <option value="1week">Week Ago</option>
              <option value="2weeks">2 Weeks Ago</option>
              <option value="1month">Month Ago</option>
            </select>
          </div>
        </div>

        {/* Bottom Row: Advanced Filters */}
        <div className="flex flex-col md:flex-row flex-wrap gap-3 items-center justify-start border-t border-border pt-4">
          {/* Religion Filter */}
          <div className="w-full md:w-36">
            <Select
              placeholder="All Religion"
              value={religionFilter}
              onChange={setReligionFilter}
              options={[
                { value: '', label: 'All Religions' },
                { value: 'muslim', label: 'Muslim' },
                { value: 'non_muslim', label: 'Non-Muslim' }
              ]}
            />
          </div>

          {/* Age Interval Filter */}
          <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-2xl border border-gray-200/80 w-full md:w-auto">
            <span className="text-xs font-bold text-text-tertiary uppercase shrink-0">Age:</span>
            <input
              type="number"
              placeholder="Min"
              value={minAgeFilter}
              onChange={(e) => setMinAgeFilter(e.target.value)}
              className="w-14 px-2 py-1 text-xs font-bold rounded-lg border border-gray-200 focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <span className="text-xs text-text-tertiary">-</span>
            <input
              type="number"
              placeholder="Max"
              value={maxAgeFilter}
              onChange={(e) => setMaxAgeFilter(e.target.value)}
              className="w-14 px-2 py-1 text-xs font-bold rounded-lg border border-gray-200 focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {/* Experience Filter */}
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

          {/* MultiSelect Language Filter */}
          <div className="w-full md:w-52">
            <MultiSelect
              placeholder="Select Languages"
              options={availableLanguages}
              value={selectedLanguages}
              onChange={setSelectedLanguages}
              searchable={true}
            />
          </div>

          {/* Country Filter */}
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

          {/* Agency (CV Template) Filter */}
          <div className="w-full md:w-48">
            <Select
              placeholder="All Agencies"
              value={agencyFilter}
              onChange={setAgencyFilter}
              searchable={true}
              options={agencyOptions}
            />
          </div>

          {/* Clear Filters Button */}
          {(religionFilter || countryFilter || agencyFilter || minAgeFilter || maxAgeFilter || experienceFilter || selectedLanguages.length > 0 || dateFilter !== 'all' || searchQuery) && (
            <button
              onClick={() => {
                setReligionFilter('');
                setCountryFilter('');
                setAgencyFilter('');
                setMinAgeFilter('');
                setMaxAgeFilter('');
                setExperienceFilter('');
                setSelectedLanguages([]);
                setDateFilter('all');
                setSearchQuery('');
              }}
              className="text-xs font-bold text-red-500 hover:text-red-700 px-3 py-2 rounded-xl hover:bg-red-50 transition-colors flex items-center gap-1 cursor-pointer border border-red-200"
            >
              <Trash2 size={12} /> Clear Filters
            </button>
          )}
        </div>
      </div>

      <div className="bg-surface rounded-[2rem] border border-border/30 shadow-[0_8px_30px_rgb(0,0,0,0.02)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50/50 border-b border-border/30 text-[10px] uppercase tracking-wider font-bold text-text-tertiary/90">
                <th className="px-6 py-4 font-semibold text-center w-12">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && selectedIds.length === filtered.length}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds(filtered.map(c => c.id));
                      } else {
                        setSelectedIds([]);
                      }
                    }}
                    className="w-4 h-4 rounded border-border text-primary focus:ring-primary accent-primary cursor-pointer"
                  />
                </th>
                <th className="px-6 py-4 font-semibold">No.</th>
                <th className="px-6 py-4 font-semibold">Shelf ID</th>
                <th className="px-6 py-4 font-semibold">Candidate</th>
                <th className="px-6 py-4 font-semibold">Passport No.</th>
                <th className="px-6 py-4 font-semibold">CV Agency</th>
                <th className="px-6 py-4 font-semibold hidden xl:table-cell">Selected Date</th>
                <th className="px-6 py-4 font-semibold">Status</th>
                <th className="px-6 py-4 font-semibold">Medical</th>
                <th className="px-6 py-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/20">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <Loader2 size={32} className="text-primary animate-spin" />
                      <p className="text-sm font-medium text-text-tertiary">Loading candidates...</p>
                    </div>
                  </td>
                </tr>
              ) : filtered.length > 0 ? (
                paginated.map((c, index) => {
                  const rollNumber = (currentPage - 1) * ITEMS_PER_PAGE + index + 1;

                  // Calculate days elapsed since visa selection
                  const targetDate = c.visaDate ? new Date(c.visaDate) : (c.registeredAt ? new Date(c.registeredAt) : null);
                  let daysAgoText = 'Pending';
                  if (targetDate) {
                    const now = new Date();
                    now.setHours(0, 0, 0, 0);
                    const selected = new Date(targetDate);
                    selected.setHours(0, 0, 0, 0);
                    const diffTime = now.getTime() - selected.getTime();
                    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
                    if (diffDays <= 0) {
                      daysAgoText = 'Today';
                    } else if (diffDays === 1) {
                      daysAgoText = '1 day';
                    } else {
                      daysAgoText = `${diffDays} days`;
                    }
                  }

                  return (
                    <tr key={c.id} className="hover:bg-gray-50/30 transition-colors">
                      {/* Checkbox column */}
                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(c.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(prev => [...prev, c.id]);
                            } else {
                              setSelectedIds(prev => prev.filter(id => id !== c.id));
                            }
                          }}
                          className="w-4 h-4 rounded border-border text-primary focus:ring-primary accent-primary cursor-pointer"
                        />
                      </td>

                      {/* No. (Roll number) */}
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-text-secondary">
                        {rollNumber}
                      </td>

                      {/* Shelf ID */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="px-2.5 py-1 bg-gray-100 text-gray-700 rounded-lg text-xs font-mono font-bold inline-block border border-gray-200 shadow-sm">{c.shelfId || 'UNASSIGNED'}</div>
                      </td>

                      {/* Candidate Name */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-green-50 flex items-center justify-center shrink-0 border border-green-100">
                            <span className="text-green-600 font-bold text-sm">{c.passportData.givenNames.charAt(0)}{c.passportData.surname.charAt(0)}</span>
                          </div>
                          <div>
                            <p className="font-semibold text-text-primary text-sm flex items-center gap-1.5">
                              {c.passportData.givenNames} {c.passportData.surname}
                              {c.isFlagged && <Flag size={13} className="text-red-500 fill-red-500" />}
                            </p>
                            <p className="text-xs text-text-tertiary">{c.personalInfo.email}</p>
                          </div>
                        </div>
                      </td>

                      {/* Passport Number */}
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-text-primary">
                        {c.passportData.passportNumber}
                      </td>

                      {/* CV Agency */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        {(() => {
                          const tmplId = getCandidateAgencyTemplateId(c);
                          const tmplLabel = tmplId
                            ? (TEMPLATE_NAME_BY_ID[tmplId] || tmplId.toUpperCase())
                            : '';
                          return (
                            <span className="inline-flex items-center px-2.5 py-1 text-xs font-bold rounded-xl bg-cyan-50 text-cyan-700 border border-cyan-100 uppercase">
                              {tmplLabel || '—'}
                            </span>
                          );
                        })()}
                      </td>

                      {/* Selected Date (Days Ago) */}
                      <td className="px-6 py-4 whitespace-nowrap hidden xl:table-cell">
                        <p className="text-sm text-text-primary font-semibold">
                          {daysAgoText}
                        </p>
                      </td>

                      {/* Status */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        <select
                          value={c.agencyStatus === 'Arrived' ? 'Arrived' : 'Under Process'}
                          onChange={async (e) => {
                            const newStatus = e.target.value;
                            try {
                              const res = await api(`/api/agency/candidates/${c.id}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ agencyStatus: newStatus }),
                              });
                              if (!res.ok) throw new Error();
                              mutate((prev: any) => prev?.map((cand: any) => cand.id === c.id ? { ...cand, agencyStatus: newStatus } : cand));
                            } catch (err) {
                              console.error(err);
                              alert('Failed to update agency status');
                            }
                          }}
                          className={cn(
                            "px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-2",
                            c.agencyStatus === 'Arrived'
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 focus:ring-emerald-500"
                              : "bg-blue-50 text-blue-700 border-blue-200 focus:ring-blue-500"
                          )}
                        >
                          <option value="Under Process">On process</option>
                          <option value="Arrived">Arrived</option>
                        </select>
                        {c.visaOrContractNumber && (
                          <p className="text-[10px] text-text-tertiary mt-1.5 max-w-[100px] truncate font-medium" title={c.visaOrContractNumber}>No: {c.visaOrContractNumber}</p>
                        )}
                      </td>

                      {/* Interactive Medical Status Select */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        <select
                          value={c.personalInfo.medicalStatus || 'Pending'}
                          onChange={async (e) => {
                            const newStatus = e.target.value as "Pending" | "Fit" | "Unfit" | "New";
                            try {
                              const res = await api(`/api/candidates/${c.id}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ medicalStatus: newStatus }),
                              });
                              if (!res.ok) throw new Error();
                              mutate(prev => prev.map(cand => cand.id === c.id ? {
                                ...cand,
                                personalInfo: { ...cand.personalInfo, medicalStatus: newStatus }
                              } : cand));
                            } catch {
                              alert('Failed to update medical status');
                            }
                          }}
                          className={cn(
                            "px-2.5 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-2",
                            c.personalInfo.medicalStatus === 'Fit' && "bg-emerald-50 text-emerald-700 border-emerald-200 focus:ring-emerald-500",
                            c.personalInfo.medicalStatus === 'Unfit' && "bg-red-50 text-red-700 border-red-200 focus:ring-red-500",
                            c.personalInfo.medicalStatus === 'New' && "bg-blue-50 text-blue-700 border-blue-200 focus:ring-blue-500",
                            (!c.personalInfo.medicalStatus || c.personalInfo.medicalStatus === 'Pending') && "bg-slate-50 text-slate-700 border-slate-200 focus:ring-slate-400"
                          )}
                        >
                          <option value="Pending">Pending</option>
                          <option value="New">New</option>
                          <option value="Fit">Fit</option>
                          <option value="Unfit">Unfit</option>
                        </select>
                      </td>

                      {/* Actions */}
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
                              className="fixed w-52 bg-white border border-border rounded-xl shadow-xl z-[9999] py-1 animate-fade-in text-left"
                              style={{
                                top: menuCoords.top,
                                left: menuCoords.left,
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button onClick={() => { setOpenMenuId(null); setMenuCoords(null); handleCancelVisaClick(c); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-gray-50 transition-colors text-left font-semibold">
                                <CheckCircle size={16} className="text-amber-500" />
                                <span>Cancel Visa Selected</span>
                              </button>
                              <div className="border-t border-border/60 my-1" />
                              <button onClick={() => { setOpenMenuId(null); setMenuCoords(null); openDeployDateModal(c); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-blue-50 transition-colors text-left text-blue-600 font-semibold">
                                <CalendarDays size={16} /><span>{c.deployedDate ? 'Edit' : 'Set'} Deployment Date</span>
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
                  <td colSpan={10} className="px-6 py-12 text-center text-text-tertiary text-sm">
                    {candidates.length > 0
                      ? 'No candidates match the selected filters.'
                      : 'No Visa Selected candidates. Mark candidates as "Visa Selected" from the Candidates page.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {!isLoading && totalPages > 1 && (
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
            if (page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1) {
              return (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`w-9 h-9 flex items-center justify-center rounded-xl text-sm font-bold transition-all border ${page === currentPage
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

      {/* Document Viewer */}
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

      {/* Deployment Date Modal */}
      {deployDateModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setDeployDateModal(null)}>
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-blue-50">
                  <CalendarDays size={20} className="text-blue-600" />
                </div>
                <div>
                  <h3 className="font-bold text-text-primary">Set Deployment Date</h3>
                  <p className="text-xs text-text-tertiary">{deployDateModal.name}</p>
                </div>
              </div>
              <button onClick={() => setDeployDateModal(null)} className="text-text-tertiary hover:text-text-primary text-xl font-bold px-2">✕</button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1.5">Deployment Date</label>
                <input
                  type="date"
                  value={deployDateValue}
                  onChange={e => setDeployDateValue(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-border bg-background text-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setDeployDateModal(null)}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-border text-text-secondary hover:bg-gray-50 transition-colors font-medium text-sm"
                >
                  Cancel
                </button>
                {deployDateModal.currentDate && (
                  <button
                    onClick={() => { setDeployDateValue(''); saveDeployedDate(); }}
                    className="px-4 py-2.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 transition-colors font-medium text-sm"
                  >
                    Remove
                  </button>
                )}
                <button
                  onClick={saveDeployedDate}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-500 text-white font-bold text-sm hover:from-blue-700 hover:to-indigo-600 transition-all shadow-lg shadow-blue-600/20"
                >
                  Save Date
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Visa Modal */}
      {cancelVisaModalId && (() => {
        const candidate = allCandidates.find(c => c.id === cancelVisaModalId);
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
                    value={cancelVisaReason}
                    onChange={(e) => setCancelVisaReason(e.target.value)}
                    className="w-full"
                  />
                </div>
              </div>
              <div className="p-5 border-t border-border flex justify-end gap-3 bg-gray-50">
                <button onClick={() => setCancelVisaModalId(null)} className="px-4 py-2 text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors">
                  Cancel
                </button>
                <button
                  disabled={!cancelVisaReason.trim()}
                  onClick={() => cancelVisa(cancelVisaModalId)}
                  className="px-6 py-2 text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-all shadow-md hover:shadow-lg"
                >
                  Confirm Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
