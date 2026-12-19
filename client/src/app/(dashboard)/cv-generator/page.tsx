'use client';

import React, { useState, useRef } from 'react';
import { api } from '@/lib/api';
import { useSearchParams, useRouter } from 'next/navigation';
import { DownloadFormat, Candidate } from '@/types';
import CandidateSelector from '@/components/cv-generator/CandidateSelector';
import { cn, getFileUrl } from '@/lib/utils';
import { FileText, CheckCircle2, User, Download, ChevronDown, FileDown, Image as ImageIcon, Camera, ArrowLeft, Globe, Plus, FolderInput, X, Trash2, Check } from 'lucide-react';
import TemplateGrid from '@/components/cv-generator/TemplateGrid';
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
import { generateAlShablanNativeDocx, generateUssusNativeDocx } from '@/lib/docxGenerators';
import Button from '@/components/ui/Button';

const TEMPLATES: any[] = [
  { id: 'ussus', name: 'USSUS', category: 'minimal', description: 'USSUS template layout', thumbnail: '/Ussus.png' },
  { id: 'al-shablan', name: 'AL-Shablan', category: 'elegant', description: 'AL-Shablan template layout', thumbnail: '/Al-shablan.png' },
  { id: 'al-shablan-2', name: 'AL-Shablan 2', category: 'classic', description: 'AL-Shablan second CV layout', thumbnail: '/Alshablan-2.jpeg' },
  { id: 'alm', name: 'ALMERSAH', category: 'classic', description: 'Standard ALMERSAH CV layout', thumbnail: '/Almersah-header.png' },
  { id: 'almala', name: 'ALMALA', category: 'classic', description: 'Standard ALMALA CV layout', thumbnail: '/AlmalaNew.jpeg' },
  { id: 'arous', name: 'AROUS', category: 'classic', description: 'Standard AROUS CV layout', thumbnail: '/AROUS-Header.jpg' },
  { id: 'darbasel', name: 'Darbasel', category: 'classic', description: 'Standard Dar Basel CV layout', thumbnail: '/Derbasil-Background.png' },
  { id: 'dubai-daera', name: 'Dubai Daera', category: 'classic', description: 'Dubai Daera CV layout', thumbnail: '/DubaiDaera.jpeg' },
  { id: 'kuwait-daera', name: 'Kuwait Daera', category: 'classic', description: 'Standard Kuwait Daera CV layout', thumbnail: '/header.png' },
  { id: 'ka7', name: 'KA-7 Layout', category: 'professional', description: 'KA-7 template format', thumbnail: '/KA-7.png' },
  { id: 'ku2', name: 'KU-2 Format', category: 'minimal', description: 'Clean KU-2 design', thumbnail: '/KU2.png' },
  { id: 'ma', name: 'MA Standard', category: 'modern', description: 'Modern MA CV style', thumbnail: '/MA.png' },
  { id: 'ra', name: 'RA Custom', category: 'elegant', description: 'Elegant RA layout', thumbnail: '/RA-1.png' },
  { id: 'rs', name: 'RS', category: 'classic', description: 'Standard RS CV layout', thumbnail: '/RS-header.jpeg' },
  { id: 'vision', name: 'Vision Layout', category: 'elegant', description: 'Premium dual-page layout', thumbnail: '/vision-header.png' },
];

import { useCandidates } from '@/hooks/useCandidates';
import { authClient } from '@/lib/auth-client';
import { useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS, useCvCountriesQuery } from '@/hooks/useQueryHooks';
import { DeploymentCountryItem, findCountryMatch } from '@/lib/cvCountries';

function CVGeneratorContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const urlCandidateId = searchParams.get('candidateId');

  const { data: session } = authClient.useSession();
  const userRole = (session?.user as any)?.role;
  const isSuperAdmin = userRole === 'super_admin';

  const { candidates, isLoading, mutate: setCandidates } = useCandidates();
  const nonCallingCandidates = React.useMemo(
    () =>
      candidates.filter(
        (c: Candidate) =>
          c.broker?.name !== 'Calling' &&
          !c.broker?.isLocked &&
          !c.isLocked &&
          c.personalInfo?.job !== 'Calling'
      ),
    [candidates]
  );
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(urlCandidateId);
  const [directCandidate, setDirectCandidate] = useState<Candidate | null>(null);
  const [isDirectLoading, setIsDirectLoading] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('al-shablan');
  const userPickedTemplateRef = useRef(false);
  const syncedCandidateTemplateRef = useRef<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');
  const [isDownloadOpen, setIsDownloadOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [generatedCvs, setGeneratedCvs] = useState<any[]>([]);
  const [facePhotoB64, setFacePhotoB64] = useState<string | null>(null);
  const [fullBodyPhotoB64, setFullBodyPhotoB64] = useState<string | null>(null);
  const [isPreloading, setIsPreloading] = useState(false);

  // Deployment Country browsing & Super Admin management
  const { data: cvCountriesData, isLoading: isCountriesLoading } = useCvCountriesQuery();
  const countriesList = React.useMemo(() => cvCountriesData?.countries || [], [cvCountriesData]);
  const templateCountryMap = cvCountriesData?.templateCountryMap || {};
  const [activeCountryId, setActiveCountryId] = useState<string | null>(null);
  const [movingTemplateId, setMovingTemplateId] = useState<string | null>(null);
  const [createCountryOpen, setCreateCountryOpen] = useState(false);
  const [newCountryName, setNewCountryName] = useState('');
  const [newCountryTemplateIds, setNewCountryTemplateIds] = useState<string[]>([]);
  const [isCreatingCountry, setIsCreatingCountry] = useState(false);
  const [assignModalCountry, setAssignModalCountry] = useState<DeploymentCountryItem | null>(null);
  const [assignSelectedTemplates, setAssignSelectedTemplates] = useState<string[]>([]);
  const [isAssigningTemplates, setIsAssigningTemplates] = useState(false);
  const [deletingCountryId, setDeletingCountryId] = useState<string | null>(null);

  const handleSelectCandidate = (id: string) => {
    userPickedTemplateRef.current = false;
    syncedCandidateTemplateRef.current = null;
    setSelectedCandidateId(id);
  };

  const handleSelectTemplate = (id: string) => {
    userPickedTemplateRef.current = true;
    setSelectedTemplateId(id);
  };

  // Sync URL ?candidateId= whenever it changes
  React.useEffect(() => {
    if (urlCandidateId) {
      userPickedTemplateRef.current = false;
      syncedCandidateTemplateRef.current = null;
      setSelectedCandidateId(urlCandidateId);
    }
  }, [urlCandidateId]);

  // Direct fallback fetch so /cv-generator?candidateId=... always shows the candidate immediately,
  // even while the full /api/candidates list is loading or cached.
  React.useEffect(() => {
    if (!selectedCandidateId) {
      setDirectCandidate(null);
      return;
    }

    const existsInList = nonCallingCandidates.some((c: Candidate) => c.id === selectedCandidateId);
    if (existsInList) {
      setDirectCandidate(null);
      return;
    }

    let cancelled = false;
    setIsDirectLoading(true);
    api(`/api/candidates/${encodeURIComponent(selectedCandidateId)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return await res.json();
      })
      .then((cand) => {
        if (!cancelled && cand?.id) {
          setDirectCandidate(cand);
        }
      })
      .catch((err) => {
        console.warn('Direct candidate fetch failed:', err);
      })
      .finally(() => {
        if (!cancelled) setIsDirectLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCandidateId, nonCallingCandidates]);

  const selectableCandidates = React.useMemo(() => {
    if (
      directCandidate &&
      !nonCallingCandidates.some((c: Candidate) => c.id === directCandidate.id) &&
      directCandidate.broker?.name !== 'Calling' &&
      directCandidate.personalInfo?.job !== 'Calling'
    ) {
      return [directCandidate, ...nonCallingCandidates];
    }
    return nonCallingCandidates;
  }, [directCandidate, nonCallingCandidates]);

  const selectedCandidate =
    selectableCandidates.find((c: Candidate) => c.id === selectedCandidateId) || null;

  const candidateCountryRaw =
    selectedCandidate?.deploymentCountry || selectedCandidate?.personalInfo?.deploymentCountry || null;

  const matchedCandidateCountry = React.useMemo(
    () => findCountryMatch(countriesList, candidateCountryRaw),
    [countriesList, candidateCountryRaw]
  );

  const isCandidateLockedToCountry = Boolean(selectedCandidate && matchedCandidateCountry);

  const effectiveCountry: DeploymentCountryItem | null = React.useMemo(() => {
    if (matchedCandidateCountry) return matchedCandidateCountry;
    if (!activeCountryId) return null;
    return countriesList.find((c) => c.id === activeCountryId) || null;
  }, [matchedCandidateCountry, activeCountryId, countriesList]);

  const visibleTemplates = React.useMemo(() => {
    if (!effectiveCountry) return [];
    const allowedSet = new Set(effectiveCountry.templateIds.map((t) => t.toLowerCase()));
    return TEMPLATES.filter((t) => allowedSet.has(t.id.toLowerCase()));
  }, [effectiveCountry]);

  // Keep active selected template valid for the displayed country's template list
  React.useEffect(() => {
    if (visibleTemplates.length === 0) return;
    if (!visibleTemplates.some((t) => t.id === selectedTemplateId)) {
      const existingCv = generatedCvs.find((cv) => cv.candidateId === selectedCandidateId);
      const savedTmpl = (existingCv?.templateId || selectedCandidate?.latestCVTemplate || '')
        .replace(/^tmpl-/i, '')
        .toLowerCase();
      const validSaved = visibleTemplates.find((t) => t.id === savedTmpl);
      setSelectedTemplateId(validSaved ? validSaved.id : visibleTemplates[0].id);
    }
  }, [visibleTemplates, selectedTemplateId, generatedCvs, selectedCandidateId, selectedCandidate?.latestCVTemplate]);

  // Pre-select existing template when candidate already has a saved CV, without overwriting manual clicks
  React.useEffect(() => {
    if (!selectedCandidateId) return;
    if (userPickedTemplateRef.current) return;

    const existingCv = generatedCvs.find((cv) => cv.candidateId === selectedCandidateId);
    const savedTmpl = (existingCv?.templateId || selectedCandidate?.latestCVTemplate || '')
      .replace(/^tmpl-/i, '')
      .toLowerCase();

    const poolToCheck = visibleTemplates.length > 0 ? visibleTemplates : TEMPLATES;

    if (savedTmpl && poolToCheck.some((t) => t.id === savedTmpl)) {
      if (syncedCandidateTemplateRef.current !== `${selectedCandidateId}:${savedTmpl}`) {
        syncedCandidateTemplateRef.current = `${selectedCandidateId}:${savedTmpl}`;
        setSelectedTemplateId(savedTmpl);
      }
    } else if (syncedCandidateTemplateRef.current === null && poolToCheck.length > 0) {
      syncedCandidateTemplateRef.current = `${selectedCandidateId}:default`;
      const fallback = poolToCheck.find((t) => t.id === 'al-shablan') || poolToCheck[0];
      if (fallback) setSelectedTemplateId(fallback.id);
    }
  }, [selectedCandidateId, generatedCvs, selectedCandidate?.latestCVTemplate, visibleTemplates]);

  // Fetch existing generated CVs on mount
  React.useEffect(() => {
    api('/api/generated-cvs')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setGeneratedCvs(data);
      })
      .catch(err => console.warn('Background fetch for generated CVs:', err.message || err));
  }, []);

  // Ref for the CV container to print or capture
  const cvRef = useRef<HTMLDivElement>(null);

  const [passportPhotoB64, setPassportPhotoB64] = useState<string | null>(null);

  // Pre-load images as Base64 to avoid CORS issues with html-to-image
  React.useEffect(() => {
    if (!selectedCandidate) {
      setFacePhotoB64(null);
      setFullBodyPhotoB64(null);
      setPassportPhotoB64(null);
      return;
    }

    const convertImages = async () => {
      setIsPreloading(true);
      const convert = async (url?: string) => {
        if (!url) return null;
        try {
          const absoluteUrl = getFileUrl(url);
          const res = await fetch(absoluteUrl);
          if (!res.ok) throw new Error('Fetch failed');
          const blob = await res.blob();
          return new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.readAsDataURL(blob);
          });
        } catch (e) {
          console.warn('Failed to convert image to B64:', url, e);
          return getFileUrl(url); // Fallback to raw URL
        }
      };

      const faceUrl = selectedCandidate.facePhotoUrl || selectedCandidate.passportImageUrl;
      const bodyUrl = selectedCandidate.fullBodyPhotoUrl || selectedCandidate.facePhotoUrl || selectedCandidate.passportImageUrl;

      const [face, body, passport] = await Promise.all([
        convert(faceUrl),
        convert(bodyUrl),
        convert(selectedCandidate.passportImageUrl)
      ]);
      setFacePhotoB64(face);
      setFullBodyPhotoB64(body);
      setPassportPhotoB64(passport);
      setIsPreloading(false);
    };

    convertImages();
  }, [selectedCandidate]);

  const facePhoto = getFileUrl(selectedCandidate?.facePhotoUrl || selectedCandidate?.passportImageUrl);
  const fullBodyPhoto = getFileUrl(selectedCandidate?.fullBodyPhotoUrl || selectedCandidate?.facePhotoUrl || selectedCandidate?.passportImageUrl);
  const passportImageUrl = getFileUrl(selectedCandidate?.passportImageUrl);

  // We should also update the candidate object passed to templates to have full URLs
  const candidateWithFullUrls = selectedCandidate ? {
    ...selectedCandidate,
    passportImageUrl: passportPhotoB64 || getFileUrl(selectedCandidate.passportImageUrl),
    facePhotoUrl: getFileUrl(selectedCandidate.facePhotoUrl || selectedCandidate.passportImageUrl),
    fullBodyPhotoUrl: getFileUrl(selectedCandidate.fullBodyPhotoUrl || selectedCandidate.facePhotoUrl || selectedCandidate.passportImageUrl),
    cocDocumentUrl: getFileUrl(selectedCandidate.cocDocumentUrl),
    medicalDocumentUrl: getFileUrl(selectedCandidate.medicalDocumentUrl),
  } as Candidate : null;

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToastType(type);
    setToast(message);
    setTimeout(() => setToast(null), 3500);
  };

  const handleSave = async () => {
    if (!selectedCandidate) return;
    if (visibleTemplates.length === 0 || !visibleTemplates.some((t) => t.id === selectedTemplateId)) {
      showToast('Please select a valid CV template for this deployment country.', 'error');
      return;
    }

    setIsDownloading(true);

    try {
      const response = await api('/api/generated-cvs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateId: selectedCandidateId,
          templateId: selectedTemplateId,
          facePhotoUrl: facePhoto,
          fullBodyPhotoUrl: fullBodyPhoto
        })
      });

      // Read response safely
      let data: any = {};
      try {
        const text = await response.text();
        if (text && text.trim() && !text.trim().startsWith('<')) {
          data = JSON.parse(text);
        }
      } catch (_) {}

      if (!response.ok) {
        throw new Error(data?.error || 'Failed to save CV');
      }

      const templateName = TEMPLATES.find(t => t.id === selectedTemplateId)?.name || selectedTemplateId;
      showToast(`CV saved in ${templateName} template!`, 'success');

      setCandidates((prev) =>
        prev.map((c) =>
          c.id === selectedCandidateId
            ? { ...c, latestCVTemplate: selectedTemplateId, agency: selectedTemplateId }
            : c
        )
      );
      if (directCandidate && directCandidate.id === selectedCandidateId) {
        setDirectCandidate({ ...directCandidate, latestCVTemplate: selectedTemplateId, agency: selectedTemplateId });
      }

      // Refresh generated CVs list and invalidate related caches
      try {
        const refreshed = await api('/api/generated-cvs').then(r => r.json());
        if (Array.isArray(refreshed)) setGeneratedCvs(refreshed);
      } catch (_) {}
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
      queryClient.invalidateQueries({ queryKey: ['generatedCVs'] });
      queryClient.invalidateQueries({ queryKey: ['agency-available-candidates'] });
      if (selectedCandidateId) {
        queryClient.invalidateQueries({ queryKey: ['candidate', selectedCandidateId] });
      }
      window.dispatchEvent(new Event('app-refresh'));
    } catch (err: any) {
      console.warn('Save Error:', err.message || err);
      showToast(err?.message || 'Failed to save CV. Please try again.', 'error');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleCreateCountry = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCountryName.trim();
    if (!cleanName) return;

    setIsCreatingCountry(true);
    try {
      const res = await api('/api/settings/cv-countries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          templateIds: newCountryTemplateIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to create country');
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cvCountries });
      setCreateCountryOpen(false);
      setNewCountryName('');
      setNewCountryTemplateIds([]);
      showToast(`Country "${cleanName}" created!`, 'success');
      if (data?.country?.id) {
        setActiveCountryId(data.country.id);
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to create country', 'error');
    } finally {
      setIsCreatingCountry(false);
    }
  };

  const handleMoveTemplateToCountry = async (templateId: string, targetCountryId: string) => {
    setMovingTemplateId(templateId);
    try {
      const res = await api('/api/settings/cv-countries/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateId,
          countryId: targetCountryId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to move template');
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cvCountries });
      const targetName = countriesList.find((c) => c.id === targetCountryId)?.name || targetCountryId;
      const tmplName = TEMPLATES.find((t) => t.id === templateId)?.name || templateId;
      showToast(`Moved ${tmplName} to ${targetName}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to move template', 'error');
    } finally {
      setMovingTemplateId(null);
    }
  };

  const openAssignTemplatesModal = (country: DeploymentCountryItem) => {
    setAssignModalCountry(country);
    setAssignSelectedTemplates([]);
  };

  const handleAssignMultipleTemplates = async () => {
    if (!assignModalCountry || assignSelectedTemplates.length === 0) return;
    setIsAssigningTemplates(true);
    try {
      const res = await api('/api/settings/cv-countries/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateIds: assignSelectedTemplates,
          countryId: assignModalCountry.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to assign templates');
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cvCountries });
      showToast(`Moved ${assignSelectedTemplates.length} template(s) into ${assignModalCountry.name}`, 'success');
      setAssignModalCountry(null);
      setAssignSelectedTemplates([]);
    } catch (err: any) {
      showToast(err?.message || 'Failed to assign templates', 'error');
    } finally {
      setIsAssigningTemplates(false);
    }
  };

  const handleDeleteCountry = async (country: DeploymentCountryItem) => {
    if (!window.confirm(`Delete country "${country.name}"? Any templates inside it will be moved to another country.`)) {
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
      if (activeCountryId === country.id) setActiveCountryId(null);
      showToast(`Deleted "${country.name}"`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete country', 'error');
    } finally {
      setDeletingCountryId(null);
    }
  };

  const isReady = selectedCandidate !== null && visibleTemplates.some((t) => t.id === selectedTemplateId);
  const isWaitingForCandidate = Boolean(selectedCandidateId) && !selectedCandidate && (isLoading || isDirectLoading);

  const renderSaveButton = (size: 'sm' | 'md' = 'md') => (
    <Button
      onClick={handleSave}
      size={size}
      className="flex items-center gap-2"
      disabled={isDownloading || visibleTemplates.length === 0 || !visibleTemplates.some((t) => t.id === selectedTemplateId)}
    >
      {isDownloading ? (
        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      ) : (
        <CheckCircle2 size={size === 'sm' ? 16 : 18} />
      )}
      {isDownloading ? 'Saving...' : 'Save Template'}
    </Button>
  );

  return (
    <div className="print:bg-white print:m-0 print:p-0">
      {/* Hide everything except CV when printing */}
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #cv-print-area, #cv-print-area * {
            visibility: visible !important;
          }
          #cv-print-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          @page {
            size: A4;
            margin: 0;
          }
        }
      `}</style>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-50">
              <FileText size={22} className="text-primary" />
            </div>
            CV Generator
          </h1>
          <p className="text-text-secondary mt-1 ml-12">Select and save a CV template for the candidate</p>
        </div>
        {isReady && (
          <div className="relative print:hidden">
            {renderSaveButton()}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        {/* Left Panel - Controls */}
        <div className="xl:col-span-2 space-y-6 print:hidden">
          {/* Candidate Selection Card */}
          <div className="bg-surface rounded-[1.5rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-6">
            <div className="flex items-center gap-2 mb-4">
              <User size={16} className="text-primary" />
              <h2 className="font-semibold text-text-primary">Candidate</h2>
            </div>
            <CandidateSelector
              candidates={selectableCandidates}
              selectedId={selectedCandidateId}
              onSelect={handleSelectCandidate}
              isLoading={isLoading || isDirectLoading}
            />
          </div>

          {/* Template / Country Selection Card */}
          <div className="bg-surface rounded-[1.5rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-6 space-y-4">
            {isCandidateLockedToCountry && matchedCandidateCountry ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                      <Globe size={15} />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary">
                        Deployment Country
                      </p>
                      <p className="text-sm font-bold text-text-primary">{matchedCandidateCountry.name}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                      {visibleTemplates.length} {visibleTemplates.length === 1 ? 'Agency' : 'Agencies'}
                    </span>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => openAssignTemplatesModal(matchedCandidateCountry)}
                        className="px-2.5 py-1 rounded-lg border border-primary/25 bg-primary/5 text-primary hover:bg-primary/10 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <FolderInput size={13} /> Manage
                      </button>
                    )}
                  </div>
                </div>

                {visibleTemplates.length > 0 ? (
                  <TemplateGrid
                    templates={visibleTemplates}
                    selectedId={selectedTemplateId}
                    onSelect={handleSelectTemplate}
                    title={`Available CV Agencies in ${matchedCandidateCountry.name}`}
                    canManageCountries={isSuperAdmin}
                    countries={countriesList}
                    currentCountryId={matchedCandidateCountry.id}
                    onMoveTemplate={handleMoveTemplateToCountry}
                    movingTemplateId={movingTemplateId}
                  />
                ) : (
                  <div className="py-10 px-4 text-center rounded-xl border border-dashed border-border bg-gray-50/70 space-y-3">
                    <Globe size={28} className="text-text-tertiary mx-auto" />
                    <div>
                      <p className="text-sm font-semibold text-text-primary">
                        No CV templates in {matchedCandidateCountry.name}
                      </p>
                      <p className="text-xs text-text-tertiary mt-1">
                        {isSuperAdmin
                          ? 'Move CV templates into this country to generate CVs for candidates deploying here.'
                          : 'Ask a Super Admin to assign CV templates to this country.'}
                      </p>
                    </div>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => openAssignTemplatesModal(matchedCandidateCountry)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition-colors cursor-pointer"
                      >
                        <Plus size={14} /> Move Templates into {matchedCandidateCountry.name}
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : effectiveCountry ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                  <button
                    type="button"
                    onClick={() => setActiveCountryId(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-white hover:bg-gray-50 text-xs font-semibold text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                  >
                    <ArrowLeft size={14} /> All Countries
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-text-primary flex items-center gap-1.5">
                      <Globe size={15} className="text-primary" />
                      {effectiveCountry.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                      {visibleTemplates.length}
                    </span>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => openAssignTemplatesModal(effectiveCountry)}
                        className="px-2.5 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-white text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                        title="Move existing CV templates into this country"
                      >
                        <FolderInput size={13} /> Move Here
                      </button>
                    )}
                  </div>
                </div>

                {visibleTemplates.length > 0 ? (
                  <TemplateGrid
                    templates={visibleTemplates}
                    selectedId={selectedTemplateId}
                    onSelect={handleSelectTemplate}
                    title={`CV Agencies under ${effectiveCountry.name}`}
                    canManageCountries={isSuperAdmin}
                    countries={countriesList}
                    currentCountryId={effectiveCountry.id}
                    onMoveTemplate={handleMoveTemplateToCountry}
                    movingTemplateId={movingTemplateId}
                  />
                ) : (
                  <div className="py-10 px-4 text-center rounded-xl border border-dashed border-border bg-gray-50/70 space-y-3">
                    <Globe size={28} className="text-text-tertiary mx-auto" />
                    <div>
                      <p className="text-sm font-semibold text-text-primary">
                        No CV templates under {effectiveCountry.name} yet
                      </p>
                      <p className="text-xs text-text-tertiary mt-1">
                        {isSuperAdmin
                          ? 'Move one or more CV agencies into this country using the button below.'
                          : 'No CV templates are currently configured for this country.'}
                      </p>
                    </div>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => openAssignTemplatesModal(effectiveCountry)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition-colors cursor-pointer"
                      >
                        <Plus size={14} /> Move Templates into {effectiveCountry.name}
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe size={16} className="text-primary" />
                    <div>
                      <h2 className="font-semibold text-text-primary">Deployment Countries</h2>
                      <p className="text-xs text-text-tertiary">
                        {selectedCandidate && !candidateCountryRaw
                          ? 'This candidate has no deployment country saved. Select a country to view its CV templates.'
                          : 'Open a country to browse available CV agencies'}
                      </p>
                    </div>
                  </div>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewCountryName('');
                        setNewCountryTemplateIds([]);
                        setCreateCountryOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition-colors shadow-sm cursor-pointer"
                    >
                      <Plus size={14} /> Create Country
                    </button>
                  )}
                </div>

                {isCountriesLoading && countriesList.length === 0 ? (
                  <div className="py-10 flex justify-center">
                    <div className="w-6 h-6 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {countriesList.map((country) => {
                      const assignedTemplates = TEMPLATES.filter((t) =>
                        country.templateIds.some((tid) => tid.toLowerCase() === t.id.toLowerCase())
                      );
                      return (
                        <div
                          key={country.id}
                          onClick={() => setActiveCountryId(country.id)}
                          className="group rounded-2xl border-2 border-border hover:border-primary/50 bg-white hover:bg-primary/[0.02] p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 shadow-sm hover:shadow-md"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                <Globe size={18} />
                              </div>
                              <div className="min-w-0">
                                <p className="font-bold text-text-primary text-sm truncate group-hover:text-primary transition-colors">
                                  {country.name}
                                </p>
                                <p className="text-xs text-text-tertiary">
                                  {assignedTemplates.length} CV {assignedTemplates.length === 1 ? 'Agency' : 'Agencies'}
                                </p>
                              </div>
                            </div>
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

                          <div className="flex flex-wrap gap-1.5">
                            {assignedTemplates.length > 0 ? (
                              <>
                                {assignedTemplates.slice(0, 4).map((t) => (
                                  <span
                                    key={t.id}
                                    className="px-2 py-0.5 rounded-md bg-gray-100 text-text-secondary text-[10px] font-semibold"
                                  >
                                    {t.name}
                                  </span>
                                ))}
                                {assignedTemplates.length > 4 && (
                                  <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-semibold">
                                    +{assignedTemplates.length - 4} more
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-[11px] italic text-text-tertiary">
                                No CV templates assigned yet
                              </span>
                            )}
                          </div>

                          {isSuperAdmin && (
                            <div
                              className="pt-2 border-t border-border/50 flex items-center justify-end"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => openAssignTemplatesModal(country)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                              >
                                <FolderInput size={12} /> Move Templates Into Country
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {isReady && (
              <div className="pt-4 border-t border-border flex justify-end">
                {renderSaveButton()}
              </div>
            )}
          </div>
        </div>

        {/* Right Panel - CV Preview */}
        <div className="xl:col-span-3">
          <div className="bg-surface rounded-[1.5rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-6 sticky top-20">
            <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
              <h2 className="font-semibold text-text-primary">Live CV Layout Preview</h2>
              {isReady && (
                <div className="flex items-center gap-3 print:hidden">
                  <span className="px-2.5 py-0.5 bg-success-light text-green-700 text-xs font-medium rounded-full flex items-center gap-1">
                    <CheckCircle2 size={12} /> Ready
                  </span>
                  {renderSaveButton('sm')}
                </div>
              )}
            </div>

            <div className="border border-border rounded-xl overflow-hidden shadow-inner bg-gray-100 p-4">
              <div className="max-w-[800px] mx-auto shadow-2xl overflow-hidden">
                <div id="cv-print-area" ref={cvRef}>
                  {isWaitingForCandidate ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center bg-white min-h-[700px] print:hidden">
                      <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin mb-4" />
                      <p className="text-sm text-text-secondary">Loading candidate details...</p>
                    </div>
                  ) : candidateWithFullUrls ? (
                    <>
                      {isPreloading ? (
                        <div className="flex flex-col items-center justify-center py-20 text-center bg-white min-h-[700px]">
                          <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin mb-4" />
                          <p className="text-sm text-text-secondary">Loading high-res photos...</p>
                        </div>
                      ) : (
                        <>
                          {selectedTemplateId === 'ussus' && <UssusTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'al-shablan' && <AlShablanTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'al-shablan-2' && <AlShablan2Template candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'alm' && <ALMTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'almala' && <AlmalaTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'arous' && <ArousTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'darbasel' && <DarbaselTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'dubai-daera' && <DubaiDaeraTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'kuwait-daera' && <KuwaitDaeraTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'ka7' && <KA7Template candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'ku2' && <KU2Template candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'ma' && <MATemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'ra' && <RATemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'rs' && <RSTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'vision' && <VisionTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                        </>
                      )}
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-20 text-center bg-white min-h-[700px] print:hidden">
                      <div className="w-20 h-20 rounded-2xl bg-lavender-dark flex items-center justify-center mb-4">
                        <FileText size={32} className="text-primary/40" />
                      </div>
                      <h3 className="text-lg font-medium text-text-primary mb-1">Select a Candidate</h3>
                      <p className="text-sm text-text-tertiary max-w-sm px-10">
                        Choose a candidate from the left to generate their perfect CV template.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Create Country Modal (Super Admin) */}
      {createCountryOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm print:hidden"
          onClick={() => !isCreatingCountry && setCreateCountryOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-gray-50/70">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <Globe size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-text-primary text-base">Create Deployment Country</h3>
                  <p className="text-xs text-text-secondary">Add a new country folder and optionally assign CV templates</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isCreatingCountry && setCreateCountryOpen(false)}
                className="p-1.5 rounded-lg hover:bg-gray-200 text-text-tertiary hover:text-text-primary transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateCountry} className="p-6 space-y-5">
              <div>
                <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">
                  Country Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newCountryName}
                  onChange={(e) => setNewCountryName(e.target.value)}
                  placeholder="e.g. Qatar, Oman, Bahrain, Jordan..."
                  className="w-full px-4 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-2">
                  Move Templates into This Country (Optional)
                </label>
                <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 rounded-xl border border-border bg-gray-50/50">
                  {TEMPLATES.map((t) => {
                    const checked = newCountryTemplateIds.includes(t.id);
                    const currentCountry = templateCountryMap[t.id]?.countryName;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setNewCountryTemplateIds((prev) =>
                            checked ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                          )
                        }
                        className={cn(
                          'flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-all cursor-pointer',
                          checked
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-white text-text-primary hover:border-primary/40'
                        )}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{t.name}</p>
                          {currentCountry && (
                            <p className="text-[10px] text-text-tertiary truncate">Currently: {currentCountry}</p>
                          )}
                        </div>
                        <div
                          className={cn(
                            'w-4 h-4 rounded border flex items-center justify-center shrink-0',
                            checked ? 'bg-primary border-primary text-white' : 'border-gray-300 bg-white'
                          )}
                        >
                          {checked && <Check size={10} strokeWidth={3} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCreateCountryOpen(false)}
                  disabled={isCreatingCountry}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isCreatingCountry || !newCountryName.trim()}>
                  {isCreatingCountry ? 'Creating...' : 'Create Country'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Move / Assign Templates to Country Modal (Super Admin) */}
      {assignModalCountry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm print:hidden"
          onClick={() => !isAssigningTemplates && setAssignModalCountry(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-gray-50/70">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <FolderInput size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-text-primary text-base">
                    Move Templates into {assignModalCountry.name}
                  </h3>
                  <p className="text-xs text-text-secondary">
                    Select any CV templates to move from their current country into {assignModalCountry.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isAssigningTemplates && setAssignModalCountry(null)}
                className="p-1.5 rounded-lg hover:bg-gray-200 text-text-tertiary hover:text-text-primary transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="max-h-80 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {TEMPLATES.map((t) => {
                  const alreadyInTarget = assignModalCountry.templateIds.some(
                    (tid) => tid.toLowerCase() === t.id.toLowerCase()
                  );
                  const checked = assignSelectedTemplates.includes(t.id);
                  const currentCountryName = templateCountryMap[t.id]?.countryName || 'Unassigned';
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={alreadyInTarget}
                      onClick={() =>
                        setAssignSelectedTemplates((prev) =>
                          checked ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                        )
                      }
                      className={cn(
                        'flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-all',
                        alreadyInTarget
                          ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800 opacity-75 cursor-not-allowed'
                          : checked
                          ? 'border-primary bg-primary/10 text-primary cursor-pointer'
                          : 'border-border bg-white text-text-primary hover:border-primary/40 cursor-pointer'
                      )}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{t.name}</p>
                        <p className="text-[10px] text-text-tertiary truncate">
                          {alreadyInTarget ? `Already in ${assignModalCountry.name}` : `In ${currentCountryName}`}
                        </p>
                      </div>
                      <div
                        className={cn(
                          'w-4 h-4 rounded border flex items-center justify-center shrink-0',
                          alreadyInTarget
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : checked
                            ? 'bg-primary border-primary text-white'
                            : 'border-gray-300 bg-white'
                        )}
                      >
                        {(checked || alreadyInTarget) && <Check size={10} strokeWidth={3} />}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAssignModalCountry(null)}
                  disabled={isAssigningTemplates}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={isAssigningTemplates || assignSelectedTemplates.length === 0}
                  onClick={handleAssignMultipleTemplates}
                >
                  {isAssigningTemplates
                    ? 'Moving...'
                    : `Move ${assignSelectedTemplates.length || ''} Template${assignSelectedTemplates.length === 1 ? '' : 's'}`}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 animate-toast print:hidden">
          <div className={`flex items-center gap-3 ${toastType === 'error' ? 'bg-red-600' : 'bg-gray-900'} text-white px-5 py-3 rounded-xl shadow-2xl`}>
            <CheckCircle2 size={18} className={toastType === 'error' ? 'text-red-200' : 'text-success'} />
            <span className="text-sm font-medium">{toast}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CVGeneratorPage() {
  return (
    <React.Suspense fallback={<div className="p-10 flex justify-center"><div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" /></div>}>
      <CVGeneratorContent />
    </React.Suspense>
  );
}
