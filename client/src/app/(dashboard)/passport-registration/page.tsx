'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useInvalidateQueries } from '@/hooks/useQueryHooks';
import FileUpload from '@/components/ui/FileUpload';
import { Save, Loader2, CheckCircle2, Info, AlertTriangle } from 'lucide-react';
import Input from '@/components/ui/Input';

interface PassportForm {
  passportNumber: string;
  fullName: string;
  passportImageUrl: string;
}

const emptyForm: PassportForm = {
  passportNumber: '',
  fullName: '',
  passportImageUrl: '',
};

export default function PassportRegistrationPage() {
  const router = useRouter();
  const invalidateQueries = useInvalidateQueries();
  const [form, setForm] = useState<PassportForm>(emptyForm);
  const [passportImage, setPassportImage] = useState<string | null>(null);
  const autoFilledNameRef = React.useRef<string | null>(null);
  const [lookupInfo, setLookupInfo] = useState<{
    status: 'idle' | 'checking' | 'registered' | 'unregistered' | 'already_passport';
    source?: 'candidate' | 'quickRegistration' | null;
    shelfNo?: string;
    passportStatus?: string;
  }>({ status: 'idle' });
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successShelfNo, setSuccessShelfNo] = useState<string | null>(null);

  const handleFieldChange = (field: 'passportNumber' | 'fullName', value: string) => {
    const cleanValue = value.toUpperCase();
    setForm(prev => ({ ...prev, [field]: cleanValue }));
    if (field === 'fullName') {
      autoFilledNameRef.current = null;
    }
    if (field === 'passportNumber') {
      setError(null);
      if (!cleanValue.trim() || cleanValue.trim().length < 4) {
        setLookupInfo({ status: 'idle' });
      }
    }
  };

  // Auto-lookup Candidate / Quick Registration / Existing Passport by Passport Number
  useEffect(() => {
    const passportNo = form.passportNumber.trim();
    if (!passportNo || passportNo.length < 4) {
      setLookupInfo({ status: 'idle' });
      return;
    }

    let cancelled = false;
    setLookupInfo({ status: 'checking' });

    const delayDebounceFn = setTimeout(async () => {
      try {
        const response = await api(`/api/passports/lookup/${encodeURIComponent(passportNo)}`);
        if (!response.ok || cancelled) return;
        const data = await response.json();
        if (cancelled) return;

        if (data.alreadyRegisteredPassport) {
          setLookupInfo({
            status: 'already_passport',
            shelfNo: data.alreadyRegisteredPassport.shelfNo,
            passportStatus: data.alreadyRegisteredPassport.status,
          });
          if (data.alreadyRegisteredPassport.fullName) {
            setForm(prev => ({
              ...prev,
              fullName: prev.fullName.trim() || data.alreadyRegisteredPassport.fullName,
            }));
          }
          return;
        }

        if (data.foundInSystem) {
          setLookupInfo({ status: 'registered', source: data.source });
          if (data.fullName) {
            autoFilledNameRef.current = data.fullName;
            setForm(prev => ({
              ...prev,
              fullName: data.fullName,
            }));
          }
        } else {
          setLookupInfo({ status: 'unregistered', source: null });
          if (autoFilledNameRef.current !== null) {
            const staleAutoName = autoFilledNameRef.current;
            autoFilledNameRef.current = null;
            setForm(prev => ({
              ...prev,
              fullName: prev.fullName === staleAutoName ? '' : prev.fullName,
            }));
          }
        }
      } catch (err) {
        console.error('Failed to lookup candidate name:', err);
        if (!cancelled) setLookupInfo({ status: 'idle' });
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(delayDebounceFn);
    };
  }, [form.passportNumber]);

  const handleFileSelect = (file: File) => {
    if (file.size > 50 * 1024 * 1024) {
      alert('File is too large. Max size is 50MB');
      return;
    }

    const fileType = (file.type || '').toLowerCase();
    const fileName = (file.name || '').toLowerCase();
    const isVideo = fileType.startsWith('video/') || /\.(mp4|webm|mov|avi|mkv|m4v|3gp|wmv)$/i.test(fileName);
    if (isVideo) {
      alert('Videos are not allowed here. Please upload a passport image (JPG, PNG).');
      return;
    }

    const isImage = fileType.startsWith('image/') || /\.(jpg|jpeg|png|webp|bmp|gif|avif)$/i.test(fileName);
    if (!isImage) {
      alert('Please upload a valid passport image (JPG, PNG).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target?.result) {
        const base64 = e.target.result as string;
        setPassportImage(base64);
        setForm(prev => ({ ...prev, passportImageUrl: base64 }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.passportNumber.trim()) {
      setError('Passport Number is required.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccessShelfNo(null);

    try {
      const response = await api('/api/passports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passportNumber: form.passportNumber.trim(),
          fullName: form.fullName.trim(),
          passportImageUrl: passportImage,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to save passport');
      }

      const created = await response.json();
      invalidateQueries('passports');
      setSuccessShelfNo(created?.shelfNo || '');
      setForm(emptyForm);
      setPassportImage(null);
      setLookupInfo({ status: 'idle' });
      
      // Smooth scroll to top
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-24 animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight">Passport Registration</h1>
        <p className="text-text-tertiary mt-1 text-sm">Register passport records for quick management and tracking.</p>
      </div>

      {error && (
        <div className="bg-red-50 text-red-600 p-4 rounded-xl border border-red-100 text-sm font-medium flex flex-col gap-2 animate-scale-pop">
          <div>{error}</div>
        </div>
      )}

      {successShelfNo !== null && (
        <div className="bg-emerald-50 text-emerald-600 p-4 rounded-xl border border-emerald-100 text-sm font-medium animate-scale-pop">
          <div>
            Passport registered successfully!
            {successShelfNo ? <> Assigned Shelf No: <strong className="font-mono">#{successShelfNo}</strong>.</> : null}{' '}
            You can register another one or view it in the Available Passports page.
          </div>
        </div>
      )}

      {/* Form Details */}
      <form onSubmit={handleSave} className="bg-surface rounded-2xl border border-border overflow-hidden shadow-sm">
        <div className="bg-gray-50 border-b border-border px-5 py-3">
          <h2 className="text-base font-semibold text-text-primary">Passport Information</h2>
        </div>
        <div className="p-4 sm:p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
            <Input
              label="Passport Number"
              value={form.passportNumber}
              onChange={(e) => handleFieldChange('passportNumber', e.target.value)}
              placeholder="Enter passport number"
              required
            />

            <Input
              label="Full Name (Optional for Passport Only)"
              value={form.fullName}
              onChange={(e) => handleFieldChange('fullName', e.target.value)}
              placeholder="Auto-filled if registered, or enter manually (optional)"
            />

            {lookupInfo.status !== 'idle' && (
              <div className="sm:col-span-2">
                {lookupInfo.status === 'checking' && (
                  <div className="flex items-center gap-2 text-xs text-text-tertiary">
                    <Loader2 size={14} className="animate-spin" />
                    <span>Checking passport number in system...</span>
                  </div>
                )}
                {lookupInfo.status === 'already_passport' && (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                    <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600" />
                    <span>
                      This passport is already registered on Shelf <strong>#{lookupInfo.shelfNo}</strong> (Status: {lookupInfo.passportStatus === 'PassportTaken' ? 'Taken' : 'Available'}). Duplicate registration is disabled.
                    </span>
                  </div>
                )}
                {lookupInfo.status === 'registered' && (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                    <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
                    <span>
                      Candidate found in {lookupInfo.source === 'candidate' ? 'Candidates' : 'Quick Registration'}. Full Name has been auto-filled and this passport will appear under <strong>Available Passports</strong>.
                    </span>
                  </div>
                )}
                {lookupInfo.status === 'unregistered' && (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium">
                    <Info size={16} className="shrink-0 mt-0.5 text-blue-600" />
                    <span>
                      Not registered on Quick Registration or Candidates yet — you can still register the passport only. It will appear in the <strong>Passport Only</strong> section on Available Passports and move automatically to Available Passports once registered.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Compact File Upload at the bottom */}
            <div className="sm:col-span-2 pt-4 border-t border-border">
              <FileUpload
                label="Passport Image (Optional)"
                compact
                preview={passportImage}
                onFileSelect={handleFileSelect}
                onClear={() => setPassportImage(null)}
                helperText="JPG or PNG — Max 50MB"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-border">
            <button
              type="submit"
              disabled={isSubmitting || lookupInfo.status === 'already_passport'}
              className="px-6 py-2.5 bg-primary text-white font-medium rounded-xl hover:bg-primary-dark transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 text-sm cursor-pointer"
            >
              {isSubmitting ? (
                <><Loader2 size={18} className="animate-spin" /> Saving...</>
              ) : (
                <><Save size={18} /> Register Passport</>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
