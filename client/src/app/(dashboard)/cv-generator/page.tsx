'use client';

import React, { useState, useRef } from 'react';
import { api } from '@/lib/api';
import { useSearchParams, useRouter } from 'next/navigation';
import { DownloadFormat, Candidate } from '@/types';
import CandidateSelector from '@/components/cv-generator/CandidateSelector';
import { cn, getFileUrl } from '@/lib/utils';
import { FileText, CheckCircle2, User, Download, ChevronDown, FileDown, Image as ImageIcon, Camera, ArrowLeft } from 'lucide-react';
import TemplateGrid from '@/components/cv-generator/TemplateGrid';
import ALMTemplate from '@/components/cv/templates/ALMTemplate';
import AlmalaTemplate from '@/components/cv/templates/AlmalaTemplate';
import ArousTemplate from '@/components/cv/templates/ArousTemplate';
import DarbaselTemplate from '@/components/cv/templates/DarbaselTemplate';
import KuwaitDaeraTemplate from '@/components/cv/templates/KuwaitDaeraTemplate';
import KA7Template from '@/components/cv/templates/KA7Template';
import KU2Template from '@/components/cv/templates/KU2Template';
import MATemplate from '@/components/cv/templates/MATemplate';
import RATemplate from '@/components/cv/templates/RATemplate';
import AlShablanTemplate from '@/components/cv/templates/AlShablanTemplate';
import UssusTemplate from '@/components/cv/templates/UssusTemplate';
import VisionTemplate from '@/components/cv/templates/VisionTemplate';
import { generateAlShablanNativeDocx, generateUssusNativeDocx } from '@/lib/docxGenerators';
import Button from '@/components/ui/Button';

const TEMPLATES: any[] = [
  { id: 'ussus', name: 'USSUS', category: 'minimal', description: 'USSUS template layout', thumbnail: '/Ussus.png' },
  { id: 'al-shablan', name: 'AL-Shablan', category: 'elegant', description: 'AL-Shablan template layout', thumbnail: '/Al-shablan.png' },
  { id: 'alm', name: 'ALMERSAH', category: 'classic', description: 'Standard ALMERSAH CV layout', thumbnail: '/Almersah-header.png' },
  { id: 'almala', name: 'ALMALA', category: 'classic', description: 'Standard ALMALA CV layout', thumbnail: '/almala-header.png' },
  { id: 'arous', name: 'AROUS', category: 'classic', description: 'Standard AROUS CV layout', thumbnail: '/AROUS-Header.jpg' },
  { id: 'darbasel', name: 'Darbasel', category: 'classic', description: 'Standard Dar Basel CV layout', thumbnail: '/Derbasil-Background.png' },
  { id: 'kuwait-daera', name: 'Kuwait Daera', category: 'classic', description: 'Standard Kuwait Daera CV layout', thumbnail: '/header.png' },
  { id: 'ka7', name: 'KA-7 Layout', category: 'professional', description: 'KA-7 template format', thumbnail: '/KA-7.png' },
  { id: 'ku2', name: 'KU-2 Format', category: 'minimal', description: 'Clean KU-2 design', thumbnail: '/KU2.png' },
  { id: 'ma', name: 'MA Standard', category: 'modern', description: 'Modern MA CV style', thumbnail: '/MA.png' },
  { id: 'ra', name: 'RA Custom', category: 'elegant', description: 'Elegant RA layout', thumbnail: '/RA-1.png' },
  { id: 'vision', name: 'Vision Layout', category: 'elegant', description: 'Premium dual-page layout', thumbnail: '/vision-header.png' },
];

import { useCandidates } from '@/hooks/useCandidates';
import { authClient } from '@/lib/auth-client';
import { useQueryClient } from '@tanstack/react-query';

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

  const visibleTemplates = React.useMemo(() => {
    return TEMPLATES;
  }, []);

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

  // Pre-select existing template when candidate already has a saved CV, without overwriting manual clicks
  React.useEffect(() => {
    if (!selectedCandidateId) return;
    if (userPickedTemplateRef.current) return;

    const existingCv = generatedCvs.find((cv) => cv.candidateId === selectedCandidateId);
    const savedTmpl = (existingCv?.templateId || selectedCandidate?.latestCVTemplate || '')
      .replace(/^tmpl-/i, '')
      .toLowerCase();

    if (savedTmpl && TEMPLATES.some((t) => t.id === savedTmpl)) {
      if (syncedCandidateTemplateRef.current !== `${selectedCandidateId}:${savedTmpl}`) {
        syncedCandidateTemplateRef.current = `${selectedCandidateId}:${savedTmpl}`;
        setSelectedTemplateId(savedTmpl);
      }
    } else if (syncedCandidateTemplateRef.current === null) {
      syncedCandidateTemplateRef.current = `${selectedCandidateId}:default`;
      setSelectedTemplateId('al-shablan');
    }
  }, [selectedCandidateId, generatedCvs, selectedCandidate?.latestCVTemplate]);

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

  const isReady = selectedCandidate !== null;
  const isWaitingForCandidate = Boolean(selectedCandidateId) && !selectedCandidate && (isLoading || isDirectLoading);

  const renderSaveButton = (size: 'sm' | 'md' = 'md') => (
    <Button
      onClick={handleSave}
      size={size}
      className="flex items-center gap-2"
      disabled={isDownloading}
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

          {/* Template Selection Card */}
          <div className="bg-surface rounded-[1.5rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-6 space-y-4">
            <TemplateGrid
              templates={visibleTemplates}
              selectedId={selectedTemplateId}
              onSelect={handleSelectTemplate}
            />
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
                          {selectedTemplateId === 'alm' && <ALMTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'almala' && <AlmalaTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'arous' && <ArousTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'darbasel' && <DarbaselTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'kuwait-daera' && <KuwaitDaeraTemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'ka7' && <KA7Template candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'ku2' && <KU2Template candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'ma' && <MATemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
                          {selectedTemplateId === 'ra' && <RATemplate candidate={candidateWithFullUrls as any} facePhoto={facePhotoB64} fullBodyPhoto={fullBodyPhotoB64} />}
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
