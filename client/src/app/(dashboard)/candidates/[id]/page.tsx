'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Candidate } from '@/types';
import {
  ArrowLeft, Edit3, Trash2, Calendar, MapPin, Phone, Mail, User, Briefcase,
  Heart, GraduationCap, Globe, FileText, Eye, Loader2, Clock, Download, ExternalLink,
  Lock, Video, Upload, ArrowRightLeft, CheckCircle, Check, Copy, Plus
} from 'lucide-react';
import Badge from '@/components/ui/Badge';
import Input from '@/components/ui/Input';
import { cn, getFileUrl, getDownloadUrl } from '@/lib/utils';
import { api } from '@/lib/api';
import { useSession } from '@/lib/auth-client';
import { resolveCandidateNationality } from '@/lib/cvHelpers';
import { useCandidateQuery } from '@/hooks/useQueryHooks';
import { useQueryClient } from '@tanstack/react-query';

const InfoItem = ({ icon: Icon, label, value }: { icon: any; label: string; value: string | number | undefined }) => (
  <div className="group flex flex-col py-3 px-4 rounded-2xl hover:bg-primary/5 transition-colors border border-transparent hover:border-primary/10 min-w-0">
    <div className="flex items-center gap-2 mb-1">
      <Icon size={14} className="text-primary/60" />
      <p className="text-[10px] text-text-tertiary uppercase tracking-[0.15em] font-bold">{label}</p>
    </div>
    <p className="text-[15px] text-text-primary font-semibold pl-5 break-all whitespace-normal">{value || '—'}</p>
  </div>
);

export default function CandidateDetailPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const candidateId = params.id as string;
  const { data: fetchedCandidate, isLoading: isQueryLoading, refetch: refetchCandidate } = useCandidateQuery(candidateId);

  const { data: session } = useSession();
  const userRole = (session?.user as any)?.role ?? 'user';
  
  const [localCandidate, setLocalCandidate] = useState<Candidate | null>(null);
  const candidate = localCandidate || fetchedCandidate || null;
  const isLoading = isQueryLoading && !candidate;

  const [viewDoc, setViewDoc] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [insertVideoModalOpen, setInsertVideoModalOpen] = useState(false);
  const [insertVideoInput, setInsertVideoInput] = useState('');
  const [isSavingVideo, setIsSavingVideo] = useState(false);

  const [editLaborIdModalOpen, setEditLaborIdModalOpen] = useState(false);
  const [editLaborIdInput, setEditLaborIdInput] = useState('');
  const [isSavingLaborId, setIsSavingLaborId] = useState(false);
  const [copiedLaborId, setCopiedLaborId] = useState(false);

  useEffect(() => {
    if (fetchedCandidate) {
      setLocalCandidate(fetchedCandidate);
    }
  }, [fetchedCandidate]);

  const mergeAndFetchCandidate = useCallback((updatedCandidate: any) => {
    setLocalCandidate((prev: any) => {
      if (!prev) return updatedCandidate;
      const nextCandidate = { ...prev, ...updatedCandidate };
      if (updatedCandidate.personalInfo || prev.personalInfo) {
        nextCandidate.personalInfo = {
          ...prev.personalInfo,
          ...(updatedCandidate.personalInfo || {})
        };
      }
      if (updatedCandidate.passportData || prev.passportData) {
        nextCandidate.passportData = {
          ...prev.passportData,
          ...(updatedCandidate.passportData || {})
        };
      }
      return nextCandidate;
    });
    queryClient.invalidateQueries({ queryKey: ['candidate', candidateId] });
    refetchCandidate();
  }, [candidateId, queryClient, refetchCandidate]);

  const handleDownloadFile = async (url: string, filename: string) => {
    try {
      const fileUrl = getFileUrl(url);
      const res = await fetch(fileUrl);
      if (!res.ok) throw new Error('Fetch failed');
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('Instant download failed:', err);
      window.open(getFileUrl(url), '_blank');
    }
  };

  const handleSaveLaborId = async () => {
    setIsSavingLaborId(true);
    try {
      const res = await api(`/api/candidates/${params.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          laborID: editLaborIdInput.trim()
        }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to save Labor ID');
      }
      const updatedCandidate = await res.json();
      mergeAndFetchCandidate(updatedCandidate);
      setEditLaborIdModalOpen(false);
      setEditLaborIdInput('');
      setSuccessMessage('Labor ID successfully updated!');
      setTimeout(() => setSuccessMessage(null), 3000);
      window.dispatchEvent(new Event('app-refresh'));
    } catch (err: any) {
      alert(err.message || 'Failed to save Labor ID');
    } finally {
      setIsSavingLaborId(false);
    }
  };

  const handleSaveVideoPath = async () => {
    setIsSavingVideo(true);
    try {
      const res = await api(`/api/candidates/${params.id}`, {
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
      const updatedCandidate = await res.json();
      mergeAndFetchCandidate(updatedCandidate);
      setInsertVideoModalOpen(false);
      setInsertVideoInput('');
      setSuccessMessage('Video path successfully updated!');
      setTimeout(() => setSuccessMessage(null), 3000);
      window.dispatchEvent(new Event('app-refresh'));
    } catch (err: any) {
      alert(err.message || 'Failed to save video path');
    } finally {
      setIsSavingVideo(false);
    }
  };

  const handleDeleteVideo = async () => {
    if (!confirm('Are you sure you want to delete the video for this candidate? This action cannot be undone.')) return;
    try {
      const res = await api(`/api/candidates/${params.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          videoUrl: null,
          quickVideoUrl: null,
          allowVideo: false
        }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to delete video');
      }
      const updatedCandidate = await res.json();
      mergeAndFetchCandidate(updatedCandidate);
      setSuccessMessage('Video successfully deleted!');
      setTimeout(() => setSuccessMessage(null), 3000);
      window.dispatchEvent(new Event('app-refresh'));
    } catch (err: any) {
      alert(err.message || 'Failed to delete video');
    }
  };

  const handleImportFile = async (field: string, file: File) => {
    const limit = 50 * 1024 * 1024;
    if (file.size > limit) {
      alert(`Max file size is ${limit / (1024 * 1024)}MB`);
      return;
    }

    const fileType = (file.type || '').toLowerCase();
    const fileName = (file.name || '').toLowerCase();
    const isVideo = fileType.startsWith('video/') || /\.(mp4|webm|mov|avi|mkv|m4v|3gp|wmv)$/i.test(fileName);
    const isPdf = fileType === 'application/pdf' || /\.pdf$/i.test(fileName);
    const isImage = fileType.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp|avif)$/i.test(fileName);

    if (field === 'quickVideoUrl' || field === 'videoUrl') {
      if (!isVideo) {
        alert('Only video files (MP4, WebM, MOV) are allowed for Candidate Video.');
        return;
      }
    } else {
      if (isVideo) {
        alert('Videos are not allowed here. Please upload an image or PDF document.');
        return;
      }
      if (field === 'passportImageUrl' || field === 'candidateIdImageUrl' || field === 'relativeIdImageUrl') {
        if (!isImage) {
          alert('Please upload an image file (JPG, PNG, WebP).');
          return;
        }
      } else {
        if (!isImage && !isPdf) {
          alert('Please upload an image file (JPG, PNG) or PDF document.');
          return;
        }
      }
    }

    setIsImporting(field);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      if (ev.target?.result) {
        const base64 = ev.target.result as string;
        try {
          const res = await api(`/api/candidates/${params.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [field]: base64 }),
          });
          if (!res.ok) throw new Error('Failed to upload');
          const updatedCandidate = await res.json();
          mergeAndFetchCandidate(updatedCandidate);
          setSuccessMessage('Document successfully imported!');
          setTimeout(() => setSuccessMessage(null), 3000);
        } catch (err) {
          alert('Failed to import document.');
        } finally {
          setIsImporting(null);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (params.id) refetchCandidate();
  }, [params.id, refetchCandidate]);

  const handleDelete = async () => {
    if (!candidate) return;
    if (!confirm('Are you sure you want to delete this candidate? This action cannot be undone.')) return;
    try {
      await api(`/api/candidates/${candidate.id}`, { method: 'DELETE' });
      router.push('/candidates');
    } catch { alert('Failed to delete'); }
  };



  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={36} className="text-primary animate-spin" />
          <p className="text-text-tertiary">Loading candidate...</p>
        </div>
      </div>
    );
  }

  if (!candidate) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <p className="text-text-tertiary text-lg">Candidate not found.</p>
        <button onClick={() => router.push('/candidates')} className="text-primary hover:underline font-medium">← Back to Candidates</button>
      </div>
    );
  }

  const c = candidate;
  const pd = c.passportData;
  const pi = c.personalInfo;


  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in pb-10">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <button onClick={() => router.back()} className="flex items-center gap-2 text-text-secondary hover:text-primary transition-colors font-bold text-[13px] uppercase tracking-wider">
          <ArrowLeft size={16} /> Back
        </button>
      </div>



      {/* Profile Header Card (Inspiration Design) */}
      <div className="bg-white rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] overflow-hidden">
        {/* Light Blue Header Section */}
        <div className="bg-[#F0F6FB] px-8 py-10 flex flex-col sm:flex-row items-center sm:items-start gap-8 relative">

          {/* Avatar */}
          <div className="relative shrink-0">
            <div className="w-40 h-40 rounded-full bg-white shadow-xl shadow-black/5 flex items-center justify-center overflow-hidden border-[6px] border-white ring-1 ring-black/5">
              {c.facePhotoUrl ? (
                <img src={getFileUrl(c.facePhotoUrl)} alt="Face" className="w-full h-full object-cover" crossOrigin="anonymous" />
              ) : (
                <span className="text-primary font-black text-5xl">{pd.givenNames.charAt(0)}{pd.surname.charAt(0)}</span>
              )}
            </div>
            {/* Status Badge Overlapping Avatar */}
            <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 bg-[#A020F0] text-white text-[11px] font-bold px-4 py-1.5 rounded-full border-2 border-white shadow-md whitespace-nowrap">
              {c.status.toUpperCase()}
            </div>
          </div>

          {/* Details */}
          <div className="flex-1 flex flex-col justify-center sm:mt-2 text-center sm:text-left w-full">
            <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold text-[#1E293B] tracking-tight">{pd.givenNames} {pd.surname}</h1>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 mt-2.5">
                  {/* Small Badges */}
                  {c.isRequested && (
                    <span className="text-[#FF7A59] border border-[#FF7A59]/30 bg-white rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">Requested</span>
                  )}
                  <span className="text-indigo-600 border border-indigo-200 bg-white rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">Candidate</span>
                  {pi.job && (
                    <span className="text-gray-600 border border-gray-200 bg-white rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">{pi.job}</span>
                  )}
                </div>

                <div className="mt-5">
                  <p className="text-gray-800 text-[15px] font-medium">{pi.job || 'Unassigned'}</p>
                  <p className="text-gray-500 text-[13px] font-medium mt-1 flex items-center justify-center sm:justify-start gap-1.5">
                    <MapPin size={14} className="text-gray-400" /> {pd.placeOfBirth ? `${pd.placeOfBirth}, ` : ''}{resolveCandidateNationality(c)}
                  </p>
                </div>
              </div>

              {/* Top Right Actions (Like the 'send message' button) */}
              {(() => {
                const isCallingCandidate =
                  c.broker?.name?.trim().toUpperCase() === 'CALLING' ||
                  pi.job?.trim().toUpperCase() === 'CALLING';
                const canEdit = userRole !== 'calling' || isCallingCandidate;
                const canDelete = userRole !== 'calling';
                if (!canEdit && !canDelete) return null;
                return (
                  <div className="flex flex-row xl:flex-col items-center xl:items-end justify-center gap-2 mt-4 xl:mt-0">
                    {canEdit && (
                      <button
                        onClick={() => router.push(`/registration?edit=${c.id}`)}
                        className="flex items-center justify-center gap-2 px-5 py-2 rounded-md text-xs font-bold shadow-sm transition-all w-full xl:w-auto bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 hover:border-gray-300 cursor-pointer"
                      >
                        <Edit3 size={14} /> Edit Profile
                      </button>
                    )}
                    {canDelete && (
                      <button
                        onClick={() => handleDelete()}
                        className="flex items-center justify-center gap-2 px-5 py-2 bg-white text-red-600 border border-red-100 hover:bg-red-50 hover:border-red-200 rounded-md text-xs font-bold shadow-sm transition-all w-full xl:w-auto cursor-pointer"
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Stats / Bottom Section */}
        <div className="bg-white px-8 py-5 flex flex-col sm:flex-row items-center justify-between border-t border-gray-200">
          <div className="flex items-center gap-10">
            <div className="text-center">
              <p className="text-2xl font-black text-gray-900">{pi.languages?.length || 0}</p>
              <p className="text-[11px] text-gray-500 uppercase tracking-wider font-bold mt-0.5">Languages</p>
            </div>
            <div className="w-px h-10 bg-gray-200"></div>
            <div className="text-center">
              <p className="text-2xl font-black text-gray-900">{pi.skills?.length || 0}</p>
              <p className="text-[11px] text-gray-500 uppercase tracking-wider font-bold mt-0.5">Skills</p>
            </div>
            <div className="w-px h-10 bg-gray-200 hidden sm:block"></div>
            <div className="text-center hidden sm:block">
              <p className="text-2xl font-black text-gray-900">{pi.workExperience?.length || 0}</p>
              <p className="text-[11px] text-gray-500 uppercase tracking-wider font-bold mt-0.5">Experience</p>
            </div>
          </div>

          <div className="mt-6 sm:mt-0 w-full sm:w-auto">
            {c.broker?.name === 'Calling' ? (
              <div className="w-full sm:w-auto flex items-center justify-center gap-2 px-10 py-3 rounded-md font-bold text-sm bg-gray-100 text-gray-400 border border-gray-200/50 cursor-not-allowed select-none" title="CV is not available for Calling candidates.">
                <FileText size={16} /> CV Not Available
              </div>
            ) : c.isLocked ? (
              <div className="w-full sm:w-auto flex items-center justify-center gap-2 px-10 py-3 rounded-md font-bold text-sm bg-gray-100 text-gray-400 border border-gray-200/50 cursor-not-allowed select-none" title="Candidate is locked. CV generation is unavailable.">
                <Lock size={16} /> CV Locked
              </div>
            ) : (
              <button
                onClick={() => router.push(`/cv-generator?candidateId=${c.id}`)}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-10 py-3 rounded-md font-bold text-sm shadow-md transition-all transform bg-[#00A4EF] text-white hover:bg-[#0093D6] hover:shadow-lg hover:-translate-y-0.5 cursor-pointer"
              >
                <FileText size={16} /> Generate CV
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column */}
        <div className="lg:col-span-2 space-y-6">
          {/* Candidate Video */}
          {(() => {
            const activeVideoUrl = c.videoUrl || c.quickVideoUrl || null;

            if (!activeVideoUrl) {
              return (
                <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8 text-center py-12 flex flex-col items-center">
                  <svg className="w-12 h-12 text-gray-300 mx-auto mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  <p className="text-text-secondary font-semibold text-sm mb-4">Video is not uploaded</p>
                  <button
                    onClick={() => { setInsertVideoInput(''); setInsertVideoModalOpen(true); }}
                    className="flex items-center gap-2 px-5 py-2 bg-primary text-white rounded-xl text-xs font-bold shadow-sm transition-all hover:bg-primary/95 cursor-pointer"
                  >
                    <Video size={14} /> Insert Video Path / Token
                  </button>
                </div>
              );
            }

            const isYouTube = activeVideoUrl.includes('youtube.com') || activeVideoUrl.includes('youtu.be');
            const getYouTubeEmbedUrl = (url: string) => {
              const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
              const match = url.match(regExp);
              if (match && match[2].length === 11) {
                return `https://www.youtube.com/embed/${match[2]}`;
              }
              return url;
            };

            return (
              <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
                <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
                  <h2 className="text-lg font-bold text-text-primary flex items-center gap-2">
                    <svg className="w-5 h-5 text-primary animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    Candidate Video
                  </h2>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => { setInsertVideoInput(activeVideoUrl || ''); setInsertVideoModalOpen(true); }}
                      className="flex items-center gap-1.5 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-text-secondary hover:text-text-primary rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      <Video size={13} /> Replace Video Path
                    </button>
                    <button
                      onClick={handleDeleteVideo}
                      className="flex items-center gap-1.5 px-4 py-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl text-xs font-bold transition-all border border-red-100 hover:border-red-200 cursor-pointer"
                    >
                      <Trash2 size={13} /> Delete Video
                    </button>
                  </div>
                </div>
                <div className="relative aspect-video rounded-2xl overflow-hidden border border-border bg-black shadow-sm group">
                  {isYouTube ? (
                    <iframe
                      key={activeVideoUrl}
                      src={getYouTubeEmbedUrl(activeVideoUrl)}
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      key={activeVideoUrl}
                      src={getFileUrl(activeVideoUrl)}
                      controls
                      className="w-full h-full object-contain"
                      crossOrigin="anonymous"
                    />
                  )}
                </div>
              </div>
            );
          })()}

          {/* Passport Information */}
          <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
            <h2 className="text-lg font-bold text-text-primary mb-6 flex items-center gap-2">
              <FileText size={20} className="text-primary" /> Passport Information
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <InfoItem icon={FileText} label="Passport Number" value={pd.passportNumber} />
              <InfoItem icon={Globe} label="Nationality" value={resolveCandidateNationality(c)} />
              <InfoItem icon={MapPin} label="Issuing Country" value={pd.issuingCountry} />
              <InfoItem icon={MapPin} label="Place of Birth" value={pd.placeOfBirth} />
              <InfoItem icon={Calendar} label="Date of Birth" value={pd.dateOfBirth ? new Date(pd.dateOfBirth).toLocaleDateString() : ''} />
              <InfoItem icon={User} label="Gender" value={pd.gender} />
              <InfoItem icon={Calendar} label="Date of Issue" value={pd.dateOfIssue ? new Date(pd.dateOfIssue).toLocaleDateString() : ''} />
              <InfoItem icon={Calendar} label="Date of Expiry" value={pd.dateOfExpiry ? new Date(pd.dateOfExpiry).toLocaleDateString() : ''} />
            </div>
          </div>

          {/* Personal Details */}
          <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
            <h2 className="text-lg font-bold text-text-primary mb-6 flex items-center gap-2">
              <User size={20} className="text-primary" /> Personal Details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <InfoItem icon={Heart} label="Marital Status" value={pi.maritalStatus} />
              <InfoItem icon={User} label="Children" value={pi.numberOfChildren} />
              <InfoItem icon={Heart} label="Religion" value={pi.religion} />
              <div className="group flex flex-col py-3 px-4 rounded-2xl hover:bg-primary/5 transition-colors border border-transparent hover:border-primary/10">
                <div className="flex items-center gap-2 mb-1">
                  <Phone size={14} className="text-primary/60" />
                  <p className="text-[10px] text-text-tertiary uppercase tracking-[0.15em] font-bold">Phone Numbers</p>
                </div>
                <div className="space-y-1 pl-5">
                  <p className="text-[15px] text-text-primary font-semibold">{pi.phone || '—'}</p>
                  {pi.additionalPhones && pi.additionalPhones.length > 0 && pi.additionalPhones.map((p: any, i: number) => (
                    <p key={i} className="text-[15px] text-text-primary font-semibold">{p}</p>
                  ))}
                </div>
              </div>
              <InfoItem icon={Mail} label="Email" value={pi.email} />
              <InfoItem icon={MapPin} label="Address" value={[pi.address, pi.city, pi.state, pi.country].filter(Boolean).join(', ')} />
              <InfoItem icon={GraduationCap} label="Education" value={pi.educationLevel} />
              <InfoItem icon={Briefcase} label="Job" value={pi.job} />
              <InfoItem icon={Globe} label="Deployment Country" value={c.deploymentCountry || pi.deploymentCountry} />
              <InfoItem icon={FileText} label="ID Number" value={pi.idNumber} />
              <div className="group flex flex-col py-3 px-4 rounded-2xl hover:bg-primary/5 transition-colors border border-transparent hover:border-primary/10 min-w-0 bg-gray-50 border-gray-200">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <FileText size={14} className="text-primary/60" />
                    <p className="text-[10px] text-text-tertiary uppercase tracking-[0.15em] font-bold">Labor ID</p>
                  </div>
                  <button 
                    onClick={() => {
                      setEditLaborIdInput(c.laborID || '');
                      setEditLaborIdModalOpen(true);
                    }} 
                    className="p-1.5 bg-gray-100 hover:bg-gray-200/80 rounded-lg text-primary hover:text-primary-dark transition-all cursor-pointer flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100"
                    title="Edit Labor ID"
                  >
                    <Edit3 size={11} />
                  </button>
                </div>
                <div className="pl-5 pt-1">
                  {(() => {
                    const displayLaborId = c.laborID || pi.laborID || null;
                    const laborDocUrl = c.labourIdUrl || pi.labourIdUrl;

                    if (displayLaborId) {
                      return (
                        <div className="flex items-center gap-2 group/copy">
                          <p 
                            onClick={(e) => {
                              e.stopPropagation();
                              navigator.clipboard.writeText(displayLaborId);
                              setCopiedLaborId(true);
                              setTimeout(() => setCopiedLaborId(false), 2000);
                            }}
                            className="text-[15px] text-text-primary font-semibold break-all whitespace-normal select-all cursor-pointer hover:text-primary transition-colors py-0.5 px-1.5 rounded hover:bg-primary/5"
                            title="Click to copy Labor ID"
                          >
                            {displayLaborId}
                          </p>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              navigator.clipboard.writeText(displayLaborId);
                              setCopiedLaborId(true);
                              setTimeout(() => setCopiedLaborId(false), 2000);
                            }}
                            className={cn(
                              "p-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 text-xs",
                              copiedLaborId ? "text-emerald-600 bg-emerald-50" : "text-text-tertiary hover:bg-gray-200 hover:text-primary"
                            )}
                            title={copiedLaborId ? "Copied!" : "Copy Labor ID"}
                          >
                            {copiedLaborId ? (
                              <>
                                <Check size={14} className="text-emerald-500" />
                                <span className="text-emerald-600 font-semibold text-xs">Copied!</span>
                              </>
                            ) : (
                              <Copy size={14} />
                            )}
                          </button>
                          {laborDocUrl && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setViewDoc(laborDocUrl);
                              }}
                              className="p-1 rounded text-primary hover:bg-primary/10 transition-all cursor-pointer ml-1"
                              title="View Labor ID Image"
                            >
                              <Eye size={14} />
                            </button>
                          )}
                        </div>
                      );
                    }

                    if (laborDocUrl) {
                      return (
                        <div className="flex items-center gap-3">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewDoc(laborDocUrl);
                            }}
                            className="inline-flex items-center gap-2 px-3 py-1.5 bg-primary/10 text-primary hover:bg-primary hover:text-white rounded-lg transition-all border border-primary/20 shadow-sm font-semibold text-xs cursor-pointer"
                          >
                            <Eye size={14} /> View Labor ID Image
                          </button>
                          <button
                            onClick={() => {
                              setEditLaborIdInput('');
                              setEditLaborIdModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-text-secondary hover:text-primary hover:bg-primary/5 border border-dashed border-border rounded-lg cursor-pointer"
                          >
                            <Plus size={12} /> Add Text ID
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div className="flex items-center gap-3">
                        <span className="text-[15px] text-text-tertiary font-semibold">—</span>
                        <button
                          onClick={() => {
                            setEditLaborIdInput('');
                            setEditLaborIdModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-primary bg-primary/10 hover:bg-primary hover:text-white rounded-lg transition-all border border-primary/20 cursor-pointer"
                        >
                          <Plus size={12} /> Add Labor ID
                        </button>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>

          {/* Work Experience */}
          <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
            <h2 className="text-lg font-bold text-text-primary mb-6 flex items-center gap-2">
              <Briefcase size={20} className="text-primary" /> Work Experience
            </h2>
            {(() => {
              const rawExp = pi.workExperience || (c as any).workExperience || (c as any).jobExperience;
              let expList: any[] = [];
              if (Array.isArray(rawExp)) {
                expList = rawExp;
              } else if (typeof rawExp === 'string' && rawExp.trim()) {
                try {
                  expList = JSON.parse(rawExp);
                } catch (e) {
                  expList = [{ country: rawExp, yearsOfExperience: '', experienceStatus: 'Have experience' }];
                }
              }

              if (!Array.isArray(expList) || expList.length === 0) {
                return (
                  <div className="py-6 text-center text-text-secondary bg-gray-50/50 rounded-2xl border border-dashed border-gray-200">
                    <p className="text-sm font-medium">No experience recorded</p>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {expList.map((exp: any, idx: number) => {
                    const isExp = exp.experienceStatus === 'Have experience' || (exp.country && exp.country.trim() !== '');
                    const statusLabel = isExp ? 'Experienced' : (exp.experienceStatus || 'New');
                    const countryVal = exp.country || exp.countryName || '—';
                    const yearsVal = exp.yearsOfExperience || exp.years || '—';

                    return (
                      <div key={idx} className="group flex flex-col py-4 px-5 rounded-2xl hover:bg-primary/5 transition-colors border border-gray-100 hover:border-primary/20 min-w-0 bg-gray-50/60">
                        <div className="flex items-center justify-between mb-3">
                          <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg ${isExp ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-gray-100 text-gray-600 border border-gray-200'}`}>
                            {statusLabel}
                          </span>
                        </div>
                        {isExp ? (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <MapPin size={13} className="text-primary/60 shrink-0" />
                              <p className="text-[10px] text-text-tertiary uppercase tracking-wider font-bold">Country</p>
                            </div>
                            <p className="text-sm font-bold text-text-primary pl-5">{countryVal}</p>

                            <div className="flex items-center gap-2 pt-1">
                              <Clock size={13} className="text-primary/60 shrink-0" />
                              <p className="text-[10px] text-text-tertiary uppercase tracking-wider font-bold">Years of Experience</p>
                            </div>
                            <p className="text-sm font-bold text-text-primary pl-5">{yearsVal} {yearsVal !== '—' && !yearsVal.toString().includes('year') ? (Number(yearsVal) === 1 ? 'Year' : 'Years') : ''}</p>
                          </div>
                        ) : (
                          <p className="text-xs text-text-tertiary font-medium">No previous overseas experience listed.</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Skills & Languages */}
          <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
            <h2 className="text-lg font-bold text-text-primary mb-6 flex items-center gap-2">
              <Briefcase size={20} className="text-primary" /> Skills & Languages
            </h2>
            <div className="space-y-6">
              <div>
                <p className="text-[11px] text-text-tertiary uppercase tracking-[0.1em] font-bold mb-3">Languages</p>
                <div className="flex flex-wrap gap-2">
                  {pi.languages?.length > 0 ? pi.languages.map((l: any) => (
                    <span key={l} className="px-4 py-1.5 bg-primary/5 text-primary text-sm font-bold rounded-xl border border-primary/10">{l}</span>
                  )) : <span className="text-text-tertiary text-sm font-semibold pl-1">—</span>}
                </div>
              </div>
              <div>
                <p className="text-[11px] text-text-tertiary uppercase tracking-[0.1em] font-bold mb-3">Skills</p>
                <div className="flex flex-wrap gap-2">
                  {pi.skills?.length > 0 ? pi.skills.map((s: any) => (
                    <span key={s} className="px-4 py-1.5 bg-emerald-50 text-emerald-700 text-sm font-bold rounded-xl border border-emerald-100">{s}</span>
                  )) : <span className="text-text-tertiary text-sm font-semibold pl-1">—</span>}
                </div>
              </div>
            </div>
          </div>

          {/* Emergency Contact */}
          <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
            <h2 className="text-lg font-bold text-text-primary mb-6 flex items-center gap-2">
              <Phone size={20} className="text-red-500" /> Emergency Contact
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InfoItem icon={User} label="Name" value={pi.emergencyContactName} />
              <InfoItem icon={Heart} label="Relation" value={pi.emergencyContactRelation} />
              <InfoItem icon={Phone} label="Phone" value={pi.emergencyContactPhone} />
              <InfoItem icon={MapPin} label="Address" value={pi.emergencyContactAddress} />
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Broker Details */}
          <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
            <h2 className="text-lg font-bold text-text-primary mb-6 flex items-center gap-2">
              <User size={20} className="text-primary" /> Broker Details
            </h2>
            {c.broker ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3 p-4 bg-primary/5 rounded-[1.25rem] border border-primary/10">
                  <div className="p-2.5 bg-primary/10 text-primary rounded-xl">
                    <User size={18} />
                  </div>
                  <div>
                    <p className="text-[10px] text-primary/70 uppercase tracking-[0.1em] font-bold">Broker Name</p>
                    <span className="text-[15px] font-bold text-primary">{c.broker.name}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 p-4 bg-gray-50/80 rounded-[1.25rem] border border-gray-100">
                <p className="text-text-tertiary text-[15px] font-semibold">No broker assigned</p>
              </div>
            )}
          </div>

          {/* Registrar Details (Super Admin only) */}
          {userRole === 'super_admin' && (
            <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
              <h2 className="text-lg font-bold text-text-primary mb-6 flex items-center gap-2">
                <User size={20} className="text-purple-600" /> Registrar Details
              </h2>
              <div className="flex items-center gap-3 p-4 bg-purple-50/50 rounded-[1.25rem] border border-purple-100/50">
                <div className="p-2.5 bg-purple-100 text-purple-600 rounded-xl font-bold text-sm flex items-center justify-center w-10 h-10">
                  {c.registeredBy ? c.registeredBy.charAt(0).toUpperCase() : 'A'}
                </div>
                <div>
                  <p className="text-[10px] text-purple-700/70 uppercase tracking-[0.1em] font-bold">Registered By</p>
                  <span className="text-[15px] font-bold text-purple-900">{c.registeredBy || 'Admin'}</span>
                </div>
              </div>
            </div>
          )}

          {/* Generated CV */}
          {c.broker?.name !== 'Calling' && (
            <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
              <h2 className="text-lg font-bold text-text-primary mb-6 flex items-center gap-2">
                <FileText size={20} className="text-emerald-500" /> Generated CV
              </h2>
              {c.latestCVTemplate ? (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-3 p-4 bg-emerald-50/50 rounded-[1.25rem] border border-emerald-100/50">
                    <div className="p-2.5 bg-emerald-100 text-emerald-600 rounded-xl">
                      <FileText size={18} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] text-emerald-700/70 uppercase tracking-[0.1em] font-bold">Template Layout</p>
                      <span className="text-[15px] font-bold text-emerald-800 uppercase block truncate">{c.latestCVTemplate}</span>
                    </div>
                    {c.isLocked ? (
                      <span className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-red-50 text-red-650 border border-red-200/60 rounded-xl text-xs font-black select-none" title="Candidate is locked. CV is unavailable.">
                        <Lock size={12} className="text-red-500" />
                        Locked
                      </span>
                    ) : (
                      <button
                        onClick={() => router.push(`/generated-cvs?folder=${c.latestCVTemplate}&search=${c.passportData.passportNumber}`)}
                        className="shrink-0 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all cursor-pointer"
                      >
                        View
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-3 p-4 bg-gray-50/80 rounded-[1.25rem] border border-gray-100">
                    <p className="text-text-tertiary text-[15px] font-semibold">No CV generated yet</p>
                  </div>
                  <button onClick={() => router.push(`/cv-generator?candidateId=${c.id}`)} className="w-full py-3 bg-emerald-100 text-emerald-800 rounded-xl text-sm font-bold hover:bg-emerald-200 transition-colors">
                    Generate CV
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Shelf ID */}
          <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
            <h2 className="text-lg font-bold text-text-primary mb-4 flex items-center gap-2">
              <FileText size={20} className="text-primary" /> Shelf ID
            </h2>
            <div className="px-5 py-3 bg-gray-50/80 text-text-primary rounded-xl text-[15px] font-mono font-bold inline-block border border-gray-200/50 tracking-wider">
              {c.shelfId || 'UNASSIGNED'}
            </div>
          </div>

          {/* Documents */}
          <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
            <h2 className="text-lg font-bold text-text-primary mb-6 flex items-center gap-2">
              <FileText size={20} className="text-primary" /> Documents
            </h2>
            <div className="space-y-3">
              {[
                { label: 'COC Certificate', url: c.cocDocumentUrl, field: 'cocDocumentUrl', color: 'primary', accept: 'image/png,image/jpeg,image/jpg,image/webp,image/*,application/pdf' },
                { label: 'Medical Report', url: c.medicalDocumentUrl, field: 'medicalDocumentUrl', color: 'emerald', accept: 'image/png,image/jpeg,image/jpg,image/webp,image/*,application/pdf' },
                { label: 'Passport Scan', url: c.passportImageUrl, field: 'passportImageUrl', color: 'primary', accept: 'image/png,image/jpeg,image/jpg,image/webp,image/*' },
                { label: 'Candidate ID', url: c.candidateIdImageUrl, field: 'candidateIdImageUrl', color: 'blue', accept: 'image/png,image/jpeg,image/jpg,image/webp,image/*' },
                { label: 'Relative ID', url: c.relativeIdImageUrl, field: 'relativeIdImageUrl', color: 'amber', accept: 'image/png,image/jpeg,image/jpg,image/webp,image/*' },
                { label: 'Labour ID', url: c.labourIdUrl || undefined, field: 'labourIdUrl', color: 'violet', accept: 'image/png,image/jpeg,image/jpg,image/webp,image/*,application/pdf' },
                { label: 'Candidate Video', url: c.quickVideoUrl, field: 'quickVideoUrl', color: 'pink', accept: 'video/mp4,video/webm,video/quicktime,video/*' },
              ].map((doc) => (
                <div key={doc.field} className="flex items-center justify-between p-4 bg-gray-50/80 rounded-[1.25rem] border border-transparent hover:border-gray-200/50 transition-colors">
                  <span className="text-[14px] font-bold text-text-primary">{doc.label}</span>
                  <div className="flex items-center gap-2">
                    {doc.url ? (
                      <>
                        <button
                          onClick={() => {
                            if (doc.field === 'labourIdUrl' && doc.url && !(doc.url.startsWith('http') || doc.url.startsWith('/') || doc.url.startsWith('data:'))) {
                              setViewDoc(doc.url);
                            } else {
                              setViewDoc(getFileUrl(doc.url!));
                            }
                          }}
                          className={`p-2 bg-${doc.color}-100 hover:bg-${doc.color}-200 text-${doc.color}-600 rounded-xl transition-colors cursor-pointer flex items-center justify-center`}
                          title={`View ${doc.label}`}
                        >
                          <Eye size={16} />
                        </button>
                        {!doc.url.toLowerCase().endsWith('.pdf') && !doc.url.startsWith('data:application/pdf') && (
                          <button
                            onClick={() => handleDownloadFile(doc.url!, `${c.passportData.passportNumber || 'document'}_${doc.label.replace(/\s+/g, '_')}`)}
                            className="p-2 bg-gray-100 hover:bg-gray-200 text-gray-605 rounded-xl transition-colors cursor-pointer flex items-center justify-center"
                            title={`Download ${doc.label}`}
                          >
                            <Download size={16} />
                          </button>
                        )}
                        <label
                          className="p-2 bg-gray-100 hover:bg-gray-200 text-primary rounded-xl transition-colors cursor-pointer flex items-center justify-center"
                          title={`Replace ${doc.label}`}
                        >
                          {isImporting === doc.field ? (
                            <Loader2 size={16} className="animate-spin text-primary" />
                          ) : (
                            <ArrowRightLeft size={16} />
                          )}
                          <input
                            type="file"
                            accept={doc.accept}
                            className="hidden"
                            disabled={isImporting !== null}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleImportFile(doc.field, file);
                              if (e.target) e.target.value = '';
                            }}
                          />
                        </label>
                      </>
                    ) : (
                      <label
                        className="p-2 bg-emerald-100 hover:bg-emerald-200 text-emerald-600 rounded-xl transition-colors cursor-pointer flex items-center justify-center"
                        title={`Import ${doc.label}`}
                      >
                        {isImporting === doc.field ? (
                          <Loader2 size={16} className="animate-spin text-emerald-600" />
                        ) : (
                          <Upload size={16} />
                        )}
                        <input
                          type="file"
                          accept={doc.accept}
                          className="hidden"
                          disabled={isImporting !== null}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleImportFile(doc.field, file);
                            if (e.target) e.target.value = '';
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Registration Info */}
          <div className="bg-surface rounded-[2rem] border border-border/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8">
            <h2 className="text-lg font-bold text-text-primary mb-3">Registration</h2>
            <p className="text-[15px] font-medium text-text-secondary">
              Registered on <span className="font-bold text-text-primary">{new Date(c.registeredAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
            </p>
          </div>
        </div>
      </div>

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
            <div className="p-4 flex items-center justify-center overflow-auto max-h-[80vh] w-full">
              {!(displayDoc.startsWith('http') || displayDoc.startsWith('/') || displayDoc.startsWith('data:')) ? (
                <div className="text-center py-12 px-6 bg-gray-50 rounded-2xl border border-gray-250 max-w-md w-full">
                  <FileText className="mx-auto text-primary mb-3" size={48} />
                  <h4 className="text-lg font-bold text-text-primary mb-1">Labour ID (Text Value)</h4>
                  <p className="text-2xl font-mono font-black text-primary tracking-wider my-4 bg-white py-3 px-4 rounded-xl border border-gray-200/60 shadow-sm select-all">
                    {displayDoc}
                  </p>
                  <p className="text-xs text-text-tertiary">This is a text-only Labour ID entered during registration. You can view or copy it above.</p>
                </div>
              ) : displayDoc.startsWith('data:image') || (displayDoc.startsWith('http') && !displayDoc.toLowerCase().endsWith('.pdf')) ? (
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
      {/* Insert/Replace Video Modal */}
      {insertVideoModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setInsertVideoModalOpen(false)}>
          <div className="bg-white rounded-[1.5rem] shadow-2xl max-w-md w-full overflow-hidden scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-border bg-gray-50">
              <h3 className="font-bold text-text-primary text-lg flex items-center gap-2">
                <Video className="text-primary" size={20} /> Insert Video Path / URL
              </h3>
              <button onClick={() => setInsertVideoModalOpen(false)} className="text-text-tertiary hover:text-text-primary p-1 rounded-lg hover:bg-gray-200 transition-colors">✕</button>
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
              <button onClick={() => setInsertVideoModalOpen(false)} className="px-4 py-2 text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors">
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
      {/* Edit Labor ID Modal */}
      {editLaborIdModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setEditLaborIdModalOpen(false)}>
          <div className="bg-white rounded-[1.5rem] shadow-2xl max-w-md w-full overflow-hidden scale-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-border bg-gray-50">
              <h3 className="font-bold text-text-primary text-lg flex items-center gap-2">
                <FileText className="text-primary" size={20} /> Edit Labor ID
              </h3>
              <button onClick={() => setEditLaborIdModalOpen(false)} className="text-text-tertiary hover:text-text-primary p-1 rounded-lg hover:bg-gray-200 transition-colors">✕</button>
            </div>
            <div className="p-6">
              <label className="block text-sm font-semibold text-text-primary mb-2">Update the candidate's Labor ID:</label>
              <Input 
                autoFocus
                placeholder="Enter Labor ID" 
                value={editLaborIdInput} 
                onChange={(e) => setEditLaborIdInput(e.target.value)} 
                className="w-full"
              />
            </div>
            <div className="p-5 border-t border-border flex justify-end gap-3 bg-gray-50">
              <button onClick={() => setEditLaborIdModalOpen(false)} className="px-4 py-2 text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors">
                Cancel
              </button>
              <button 
                disabled={isSavingLaborId}
                onClick={handleSaveLaborId}
                className="px-6 py-2 text-sm font-bold text-white bg-primary hover:bg-primary/95 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-all shadow-md hover:shadow-lg flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingLaborId ? <Loader2 size={13} className="animate-spin" /> : null}
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Floating Success Toast */}
      {successMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm tracking-wider px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-2 border border-emerald-500/20 select-none animate-fade-in-up transition-all duration-300">
          <CheckCircle size={18} className="text-white animate-pulse" />
          {successMessage}
        </div>
      )}
    </div>
  );
}
