'use client';

import React from 'react';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import MultiSelect from '@/components/ui/MultiSelect';
import BrokerSelect from '@/components/ui/BrokerSelect';
import { CandidatePersonalInfo, PassportData, WorkExperienceEntry, Broker } from '@/types';
import {
  educationLevels, languageOptions, skillOptions, religionOptions
} from '@/data/mockData';
import { allCountries } from '@/data/countries';
import { Plus, Trash2, AlertTriangle, Video } from 'lucide-react';
import { getFileUrl } from '@/lib/utils';
import { areSalariesMatching, formatSalaryForDisplay } from '@/lib/cvHelpers';
import FileUpload from '@/components/ui/FileUpload';
import { useCvCountriesQuery } from '@/hooks/useQueryHooks';

const jobOptions = ['House Maid', 'Driver', 'Babysitter', 'Cook', 'Nurse', 'Cleaner', 'Caregiver'];

interface PersonalInfoFormProps {
  data: CandidatePersonalInfo;
  onChange: (field: keyof CandidatePersonalInfo, value: any) => void;
  passportData: PassportData;
  onPassportChange: (field: keyof PassportData, value: string) => void;
  passportImage: string | null;
  onPassportImageChange?: (url: string) => void;
  facePhoto?: string | null;
  onFacePhotoChange?: (url: string) => void;
  brokers: Broker[];
  onBrokerCreate?: (name: string) => void;
  fullBodyPhoto?: string | null;
  onFullBodyPhotoChange?: (url: string) => void;
  videoUrl?: string;
  onVideoUrlChange?: (url: string) => void;
  isQuickRegImport?: boolean;
  quickRegistrationId?: string | null;
  quickRegistrationData?: any;
  musanedSalary?: string | null;
}

const isStringMismatch = (val1?: string | null, val2?: string | null) => {
  if (!val2 || typeof val2 !== 'string' || !val2.trim()) return false;
  if (!val1 || typeof val1 !== 'string') return true;
  return val1.trim().toUpperCase() !== val2.trim().toUpperCase();
};

const isReligionMismatch = (val1?: string | null, val2?: string | null) => {
  if (!val2 || !val2.trim()) return false;
  if (!val1) return true;
  const norm = (r: string) => {
    const u = r.toUpperCase();
    if (u.includes('NON-MUSLIM') || u.includes('NON MUSLIM')) return 'NON MUSLIM';
    if (u.includes('MUSLIM') || u.includes('ISLAM')) return 'MUSLIM';
    if (u.includes('CHRISTIAN')) return 'CHRISTIAN';
    return u.trim();
  };
  return norm(val1) !== norm(val2);
};

const isNumberMismatch = (val1?: number | null, val2?: number | null) => {
  if (val2 === undefined || val2 === null) return false;
  return Number(val1 || 0) !== Number(val2);
};

const isBrokerMismatch = (val1?: string | null, quickRegObj?: any, brokers?: Broker[]) => {
  if (!quickRegObj) return false;
  const quickBrokerId = quickRegObj.brokerId || quickRegObj.broker?.id;
  if (!quickBrokerId) return false;
  if (String(val1 || '') === String(quickBrokerId)) return false;

  if (brokers && brokers.length > 0) {
    const normalize = (s?: string | null) => (s || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const currentBrokerName = normalize(brokers.find(b => b.id === val1)?.name);
    const quickBrokerName = normalize(
      quickRegObj.broker?.name || quickRegObj.brokerName || brokers.find(b => b.id === quickBrokerId)?.name
    );
    if (currentBrokerName && quickBrokerName && currentBrokerName === quickBrokerName) {
      return false;
    }
  }

  return true;
};

const isLanguagesMismatch = (fieldLangs?: string[], quickLangs?: string[]) => {
  if (!quickLangs || !Array.isArray(quickLangs) || quickLangs.length === 0) return false;
  if (!fieldLangs || !Array.isArray(fieldLangs) || fieldLangs.length === 0) return true;
  const set1 = new Set(fieldLangs.map(l => l.trim().toUpperCase()));
  const set2 = new Set(quickLangs.map(l => l.trim().toUpperCase()));
  if (set1.size !== set2.size) return true;
  for (const item of set1) {
    if (!set2.has(item)) return true;
  }
  return false;
};

const isExperienceMismatch = (currentExp?: WorkExperienceEntry[], quickRegObj?: any) => {
  if (!quickRegObj) return false;
  const rawRegExp = quickRegObj.workExperience || quickRegObj.jobExperience || quickRegObj.personalInfo?.workExperience;
  if (!rawRegExp) return false;
  try {
    const parsed = typeof rawRegExp === 'string' ? JSON.parse(rawRegExp) : rawRegExp;
    if (!Array.isArray(parsed) || parsed.length === 0) return false;
    const qHasExp = parsed.some((p: any) => p.experienceStatus === 'Have experience' || Boolean(p.country));
    const cHasExp = (currentExp || []).some(c => c.experienceStatus === 'Have experience' || Boolean(c.country));
    if (qHasExp !== cHasExp) return true;
    if (qHasExp) {
      const qCountries = parsed.map((p: any) => (p.country || '').trim().toUpperCase()).filter(Boolean).sort().join(',');
      const cCountries = (currentExp || []).map(c => (c.country || '').trim().toUpperCase()).filter(Boolean).sort().join(',');
      if (qCountries !== cCountries) return true;
    }
  } catch (_) {}
  return false;
};

const MismatchAlert = () => (
  <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1.5 animate-fade-in">
    <AlertTriangle size={13} className="shrink-0 text-amber-500" />
    This field is mismatched with quick registration.
  </p>
);

export default function PersonalInfoForm({
  data,
  onChange,
  passportData,
  onPassportChange,
  passportImage,
  onPassportImageChange,
  facePhoto,
  onFacePhotoChange,
  brokers,
  onBrokerCreate,
  fullBodyPhoto,
  onFullBodyPhotoChange,
  videoUrl,
  onVideoUrlChange,
  quickRegistrationData,
  musanedSalary,
}: PersonalInfoFormProps) {
  const [isLinkMode, setIsLinkMode] = React.useState(false);

  const handleFileAsDataURL = (
    file: File,
    callback: (base64: string) => void,
    expectedType: 'image' | 'video' = 'image'
  ) => {
    if (file.size > 50 * 1024 * 1024) {
      alert('Max file size is 50MB');
      return;
    }

    const fileType = (file.type || '').toLowerCase();
    const fileName = (file.name || '').toLowerCase();
    const isVideo = fileType.startsWith('video/') || /\.(mp4|webm|mov|avi|mkv|m4v|3gp|wmv)$/i.test(fileName);
    const isImage = fileType.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp|avif)$/i.test(fileName);

    if (expectedType === 'image') {
      if (isVideo) {
        alert('Videos are not allowed here. Please upload an image file (JPG, PNG, WebP).');
        return;
      }
      if (!isImage) {
        alert('Please upload an image file (JPG, PNG, WebP).');
        return;
      }
    } else if (expectedType === 'video') {
      if (!isVideo) {
        alert('Only video files (MP4, WebM, MOV) are allowed.');
        return;
      }
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      if (ev.target?.result) {
        callback(ev.target.result as string);
      }
    };
    reader.readAsDataURL(file);
  };

  // Work Experience Handlers
  const addExperience = () => {
    const newExp: WorkExperienceEntry = { experienceStatus: 'Have experience', country: '', yearsOfExperience: '' };
    onChange('workExperience', [...(data.workExperience || []), newExp]);
  };

  const updateExperience = (index: number, field: keyof WorkExperienceEntry, value: string) => {
    const currentList = data.workExperience?.length > 0
      ? data.workExperience
      : [{ experienceStatus: 'New', country: '', yearsOfExperience: '' }];
    const updated = currentList.map((item, idx) => {
      if (idx === index) {
        const newItem = { ...item, [field]: field === 'country' ? value.toUpperCase() : value };
        if (field === 'experienceStatus' && (value === 'New' || value === 'No experience')) {
          newItem.country = '';
          newItem.yearsOfExperience = '';
        }
        return newItem;
      }
      return item;
    });
    onChange('workExperience', updated);
  };

  const removeExperience = (index: number) => {
    const updated = [...(data.workExperience || [])];
    updated.splice(index, 1);
    onChange('workExperience', updated);
  };

  // Ensure there's at least one empty experience object to render the fields
  const { data: cvCountriesData } = useCvCountriesQuery();
  const deploymentCountries = cvCountriesData?.countries || [];
  const experiences = data.workExperience?.length > 0 ? data.workExperience : [{ experienceStatus: 'New', country: '', yearsOfExperience: '' }];

  // Helper for capitalization
  const handleChangeUpper = (field: keyof CandidatePersonalInfo, value: string) => {
    const upperValue = value.toUpperCase();
    onChange(field, upperValue);
    if (field === 'city') {
      onPassportChange('placeOfBirth', upperValue);
    }
  };
  const handlePassportChangeUpper = (field: keyof PassportData, value: string) => onPassportChange(field, value.toUpperCase());

  // Education level handler
  const handleEducationChange = (values: string[]) => {
    onChange('educationLevel', values.join(', '));
  };
  const selectedEducation = data.educationLevel ? data.educationLevel.split(',').map(s => s.trim()).filter(Boolean) : [];

  // Multiple Phone Handlers
  const addPhone = () => {
    const updated = [...(data.additionalPhones || []), ''];
    onChange('additionalPhones', updated);
  };

  const updatePhone = (index: number, value: string) => {
    const updated = [...(data.additionalPhones || [])];
    updated[index] = value;
    onChange('additionalPhones', updated);
  };

  const removePhone = (index: number) => {
    const updated = [...(data.additionalPhones || [])];
    updated.splice(index, 1);
    onChange('additionalPhones', updated);
  };

  const hasAnyExperience = (data.workExperience || []).some(
    (e: any) => e?.experienceStatus === 'Have experience' || (e?.country && String(e.country).trim() !== '' && String(e.country).trim() !== '-')
  );
  const defaultSalary = hasAnyExperience ? '1200SR' : '1000SR';
  const displayedSalary = data.salary ?? defaultSalary;
  const isMusanedSalaryMismatch = Boolean(
    musanedSalary &&
    String(musanedSalary).trim() !== '' &&
    !areSalariesMatching(displayedSalary, musanedSalary)
  );

  return (
    <div className="space-y-10 animate-slide-in-right max-w-5xl mx-auto">

      {/* 1. Personal Information */}
      <section>
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-xl font-bold text-text-primary">Personal Information</h3>
        </div>

        {isMusanedSalaryMismatch && (
          <div
            role="alert"
            className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 animate-fade-in"
          >
            <AlertTriangle size={18} className="shrink-0 text-amber-600 mt-0.5" />
            <div className="text-sm text-amber-900">
              <p className="font-bold">Musaned CV Salary Mismatch</p>
              <p className="text-xs text-amber-800 mt-0.5">
                The salary in Personal Info (<strong>{displayedSalary ? formatSalaryForDisplay(displayedSalary) : 'Empty'}</strong>) does not match the Musaned CV salary (<strong>{formatSalaryForDisplay(musanedSalary)}</strong>).
              </p>
            </div>
          </div>
        )}

        {/* Profile Photos & Video - Face, Full Body & Video */}
        <div className="flex flex-col sm:flex-row items-start gap-8 mb-8 flex-wrap">
          {/* Face Photo */}
          <FileUpload
            label="Face Photo *"
            shape="circle"
            preview={facePhoto ? getFileUrl(facePhoto) : null}
            onFileSelect={(file) => handleFileAsDataURL(file, (base64) => onFacePhotoChange?.(base64), 'image')}
            onClear={onFacePhotoChange ? () => onFacePhotoChange('') : undefined}
            helperText="Circle — Max 50MB"
          />

          {/* Full Body Photo */}
          <FileUpload
            label="Full Body Photo *"
            shape="rect"
            compact
            preview={fullBodyPhoto ? getFileUrl(fullBodyPhoto) : null}
            onFileSelect={(file) => handleFileAsDataURL(file, (base64) => onFullBodyPhotoChange?.(base64), 'image')}
            onClear={onFullBodyPhotoChange ? () => onFullBodyPhotoChange('') : undefined}
            helperText="Rectangle — Max 50MB"
          />

          {/* Candidate Video */}
          {onVideoUrlChange && (
            <div className="w-full sm:w-64 space-y-2">
              {isLinkMode || (videoUrl && (videoUrl.includes('youtube.com') || videoUrl.includes('youtu.be'))) ? (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-text-secondary">Candidate Video <span className="text-red-500">*</span></label>
                  <div className="relative">
                    <Input
                      placeholder="e.g. https://... or ENC-xxxx"
                      value={videoUrl || ''}
                      onChange={e => onVideoUrlChange(e.target.value)}
                      className="pr-10"
                      required
                    />
                    <Video className="absolute right-3 top-1/2 -translate-y-1/2 text-text-tertiary" size={16} />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsLinkMode(false);
                      onVideoUrlChange('');
                    }}
                    className="text-xs font-bold text-red-600 hover:text-red-800 transition-colors uppercase tracking-wider hover:underline block cursor-pointer"
                  >
                    Clear & Upload File Instead
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <FileUpload
                    label="Candidate Video *"
                    accept="video/*"
                    shape="rect"
                    compact
                    preview={videoUrl ? getFileUrl(videoUrl) : null}
                    onFileSelect={(file) => handleFileAsDataURL(file, (base64) => onVideoUrlChange(base64), 'video')}
                    onClear={() => onVideoUrlChange('')}
                    helperText="MP4, WebM or MOV — Max 50MB"
                    required
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setIsLinkMode(true)}
                      className="text-[11px] font-semibold text-primary hover:underline transition-colors cursor-pointer"
                    >
                      Enter video URL / token instead
                    </button>
                    {videoUrl && (
                      <button
                        type="button"
                        onClick={() => onVideoUrlChange('')}
                        className="text-[11px] font-bold text-red-600 hover:text-red-700 hover:underline transition-colors cursor-pointer"
                      >
                        Replace Video
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6">
          {/* Row 1 */}
          <div>
            <Input label="Surname" value={passportData.surname} onChange={e => handlePassportChangeUpper('surname', e.target.value)} required />
            {isStringMismatch(passportData.surname, quickRegistrationData?.surname) && <MismatchAlert />}
          </div>
          <div>
            <Input label="Given Names" value={passportData.givenNames} onChange={e => handlePassportChangeUpper('givenNames', e.target.value)} required />
            {isStringMismatch(passportData.givenNames, quickRegistrationData?.givenNames) && <MismatchAlert />}
          </div>
          <div>
            <Input label="Date of Birth" type="date" value={passportData.dateOfBirth} onChange={e => onPassportChange('dateOfBirth', e.target.value)} required />
            {isStringMismatch(passportData.dateOfBirth, quickRegistrationData?.dateOfBirth?.split?.('T')?.[0]) && <MismatchAlert />}
          </div>

          {/* Row 2: Gender, Marital Status, Religion (Radios) */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-text-secondary">Gender <span className="text-danger">*</span></label>
            <div className="flex gap-4 pt-2">
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input type="radio" name="gender" value="Female" checked={passportData.gender === 'Female'} onChange={() => onPassportChange('gender', 'Female')} className="accent-primary w-4 h-4" /> Female
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input type="radio" name="gender" value="Male" checked={passportData.gender === 'Male'} onChange={() => onPassportChange('gender', 'Male')} className="accent-primary w-4 h-4" /> Male
              </label>
            </div>
            {isStringMismatch(passportData.gender, quickRegistrationData?.gender) && <MismatchAlert />}
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-text-secondary">Marital Status <span className="text-danger">*</span></label>
            <div className="flex gap-4 pt-2">
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input type="radio" name="marital" value="Single" checked={data.maritalStatus === 'Single'} onChange={() => onChange('maritalStatus', 'Single')} className="accent-primary w-4 h-4" /> Single
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input type="radio" name="marital" value="Married" checked={data.maritalStatus === 'Married'} onChange={() => onChange('maritalStatus', 'Married')} className="accent-primary w-4 h-4" /> Married
              </label>
            </div>
            {isStringMismatch(data.maritalStatus, quickRegistrationData?.maritalStatus) && <MismatchAlert />}
          </div>

          <div className="space-y-2">
            <Select
              label="Religion"
              required
              options={religionOptions.map(r => ({ value: r, label: r }))}
              value={data.religion}
              onChange={v => onChange('religion', v)}
              placeholder="Select religion"
            />
            {isReligionMismatch(data.religion, quickRegistrationData?.religion) && <MismatchAlert />}
          </div>

          {/* Row 3 */}
          <div>
            <Select label="Job" required options={jobOptions.map(j => ({ value: j.toUpperCase(), label: j.toUpperCase() }))} value={data.job} onChange={v => onChange('job', v)} placeholder="Select job" />
            {isStringMismatch(data.job, quickRegistrationData?.job) && <MismatchAlert />}
          </div>
          <div>
            <MultiSelect label="Education level" options={educationLevels.map(e => ({ value: e.toUpperCase(), label: e.toUpperCase() }))} value={selectedEducation} onChange={handleEducationChange} placeholder="Select education" />
            {isStringMismatch(data.educationLevel, quickRegistrationData?.educationLevel) && <MismatchAlert />}
          </div>
          <div>
            <MultiSelect label="Skills" options={skillOptions.map(s => ({ value: s.toUpperCase(), label: s.toUpperCase() }))} value={data.skills || []} onChange={v => onChange('skills', v)} placeholder="Select skills" />
          </div>

          {/* Row 4 */}
          <div>
            <MultiSelect label="Languages" options={languageOptions.map(l => ({ value: l.toUpperCase(), label: l.toUpperCase() }))} value={data.languages || []} onChange={v => onChange('languages', v)} placeholder="Select languages" searchable allowAddCustom customStorageKey="custom_languages" />
            {isLanguagesMismatch(data.languages, quickRegistrationData?.languages) && <MismatchAlert />}
          </div>
          <div>
            <Input label="ID Number" value={data.idNumber || passportData.passportNumber} onChange={e => handleChangeUpper('idNumber', e.target.value)} required />
            {isStringMismatch(data.idNumber || passportData.passportNumber, quickRegistrationData?.passportNumber) && <MismatchAlert />}
          </div>
          <div>
            <Input label="Labor ID" value={data.laborID || ''} onChange={e => handleChangeUpper('laborID', e.target.value)} placeholder="e.g. EF12839474" />
            {isStringMismatch(data.laborID, quickRegistrationData?.laborID) && <MismatchAlert />}
          </div>

          {/* Main Mobile Number */}
          <div className="space-y-2">
            <Input label="Mobile Number" type="tel" value={data.phone} onChange={e => onChange('phone', e.target.value)} placeholder="+251 9..." required />

            {/* Additional Mobile Numbers */}
            {(data.additionalPhones || []).map((phone, idx) => (
              <div key={idx} className="flex gap-2 animate-slide-in-right">
                <div className="flex-1">
                  <Input
                    value={phone}
                    onChange={e => updatePhone(idx, e.target.value)}
                    placeholder="Another mobile number..."
                    type="tel"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removePhone(idx)}
                  className="mt-1 p-2 text-danger hover:bg-red-50 rounded-lg self-start"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addPhone}
              className="text-xs text-primary font-medium flex items-center gap-1 hover:underline mt-1"
            >
              <Plus size={14} /> Add another phone number
            </button>
          </div>

          {/* Row 5 */}
          <Input label="Height (cm)" type="text" value={data.height || ''} onChange={e => onChange('height', e.target.value)} placeholder="e.g. 160" />
          <Input label="Weight (kg)" type="text" value={data.weight || ''} onChange={e => onChange('weight', e.target.value)} placeholder="e.g. 55" />
          <div>
            <Input
              label="Salary"
              type="text"
              value={displayedSalary}
              onChange={e => onChange('salary', e.target.value)}
              placeholder={hasAnyExperience ? 'e.g. 1200SR' : 'e.g. 1000SR'}
              className={isMusanedSalaryMismatch ? 'border-amber-400 bg-amber-50/30 focus:border-amber-500 focus:ring-amber-500/20' : undefined}
            />
            {isMusanedSalaryMismatch && (
              <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1.5 animate-fade-in">
                <AlertTriangle size={13} className="shrink-0 text-amber-500" />
                Does not match Musaned CV salary ({formatSalaryForDisplay(musanedSalary)}).
              </p>
            )}
          </div>

          {/* Row 6 */}
          <div>
            <Input label="Number Of Children" type="number" value={String(data.numberOfChildren || '')} onChange={e => onChange('numberOfChildren', parseInt(e.target.value) || 0)} required />
            {isNumberMismatch(data.numberOfChildren, quickRegistrationData?.numberOfChildren) && <MismatchAlert />}
          </div>
          <Input label="E-Mail" type="email" value={data.email} onChange={e => onChange('email', e.target.value.toLowerCase())} placeholder="email@example.com" required />

          {/* Broker Dropdown */}
          <div>
            <BrokerSelect
              label="Broker / Source"
              required
              brokers={brokers}
              value={data.brokerId || ''}
              onChange={v => onChange('brokerId', v)}
              placeholder="Select broker"
              onCreate={onBrokerCreate}
              preferredCountry={data.deploymentCountry}
            />
            {isBrokerMismatch(data.brokerId, quickRegistrationData, brokers) && <MismatchAlert />}
          </div>

          {/* Deployment Country Dropdown */}
          <div>
            <Select
              label="Deployment Country"
              required
              options={deploymentCountries.map(c => ({ value: c.name, label: c.name }))}
              value={data.deploymentCountry || ''}
              onChange={v => onChange('deploymentCountry', v)}
              placeholder="Select deployment country"
            />
            {isStringMismatch(data.deploymentCountry, quickRegistrationData?.deploymentCountry) && <MismatchAlert />}
          </div>
        </div>
      </section>

      {/* 2. Work Experience */}
      <section className="pt-4 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <h3 className="text-xl font-bold text-text-primary">Work Experience</h3>
          {isExperienceMismatch(data.workExperience, quickRegistrationData) && <MismatchAlert />}
        </div>

        <div className="space-y-6">
          {experiences.map((exp, index) => (
            <div key={index} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6 relative group">
              <Select
                label="Experience"
                required
                options={[{ value: 'Have experience', label: 'Have experience' }, { value: 'New', label: 'New' }]}
                value={exp.experienceStatus}
                onChange={v => updateExperience(index, 'experienceStatus', v)}
              />

              {exp.experienceStatus === 'Have experience' && (
                <>
                  <Select
                    label="Country"
                    required
                    searchable
                    options={allCountries.map(c => ({ value: c.toUpperCase(), label: c.toUpperCase() }))}
                    value={exp.country}
                    onChange={v => updateExperience(index, 'country', v)}
                    placeholder="Select country"
                  />
                  <div className="relative">
                    <Input
                      label="Years Of Experience"
                      type="number"
                      required
                      value={exp.yearsOfExperience}
                      onChange={e => updateExperience(index, 'yearsOfExperience', e.target.value)}
                    />
                    {experiences.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeExperience(index)}
                        className="absolute right-0 -top-8 text-danger hover:bg-danger/10 p-1.5 rounded-md transition-colors"
                        title="Remove Experience"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ))}

          <button
            type="button"
            onClick={addExperience}
            className="flex items-center gap-2 text-primary hover:underline text-sm font-medium mt-2"
          >
            <Plus size={16} /> Add another experience
          </button>
        </div>
      </section>

      {/* 3. Passport */}
      <section className="pt-4 border-t border-slate-100">
        <h3 className="text-xl font-bold text-text-primary mb-6">Passport</h3>

        <div className="mb-8 max-w-md">
          <FileUpload
            label="Passport Scan"
            shape="rect"
            compact
            preview={passportImage ? getFileUrl(passportImage) : null}
            onFileSelect={(file) => handleFileAsDataURL(file, (base64) => onPassportImageChange?.(base64), 'image')}
            onClear={onPassportImageChange ? () => onPassportImageChange('') : undefined}
            helperText="Passport Image — Max 50MB"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6">
          <div>
            <Input label="Passport Number" value={passportData.passportNumber} onChange={e => handlePassportChangeUpper('passportNumber', e.target.value)} required />
            {isStringMismatch(passportData.passportNumber, quickRegistrationData?.passportNumber) && <MismatchAlert />}
          </div>
          <div>
            <Input label="Place of Birth" value={passportData.placeOfBirth || data.city || ''} onChange={e => handlePassportChangeUpper('placeOfBirth', e.target.value)} required />
            {isStringMismatch(passportData.placeOfBirth, quickRegistrationData?.placeOfBirth) && <MismatchAlert />}
          </div>
          <div>
            <Input label="Passport Issue Place" value={passportData.issuingCountry} onChange={e => handlePassportChangeUpper('issuingCountry', e.target.value)} required />
            {isStringMismatch(passportData.issuingCountry, quickRegistrationData?.issuingCountry) && <MismatchAlert />}
          </div>
          <div>
            <Input label="Passport Issue Date" type="date" value={passportData.dateOfIssue} onChange={e => onPassportChange('dateOfIssue', e.target.value)} required />
          </div>
          <div>
            <Input label="Passport Expiry Date" type="date" value={passportData.dateOfExpiry} onChange={e => onPassportChange('dateOfExpiry', e.target.value)} required />
            {isStringMismatch(passportData.dateOfExpiry, quickRegistrationData?.dateOfExpiry?.split?.('T')?.[0]) && <MismatchAlert />}
          </div>
        </div>
      </section>

      {/* 4. Address */}
      <section className="pt-4 border-t border-slate-100">
        <h3 className="text-xl font-bold text-text-primary mb-6">Address</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6">
          <Select label="Country" searchable options={allCountries.map(c => ({ value: c.toUpperCase(), label: c.toUpperCase() }))} value={data.country} onChange={v => onChange('country', v)} placeholder="Select country" />
          <Input label="City" value={data.city} onChange={e => handleChangeUpper('city', e.target.value)} required />
          <Input label="Address" value={data.address} onChange={e => handleChangeUpper('address', e.target.value)} required />
        </div>
      </section>

      {/* 6. Relative Contact Necessity */}
      <section className="pt-4 border-t border-slate-100">
        <h3 className="text-xl font-bold text-text-primary mb-6">Relative Contact Necessity</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 max-w-2xl">
          <Input label="Relative name" value={data.emergencyContactName} onChange={e => handleChangeUpper('emergencyContactName', e.target.value)} required />
          <Input label="Relative kinship" value={data.emergencyContactRelation} onChange={e => handleChangeUpper('emergencyContactRelation', e.target.value)} required placeholder="e.g. FATHER" />
          <Input label="Relative phone" type="tel" value={data.emergencyContactPhone} onChange={e => onChange('emergencyContactPhone', e.target.value)} required />
          <Input label="Relative address" value={data.emergencyContactAddress} onChange={e => handleChangeUpper('emergencyContactAddress', e.target.value)} required />
        </div>
      </section>

      <div className="pt-6 border-t border-slate-100 flex items-start gap-3">
        <input type="checkbox" id="acknowledge" className="mt-1 w-4 h-4 accent-primary rounded cursor-pointer" />
        <label htmlFor="acknowledge" className="text-sm text-text-secondary cursor-pointer leading-relaxed">
          I acknowledge that the candidate&apos;s data entered is correct, in the event of a dispute, I will bear the procedures followed, which may lead to suspension.
        </label>
      </div>
    </div>
  );
}
