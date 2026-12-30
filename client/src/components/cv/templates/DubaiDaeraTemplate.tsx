import React from 'react';
import { Candidate } from '@/types';
import { resolveCandidateNationality, resolveCandidatePhotos, resolveCandidateSalary, resolveCandidateWorkExperience } from '@/lib/cvHelpers';

interface CVTemplateProps {
  candidate: Candidate;
  facePhoto: string | null;
  fullBodyPhoto: string | null;
}

const HEADER_BAR_STYLE: React.CSSProperties = {
  backgroundColor: '#e2ddf3',
  WebkitPrintColorAdjust: 'exact',
  printColorAdjust: 'exact',
};

const LABEL_CELL_STYLE: React.CSSProperties = {
  backgroundColor: '#f2f0fa',
  WebkitPrintColorAdjust: 'exact',
  printColorAdjust: 'exact',
};

const VALUE_CELL_STYLE: React.CSSProperties = {
  backgroundColor: '#ffffff',
  WebkitPrintColorAdjust: 'exact',
  printColorAdjust: 'exact',
};

export default function DubaiDaeraTemplate({ candidate, facePhoto, fullBodyPhoto }: CVTemplateProps) {
  const resolvedExps = resolveCandidateWorkExperience(candidate);
  const resolvedNationality = resolveCandidateNationality(candidate);

  const { face: resolvedFace, fullBody: resolvedFullBody } = resolveCandidatePhotos(candidate, facePhoto, fullBodyPhoto);

  const calculateAge = (dob: string | undefined) => {
    if (!dob) return '';
    const birthDate = new Date(dob);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  };

  const hasLang = (lang: string) => {
    return candidate.personalInfo?.languages?.includes(lang) ? 'YES' : 'NO';
  };

  const isExperienced = resolvedExps.length > 0;
  const hasSkill = (skill: string) => {
    const s = skill.toUpperCase();
    if (s === 'COOKING' || s === 'ARABIC COOKING') {
      return isExperienced ? 'YES' : 'NO';
    }
    if (s === 'IRONING') {
      return isExperienced ? (candidate.personalInfo?.skills?.includes(skill) ? 'YES' : 'NO') : 'NO';
    }
    if (s === 'CLEANING' || s === 'WASHING' || s === 'BABY' || s === 'BABY SITTING' || s === 'BABY_SITTING' || s === 'CHILDREN CARE' || s === 'CHILDREN_CARE') {
      return 'YES';
    }
    return candidate.personalInfo?.skills?.includes(skill) ? 'YES' : 'NO';
  };

  const fullName = `${candidate.passportData?.givenNames || ''} ${candidate.passportData?.surname || ''}`.trim();
  const age = calculateAge(candidate.passportData?.dateOfBirth);

  const formatDate = (dateString: string | undefined) => {
    if (!dateString) return '';
    try {
      const d = new Date(dateString);
      return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
    } catch {
      return dateString;
    }
  };

  let expPeriod = '-';
  let expCountry = '-';
  let expPosition = '-';
  if (resolvedExps.length > 0) {
    expPeriod = resolvedExps.map(e => e.yearsOfExperience + ' YRS').join(' + ');
    expCountry = resolvedExps.map(e => e.country).join(', ');
    expPosition = resolvedExps.map(e => e.position || candidate.personalInfo?.job || 'HOUSE MAID').join(', ');
  }

  return (
    <div className="w-full max-w-[210mm] mx-auto bg-white text-[#111827] font-sans shadow-lg print:shadow-none" dir="ltr">
      {/* PAGE 1: Profile Sheet (Exact A4 height) */}
      <div
        className="p-[5mm] h-[297mm] box-border relative bg-white flex flex-col overflow-hidden"
        style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
      >
        {/* Header Image - full width flush with table edges */}
        <div className="w-full mb-1.5 overflow-hidden bg-white shrink-0">
          <img
            src="/DubaiDaera.jpeg"
            alt="Dubai Daera Foreign Employment Agency"
            className="w-full h-auto block"
          />
        </div>

        {/* Top Section: Face Photo on the left + Application for Employment Table */}
        <div className="flex gap-1.5 items-stretch mb-1.5 shrink-0">
          {/* Face Photo */}
          <div className="w-[156px] shrink-0 flex flex-col">
            <div className="border border-[#b8b0cc] p-0 bg-white flex-1 relative min-h-[168px] overflow-hidden">
              {resolvedFace ? (
                <img
                  src={resolvedFace}
                  className="absolute inset-0 w-full h-full object-cover object-center"
                  alt="Face"
                />
              ) : (
                <div className="w-full h-full bg-[#f3f4f6] flex items-center justify-center text-xs text-[#9ca3af] text-center font-bold">
                  Face Photo
                </div>
              )}
            </div>
          </div>

          {/* Application for Employment Table */}
          <div className="flex-1 min-w-0">
            <table className="w-full h-full border-collapse border border-[#b8b0cc] text-[12.5px] leading-tight">
              <thead>
                <tr style={HEADER_BAR_STYLE}>
                  <th
                    colSpan={3}
                    className="border border-[#b8b0cc] text-center text-[#111827] font-black text-[15px] py-1 uppercase tracking-wide"
                    style={HEADER_BAR_STYLE}
                  >
                    APPLICATION FOR EMPLOYMENT
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] font-semibold w-[24%]" style={LABEL_CELL_STYLE}>Full Name</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] font-bold text-center w-[52%] uppercase text-[13.5px]" style={VALUE_CELL_STYLE}>{fullName}</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-right font-bold w-[24%]" style={LABEL_CELL_STYLE} dir="rtl">الاسم الكامل</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Telephone</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-center font-semibold" style={VALUE_CELL_STYLE}>
                    {candidate.personalInfo?.phone} {candidate.personalInfo?.emergencyContactPhone ? `/ ${candidate.personalInfo?.emergencyContactPhone}` : ''}
                  </td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">رقم هاتف</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Position</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-center uppercase font-bold text-[12.5px]" style={VALUE_CELL_STYLE}>{candidate.personalInfo?.job || 'HOUSE MAID'}</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">موضع</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Salary</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-center uppercase font-bold text-[12.5px]" style={VALUE_CELL_STYLE}>{resolveCandidateSalary(candidate, 'SR')}</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">الراتب</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Age</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-center font-bold" style={VALUE_CELL_STYLE}>{age}</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">عمر</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Date of Expiry</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-center font-bold" style={VALUE_CELL_STYLE}>{formatDate(candidate.passportData?.dateOfExpiry)}</td>
                  <td className="border border-[#b8b0cc] px-2.5 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">تاريخ الانتهاء</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Middle Section: Full Body Photo (cover) + Details/Languages/Employment Tables */}
        <div className="flex-1 flex gap-1.5 items-stretch min-h-0">
          {/* Full body photo */}
          <div className="w-[260px] shrink-0 flex flex-col">
            <div className="border border-[#b8b0cc] p-0 bg-white flex-1 relative min-h-0 overflow-hidden">
              {resolvedFullBody ? (
                <img
                  src={resolvedFullBody}
                  className="absolute inset-0 w-full h-full object-cover object-center"
                  alt="Full Body"
                />
              ) : (
                <div className="w-full h-full bg-[#f3f4f6] flex items-center justify-center text-xs text-[#9ca3af] text-center font-bold">
                  Full Body Photo
                </div>
              )}
            </div>
          </div>

          {/* Right column tables */}
          <div className="flex-1 flex flex-col gap-0 min-h-0">
            {/* Details of Applicant */}
            <table className="w-full flex-[11] h-full border-collapse border border-[#b8b0cc] text-[12px] leading-tight mb-[-1px]">
              <thead>
                <tr style={HEADER_BAR_STYLE}>
                  <th colSpan={3} className="border border-[#b8b0cc] text-center font-black py-1 text-[12.5px]" style={HEADER_BAR_STYLE}>
                    Details of Applicant <span dir="rtl" className="ml-2 font-black">بيانات مقدم الطلب</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold w-[30%]" style={LABEL_CELL_STYLE}>Nationality</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center w-[45%] uppercase font-semibold" style={VALUE_CELL_STYLE}>{resolvedNationality}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold w-[25%]" style={LABEL_CELL_STYLE} dir="rtl">الجنسيه</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3px] font-bold" style={LABEL_CELL_STYLE}>Passport No.</td>
                  <td
                    className="border border-[#b8b0cc] px-2 py-[3px] text-center font-black tracking-wider text-[#111827]"
                    style={{ ...VALUE_CELL_STYLE, fontFamily: "'Roboto', sans-serif", fontWeight: 900, fontSize: '16.5px' }}
                  >
                    {candidate.passportData?.passportNumber}
                  </td>
                  <td className="border border-[#b8b0cc] px-2 py-[3px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">رقم جواز السفر</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Religion</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center uppercase font-semibold" style={VALUE_CELL_STYLE}>{candidate.personalInfo?.religion}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">الديانة</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Date of Birth</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{formatDate(candidate.passportData?.dateOfBirth)}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">تاريخ الولادة</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Place of Birth</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center uppercase font-semibold" style={VALUE_CELL_STYLE}>{candidate.passportData?.placeOfBirth}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">مكان الولادة</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Complete Address</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center uppercase text-[11px] font-semibold" style={VALUE_CELL_STYLE}>{candidate.personalInfo?.city ? `${candidate.personalInfo.city}, ${candidate.personalInfo.city}` : ''}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">العنوان الكامل</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Marital Status</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center uppercase font-semibold" style={VALUE_CELL_STYLE}>{candidate.personalInfo?.maritalStatus}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">الحاله الزوجية</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>No. of Children</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{candidate.personalInfo?.numberOfChildren}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">عدد الاطفال</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Height</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{candidate.personalInfo?.height ? `${candidate.personalInfo.height} CM` : ''}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">ارتفاع</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Weight</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{candidate.personalInfo?.weight ? `${candidate.personalInfo.weight} KG` : ''}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">وزن</td>
                </tr>
              </tbody>
            </table>

            {/* Languages & Education */}
            <table className="w-full flex-[4] h-full border-collapse border border-[#b8b0cc] text-[12px] leading-tight mb-[-1px]">
              <thead>
                <tr style={HEADER_BAR_STYLE}>
                  <th colSpan={3} className="border border-[#b8b0cc] text-center font-black py-1 text-[12.5px]" style={HEADER_BAR_STYLE}>
                    Languages &amp; Education <span dir="rtl" className="ml-2 font-black">اللغة والتعليم</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold w-[30%]" style={LABEL_CELL_STYLE}>English</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center w-[45%] font-semibold" style={VALUE_CELL_STYLE}>{hasLang('ENGLISH')}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold w-[25%]" style={LABEL_CELL_STYLE} dir="rtl">الإنجليزيه</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Arabic</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{hasLang('ARABIC')}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">العربيه</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Education</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center uppercase text-[11px] font-semibold" style={VALUE_CELL_STYLE}>{candidate.personalInfo?.educationLevel}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">المستوي</td>
                </tr>
              </tbody>
            </table>

            {/* Previous Employment Abroad */}
            <table className="w-full flex-[4] h-full border-collapse border border-[#b8b0cc] text-[12px] leading-tight">
              <thead>
                <tr style={HEADER_BAR_STYLE}>
                  <th colSpan={3} className="border border-[#b8b0cc] text-center font-black py-1 text-[12.5px]" style={HEADER_BAR_STYLE}>
                    Previous Employment Abroad <span dir="rtl" className="ml-2 font-black">خبره خارج البلاد</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold w-[30%]" style={LABEL_CELL_STYLE}>Period</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center w-[45%] uppercase font-semibold" style={VALUE_CELL_STYLE}>{expPeriod}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold w-[25%]" style={LABEL_CELL_STYLE} dir="rtl">المده</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Country</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center uppercase font-semibold" style={VALUE_CELL_STYLE}>{expCountry}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">البلد</td>
                </tr>
                <tr>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] font-semibold" style={LABEL_CELL_STYLE}>Position</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-center uppercase font-semibold" style={VALUE_CELL_STYLE}>{expPosition}</td>
                  <td className="border border-[#b8b0cc] px-2 py-[3.5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">المهنة</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Skills & Experience */}
        <table className="w-full border-collapse border border-[#b8b0cc] text-[12px] leading-tight mt-1.5 shrink-0">
          <thead>
            <tr style={HEADER_BAR_STYLE}>
              <th colSpan={6} className="border border-[#b8b0cc] text-center font-black py-1 text-[12.5px]" style={HEADER_BAR_STYLE}>
                Skills &amp; Experience <span dir="rtl" className="ml-2 font-black">خبرة العمل</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold w-[16.6%]" style={LABEL_CELL_STYLE}>Ironing</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold w-[16.6%]" style={VALUE_CELL_STYLE}>{hasSkill('IRONING')}</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold w-[16.6%]" style={LABEL_CELL_STYLE} dir="rtl">الكوي</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold w-[16.6%]" style={LABEL_CELL_STYLE}>Baby Sitting</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold w-[16.6%]" style={VALUE_CELL_STYLE}>{hasSkill('BABY SITTING')}</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold w-[16.6%]" style={LABEL_CELL_STYLE} dir="rtl">عناية الرضيع</td>
            </tr>
            <tr>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold" style={LABEL_CELL_STYLE}>Cooking</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{hasSkill('COOKING')}</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">الطبخ</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold" style={LABEL_CELL_STYLE}>Children Care</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{hasSkill('CHILDREN CARE')}</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">عناية الأطفال</td>
            </tr>
            <tr>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold" style={LABEL_CELL_STYLE}>Arabic Cooking</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{hasSkill('ARABIC COOKING')}</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">الطبخ العربي</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold" style={LABEL_CELL_STYLE}>Tutoring</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{hasSkill('TUTORING')}</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">تعليم الأطفال</td>
            </tr>
            <tr>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold" style={LABEL_CELL_STYLE}>Sewing</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{hasSkill('SEWING')}</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">خياطة</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold" style={LABEL_CELL_STYLE}>Cleaning</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{hasSkill('CLEANING')}</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">التنظيف</td>
            </tr>
            <tr>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold" style={LABEL_CELL_STYLE}>Computer</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{hasSkill('COMPUTER')}</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">استخدام الكمبيوتر</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold" style={LABEL_CELL_STYLE}>Washing</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold" style={VALUE_CELL_STYLE}>{hasSkill('WASHING')}</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">الغسيل</td>
            </tr>
            <tr>
              <td className="border border-[#b8b0cc] px-2 py-[5px] font-semibold" style={LABEL_CELL_STYLE}>Other skills</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center font-semibold" style={VALUE_CELL_STYLE}>NO</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right font-bold" style={LABEL_CELL_STYLE} dir="rtl">خبرات أخري</td>
              <td className="border border-[#b8b0cc] px-2 py-[5px]" style={VALUE_CELL_STYLE}></td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-center" style={VALUE_CELL_STYLE}></td>
              <td className="border border-[#b8b0cc] px-2 py-[5px] text-right" style={VALUE_CELL_STYLE} dir="rtl"></td>
            </tr>
            <tr>
              <td className="border border-[#b8b0cc] px-2 py-[6px] font-semibold" style={LABEL_CELL_STYLE}>Remarks</td>
              <td className="border border-[#b8b0cc] px-2 py-[6px] text-center" style={VALUE_CELL_STYLE} colSpan={5}></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
