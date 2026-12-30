'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { PassportData, CandidatePersonalInfo, RegistrationStep, Broker } from '@/types';
import { cn, compressImage, fetchWithApiFallback, getApiBaseUrl } from '@/lib/utils';
import { resolveCandidateNationality } from '@/lib/cvHelpers';
import { api } from '@/lib/api';
import StepIndicator from '@/components/registration/StepIndicator';
import PassportUploader from '@/components/registration/PassportUploader';
import PassportDataFields from '@/components/registration/PassportDataFields';
import PersonalInfoForm from '@/components/registration/PersonalInfoForm';
import Button from '@/components/ui/Button';
import { ArrowRight, ArrowLeft, CheckCircle2, UserPlus, ScanLine, Upload, FileText, UploadCloud, Loader2, AlertCircle, WifiOff, X } from 'lucide-react';
import { useCandidates, clearCandidatesCache } from '@/hooks/useCandidates';
import { invalidateCandidateStateQueries } from '@/hooks/useQueryHooks';
import { authClient } from '@/lib/auth-client';
import { useQueryClient } from '@tanstack/react-query';

const preprocessImageForOcr = (dataUrl: string): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      // Resize image to standard width (e.g. 1600px) maintaining aspect ratio
      const maxDim = 1600;
      let width = img.width;
      let height = img.height;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      canvas.width = width;
      canvas.height = height;
      ctx.drawImage(img, 0, 0, width, height);

      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
};

const emptyPassportData: PassportData = {
  passportNumber: '', surname: '', givenNames: '', dateOfBirth: '',
  gender: '', nationality: '', issuingCountry: '', dateOfIssue: '',
  dateOfExpiry: '', placeOfBirth: '',
};

const emptyPersonalInfo: CandidatePersonalInfo = {
  idNumber: '', laborID: '', job: '', maritalStatus: '', numberOfChildren: 0, religion: '', bloodType: '',
  height: '160', weight: '55', phone: '', email: '', address: '', city: '',
  state: '', country: '', educationLevel: '', languages: [],
  workExperience: [], skills: [], medicalStatus: 'Pending', knownConditions: '',
  emergencyContactName: '', emergencyContactRelation: '', emergencyContactPhone: '', emergencyContactAddress: '',
  additionalPhones: [], brokerId: '', salary: '1000SR', deploymentCountry: '',
};

const convertDateStr = (dateStr?: string | null): string => {
  if (!dateStr) return '';
  if (dateStr.includes('T')) return dateStr.split('T')[0];
  const separator = dateStr.includes('/') ? '/' : dateStr.includes('-') ? '-' : null;
  if (separator) {
    const parts = dateStr.split(separator);
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      } else if (parts[2].length === 4) {
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
  }
  return dateStr;
};

const mapReligionValue = (r?: string | null): string => {
  if (!r) return '';
  const upper = r.toUpperCase();
  if (upper.includes('NON-MUSLIM') || upper.includes('NON MUSLIM')) return 'Non muslim';
  if (upper.includes('MUSLIM') || upper.includes('ISLAM')) return 'Muslim';
  if (upper.includes('ORTHODOX')) return 'Orthodox Christian';
  if (upper.includes('PROTESTANT')) return 'Protestant';
  if (upper.includes('CATHOLIC')) return 'Catholic';
  if (upper.includes('CHRISTIAN')) return 'Orthodox Christian';
  return r;
};

const normalizeGenderValue = (g?: string | null): string => {
  if (!g) return '';
  const upper = g.trim().toUpperCase();
  if (upper === 'FEMALE' || upper === 'F') return 'Female';
  if (upper === 'MALE' || upper === 'M') return 'Male';
  return g.trim();
};

const normalizeMaritalStatusValue = (m?: string | null): string => {
  if (!m) return '';
  const upper = m.trim().toUpperCase();
  if (upper === 'SINGLE') return 'Single';
  if (upper === 'MARRIED') return 'Married';
  return m.trim();
};

const parseLanguageList = (raw: any): string[] => {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s).trim().toUpperCase()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((s) => String(s).trim().toUpperCase()).filter(Boolean);
      }
    } catch (_) {}
    return raw
      .split(/[,&\/;]|\band\b/gi)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
  }
  return [];
};

const parseWorkExperienceList = (raw: any) => {
  if (!raw) return [];
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.map((item: any) => ({
    experienceStatus: item?.experienceStatus || (item?.country ? 'Have experience' : 'New'),
    country: item?.country ? String(item.country).trim().toUpperCase() : '',
    yearsOfExperience:
      item?.yearsOfExperience !== undefined && item?.yearsOfExperience !== null
        ? String(item.yearsOfExperience)
        : '',
  }));
};

function formatRegistrationError(err: unknown): { title: string; message: string; isNetwork: boolean } {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      title: 'No Internet Connection',
      message: 'The network is not working right now. Please check your internet connection and try again.',
      isNetwork: true,
    };
  }

  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const status = typeof (err as any)?.status === 'number' ? Number((err as any).status) : 0;
  const lower = raw.toLowerCase();

  const isNetworkLike =
    Boolean((err as any)?.data?.isNetworkError) ||
    status === 0 && (err instanceof TypeError || (err as any)?.name === 'AbortError') ||
    status === 408 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network connection') ||
    lower.includes('weak network') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('unexpected html') ||
    lower.includes('html gateway') ||
    lower.includes('econn') ||
    lower.includes('connection is temporarily unavailable') ||
    lower.includes('failed after max retries');

  if (isNetworkLike) {
    return {
      title: 'Network Connection Issue',
      message: 'The network is not working properly right now. Please check your internet connection and try again.',
      isNetwork: true,
    };
  }

  // Never display raw SQL queries, stack traces, or database internals to users
  const isRawDbLeak =
    lower.includes('failed query') ||
    lower.includes('insert into') ||
    lower.includes('update `') ||
    lower.includes('select `') ||
    lower.includes('values (') ||
    lower.includes('drizzle') ||
    lower.includes('syntaxerror') ||
    lower.includes('sql');

  if (isRawDbLeak || !raw.trim() || raw.length > 260) {
    return {
      title: 'Unable to Save Registration',
      message: 'We could not complete the registration right now. Please check your connection and try again.',
      isNetwork: false,
    };
  }

  return {
    title: 'Registration Could Not Be Completed',
    message: raw.trim(),
    isNetwork: false,
  };
}

function RegistrationContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const editId = searchParams.get('edit');
  const isEditMode = !!editId;

  const [step, setStep] = useState<RegistrationStep>(isEditMode ? 2 : 1);
  const [passportImage, setPassportImage] = useState<string | null>(null);
  const [facePhoto, setFacePhoto] = useState<string | null>(null);
  const [fullBodyPhoto, setFullBodyPhoto] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingComplete, setProcessingComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [animatingFields, setAnimatingFields] = useState<Set<string>>(new Set());
  const [passportData, setPassportData] = useState<PassportData>(emptyPassportData);
  const [personalInfo, setPersonalInfo] = useState<CandidatePersonalInfo>(emptyPersonalInfo);
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ title: string; message: string; isNetwork: boolean } | null>(null);
  const submitErrorRef = useRef<HTMLDivElement | null>(null);
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [importMethod, setImportMethod] = useState<'musaned' | 'passport'>('musaned');
  const [registeredCandidateId, setRegisteredCandidateId] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [allowVideo, setAllowVideo] = useState(false);
  const [quickRegistrationId, setQuickRegistrationId] = useState<string | null>(null);
  const [quickRegData, setQuickRegData] = useState<any | null>(null);
  const [candidateAgency, setCandidateAgency] = useState<string>('');
  const [isEditingCallingCandidate, setIsEditingCallingCandidate] = useState(false);
  const [editLoadResolved, setEditLoadResolved] = useState(false);

  // Musaned drag & drop
  const [isDragOver, setIsDragOver] = useState(false);
  const [musanedError, setMusanedError] = useState<string | null>(null);
  const [musanedSuccess, setMusanedSuccess] = useState(false);
  const [musanedSalary, setMusanedSalary] = useState<string | null>(null);
  const [candidateExists, setCandidateExists] = useState(false);
  const musanedFileRef = React.useRef<HTMLInputElement>(null);

  const { data: session, isPending: isSessionPending } = authClient.useSession();
  const { candidates } = useCandidates();
  const queryClient = useQueryClient();
  const quickRegId = searchParams.get('quick_reg_id');
  const initializedPromoRef = useRef<string | null>(null);

  useEffect(() => {
    async function fetchBrokers() {
      try {
        const res = await api('/api/brokers');
        const data = await res.json();
        setBrokers(Array.isArray(data) ? data : []);
      } catch { /* ignore */ }
    }
    fetchBrokers();
  }, []);

  const applyQuickRegistrationPromotion = useCallback(
    (quickRegistration: any, extractedData: any = {}, options?: { isDirectVerify?: boolean }) => {
      const isDirectVerify = Boolean(options?.isDirectVerify);
      setQuickRegistrationId(quickRegistration.id);
      setQuickRegData(quickRegistration);

      const extractedPlaceOfBirth = extractedData?.placeOfBirth || extractedData?.city || '';
      const extractedIssuingCountry = extractedData?.placeOfIssue || extractedData?.issuingCountry || '';

      setPassportData({
        passportNumber: extractedData?.passportNumber || quickRegistration.passportNumber || '',
        surname: (extractedData?.surname || quickRegistration.surname || '').toUpperCase(),
        givenNames: (extractedData?.givenNames || quickRegistration.givenNames || '').toUpperCase(),
        dateOfBirth: convertDateStr(extractedData?.dateOfBirth) || convertDateStr(quickRegistration.dateOfBirth) || '',
        gender: normalizeGenderValue(extractedData?.gender) || normalizeGenderValue(quickRegistration.gender) || '',
        nationality: extractedData?.nationality || quickRegistration.nationality || '',
        issuingCountry: extractedIssuingCountry || quickRegistration.issuingCountry || '',
        dateOfIssue: convertDateStr(extractedData?.dateOfIssue) || '',
        dateOfExpiry: convertDateStr(extractedData?.dateOfExpiry) || convertDateStr(quickRegistration.dateOfExpiry) || '',
        placeOfBirth: extractedPlaceOfBirth || quickRegistration.placeOfBirth || '',
      });

      const cvLangs = parseLanguageList(extractedData?.languages);
      const quickLangs = parseLanguageList(quickRegistration.languages);
      const mergedLanguages = cvLangs.length > 0 ? cvLangs : quickLangs;

      const cvExp = parseWorkExperienceList(extractedData?.workExperience);
      const quickExp = parseWorkExperienceList(
        quickRegistration.workExperience || quickRegistration.jobExperience || quickRegistration.personalInfo?.workExperience
      );
      const promoWorkExp = cvExp.length > 0 ? cvExp : (quickExp.length > 0 ? quickExp : emptyPersonalInfo.workExperience);

      const resolvedEducation = extractedData?.educationLevel || quickRegistration.educationLevel || '';
      const hasPromoExp = promoWorkExp.some(
        (e: any) => e?.experienceStatus === 'Have experience' || (e?.country && String(e.country).trim() !== '' && String(e.country).trim() !== '-')
      );

      setMusanedSalary(!isDirectVerify && extractedData?.salary ? String(extractedData.salary) : null);

      setPersonalInfo(prev => {
        const isDefaultSal = !prev.salary || /^1[,.]?[02]00(\s*(sr|sar))?$/i.test(String(prev.salary).trim());
        const defaultSalary = hasPromoExp ? '1200SR' : '1000SR';
        return {
        ...prev,
        idNumber: extractedData?.passportNumber || quickRegistration.passportNumber || prev.idNumber,
        job: extractedData?.job
          ? String(extractedData.job).toUpperCase()
          : (quickRegistration.job ? String(quickRegistration.job).toUpperCase() : prev.job),
        religion: mapReligionValue(extractedData?.religion) || mapReligionValue(quickRegistration.religion) || prev.religion,
        maritalStatus:
          normalizeMaritalStatusValue(extractedData?.maritalStatus) ||
          normalizeMaritalStatusValue(quickRegistration.maritalStatus) ||
          prev.maritalStatus,
        phone: extractedData?.phone || prev.phone,
        email: extractedData?.email || prev.email,
        educationLevel: resolvedEducation ? String(resolvedEducation).toUpperCase() : prev.educationLevel,
        numberOfChildren: extractedData?.numberOfChildren
          ? parseInt(extractedData.numberOfChildren, 10)
          : (quickRegistration.numberOfChildren !== undefined && quickRegistration.numberOfChildren !== null
              ? Number(quickRegistration.numberOfChildren) || 0
              : prev.numberOfChildren),
        height: extractedData?.height || prev.height,
        weight: extractedData?.weight || prev.weight,
        city: extractedData?.city || prev.city,
        address: extractedData?.address || prev.address,
        country: extractedData?.nationality
          ? String(extractedData.nationality).toUpperCase()
          : (quickRegistration.nationality ? String(quickRegistration.nationality).toUpperCase() : prev.country),
        languages: mergedLanguages.length > 0 ? mergedLanguages : prev.languages,
        skills: extractedData?.skills
          ? String(extractedData.skills).split(/[,&\/;]|\band\b/gi).map((s: string) => s.trim().toUpperCase()).filter(Boolean)
          : prev.skills,
        emergencyContactName: extractedData?.emergencyContactName || prev.emergencyContactName,
        emergencyContactRelation: extractedData?.emergencyContactRelation || prev.emergencyContactRelation,
        emergencyContactPhone: extractedData?.emergencyContactPhone || prev.emergencyContactPhone,
        emergencyContactAddress: extractedData?.emergencyContactAddress || prev.emergencyContactAddress,

        // Broker and Quick Registration files:
        brokerId: quickRegistration.brokerId || quickRegistration.broker?.id || prev.brokerId,
        deploymentCountry: quickRegistration.deploymentCountry || prev.deploymentCountry || '',
        cocDocumentUrl: quickRegistration.cocDocumentUrl || '',
        labourIdUrl: quickRegistration.labourIdUrl || '',
        laborID: quickRegistration.laborID || quickRegistration.laborId || '',
        candidateIdImageUrl: quickRegistration.candidateIdImageUrl || '',
        relativeIdImageUrl: quickRegistration.relativeIdImageUrl || '',
        additionalPhones: prev.additionalPhones,
        workExperience: promoWorkExp,
        salary: !isDirectVerify ? defaultSalary : (isDefaultSal ? defaultSalary : prev.salary),
      };
      });

      setPassportImage(quickRegistration.passportImageUrl || null);
      setVideoUrl(quickRegistration.videoUrl || '');
      if (quickRegistration.allowVideo !== undefined) {
        setAllowVideo(Boolean(quickRegistration.allowVideo));
      }
      if (quickRegistration.agency) setCandidateAgency(quickRegistration.agency);
      setProcessingComplete(true);
      setMusanedSuccess(!isDirectVerify);
      setStep(2); // Go straight to filling personal info
    },
    []
  );

  useEffect(() => {
    if (typeof window === 'undefined' || isEditMode || isSessionPending) return;

    const isSuperAdminUser = (session?.user as any)?.role === 'super_admin';
    const storedPromo = sessionStorage.getItem('pending_registration_promotion');

    if (storedPromo) {
      try {
        const { extractedData, quickRegistration, directVerify } = JSON.parse(storedPromo);

        // Jumping Musaned CV via Verify now is strictly restricted to super_admin
        if ((directVerify || quickRegId) && !isSuperAdminUser) {
          sessionStorage.removeItem('pending_registration_promotion');
          if (quickRegId) router.replace('/registration');
          return;
        }

        if (quickRegistration?.id) {
          sessionStorage.removeItem('pending_registration_promotion');
          if (quickRegistration.verificationStatus === 'rejected' || quickRegistration.verificationStatus === 'pending_review') {
            setSubmitError({
              title: 'Candidate Blocked From CV Generation',
              message:
                quickRegistration.verificationStatus === 'rejected'
                  ? `This candidate was rejected (${quickRegistration.rejectionReason || quickRegistration.verificationNotes || 'No reason provided'}). Please edit on Entry and wait for Super Admin approval.`
                  : 'This rejected candidate has been edited and is awaiting Super Admin review before going to CV generation.',
              isNetwork: false,
            });
            return;
          }
          initializedPromoRef.current = quickRegistration.id;
          applyQuickRegistrationPromotion(quickRegistration, extractedData || {}, {
            isDirectVerify: Boolean(directVerify),
          });
          return;
        }
      } catch (err) {
        console.error('Failed to parse pending promotion data from storage:', err);
        sessionStorage.removeItem('pending_registration_promotion');
      }
    }

    if (!quickRegId) return;

    // Direct quick_reg_id entry without Musaned CV is strictly restricted to super_admin
    if (!isSuperAdminUser) {
      router.replace('/registration');
      return;
    }

    if (initializedPromoRef.current === quickRegId) return;
    initializedPromoRef.current = quickRegId;

    let isMounted = true;
    async function fetchQuickRegistration() {
      try {
        const res = await api(`/api/quick-registrations/${quickRegId}`);
        if (!res.ok) throw new Error('Failed to fetch quick registration data');
        const data = await res.json();
        if (!isMounted) return;

        if (data.verificationStatus === 'promoted' && data.promotedCandidateId) {
          setSubmitError({
            title: 'Already Verified',
            message: 'This quick registration has already been verified and promoted to a candidate.',
            isNetwork: false,
          });
          router.replace(`/candidates/${data.promotedCandidateId}`);
          return;
        }

        if (data.verificationStatus === 'rejected' || data.verificationStatus === 'pending_review') {
          setSubmitError({
            title: 'Candidate Blocked From CV Generation',
            message:
              data.verificationStatus === 'rejected'
                ? `This candidate was rejected (${data.rejectionReason || data.verificationNotes || 'No reason provided'}) and cannot proceed to CV generation until edited and approved by Super Admin.`
                : 'This rejected candidate has been edited and is awaiting Super Admin review before proceeding to CV generation.',
            isNetwork: false,
          });
          return;
        }

        applyQuickRegistrationPromotion(data, {}, { isDirectVerify: true });
      } catch (err) {
        console.error(err);
        if (isMounted) {
          setSubmitError(formatRegistrationError(err));
        }
      }
    }
    fetchQuickRegistration();

    return () => {
      isMounted = false;
    };
  }, [quickRegId, isEditMode, isSessionPending, session, router, applyQuickRegistrationPromotion]);

  const handleCreateBroker = async (name: string) => {
    try {
      const res = await api('/api/brokers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          ...(personalInfo.deploymentCountry ? { deploymentCountry: personalInfo.deploymentCountry } : {}),
        })
      });
      if (res.ok) {
        const newBroker = await res.json();
        setBrokers(prev => {
          const filtered = prev.filter(b => b.id !== newBroker.id);
          return [...filtered, newBroker].sort((a, b) => a.name.trim().localeCompare(b.name.trim(), undefined, { sensitivity: 'base' }));
        });
        setPersonalInfo(prev => ({ ...prev, brokerId: newBroker.id }));
      } else {
        setSubmitError({
          title: 'Could Not Add Broker',
          message: 'Unable to add the new broker right now. Please try again.',
          isNetwork: false,
        });
      }
    } catch (err) {
      console.error(err);
      setSubmitError(formatRegistrationError(err));
    }
  };

  const initializedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!editId) return;
    if (initializedRef.current === editId) return;

    let isMounted = true;
    async function loadCandidateToEdit() {
      try {
        const res = await api(`/api/candidates/${editId}`);
        if (!res.ok) throw new Error('Failed to load candidate details');
        const c = await res.json();
        if (c && isMounted) {
          setPassportData(c.passportData || emptyPassportData);
          setPersonalInfo({
            ...(c.personalInfo || emptyPersonalInfo),
            laborID: c.laborID || c.personalInfo?.laborID || '',
            deploymentCountry: c.deploymentCountry || c.personalInfo?.deploymentCountry || '',
          });
          setIsEditingCallingCandidate(
            c.broker?.name?.trim().toUpperCase() === 'CALLING' ||
              c.personalInfo?.job?.trim().toUpperCase() === 'CALLING'
          );
          if (c.agency) setCandidateAgency(c.agency);
          setPassportImage(c.passportImageUrl || null);
          setFacePhoto(c.facePhotoUrl || null);
          setFullBodyPhoto(c.fullBodyPhotoUrl || null);
          setVideoUrl(c.videoUrl || c.quickVideoUrl || '');
          setAllowVideo(c.allowVideo || Boolean(c.videoUrl || c.quickVideoUrl));
          setProcessingComplete(true);
          setEditLoadResolved(true);
          initializedRef.current = editId;
          return;
        }
      } catch (err) {
        console.warn('[EDIT CANDIDATE] Could not fetch directly, trying candidates list:', err);
      }

      if (candidates.length > 0 && isMounted) {
        const c = candidates.find((x: any) => x.id === editId);
        if (c) {
          setPassportData(c.passportData);
          setPersonalInfo({
            ...(c.personalInfo || emptyPersonalInfo),
            laborID: c.laborID || c.personalInfo?.laborID || '',
            deploymentCountry: c.deploymentCountry || c.personalInfo?.deploymentCountry || '',
          });
          setIsEditingCallingCandidate(
            c.broker?.name?.trim().toUpperCase() === 'CALLING' ||
              c.personalInfo?.job?.trim().toUpperCase() === 'CALLING'
          );
          if (c.agency) setCandidateAgency(c.agency);
          setPassportImage(c.passportImageUrl || null);
          setFacePhoto(c.facePhotoUrl || null);
          setFullBodyPhoto(c.fullBodyPhotoUrl || null);
          setVideoUrl(c.videoUrl || c.quickVideoUrl || '');
          setAllowVideo(c.allowVideo || Boolean(c.videoUrl || c.quickVideoUrl));
          setProcessingComplete(true);
          setEditLoadResolved(true);
          initializedRef.current = editId;
          return;
        }
      }
      if (isMounted) setEditLoadResolved(true);
    }

    loadCandidateToEdit();
    return () => { isMounted = false; };
  }, [editId, candidates]);


  // Auto-fill pre-registered video URLs & photos by passport number
  useEffect(() => {
    if (isEditMode) return;
    const passportNumber = passportData.passportNumber?.trim();
    if (!passportNumber || passportNumber.length < 5) return;

    const delayDebounce = setTimeout(async () => {
      try {
        const response = await fetchWithApiFallback(
          `${getApiBaseUrl()}/api/video-uploads/match?passportNumber=${encodeURIComponent(passportNumber)}`
        );
        if (response.ok) {
          const data = await response.json();
          if (data.matchFound) {
            if (data.videoUrl) setVideoUrl(data.videoUrl);
            if (data.facePhotoUrl && !facePhoto) setFacePhoto(data.facePhotoUrl);
            if (data.fullBodyPhotoUrl && !fullBodyPhoto) setFullBodyPhoto(data.fullBodyPhotoUrl);
            console.log(`🎥 Pre-registered video/photos auto-matched for passport ${passportNumber}`);
          }
        }
      } catch (err) {
        console.error('Failed to match pre-registered video:', err);
      }
    }, 600);

    return () => clearTimeout(delayDebounce);
  }, [passportData.passportNumber]);

  useEffect(() => {
    const container = document.getElementById('main-scroll-container');
    if (container) container.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step]);

  // ── OCR for Passport (with canvas preprocessing for better accuracy) ──
  const performOCR = useCallback(async (imageUrl: string) => {
    setPassportImage(imageUrl);
    setIsProcessing(true);
    setProcessingComplete(false);
    setError(null);
    setOcrProgress(0);
    setMusanedSalary(null);
    try {
      const preprocessedUrl = await preprocessImageForOcr(imageUrl);
      setPassportImage(preprocessedUrl);

      const Tesseract = await import('tesseract.js');
      setOcrProgress(10);
      const result = await Tesseract.recognize(preprocessedUrl, 'eng', {
        logger: (m: { status: string; progress: number }) => {
          if (m.status === 'recognizing text') setOcrProgress(10 + m.progress * 80);
        },
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789< '
      } as any);
      setOcrProgress(90);
      const ocrText = result.data.text;
      const response = await api('/api/ocr/passport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ocrText }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to parse passport data');
      setOcrProgress(100);

      let quickReg: any = null;
      const passportNum = (data.passportNumber || '').trim().toUpperCase();
      if (passportNum) {
        try {
          const quickRes = await api(`/api/quick-registrations/by-passport/${encodeURIComponent(passportNum)}`);
          if (quickRes.ok) {
            quickReg = await quickRes.json();
            if (quickReg.verificationStatus === 'rejected' || quickReg.verificationStatus === 'pending_review') {
              throw new Error(
                quickReg.verificationStatus === 'rejected'
                  ? `This candidate was rejected (${quickReg.rejectionReason || quickReg.verificationNotes || 'No reason provided'}) and cannot go to CV generation until edited and approved by Super Admin.`
                  : 'This rejected candidate has been edited and is awaiting Super Admin review before going to CV generation.'
              );
            }
            setQuickRegistrationId(quickReg.id);
            setQuickRegData(quickReg);
            if (quickReg.agency) setCandidateAgency(quickReg.agency);
            if (quickReg.passportImageUrl) {
              setPassportImage(quickReg.passportImageUrl);
            }
            if (quickReg.videoUrl) {
              setVideoUrl(quickReg.videoUrl);
            }
            if (quickReg.allowVideo !== undefined) {
              setAllowVideo(quickReg.allowVideo);
            }
            console.log('[DEBUG] Autocompleted Quick Registration details matching passport:', quickReg);
          }
        } catch (matchErr) {
          console.warn('[DEBUG] Failed to search for quick registration record:', matchErr);
        }
      }

      setPassportData(prev => ({
        ...prev,
        passportNumber: data.passportNumber || quickReg?.passportNumber || prev.passportNumber,
        surname: (data.surname || quickReg?.surname || prev.surname || '').toUpperCase(),
        givenNames: (data.givenNames || quickReg?.givenNames || prev.givenNames || '').toUpperCase(),
        gender: data.gender || quickReg?.gender || prev.gender,
        nationality: data.nationality || quickReg?.nationality || prev.nationality,
      }));

      setPersonalInfo(prev => {
        const rawRegExp = quickReg?.workExperience || quickReg?.jobExperience || quickReg?.personalInfo?.workExperience;
        let parsedWorkExp: any[] = [];
        if (rawRegExp) {
          try {
            parsedWorkExp = typeof rawRegExp === 'string' ? JSON.parse(rawRegExp) : rawRegExp;
          } catch (e) {}
        }
        return {
          ...prev,
          idNumber: data.passportNumber || quickReg?.passportNumber || prev.idNumber,
          job: quickReg?.job ? quickReg.job.toUpperCase() : prev.job,
          religion: mapReligionValue(quickReg?.religion) || prev.religion,
          maritalStatus: quickReg?.maritalStatus || prev.maritalStatus,
          educationLevel: quickReg?.educationLevel || prev.educationLevel,
          numberOfChildren: quickReg && quickReg.numberOfChildren !== undefined && quickReg.numberOfChildren !== null ? quickReg.numberOfChildren : prev.numberOfChildren,
          languages: quickReg && Array.isArray(quickReg.languages) ? quickReg.languages.map((s: string) => s.toUpperCase()) : prev.languages,
          brokerId: (quickReg ? (quickReg.brokerId || quickReg.broker?.id) : '') || prev.brokerId,
          cocDocumentUrl: (quickReg ? quickReg.cocDocumentUrl : '') || prev.cocDocumentUrl || '',
          labourIdUrl: (quickReg ? quickReg.labourIdUrl : '') || prev.labourIdUrl || '',
          laborID: (quickReg ? (quickReg.laborID || quickReg.laborId) : '') || prev.laborID || '',
          candidateIdImageUrl: (quickReg ? quickReg.candidateIdImageUrl : '') || prev.candidateIdImageUrl || '',
          relativeIdImageUrl: (quickReg ? quickReg.relativeIdImageUrl : '') || prev.relativeIdImageUrl || '',
          workExperience: Array.isArray(parsedWorkExp) && parsedWorkExp.length > 0 ? parsedWorkExp : prev.workExperience,
        };
      });

      setProcessingComplete(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to scan passport');
    } finally {
      setIsProcessing(false);
    }
  }, []);

  // ── Musaned PDF handler ──
  const handleMusanedFile = useCallback(async (file: File) => {
    const fileType = String(file.type || '').toLowerCase();
    const isPdf = fileType.includes('pdf') || String(file.name || '').toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setMusanedError('Please upload a valid PDF document.');
      return;
    }
    setIsProcessing(true);
    setMusanedError(null);
    setMusanedSuccess(false);
    setMusanedSalary(null);
    setCandidateExists(false);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api('/api/extract/musaned', { method: 'POST', body: formData });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Failed to process PDF');

      const data = result.data;
      const passportNum = (data.passportNumber || '').trim().toUpperCase();
      if (passportNum) {
        const alreadyExists = candidates.some((c: any) => c.passportData?.passportNumber?.trim().toUpperCase() === passportNum || c.passportNumber?.trim().toUpperCase() === passportNum);
        if (alreadyExists) {
          setCandidateExists(true);
          throw new Error(`Candidate with Passport Number ${data.passportNumber} already exists in the system.`);
        }
      }
      
      // Try to match and fetch existing Quick Registration (Entry) by passport number
      let quickReg: any = null;
      if (passportNum) {
        try {
          const quickRes = await api(`/api/quick-registrations/by-passport/${encodeURIComponent(passportNum)}`);
          if (quickRes.ok) {
            quickReg = await quickRes.json();
            if (quickReg.verificationStatus === 'rejected' || quickReg.verificationStatus === 'pending_review') {
              throw new Error(
                quickReg.verificationStatus === 'rejected'
                  ? `This candidate was rejected (${quickReg.rejectionReason || quickReg.verificationNotes || 'No reason provided'}) and cannot go to CV generation until edited and approved by Super Admin.`
                  : 'This rejected candidate has been edited and is awaiting Super Admin review before going to CV generation.'
              );
            }
            setQuickRegistrationId(quickReg.id);
            setQuickRegData(quickReg);
            if (quickReg.agency) setCandidateAgency(quickReg.agency);
            if (quickReg.passportImageUrl) {
              setPassportImage(quickReg.passportImageUrl);
            }
            if (quickReg.videoUrl && quickReg.videoUrl.startsWith('http')) {
              setVideoUrl(quickReg.videoUrl);
            }
            if (quickReg.allowVideo !== undefined) {
              setAllowVideo(quickReg.allowVideo);
            }
            console.log('[DEBUG] Autocompleted Quick Registration details matching passport:', quickReg);
          }
        } catch (matchErr) {
          console.warn('[DEBUG] Failed to search for quick registration record:', matchErr);
        }
      }

      setPassportData(prev => ({
        ...prev,
        passportNumber: data.passportNumber || quickReg?.passportNumber || prev.passportNumber,
        givenNames: (data.givenNames || quickReg?.givenNames || prev.givenNames).toUpperCase(),
        surname: (data.surname || quickReg?.surname || prev.surname).toUpperCase(),
        dateOfBirth: convertDateStr(data.dateOfBirth) || convertDateStr(quickReg?.dateOfBirth) || prev.dateOfBirth,
        nationality: data.nationality || quickReg?.nationality || prev.nationality,
        dateOfExpiry: convertDateStr(data.dateOfExpiry) || convertDateStr(quickReg?.dateOfExpiry) || prev.dateOfExpiry,
        dateOfIssue: convertDateStr(data.dateOfIssue) || prev.dateOfIssue,
        issuingCountry: data.placeOfIssue || data.issuingCountry || prev.issuingCountry,
        gender: data.gender || quickReg?.gender || prev.gender,
        placeOfBirth: data.placeOfBirth || data.city || quickReg?.placeOfBirth || prev.placeOfBirth,
      }));

      setPersonalInfo(prev => {
        const cvLangs = parseLanguageList(data.languages);
        const quickLangs = parseLanguageList(quickReg?.languages);
        const mergedLanguages = cvLangs.length > 0 ? cvLangs : (quickLangs.length > 0 ? quickLangs : prev.languages);

        let finalWorkExp: any[] = [];
        // 1. Check Quick Registration experience first (just like other quick registration info)
        if (quickReg) {
          finalWorkExp = parseWorkExperienceList(
            quickReg.workExperience || quickReg.jobExperience || quickReg.personalInfo?.workExperience
          );
        }

        // 2. If no quickReg experience found or empty, fallback to Musaned CV extracted experience
        if ((!Array.isArray(finalWorkExp) || finalWorkExp.length === 0) && data.workExperience && Array.isArray(data.workExperience) && data.workExperience.length > 0) {
          finalWorkExp = data.workExperience;
        }

        // 3. Fallback to previous experience or empty
        if (!Array.isArray(finalWorkExp) || finalWorkExp.length === 0) {
          finalWorkExp = prev.workExperience || [{ experienceStatus: 'New', country: '', yearsOfExperience: '' }];
        }

        const hasExtractedExp = Array.isArray(finalWorkExp) && finalWorkExp.some(
          (e: any) => e?.experienceStatus === 'Have experience' || (e?.country && String(e.country).trim() !== '' && String(e.country).trim() !== '-')
        );

        return {
          ...prev,
          idNumber: data.passportNumber || quickReg?.passportNumber || prev.idNumber,
          job: data.job ? data.job.toUpperCase() : (quickReg?.job ? quickReg.job.toUpperCase() : prev.job),
          religion: mapReligionValue(data.religion) || mapReligionValue(quickReg?.religion) || prev.religion,
          maritalStatus: data.maritalStatus || quickReg?.maritalStatus || prev.maritalStatus,
          phone: data.phone || prev.phone,
          email: data.email || prev.email,
          educationLevel: data.educationLevel || quickReg?.educationLevel || prev.educationLevel,
          numberOfChildren: data.numberOfChildren ? parseInt(data.numberOfChildren) : (quickReg && quickReg.numberOfChildren !== undefined && quickReg.numberOfChildren !== null ? quickReg.numberOfChildren : prev.numberOfChildren),
          height: data.height || prev.height,
          weight: data.weight || prev.weight,
          city: data.city || prev.city,
          address: data.address || prev.address,
          country: data.nationality ? data.nationality.toUpperCase() : prev.country,
          languages: mergedLanguages,
          skills: data.skills ? data.skills.split(/[,&\/;]|\band\b/gi).map((s: string) => s.trim().toUpperCase()).filter(Boolean) : prev.skills,
          emergencyContactName: data.emergencyContactName || prev.emergencyContactName,
          emergencyContactRelation: data.emergencyContactRelation || prev.emergencyContactRelation,
          emergencyContactPhone: data.emergencyContactPhone || prev.emergencyContactPhone,
          emergencyContactAddress: data.emergencyContactAddress || prev.emergencyContactAddress,
          workExperience: finalWorkExp,
          
          // Merge from Quick Registration if found:
          brokerId: (quickReg ? (quickReg.brokerId || quickReg.broker?.id) : '') || prev.brokerId,
          deploymentCountry: (quickReg ? quickReg.deploymentCountry : '') || prev.deploymentCountry || '',
          cocDocumentUrl: (quickReg ? quickReg.cocDocumentUrl : '') || prev.cocDocumentUrl || '',
          labourIdUrl: (quickReg ? quickReg.labourIdUrl : '') || prev.labourIdUrl || '',
          laborID: (quickReg ? (quickReg.laborID || quickReg.laborId) : '') || prev.laborID || '',
          candidateIdImageUrl: (quickReg ? quickReg.candidateIdImageUrl : '') || prev.candidateIdImageUrl || '',
          relativeIdImageUrl: (quickReg ? quickReg.relativeIdImageUrl : '') || prev.relativeIdImageUrl || '',
          salary: hasExtractedExp ? '1200SR' : '1000SR',
        };
      });

      setMusanedSalary(data?.salary ? String(data.salary) : null);
      setProcessingComplete(true);
      setMusanedSuccess(true);
      // Go directly to Complete Profile
      setTimeout(() => setStep(2), 800);
    } catch (err: any) {
      setMusanedError(err.message || 'An error occurred');
    } finally {
      setIsProcessing(false);
      if (musanedFileRef.current) musanedFileRef.current.value = '';
    }
  }, []);

  const handlePassportChange = (field: keyof PassportData, value: string) => {
    setPassportData(prev => ({ ...prev, [field]: value }));
  };

  const handlePersonalChange = (field: keyof CandidatePersonalInfo, value: string | string[] | number) => {
    setPersonalInfo(prev => {
      const next = { ...prev, [field]: value };
      if (field === 'workExperience' && Array.isArray(value)) {
        const hasExp = (value as any[]).some(
          (e: any) =>
            e?.experienceStatus === 'Have experience' ||
            (e?.country && String(e.country).trim() !== '' && String(e.country).trim() !== '-')
        );
        const currentSal = String(prev.salary ?? '').trim();
        if (!currentSal || /^1[,.]?[02]00(\s*(sr|sar))?$/i.test(currentSal)) {
          next.salary = hasExp ? '1200SR' : '1000SR';
        }
      }
      return next;
    });
  };

  const showSubmitError = useCallback((errInfo: { title: string; message: string; isNetwork: boolean }) => {
    setSubmitError(errInfo);
    setTimeout(() => {
      submitErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  }, []);

  const handleSubmit = async () => {
    try {
      setSubmitError(null);
      setIsSubmitting(true);

      if (!passportData.passportNumber?.trim()) {
        showSubmitError({
          title: 'Missing Passport Number',
          message: 'Please enter the candidate passport number before registering.',
          isNetwork: false,
        });
        setIsSubmitting(false);
        return;
      }

      const sessionRole = (session?.user as any)?.role;
      const allowOptionalMediaForCallingEdit = Boolean(
        isEditMode && (isEditingCallingCandidate || sessionRole === 'calling')
      );
      if (!allowOptionalMediaForCallingEdit && (!facePhoto || !fullBodyPhoto || !videoUrl)) {
        showSubmitError({
          title: 'Required Media Missing',
          message: 'Face Photo, Full Body Photo, and Candidate Video are required before registering.',
          isNetwork: false,
        });
        setIsSubmitting(false);
        return;
      }

      const [
        compressedPassport,
        compressedFace,
        compressedFullBody,
        compressedCoc,
        compressedMedical,
        compressedCandidateId,
        compressedRelativeId,
      ] = await Promise.all([
        passportImage ? compressImage(passportImage, 1000, 0.65, 220000) : Promise.resolve(null),
        facePhoto ? compressImage(facePhoto, 720, 0.65, 140000) : Promise.resolve(null),
        fullBodyPhoto ? compressImage(fullBodyPhoto, 1000, 0.65, 220000) : Promise.resolve(null),
        personalInfo.cocDocumentUrl ? compressImage(personalInfo.cocDocumentUrl, 1000, 0.65, 220000) : Promise.resolve(null),
        personalInfo.medicalDocumentUrl ? compressImage(personalInfo.medicalDocumentUrl, 1000, 0.65, 220000) : Promise.resolve(null),
        personalInfo.candidateIdImageUrl ? compressImage(personalInfo.candidateIdImageUrl, 1000, 0.65, 220000) : Promise.resolve(null),
        personalInfo.relativeIdImageUrl ? compressImage(personalInfo.relativeIdImageUrl, 1000, 0.65, 220000) : Promise.resolve(null),
      ]);

      const { cocDocumentUrl, medicalDocumentUrl, candidateIdImageUrl, relativeIdImageUrl, labourIdUrl, laborID, ...cleanPersonalInfo } = personalInfo;
      const finalLaborId = (laborID || quickRegData?.laborID || '').trim() || null;

      const url = isEditMode ? `/api/candidates/${editId}` : '/api/candidates';
      const method = isEditMode ? 'PUT' : 'POST';

      const response = await api(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passportData: {
            ...passportData,
            nationality:
              passportData.nationality?.trim() ||
              ((personalInfo.country || passportData.issuingCountry || passportData.placeOfBirth)
                ? resolveCandidateNationality({ passportData, personalInfo })
                : ''),
            placeOfBirth: passportData.placeOfBirth || personalInfo.city || '',
          },
          personalInfo: {
            ...cleanPersonalInfo,
            laborID: finalLaborId,
            cocDocumentUrl: compressedCoc,
            medicalDocumentUrl: compressedMedical,
            candidateIdImageUrl: compressedCandidateId,
            relativeIdImageUrl: compressedRelativeId,
            labourIdUrl: labourIdUrl || null,
          },
          laborID: finalLaborId,
          passportImageUrl: compressedPassport,
          facePhotoUrl: compressedFace,
          fullBodyPhotoUrl: compressedFullBody,
          videoUrl: videoUrl || null,
          allowVideo: videoUrl ? true : allowVideo,
          ...(isEditMode
            ? {}
            : {
                status: 'pending',
                isRequested: false,
                visaSelected: false,
                registeredById: session?.user?.id || null,
              }),
          quickRegistrationId: quickRegistrationId || null,
          deploymentCountry:
            personalInfo.deploymentCountry ||
            quickRegData?.deploymentCountry ||
            (isEditMode ? candidates.find(c => c.id === editId)?.deploymentCountry : undefined) ||
            null,
          agency: (personalInfo as any).agency || candidateAgency || quickRegData?.agency || quickRegData?.office || (isEditMode ? candidates.find(c => c.id === editId)?.agency : undefined) || 'daera',
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errObj: any = new Error(errorData.error || 'Failed to submit registration');
        errObj.status = response.status;
        throw errObj;
      }

      const data = await response.json();
      clearCandidatesCache();
      await invalidateCandidateStateQueries(queryClient, editId || data.id);
      queryClient.invalidateQueries({ queryKey: ['quickRegistrations'] });
      queryClient.invalidateQueries({ queryKey: ['agency-available-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['passports'] });
      window.dispatchEvent(new Event('app-refresh'));
      setRegisteredCandidateId(data.id);
      setSubmitted(true);
    } catch (err) {
      console.error('Candidate submission failed:', err);
      showSubmitError(formatRegistrationError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── SUCCESS SCREEN ──
  if (submitted) {
    return (
      <div className="max-w-lg mx-auto text-center py-20 animate-scale-pop">
        <div className="w-20 h-20 bg-success/10 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 size={40} className="text-success" />
        </div>
        <h2 className="text-2xl font-bold text-text-primary mb-2">
          {isEditMode ? 'Profile Updated!' : 'Registration Complete!'}
        </h2>
        <p className="text-text-secondary mb-8">
          Candidate <strong>{passportData.givenNames} {passportData.surname}</strong> has been successfully {isEditMode ? 'updated' : 'registered'}.
        </p>
        <div className="flex items-center justify-center gap-4 flex-wrap">
          {isEditMode && (registeredCandidateId || editId) ? (
            <Button variant="outline" onClick={() => router.push(`/candidates/${registeredCandidateId || editId}`)}>
              View Candidate Profile
            </Button>
          ) : (
            <Button variant="outline" onClick={() => {
              setSubmitted(false); setStep(1); setPassportImage(null); setFacePhoto(null); setFullBodyPhoto(null);
              setProcessingComplete(false); setPassportData(emptyPassportData);
              setPersonalInfo(emptyPersonalInfo); setCandidateAgency(''); setMusanedSuccess(false); setMusanedSalary(null);
              setImportMethod('musaned'); setVideoUrl(''); setAllowVideo(false);
              setQuickRegistrationId(null); setQuickRegData(null);
              initializedPromoRef.current = null;
              if (quickRegId) router.replace('/registration');
            }}>
              Add Another Candidate
            </Button>
          )}
          <Button
            variant="primary"
            onClick={() =>
              router.push(`/cv-generator${registeredCandidateId ? `?candidateId=${encodeURIComponent(registeredCandidateId)}` : ''}`)
            }
          >
            Generate CV
          </Button>
        </div>
      </div>
    );
  }

  // Restrict Calling role to editing Calling candidates only
  const userRole = (session?.user as any)?.role;
  if (!isSessionPending && userRole === 'calling') {
    if (!isEditMode) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-border shadow-sm space-y-4">
            <h2 className="text-xl font-black text-gray-900">Access Restricted</h2>
            <p className="text-sm text-gray-500">
              Your role (<strong>Calling</strong>) can only edit Calling candidates from the Candidates list.
            </p>
            <Button onClick={() => router.push('/candidates')}>Go to Candidates</Button>
          </div>
        </div>
      );
    }
    if (!editLoadResolved) {
      return (
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
        </div>
      );
    }
    if (!isEditingCallingCandidate) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-border shadow-sm space-y-4">
            <h2 className="text-xl font-black text-gray-900">Access Restricted</h2>
            <p className="text-sm text-gray-500">
              Your role (<strong>Calling</strong>) only has permission to edit Calling candidates.
            </p>
            <Button onClick={() => router.push('/candidates')}>Back to Candidates</Button>
          </div>
        </div>
      );
    }
  }

  // ── MAIN RENDER ──
  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-text-primary flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-50">
              <UserPlus size={22} className="text-primary" />
            </div>
            {isEditMode ? 'Edit Candidate' : 'Candidate Registration'}
          </h1>
          <p className="text-text-secondary mt-1 ml-12">{isEditMode ? 'Update candidate personal details' : 'Register new candidates for foreign employment processing'}</p>
        </div>

        {/* Top right: Scan Passport button (visible on step 1) */}
        {step === 1 && importMethod === 'musaned' && (
          <Button
            variant="outline"
            icon={<ScanLine size={16} />}
            onClick={() => { setImportMethod('passport'); setMusanedSuccess(false); setMusanedError(null); setMusanedSalary(null); }}
          >
            Scan Passport
          </Button>
        )}
        {step === 1 && importMethod === 'passport' && (
          <Button
            variant="outline"
            icon={<Upload size={16} />}
            onClick={() => { setImportMethod('musaned'); setError(null); setProcessingComplete(false); setPassportImage(null); }}
          >
            Import from Musaned
          </Button>
        )}
      </div>

      {/* Step Indicator */}
      <StepIndicator currentStep={step} onStepClick={(s) => { if (isEditMode && s === 1) return; if (s < step) setStep(s); }} />

      {/* Content Card */}
      <div className="bg-surface rounded-2xl border border-border shadow-sm p-8">

        {/* ══ STEP 1: IMPORT ══ */}
        {step === 1 && (
          <div className="space-y-8">
            {importMethod === 'musaned' ? (
              /* ── Musaned Upload Screen (Matching attached design) ── */
              <div>
                {/* Info badges */}
                <div className="flex items-center justify-center gap-6 mb-8">
                  {[
                    { icon: <FileText size={18} />, label: 'Musaned CV', desc: 'PDF document' },
                    { icon: <UploadCloud size={18} />, label: 'Auto-Fill', desc: 'Extracts all fields' },
                    { icon: <CheckCircle2 size={18} />, label: 'Fast Process', desc: 'Instant registration' },
                  ].map(b => (
                    <div key={b.label} className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">{b.icon}</div>
                      <div className="text-left">
                        <p className="text-sm font-bold text-text-primary">{b.label}</p>
                        <p className="text-[11px] text-text-tertiary">{b.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Drag & Drop zone */}
                <input type="file" accept="application/pdf" className="hidden" ref={musanedFileRef} onChange={(e) => { const f = e.target.files?.[0]; if (f) handleMusanedFile(f); }} />

                <div
                  className={cn(
                    'relative border-2 border-dashed rounded-2xl p-16 text-center transition-all duration-300 cursor-pointer group',
                    isDragOver ? 'border-primary bg-primary/5 scale-[1.01]' : 'border-gray-200 hover:border-primary/40 hover:bg-gray-50/50',
                    isProcessing && 'pointer-events-none'
                  )}
                  onClick={() => !isProcessing && musanedFileRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) handleMusanedFile(f);
                  }}
                >
                  {isProcessing ? (
                    <div className="flex flex-col items-center gap-4">
                      <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
                        <Loader2 size={32} className="text-primary animate-spin" />
                      </div>
                      <div>
                        <p className="text-lg font-bold text-text-primary">Extracting Data...</p>
                        <p className="text-sm text-text-tertiary mt-1">Reading Musaned CV PDF</p>
                      </div>
                    </div>
                  ) : musanedSuccess ? (
                    <div className="flex flex-col items-center gap-4 animate-scale-pop">
                      <div className="w-16 h-16 bg-success/10 rounded-full flex items-center justify-center">
                        <CheckCircle2 size={32} className="text-success" />
                      </div>
                      <div>
                        <p className="text-lg font-bold text-text-primary">Extraction Successful!</p>
                        <p className="text-sm text-text-tertiary mt-1">Redirecting to profile form...</p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-4">
                      <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center group-hover:bg-primary/10 group-hover:scale-110 transition-all">
                        <UploadCloud size={32} className="text-gray-400 group-hover:text-primary transition-colors" />
                      </div>
                      <div>
                        <p className="text-lg font-bold text-text-primary mb-1">Drag & drop to upload</p>
                        <p className="text-sm text-primary font-semibold cursor-pointer hover:underline">or browse</p>
                      </div>
                    </div>
                  )}
                </div>

                {musanedError && (
                  <div className="mt-4 p-4 bg-red-50 border border-red-100 rounded-xl flex items-start gap-3 animate-fade-in-up">
                    <div className="w-5 h-5 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <span className="text-red-600 text-xs font-bold">!</span>
                    </div>
                    <div className="flex-1 text-left">
                      <p className="text-sm font-bold text-red-800">Extraction Error</p>
                      <p className="text-xs text-red-600 mt-1">{musanedError}</p>
                      {candidateExists && (
                        <button
                          type="button"
                          onClick={() => router.push('/candidates')}
                          className="mt-3 px-4 py-2 bg-primary hover:bg-primary-dark text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                        >
                          Back to Candidates
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <p className="text-center text-xs text-text-tertiary mt-4">
                  Upload a Musaned Candidate CV (PDF) to auto-fill the registration form
                </p>
              </div>
            ) : (
              /* ── Passport Scan Flow ── */
              <div>
                <PassportUploader
                  onImageUploaded={performOCR}
                  isProcessing={isProcessing}
                  processingComplete={processingComplete}
                  passportImage={passportImage}
                  ocrProgress={ocrProgress}
                />
                {error && (
                  <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 animate-fade-in-up mt-4">
                    <div className="w-5 h-5 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <span className="text-red-600 text-xs font-bold">!</span>
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-medium text-red-800">{error}</p>
                      <div className="mt-2 flex gap-4">
                        <button className="text-xs text-red-600 hover:text-red-800 underline" onClick={() => { setPassportImage(null); setError(null); setProcessingComplete(false); }}>
                          Try again with a different photo
                        </button>
                        {passportImage && (
                          <button
                            type="button"
                            className="text-xs text-primary hover:text-indigo-800 font-semibold underline"
                            onClick={() => {
                              setError(null);
                              setProcessingComplete(true);
                            }}
                          >
                            Fill the form manually
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {passportImage && !processingComplete && !isProcessing && (
                  <div className="mt-4 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setProcessingComplete(true);
                      }}
                      className="text-sm font-semibold text-primary hover:text-primary-dark underline"
                    >
                      Fill the form manually
                    </button>
                  </div>
                )}
                {processingComplete && (
                  <PassportDataFields
                    data={passportData}
                    onChange={handlePassportChange}
                    animatingFields={animatingFields}
                    isExtracted={processingComplete}
                    quickRegistrationData={quickRegData}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* ══ STEP 2: PERSONAL INFO ══ */}
        {step === 2 && (
          <PersonalInfoForm
            data={personalInfo}
            onChange={handlePersonalChange}
            passportData={passportData}
            onPassportChange={handlePassportChange}
            passportImage={passportImage}
            onPassportImageChange={setPassportImage}
            facePhoto={facePhoto}
            onFacePhotoChange={setFacePhoto}
            brokers={brokers}
            onBrokerCreate={handleCreateBroker}
            fullBodyPhoto={fullBodyPhoto}
            onFullBodyPhotoChange={setFullBodyPhoto}
            videoUrl={videoUrl}
            onVideoUrlChange={setVideoUrl}
            isQuickRegImport={Boolean(quickRegistrationId)}
            quickRegistrationId={quickRegistrationId}
            quickRegistrationData={quickRegData}
            musanedSalary={musanedSalary}
          />
        )}

        {/* Production-level inline error banner (replaces native browser alert) */}
        {submitError && (
          <div
            ref={submitErrorRef}
            role="alert"
            className="mt-6 flex items-start gap-3.5 rounded-2xl border border-red-200 bg-red-50/90 px-5 py-4 text-red-900 shadow-sm animate-fade-in"
          >
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600">
              {submitError.isNetwork ? <WifiOff size={18} /> : <AlertCircle size={18} />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-red-900">{submitError.title}</p>
              <p className="mt-0.5 text-sm text-red-700 leading-relaxed">{submitError.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setSubmitError(null)}
              aria-label="Dismiss error"
              className="shrink-0 rounded-lg p-1.5 text-red-500 hover:bg-red-100 hover:text-red-700 transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between mt-10 pt-6 border-t border-border">
          <div>
            {step > 1 && !(isEditMode && step === 2) && (
              <Button variant="outline" onClick={() => { setSubmitError(null); setStep(1 as RegistrationStep); window.scrollTo(0, 0); }} icon={<ArrowLeft size={16} />}>
                Back
              </Button>
            )}
          </div>
          <div>
            {step === 1 ? (
              <Button
                onClick={() => { setSubmitError(null); setStep(2 as RegistrationStep); window.scrollTo(0, 0); }}
                disabled={!processingComplete}
                icon={<ArrowRight size={16} />}
              >
                Next: Complete Profile
              </Button>
            ) : (
              <Button onClick={handleSubmit} loading={isSubmitting} icon={<CheckCircle2 size={16} />}>
                {isEditMode ? 'Save' : 'Register'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegistrationPage() {
  return (
    <React.Suspense fallback={<div className="p-10 flex justify-center"><div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" /></div>}>
      <RegistrationContent />
    </React.Suspense>
  );
}
