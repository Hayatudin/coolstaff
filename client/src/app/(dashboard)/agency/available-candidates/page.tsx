'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Search, 
  RotateCcw, 
  Eye, 
  Check, 
  X, 
  Loader2, 
  User, 
  Video, 
  FileText, 
  Image as ImageIcon,
  Download,
  ChevronDown,
  FileDown
} from 'lucide-react';
import { api } from '@/lib/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getFileUrl, convertImageToBase64 } from '@/lib/utils';
import {
  buildCvFileName,
  dataUrlToBlob,
  downloadCvWithVideo,
  FAST_ZIP_FILE_OPTIONS,
  FAST_ZIP_GENERATE_OPTIONS,
  fetchCandidateVideoAsset,
  inlineOffscreenElementImages,
  preloadCandidateBatchImages,
} from '@/lib/cvDownload';
import CvDownloadOptionModal, { CvDownloadPromptState } from '@/components/modals/CvDownloadOptionModal';
import { Candidate } from '@/types';
import { useSession } from '@/lib/auth-client';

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
  { id: 'ussus', name: 'USSUS', component: UssusTemplate },
  { id: 'al-shablan', name: 'AL-Shablan', component: AlShablanTemplate },
  { id: 'al-shablan-2', name: 'AL-Shablan 2', component: AlShablan2Template },
  { id: 'alm', name: 'ALMERSAH', component: ALMTemplate },
  { id: 'almala', name: 'ALMALA', component: AlmalaTemplate },
  { id: 'arous', name: 'AROUS', component: ArousTemplate },
  { id: 'darbasel', name: 'Darbasel', component: DarbaselTemplate },
  { id: 'dubai-daera', name: 'Dubai Daera', component: DubaiDaeraTemplate },
  { id: 'kuwait-daera', name: 'Kuwait Daera', component: KuwaitDaeraTemplate },
  { id: 'ka7', name: 'KAAFAAT', component: KA7Template },
  { id: 'ku2', name: 'KHUZAM', component: KU2Template },
  { id: 'ma', name: 'MA Standard', component: MATemplate },
  { id: 'ra', name: 'RAYAAT', component: RATemplate },
  { id: 'rs', name: 'RS', component: RSTemplate },
  { id: 'vision', name: 'Vision Layout', component: VisionTemplate },
];

const AGENCY_MAP: Record<string, string> = {
  'ussus': 'USSUS',
  'al-shablan': 'AL-Shablan',
  'al-shablan-2': 'AL-Shablan 2',
  'alm': 'ALMERSAH',
  'almala': 'ALMALA',
  'arous': 'AROUS',
  'darbasel': 'Darbasel',
  'dubai-daera': 'Dubai Daera',
  'kuwait-daera': 'Kuwait Daera',
  'ka7': 'KAAFAAT',
  'ku2': 'KHUZAM',
  'ma': 'MA Standard',
  'ra': 'RAYAAT',
  'rs': 'RS',
  'vision': 'Vision Layout',
};

interface AvailableCandidate {
  id: string;
  givenNames: string;
  surname: string;
  passportNumber: string;
  religion: string | null;
  job: string | null;
  dateOfBirth: string | null;
  videoUrl: string | null;
  allowVideo?: boolean;
  latestCVTemplate: string | null;
  broker: { name: string } | null;
  agency?: string | null;
  registeredAt?: string | null;
  facePhotoUrl?: string | null;
  fullBodyPhotoUrl?: string | null;
  passportImageUrl?: string | null;
  nationality?: string | null;
  educationLevel?: string | null;
  maritalStatus?: string | null;
  workExperience?: any;
  skills?: any;
  city?: string | null;
  gender?: string | null;
}

const SKILL_TAGS = ['WASH & IRON', 'BABY SITTING', 'COOKING', 'CLEANING', 'DRIVING'];

const getCandidateAgencyName = (c: AvailableCandidate) => {
  const rawAgency = c.latestCVTemplate?.replace('tmpl-', '').toLowerCase() || c.agency?.toLowerCase() || '';
  return AGENCY_MAP[rawAgency] || rawAgency.toUpperCase() || '—';
};

const getVisiblePages = (current: number, total: number) => {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 3) return [1, 2, 3, 4, '...', total];
  if (current >= total - 2) return [1, '...', total - 3, total - 2, total - 1, total];
  return [1, '...', current - 1, current, current + 1, '...', total];
};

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

// Safe skills array parser
const getSkillsArray = (skills: any): string[] => {
  if (!skills) return [];
  if (Array.isArray(skills)) return skills.map(String);
  if (typeof skills === 'string') {
    try {
      const parsed = JSON.parse(skills);
      if (Array.isArray(parsed)) return parsed.map(String);
      return [skills];
    } catch {
      return skills.split(',').map(s => s.trim()).filter(Boolean);
    }
  }
  return [];
};

// Skills matcher helper
const matchesSkill = (candidateSkills: string[], skillName: string): boolean => {
  const normalized = skillName.toLowerCase();
  if (normalized === 'wash & iron') {
    return candidateSkills.some(s => {
      const l = s.toLowerCase();
      return l.includes('wash') || l.includes('iron') || l.includes('laundry');
    });
  }
  if (normalized === 'baby sitting') {
    return candidateSkills.some(s => {
      const l = s.toLowerCase();
      return l.includes('baby') || l.includes('sitting') || l.includes('child') || l.includes('kid');
    });
  }
  if (normalized === 'cooking') {
    return candidateSkills.some(s => {
      const l = s.toLowerCase();
      return l.includes('cook');
    });
  }
  if (normalized === 'cleaning') {
    return candidateSkills.some(s => {
      const l = s.toLowerCase();
      return l.includes('clean');
    });
  }
  if (normalized === 'driving') {
    return candidateSkills.some(s => {
      const l = s.toLowerCase();
      return l.includes('driv');
    });
  }
  return candidateSkills.some(s => s.toLowerCase().includes(normalized));
};

const getExperienceDisplay = (workExperience: any): string => {
  const exps = Array.isArray(workExperience) ? workExperience : [];
  if (exps.length === 0) {
    return 'First-Timer (جديد)';
  }
  return 'Experienced';
};

export default function AvailableCandidatesPage() {
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const userRole = ((session?.user as any)?.role ?? 'user') as string;

  // Agency-only page: the server returns the candidates in this agency's CV template
  // that are currently in the "New" category on the Generated CVs page.
  const { data: agencyCandidatesData, isLoading: isQueryLoading, refetch: refetchAgencyCandidates } = useQuery({
    queryKey: ['agency-available-candidates'],
    queryFn: async () => {
      const res = await api('/api/agency/available-candidates', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to fetch candidates');
      return await res.json();
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const [candidates, setCandidates] = useState<AvailableCandidate[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (agencyCandidatesData) {
      setCandidates(agencyCandidatesData);
      setError(null);
    }
  }, [agencyCandidatesData]);

  const isLoading = isQueryLoading && candidates.length === 0;

  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 9;

  // Search and Filter States
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Input states for filters (applied immediately)
  const [inputMinAge, setInputMinAge] = useState('');
  const [inputMaxAge, setInputMaxAge] = useState('');
  const [inputReligion, setInputReligion] = useState('all');
  const [inputExperience, setInputExperience] = useState('all');
  const [inputEducation, setInputEducation] = useState('all');
  const [inputMaritalStatus, setInputMaritalStatus] = useState('all');
  const [inputCity, setInputCity] = useState('all');
  const [inputSkills, setInputSkills] = useState<string[]>([]);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [inputGender, setInputGender] = useState('all');
  const [inputJob, setInputJob] = useState('all');

  // Selection state
  const [isSelectingId, setIsSelectingId] = useState<string | null>(null);
  const [selectedCheckboxes, setSelectedCheckboxes] = useState<Set<string>>(new Set());

  // Bulk Download States
  const [downloadAllOpen, setDownloadAllOpen] = useState(false);
  const [downloadOptionPrompt, setDownloadOptionPrompt] = useState<CvDownloadPromptState | null>(null);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [renderingCandidates, setRenderingCandidates] = useState<any[]>([]);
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

  // Video modal state
  const [playVideoUrl, setPlayVideoUrl] = useState<string | null>(null);

  // Full Image Modal State
  const [previewFullImageUrl, setPreviewFullImageUrl] = useState<string | null>(null);

  // CV Preview States
  const [previewCv, setPreviewCv] = useState<{ candidate: Candidate; templateId: string } | null>(null);
  const [loadingCvId, setLoadingCvId] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const cvRenderRef = useRef<HTMLDivElement>(null);
  const [dlFaceB64, setDlFaceB64] = useState<string | null>(null);
  const [dlBodyB64, setDlBodyB64] = useState<string | null>(null);
  const [isDlPreloading, setIsDlPreloading] = useState(false);
  const [bulkB64Images, setBulkB64Images] = useState<Record<string, { face: string | null; body: string | null }>>({});

  // Dynamically compute unique filters from candidates list
  const uniqueReligions = useMemo(() => {
    const religions = new Set<string>();
    candidates.forEach(c => {
      if (c.religion) {
        const rel = c.religion.trim().toLowerCase();
        if (rel === 'non muslim' || rel === 'non-muslim') {
          religions.add('Non Muslim');
        } else {
          const clean = c.religion.trim();
          religions.add(clean.charAt(0).toUpperCase() + clean.slice(1));
        }
      }
    });
    return Array.from(religions).sort();
  }, [candidates]);

  const uniqueMaritalStatuses = useMemo(() => {
    const status = new Set<string>();
    candidates.forEach(c => {
      if (c.maritalStatus) {
        const clean = c.maritalStatus.trim();
        status.add(clean.charAt(0).toUpperCase() + clean.slice(1));
      }
    });
    return Array.from(status).sort();
  }, [candidates]);

  const uniqueCities = useMemo(() => {
    const cities = new Set<string>();
    candidates.forEach(c => {
      if (c.city) {
        const clean = c.city.trim();
        cities.add(clean.charAt(0).toUpperCase() + clean.slice(1));
      }
    });
    return Array.from(cities).sort();
  }, [candidates]);

  const uniqueJobs = useMemo(() => {
    const jobs = new Set<string>();
    candidates.forEach(c => {
      if (c.job && c.job.trim()) jobs.add(c.job.trim());
    });
    return Array.from(jobs).sort();
  }, [candidates]);

  // Helper to calculate candidate age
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

  const handlePreviewCV = async (id: string, templateId: string) => {
    setLoadingCvId(id);
    try {
      const res = await api(`/api/candidates/${id}`);
      if (!res.ok) throw new Error('Failed to fetch candidate details');
      const details = await res.json();
      setPreviewCv({
        candidate: details,
        templateId: templateId.replace('tmpl-', '').toLowerCase()
      });
    } catch (err) {
      console.error(err);
      alert('Failed to load candidate CV information.');
    } finally {
      setLoadingCvId(null);
    }
  };

  const handleDownloadCV = async (format: 'pdf' | 'jpg' | 'doc', includeVideoOverride?: boolean) => {
    if (!previewCv) return;
    if (isDlPreloading) {
      alert("Preloading CV images... Please try again in a moment.");
      return;
    }

    const executeSingle = async (includeVideo: boolean) => {
    const resolvedTemplateId = (previewCv.templateId || (previewCv.candidate as any).latestCVTemplate || 'alm').replace(/^tmpl-/i, '');
    const safeName = buildCvFileName({
      candidate: previewCv.candidate,
      templateLabel: resolvedTemplateId.toUpperCase(),
    });
    
    setIsDownloading(true);
    try {
      if (format === 'doc') {
        const payload = {
          candidateId: previewCv.candidate.id,
          templateId: `tmpl-${resolvedTemplateId}`,
          format: 'doc',
          deadline: (previewCv.candidate as any).cvDeadline || new Date().toISOString().split('T')[0],
          facePhoto: getFileUrl(previewCv.candidate.facePhotoUrl || previewCv.candidate.passportImageUrl),
          fullBodyPhoto: getFileUrl(previewCv.candidate.fullBodyPhotoUrl || previewCv.candidate.facePhotoUrl || previewCv.candidate.passportImageUrl)
        };
        const response = await api('/api/cv/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error('DOCX export failed');
        const blob = await response.blob();
        await downloadCvWithVideo({
          cvBlob: blob,
          baseFileName: safeName,
          cvExtension: 'docx',
          candidate: previewCv.candidate,
          includeVideo,
        });
      } else if (format === 'pdf' || format === 'jpg') {
        const el = cvRenderRef.current;
        if (!el) throw new Error('Target element not rendered');
        
        const htmlToImage = (await import('html-to-image'));
        const { default: jsPDF } = (await import('jspdf'));
        
        const origH = el.style.height;
        const origO = el.style.overflow;
        el.style.height = 'auto';
        el.style.overflow = 'visible';

        const dataUrl = await htmlToImage.toJpeg(el, { 
          quality: 0.95, 
          backgroundColor: '#ffffff', 
          pixelRatio: 1.5,
          fontEmbedCSS: '',
          imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
        });
        el.style.height = origH;
        el.style.overflow = origO;

        if (format === 'jpg') {
          await downloadCvWithVideo({
            cvBlob: dataUrlToBlob(dataUrl),
            baseFileName: safeName,
            cvExtension: 'jpg',
            candidate: previewCv.candidate,
            includeVideo,
          });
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
          await downloadCvWithVideo({
            cvBlob: pdf.output('blob'),
            baseFileName: safeName,
            cvExtension: 'pdf',
            candidate: previewCv.candidate,
            includeVideo,
          });
        }
      }
    } catch (err) {
      console.error('Download failed:', err);
      alert('Failed to download CV file.');
    } finally {
      setIsDownloading(false);
    }
    };

    if (typeof includeVideoOverride === 'boolean') {
      await executeSingle(includeVideoOverride);
      return;
    }

    const given = previewCv.candidate?.passportData?.givenNames || (previewCv.candidate as any)?.givenNames || '';
    const sur = previewCv.candidate?.passportData?.surname || (previewCv.candidate as any)?.surname || '';
    setDownloadOptionPrompt({
      format,
      candidateName: `${given} ${sur}`.trim() || undefined,
      count: 1,
      onConfirm: (includeVideo) => { void executeSingle(includeVideo); },
    });
  };

  // Bulk ZIP CV download handler
  const handleBulkDownload = async (format: 'pdf' | 'jpg' | 'doc', includeVideoOverride?: boolean) => {
    const selectedIds = Array.from(selectedCheckboxes);
    if (selectedIds.length === 0) return;

    const executeBulk = async (includeVideo: boolean) => {
    setIsDownloadingAll(true);
    setDownloadAllOpen(false);
    isCancelledRef.current = false;

    setDownloadTask({
      type: 'bulk',
      format,
      includeVideo,
      progress: 0,
      total: selectedIds.length,
      status: 'pending',
      message: 'Initializing bulk export...',
      candidateIds: selectedIds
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
          body: JSON.stringify({ candidateIds: selectedIds, format, includeVideo })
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
        a.download = `Available_Candidates_CVs_DOC.zip`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { document.body.removeChild(a); window.URL.revokeObjectURL(url); }, 2000);
        setDownloadTask(prev => prev ? { ...prev, progress: selectedIds.length, status: 'complete', message: 'Download complete!' } : null);
      } else {
        // PDF and JPG format download via optimized client zipping
        setDownloadTask(prev => prev ? { ...prev, status: 'processing', message: 'Fetching candidate details in batch...' } : null);
        const batchRes = await api('/api/cv/candidates-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ candidateIds: selectedIds })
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
            const element = document.getElementById(`bulk-render-${candidate.id}`);
            if (!element) return;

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

            setDownloadTask(prev => {
              if (!prev) return null;
              const nextProgress = Math.min(prev.progress + 1, prev.total);
              return {
                ...prev,
                progress: nextProgress,
                status: 'processing',
                message: `Rendering CVs: ${nextProgress}/${prev.total}`
              };
            });
          }));
        }

        if (isCancelledRef.current) throw new Error('Cancelled');
        setRenderingCandidates([]);
        setDownloadTask(prev => prev ? { ...prev, status: 'generating_zip', message: 'Generating ZIP file...' } : null);
        const zipBlob = await zip.generateAsync(FAST_ZIP_GENERATE_OPTIONS);
        
        if (isCancelledRef.current) throw new Error('Cancelled');
        const url = window.URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Available_Candidates_CVs_${format.toUpperCase()}.zip`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { document.body.removeChild(a); window.URL.revokeObjectURL(url); }, 2000);
        setDownloadTask(prev => prev ? { ...prev, status: 'complete', message: 'Download complete!' } : null);

        // Update cvDownloaded status on server
        await api('/api/candidates/bulk-cv-downloaded', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ candidateIds: selectedIds, cvDownloaded: true }),
        });
      }

      // Local state updates
      setCandidates(prev => prev.map(c => selectedIds.includes(c.id) ? { ...c, cvDownloaded: true } : c));
      setSelectedCheckboxes(new Set());
    } catch (err: any) {
      console.error(err);
      if (isCancelledRef.current || err.message === 'Cancelled') {
        setDownloadTask(prev => prev ? { ...prev, status: 'cancelled', message: 'Download cancelled.' } : null);
      } else {
        alert(err.message || 'Failed to download CVs');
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
      count: selectedIds.length,
      onConfirm: (includeVideo) => { void executeBulk(includeVideo); },
    });
  };

  // Fetch candidates from /api/agency/available-candidates
  const fetchCandidates = async () => {
    try {
      await refetchAgencyCandidates();
    } catch (err: any) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchCandidates();
  }, []);

  useEffect(() => {
    const handleRefresh = () => {
      queryClient.invalidateQueries({ queryKey: ['agency-available-candidates'] });
      refetchAgencyCandidates();
    };
    window.addEventListener('app-refresh', handleRefresh);
    return () => window.removeEventListener('app-refresh', handleRefresh);
  }, [queryClient, refetchAgencyCandidates]);
  // Pre-load images as Base64 for the single previewing/downloading CV
  useEffect(() => {
    if (!previewCv) {
      setDlFaceB64(null);
      setDlBodyB64(null);
      setIsDlPreloading(false);
      return;
    }

    let active = true;
    (async () => {
      setIsDlPreloading(true);
      const faceUrl = previewCv.candidate.facePhotoUrl || previewCv.candidate.passportImageUrl;
      const bodyUrl = previewCv.candidate.fullBodyPhotoUrl || previewCv.candidate.facePhotoUrl || previewCv.candidate.passportImageUrl;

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
  }, [previewCv]);

  // Handle Select Candidate
  const handleSelectCandidate = async (id: string) => {
    if (!confirm('Are you sure you want to select this candidate? This will notify the super admin.')) return;
    setIsSelectingId(id);
    try {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['agency-available-candidates'] }),
        queryClient.cancelQueries({ queryKey: ['agency-contracts'] }),
      ]);

      const res = await api(`/api/agency/candidates/${id}/select`, {
        method: 'POST'
      });
      if (!res.ok) throw new Error('Failed to select candidate');

      queryClient.setQueriesData({ queryKey: ['agency-available-candidates'] }, (old: any) =>
        Array.isArray(old) ? old.filter((c: any) => c.id !== id) : old
      );

      // Remove candidate from available list
      setCandidates(prev => prev.filter(c => c.id !== id));
      setSelectedCheckboxes(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });

      // Mark Contracts stale so it refreshes lazily when opened without hammering slow networks now
      await queryClient.invalidateQueries({ queryKey: ['agency-contracts'], refetchType: 'none' });

      alert('Candidate successfully selected! The candidate has been moved to the Contracts page.');
    } catch (err: any) {
      alert(err.message || 'Failed to select candidate.');
    } finally {
      setIsSelectingId(null);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchQuery(searchInput.trim());
    setCurrentPage(1);
  };

  // Reset page number when any filter updates
  useEffect(() => {
    setCurrentPage(1);
  }, [searchInput, inputMinAge, inputMaxAge, inputReligion, inputExperience, inputEducation, inputMaritalStatus, inputCity, inputSkills, sortOrder, inputGender, inputJob]);

  const toggleSkillTag = (skill: string) => {
    setInputSkills(prev => {
      if (prev.includes(skill)) {
        return prev.filter(s => s !== skill);
      } else {
        return [...prev, skill];
      }
    });
  };

  const handleClearFilters = () => {
    setInputMinAge('');
    setInputMaxAge('');
    setInputReligion('all');
    setInputExperience('all');
    setInputEducation('all');
    setInputMaritalStatus('all');
    setInputCity('all');
    setInputSkills([]);
    setInputGender('all');
    setInputJob('all');
    setSearchInput('');
    setSearchQuery('');
    setCurrentPage(1);
  };

  // Toggle single checkbox
  const handleToggleCheckbox = (id: string) => {
    setSelectedCheckboxes(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Select all visible candidates
  const handleSelectAll = () => {
    const allIds = filteredCandidates.map(c => c.id);
    setSelectedCheckboxes(new Set(allIds));
  };

  // Unselect all
  const handleUnselectAll = () => {
    setSelectedCheckboxes(new Set());
  };

  // Memoized filtered candidates list (Applied immediately)
  const filteredCandidates = useMemo(() => {
    return candidates.filter(c => {
      // 1. Text Search
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const fullName = `${c.givenNames} ${c.surname}`.toLowerCase();
        const matchesName = fullName.includes(query);
        const matchesPassport = c.passportNumber.toLowerCase().includes(query);
        if (!matchesName && !matchesPassport) return false;
      }

      // 2. Age Range Filters
      if (inputMinAge || inputMaxAge) {
        const age = getAge(c.dateOfBirth);
        if (age === null) return false;
        if (inputMinAge && age < parseInt(inputMinAge)) return false;
        if (inputMaxAge && age > parseInt(inputMaxAge)) return false;
      }

      // 3. Religion Filter (merges non-muslim variants)
      if (inputReligion !== 'all') {
        const candRel = c.religion ? c.religion.trim().toLowerCase() : '';
        const filterRel = inputReligion.toLowerCase().trim().replace('-', ' ');
        
        if (filterRel === 'non muslim') {
          if (candRel === 'muslim' || candRel === 'islam' || candRel === '') {
            return false;
          }
        } else {
          if (candRel !== filterRel) {
            return false;
          }
        }
      }

      // 4. Experience Filter
      if (inputExperience !== 'all') {
        const exps = Array.isArray(c.workExperience) ? c.workExperience : [];
        if (inputExperience === 'first-timer' && exps.length > 0) {
          return false;
        }
        if (inputExperience === 'experienced' && exps.length === 0) {
          return false;
        }
      }

      // 5. Education Filter (consolidated into High School [incl. Preparatory] and Primary School)
      if (inputEducation !== 'all') {
        const rawEdu = (c.educationLevel || '').trim().toLowerCase();
        if (!rawEdu) return false;
        const eduParts = rawEdu.split(',').map(p => p.trim().replace(/\s+/g, ' ')).filter(Boolean);
        if (inputEducation === 'high school') {
          const isHighOrPrep = eduParts.some(
            p =>
              p.includes('high school') ||
              p.includes('highschool') ||
              p.includes('preparatory') ||
              p.includes('secondary')
          );
          if (!isHighOrPrep) return false;
        } else if (inputEducation === 'primary school') {
          const isPrimary = eduParts.some(
            p => p === 'primary' || p.includes('primary') || p.includes('elementary')
          );
          if (!isPrimary) return false;
        }
      }

      // 6. Marital Status Filter
      if (inputMaritalStatus !== 'all') {
        if (!c.maritalStatus || c.maritalStatus.toLowerCase() !== inputMaritalStatus.toLowerCase()) {
          return false;
        }
      }

      // City Filter
      if (inputCity !== 'all') {
        if (!c.city || c.city.toLowerCase() !== inputCity.toLowerCase()) {
          return false;
        }
      }

      // Job Title Filter
      if (inputJob !== 'all') {
        if (!c.job || c.job.trim().toLowerCase() !== inputJob.toLowerCase()) {
          return false;
        }
      }

      // 7. Skills Tag Filter
      if (inputSkills.length > 0) {
        const candidateSkills = getSkillsArray(c.skills);
        const matchesAllSkills = inputSkills.every(skill => matchesSkill(candidateSkills, skill));
        if (!matchesAllSkills) return false;
      }

      // Gender Filter
      if (inputGender !== 'all') {
        const candGender = c.gender ? c.gender.trim().toLowerCase() : '';
        const normalizedFilter = inputGender.toLowerCase();
        if (normalizedFilter === 'male') {
          if (candGender !== 'male' && candGender !== 'm') return false;
        } else if (normalizedFilter === 'female') {
          if (candGender !== 'female' && candGender !== 'f') return false;
        }
      }

      return true;
    }).sort((a, b) => {
      const dateA = a.registeredAt ? new Date(a.registeredAt).getTime() : 0;
      const dateB = b.registeredAt ? new Date(b.registeredAt).getTime() : 0;
      if (sortOrder === 'newest') {
        return dateB - dateA;
      } else {
        return dateA - dateB;
      }
    });
  }, [candidates, searchQuery, inputMinAge, inputMaxAge, inputReligion, inputExperience, inputEducation, inputMaritalStatus, inputCity, inputJob, inputSkills, sortOrder, inputGender]);

  // Pagination calculations
  const totalPages = Math.ceil(filteredCandidates.length / ITEMS_PER_PAGE);
  const paginatedCandidates = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredCandidates.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredCandidates, currentPage]);

  return (
    <div className="space-y-6 animate-fade-in pb-16">
      {/* Hidden container for optimized bulk rendering */}
      <div style={{ position: 'fixed', top: -9999, left: -9999, width: '210mm', zIndex: -1 }}>
        {renderingCandidates.map(c => {
          const firstCv = c.generatedCVs?.[0];
          const rawTemplateId = firstCv ? (typeof firstCv === 'string' ? firstCv : firstCv.templateId) : (c.latestCVTemplate || 'alm');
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
      
      {/* Upper header segment */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <User size={22} />
            </div>
            Available Candidates
          </h1>
          <p className="text-text-secondary text-sm font-medium mt-1">Sourced candidates with generated CVs awaiting selection.</p>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-center gap-3 p-4 bg-red-50 border border-red-200 text-red-700 rounded-3xl text-sm font-semibold animate-fade-in shadow-sm">
          <X className="w-5 h-5 shrink-0 text-red-600" />
          <div>
            <p className="font-extrabold text-red-800">Error Loading Candidates</p>
            <p className="text-xs text-red-600/90 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Search Input and Sort Control */}
      <div className="flex flex-col xl:flex-row xl:items-center gap-4 bg-white/60 backdrop-blur-md p-4 rounded-3xl border border-white/20 shadow-sm">
        <form onSubmit={handleSearch} className="flex-1 flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input 
              type="text" 
              placeholder="Search by Name or Passport Number..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200/80 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all font-medium"
            />
          </div>
          <button 
            type="submit"
            className="px-6 py-3 bg-[#00A4EF] hover:bg-[#0089c8] text-white text-sm font-bold rounded-2xl shadow-sm hover:shadow transition-all shrink-0 active:scale-95 cursor-pointer"
          >
            Search
          </button>
        </form>
        
        <div className="flex items-center gap-3 shrink-0 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-2 bg-white px-4 py-3 rounded-2xl border border-gray-200">
            <span className="text-xs font-black text-text-secondary">Sort:</span>
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
              className="bg-transparent text-xs font-bold text-text-primary focus:outline-none cursor-pointer border-0 p-0 pr-6"
            >
              <option value="newest">New to Old</option>
              <option value="oldest">Old to New</option>
            </select>
          </div>
        </div>
      </div>

      {/* Filters Panel */}
      <div className="flex flex-col gap-3 bg-white/80 backdrop-blur-md p-5 rounded-3xl border border-white/20 shadow-sm">
        {/* Line 1: Age interval and Dropdowns */}
        <div className="flex flex-wrap items-center gap-3.5">
          {/* Age Bounds */}
          <div className="flex items-center gap-2 text-xs font-black text-slate-650">
            <span>Age:</span>
            <input
              type="number"
              placeholder="Min"
              value={inputMinAge}
              onChange={(e) => setInputMinAge(e.target.value)}
              className="w-16 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#00A4EF]/20 text-center"
            />
            <span className="text-slate-400 font-medium">to</span>
            <input
              type="number"
              placeholder="Max"
              value={inputMaxAge}
              onChange={(e) => setInputMaxAge(e.target.value)}
              className="w-16 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#00A4EF]/20 text-center"
            />
          </div>

          {/* Religion Select */}
          <select
            value={inputReligion}
            onChange={(e) => setInputReligion(e.target.value)}
            className="bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#00A4EF]/20 cursor-pointer"
          >
            <option value="all">All religions</option>
            {uniqueReligions.map((r) => (
              <option key={r} value={r.toLowerCase()}>
                {r}
              </option>
            ))}
          </select>

          {/* Job Title Select */}
          <select
            value={inputJob}
            onChange={(e) => setInputJob(e.target.value)}
            className="bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#00A4EF]/20 cursor-pointer"
          >
            <option value="all">All job titles</option>
            {uniqueJobs.map((j) => (
              <option key={j} value={j.toLowerCase()}>
                {j}
              </option>
            ))}
          </select>

          {/* Gender Select */}
          <select
            value={inputGender}
            onChange={(e) => setInputGender(e.target.value)}
            className="bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#00A4EF]/20 cursor-pointer"
          >
            <option value="all">All genders</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>

          {/* Experience Select */}
          <select
            value={inputExperience}
            onChange={(e) => setInputExperience(e.target.value)}
            className="bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#00A4EF]/20 cursor-pointer"
          >
            <option value="all">All experience</option>
            <option value="first-timer">First-Timer</option>
            <option value="experienced">Experienced</option>
          </select>

          {/* Education Select */}
          <select
            value={inputEducation}
            onChange={(e) => setInputEducation(e.target.value)}
            className="bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#00A4EF]/20 cursor-pointer"
          >
            <option value="all">All Education</option>
            <option value="high school">High School</option>
            <option value="primary school">Primary School</option>
          </select>

          {/* Marital Status Select */}
          <select
            value={inputMaritalStatus}
            onChange={(e) => setInputMaritalStatus(e.target.value)}
            className="bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#00A4EF]/20 cursor-pointer"
          >
            <option value="all">All marital status</option>
            {uniqueMaritalStatuses.map((s) => (
              <option key={s} value={s.toLowerCase()}>
                {s}
              </option>
            ))}
          </select>

          {/* City Select */}
          <select
            value={inputCity}
            onChange={(e) => setInputCity(e.target.value)}
            className="bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#00A4EF]/20 cursor-pointer"
          >
            <option value="all">All cities</option>
            {uniqueCities.map((city) => (
              <option key={city} value={city.toLowerCase()}>
                {city}
              </option>
            ))}
          </select>
        </div>

        {/* Line 2: Skills and Clear button */}
        <div className="flex flex-wrap items-center gap-3.5 mt-2 pt-3 border-t border-dashed border-gray-150/80">
          <span className="text-xs font-black text-slate-650">Skills:</span>
          <div className="flex flex-wrap gap-2">
            {SKILL_TAGS.map((skill) => {
              const active = inputSkills.includes(skill);
              return (
                <button
                  key={skill}
                  type="button"
                  onClick={() => toggleSkillTag(skill)}
                  className={`px-4 py-1.5 rounded-full text-xs font-black transition-all cursor-pointer ${
                    active
                      ? 'bg-[#e2315a] text-white border border-[#e2315a] shadow-sm shadow-pink-100'
                      : 'bg-[#e2315a]/10 text-[#e2315a] border border-transparent hover:bg-[#e2315a]/20'
                  }`}
                >
                  {skill}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleClearFilters}
              className="bg-[#e2315a] hover:bg-[#c9244c] text-white px-5 py-1.5 rounded-full text-xs font-black transition-all shadow-sm cursor-pointer"
            >
              Clear Filters
            </button>
          </div>
        </div>
      </div>

      {/* Stats and Selection Counter Status Bar */}
      <div className="bg-white p-5 rounded-[20px] border border-gray-100 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          {/* Available Count */}
          <div className="flex items-center gap-2">
            <div className="bg-[#e2315a] text-white rounded-full w-8 h-8 flex items-center justify-center font-extrabold text-sm shadow-sm shadow-pink-200">
              {filteredCandidates.length}
            </div>
            <span className="text-sm font-black text-slate-700">Available</span>
          </div>

          {/* Selected Count */}
          <div className="flex items-center gap-2">
            <div className="bg-[#00A4EF] text-white rounded-full w-8 h-8 flex items-center justify-center font-extrabold text-sm shadow-sm shadow-blue-200">
              {selectedCheckboxes.size}
            </div>
            <span className="text-sm font-black text-slate-700">Selected</span>
          </div>
        </div>

        {/* Links */}
        <div className="flex items-center gap-4 text-xs font-black text-[#00A4EF]">
          <button
            type="button"
            onClick={handleSelectAll}
            className="hover:underline cursor-pointer transition-all active:scale-95"
          >
            Select All
          </button>
          <span className="text-slate-300 font-normal">|</span>
          <button
            type="button"
            onClick={handleUnselectAll}
            className="hover:underline cursor-pointer transition-all active:scale-95"
          >
            Unselect All
          </button>
        </div>
      </div>

      {/* Main Grid of Candidate Cards */}
      {isLoading ? (
        <div className="bg-white rounded-[2rem] border border-gray-100 p-24 text-center shadow-sm">
          <div className="flex flex-col items-center gap-3">
            <Loader2 size={36} className="text-primary animate-spin" />
            <p className="text-sm font-semibold text-text-tertiary animate-pulse">Loading available candidates...</p>
          </div>
        </div>
      ) : paginatedCandidates.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {paginatedCandidates.map((c) => {
            const hasVideo = Boolean(c.videoUrl);
            return (
              <div 
                key={c.id} 
                className="bg-white border-2 border-[#e2315a] rounded-3xl p-5 shadow-sm hover:shadow-md transition-shadow relative flex flex-col"
              >
                {/* Selection Checkbox */}
                <div className="absolute top-4 left-4">
                  <input
                    type="checkbox"
                    checked={selectedCheckboxes.has(c.id)}
                    onChange={() => handleToggleCheckbox(c.id)}
                    className="w-5 h-5 border-2 border-slate-350 rounded accent-[#e2315a] cursor-pointer"
                  />
                </div>

                {/* Age Badge */}
                <div className="absolute top-4 right-4 bg-white border border-[#e2315a] text-[#e2315a] text-[11px] font-black px-2.5 py-1 rounded-lg shadow-sm">
                  {getAge(c.dateOfBirth) ? `${getAge(c.dateOfBirth)} Years` : '—'}
                </div>

                {/* Avatar and Full Image Button */}
                <div className="flex items-center gap-4 mt-6">
                  <div className="w-20 h-20 rounded-full border-4 border-[#e2315a] overflow-hidden shrink-0 shadow-sm">
                    <img
                      src={getFileUrl(c.facePhotoUrl || c.passportImageUrl || '')}
                      alt={c.givenNames}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        const initial = c.givenNames?.charAt(0) || '?';
                        (e.target as HTMLImageElement).src = 'https://placehold.co/150x150/f472b6/ffffff?text=' + encodeURIComponent(initial);
                      }}
                    />
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => setPreviewFullImageUrl(getFileUrl(c.fullBodyPhotoUrl || c.facePhotoUrl || c.passportImageUrl || ''))}
                      className="flex items-center gap-1.5 bg-[#e2315a] hover:bg-[#c9244c] text-white text-[11px] font-black px-3.5 py-1.5 rounded-full transition-all active:scale-95 shadow-sm shadow-pink-200 cursor-pointer"
                    >
                      <ImageIcon size={12} className="shrink-0" />
                      Full image
                    </button>
                  </div>
                </div>

                {/* Candidate Name */}
                <h3 className="font-black text-[#1e293b] text-[15px] uppercase leading-snug mt-4 font-sans tracking-wide">
                  {c.givenNames} {c.surname}
                </h3>

                {/* Details list (two columns grid) */}
                <div className="mt-4 pt-4 border-t border-dashed border-pink-100 flex flex-col gap-2.5 text-[12px] text-slate-700">
                  <div className="flex justify-between items-start gap-4">
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">Passport No : </span>
                      <span className="font-extrabold text-slate-800">{c.passportNumber}</span>
                    </div>
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">Job : </span>
                      <span className="font-extrabold text-slate-800">{c.job || '—'}</span>
                    </div>
                  </div>
                  <div className="flex justify-between items-start gap-4">
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">Nationality : </span>
                      <span className="font-extrabold text-slate-800">{c.nationality || '—'}</span>
                    </div>
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">Experience : </span>
                      <span className="font-extrabold text-slate-800">
                        {getExperienceDisplay(c.workExperience)}
                      </span>
                    </div>
                  </div>
                  <div className="flex justify-between items-start gap-4">
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">Religion : </span>
                      <span className="font-extrabold text-slate-800">{c.religion || '—'}</span>
                    </div>
                    <div className="flex-1 truncate">
                      <span className="text-slate-400 font-medium">City : </span>
                      <span className="font-extrabold text-slate-800">{c.city || '—'}</span>
                    </div>
                  </div>
                </div>

                {/* View CV and Watch Video Buttons (50/50 split) */}
                <div className="grid grid-cols-2 gap-2 mt-5">
                  <button
                    type="button"
                    disabled={loadingCvId === c.id}
                    onClick={() => handlePreviewCV(c.id, c.latestCVTemplate || 'alm')}
                    className="w-full bg-[#00A4EF] hover:bg-[#008bcb] disabled:opacity-50 text-white text-[12px] font-black py-2.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {loadingCvId === c.id ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <FileText size={14} />
                    )}
                    View CV
                  </button>
                  <button
                    type="button"
                    disabled={!hasVideo}
                    onClick={() => hasVideo && setPlayVideoUrl(c.videoUrl)}
                    title={hasVideo ? 'Watch candidate video' : 'No video available for this candidate'}
                    className={`w-full text-[12px] font-black py-2.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 ${
                      hasVideo
                        ? 'bg-[#e2315a] hover:bg-[#c9244c] text-white cursor-pointer'
                        : 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed shadow-none'
                    }`}
                  >
                    <Video size={14} />
                    Watch Video
                  </button>
                </div>

                {/* Green Select Button at the bottom of the card */}
                {userRole === 'agency' && (
                  <button
                    type="button"
                    disabled={isSelectingId !== null}
                    onClick={() => handleSelectCandidate(c.id)}
                    className="w-full mt-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[12px] font-black py-2.5 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer active:scale-98"
                  >
                    {isSelectingId === c.id ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Check size={14} />
                    )}
                    Select
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-[2rem] border border-gray-100 p-32 text-center shadow-sm">
          <div className="flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-full bg-gray-50 flex items-center justify-center">
              <User size={24} className="text-gray-300" />
            </div>
            <p className="text-sm font-bold text-gray-900">No candidates found</p>
            <p className="text-xs text-gray-400">
              {searchQuery || inputMinAge || inputMaxAge || inputReligion !== 'all' || inputExperience !== 'all' || inputSkills.length > 0
                ? 'Try resetting the filters'
                : 'There are no available candidates matching your agency at the moment.'}
            </p>
          </div>
        </div>
      )}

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

          {getVisiblePages(currentPage, totalPages).map((page, i) => {
            if (page === '...') {
              return <span key={`dots-${i}`} className="text-text-tertiary px-1 font-bold">…</span>;
            }
            return (
              <button
                key={page}
                onClick={() => setCurrentPage(page as number)}
                className={`w-9 h-9 flex items-center justify-center rounded-xl text-sm font-bold transition-all border cursor-pointer ${page === currentPage
                    ? 'bg-primary text-white border-primary shadow-md'
                    : 'border-border text-text-secondary hover:bg-primary/10 hover:border-primary/30'
                  }`}
              >
                {page}
              </button>
            );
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

      {/* CV Preview Modal */}
      {previewCv && (() => {
        const PrevTemplate = TEMPLATES.find(t => t.id === previewCv.templateId)?.component || ALMTemplate;
        return (
          <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setPreviewCv(null)}
          >
            <div 
              className="bg-white rounded-[2rem] shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col animate-scale-in"
              onClick={e => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4.5 border-b border-border bg-gray-50/50 gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-50 border border-emerald-100 text-emerald-600 rounded-xl">
                    <FileText size={18} />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-text-primary text-sm">CV Preview</h3>
                    <p className="text-xs text-text-tertiary">{previewCv.candidate.passportData?.givenNames} {previewCv.candidate.passportData?.surname}</p>
                  </div>
                </div>
                
                {/* Download and Close Actions */}
                <div className="flex items-center gap-2">
                  <button
                    disabled={isDownloading}
                    onClick={() => handleDownloadCV('pdf')}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-100 rounded-xl text-xs font-black transition-all cursor-pointer disabled:opacity-50"
                  >
                    PDF
                  </button>
                  <button
                    disabled={isDownloading}
                    onClick={() => handleDownloadCV('jpg')}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-600 border border-emerald-100 rounded-xl text-xs font-black transition-all cursor-pointer disabled:opacity-50"
                  >
                    JPG
                  </button>
                  <button
                    disabled={isDownloading}
                    onClick={() => handleDownloadCV('doc')}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-100 rounded-xl text-xs font-black transition-all cursor-pointer disabled:opacity-50"
                  >
                    DOCX
                  </button>
                  <button 
                    onClick={() => setPreviewCv(null)}
                    className="text-text-tertiary hover:text-text-primary p-2 rounded-lg hover:bg-gray-100 font-bold transition-all text-sm cursor-pointer ml-1"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Preview Content */}
              <div className="flex-1 overflow-y-auto p-6 bg-slate-100/30 flex justify-center items-start">
                <div className="w-[800px] shrink-0 bg-white shadow-lg relative border border-border" ref={cvRenderRef}>
                  <PrevTemplate
                    candidate={previewCv.candidate}
                    facePhoto={dlFaceB64 || getFileUrl(previewCv.candidate.facePhotoUrl || previewCv.candidate.passportImageUrl)}
                    fullBodyPhoto={dlBodyB64 || getFileUrl(previewCv.candidate.fullBodyPhotoUrl || previewCv.candidate.facePhotoUrl || previewCv.candidate.passportImageUrl)}
                  />
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-4 border-t border-border bg-gray-50/50 flex justify-end">
                <button 
                  onClick={() => setPreviewCv(null)}
                  className="px-5 py-2 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-750 transition-colors cursor-pointer"
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        );
      })()}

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
                      key={playVideoUrl}
                      src={getFileUrl(playVideoUrl)}
                      controls
                      autoPlay
                      crossOrigin="anonymous"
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

      {/* Floating Bulk Action Bar */}
      {selectedCheckboxes.size > 0 && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-40 bg-white/95 backdrop-blur-md border border-gray-250 rounded-2xl shadow-2xl px-6 py-4 flex items-center gap-4 animate-in slide-in-from-bottom-6 duration-300">
          <span className="text-sm font-bold text-gray-900">
            {selectedCheckboxes.size} Selected
          </span>
          <div className="h-6 w-px bg-gray-200" />

          {/* Download Dropdown */}
          <div className="relative">
            <button
              onClick={() => setDownloadAllOpen(prev => !prev)}
              disabled={isDownloadingAll}
              className="px-5 py-2.5 bg-[#00A4EF] text-white text-xs font-bold rounded-xl hover:bg-[#008bcb] transition-all flex items-center gap-2 shadow-md disabled:opacity-50 cursor-pointer"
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
              <div className="absolute bottom-full right-0 mb-2 w-48 bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden z-50 animate-in fade-in slide-in-from-bottom-2">
                <button
                  onClick={() => handleBulkDownload('pdf')}
                  className="w-full flex items-center gap-2 px-4 py-3 text-xs text-gray-750 hover:bg-gray-50 transition-colors font-semibold cursor-pointer text-left"
                >
                  <FileDown size={14} className="text-red-500" /> As PDF
                </button>
                <button
                  onClick={() => handleBulkDownload('jpg')}
                  className="w-full flex items-center gap-2 px-4 py-3 text-xs text-gray-750 hover:bg-gray-50 transition-colors border-t border-gray-150 font-semibold cursor-pointer text-left"
                >
                  <ImageIcon size={14} className="text-emerald-500" /> As JPG
                </button>
                <button
                  onClick={() => handleBulkDownload('doc')}
                  className="w-full flex items-center gap-2 px-4 py-3 text-xs text-gray-750 hover:bg-gray-50 transition-colors border-t border-gray-150 font-semibold cursor-pointer text-left"
                >
                  <FileText size={14} className="text-blue-500" /> As DOCX
                </button>
              </div>
            )}
          </div>

          <button
            onClick={handleUnselectAll}
            className="px-4 py-2.5 bg-gray-100 text-gray-650 text-xs font-bold rounded-xl hover:bg-gray-200 transition-all cursor-pointer"
          >
            Deselect
          </button>
        </div>
      )}

      {/* Bulk Download Progress Modal */}
      {downloadTask && (
        <div className="fixed bottom-6 right-6 z-50 w-80 bg-white border border-gray-200 rounded-2xl shadow-2xl p-5 animate-in slide-in-from-bottom-5">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
              Exporting CVs ({downloadTask.format.toUpperCase()})
            </h4>
            <button 
              onClick={() => {
                if (downloadTask.status === 'processing' || downloadTask.status === 'pending' || downloadTask.status === 'generating_zip') {
                  if (confirm('Cancel current export task?')) {
                    isCancelledRef.current = true;
                    setDownloadTask(null);
                  }
                } else {
                  setDownloadTask(null);
                }
              }}
              className="text-gray-400 hover:text-gray-700 p-1 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <X size={14} />
            </button>
          </div>

          <p className="text-xs font-semibold text-gray-900 mb-2.5 leading-normal">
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
