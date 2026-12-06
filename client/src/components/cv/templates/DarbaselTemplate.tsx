import React from 'react';
import { Candidate } from '@/types';
import CVVideoFooter from '../CVVideoFooter';
import { resolveCandidateNationality, resolveCandidateWorkExperience } from '@/lib/cvHelpers';

interface CVTemplateProps {
  candidate: Candidate;
  facePhoto: string | null;
  fullBodyPhoto: string | null;
}

export default function DarbaselTemplate({ candidate, facePhoto, fullBodyPhoto }: CVTemplateProps) {
  const resolvedExps = resolveCandidateWorkExperience(candidate);
  const resolvedNationality = resolveCandidateNationality(candidate);

  const resolvedFace = facePhoto || candidate.facePhotoUrl || candidate.passportImageUrl || null;
  const resolvedFullBody = fullBodyPhoto || candidate.fullBodyPhotoUrl || resolvedFace;

  const calculateAge = (dob: string | undefined) => {
    if (!dob) return '';
    const birthDate = new Date(dob);
    if (isNaN(birthDate.getTime())) return '';
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  };

  const hasLang = (lang: string) => {
    return (candidate.personalInfo?.languages || []).some(
      (l) => String(l).trim().toUpperCase() === lang.toUpperCase()
    );
  };

  const isExperienced = resolvedExps.length > 0;
  const hasSkill = (skill: string) => {
    const s = skill.toUpperCase();
    const candidateSkills = (candidate.personalInfo?.skills || []).map((k) =>
      String(k).trim().toUpperCase().replace(/_/g, ' ')
    );
    if (s === 'COOKING' || s === 'ARABIC COOKING') {
      return isExperienced || candidateSkills.includes(s) ? 'YES' : '';
    }
    if (s === 'DRIVING') {
      return candidateSkills.some((k) => k.includes('DRIV')) ? 'YES' : '';
    }
    if (s === 'CLEANING' || s === 'WASHING' || s === 'BABY SITTING' || s === 'CHILDREN CARE') {
      return 'YES';
    }
    return candidateSkills.includes(s) ? 'YES' : '';
  };

  const fullName = `${candidate.passportData?.givenNames || ''} ${candidate.passportData?.surname || ''}`.trim();
  const age = calculateAge(candidate.passportData?.dateOfBirth);

  const formatDate = (dateString: string | undefined) => {
    if (!dateString) return '';
    try {
      const d = new Date(dateString);
      if (isNaN(d.getTime())) return dateString;
      return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
    } catch {
      return dateString;
    }
  };

  const formatHeight = (heightVal: string | number | undefined) => {
    if (heightVal === undefined || heightVal === null || String(heightVal).trim() === '') return '';
    const raw = String(heightVal).trim();
    const num = parseFloat(raw);
    if (!isNaN(num) && num > 3) {
      return (num / 100).toFixed(2);
    }
    return raw;
  };

  let expCountry = '';
  let expPeriod = 'YEAR';
  if (resolvedExps.length > 0) {
    expCountry = resolvedExps.map((e) => e.country).filter(Boolean).join(', ');
    expPeriod = resolvedExps.map((e) => `${e.yearsOfExperience} YEARS`).join(' + ');
  }

  const engLangValue = hasLang('ENGLISH') ? 'YES' : '';
  const arabicLangValue = hasLang('ARABIC') ? 'YES' : '';
  const currentYear = new Date().getFullYear();

  const yBorder = '#e5da38';

  return (
    <div
      className="w-[794px] min-h-[1123px] mx-auto bg-white text-black shadow-lg print:shadow-none relative overflow-hidden"
      dir="ltr"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      {/* Decorative Background Frame */}
      <img
        src="/Derbasil-Background.png"
        alt="Dar Basel Background"
        className="absolute inset-0 w-full h-full object-fill pointer-events-none z-0"
      />

      {/* Foreground Content */}
      <div
        className="relative z-10 flex flex-col min-h-[1123px] box-border"
        style={{ padding: '38px 42px 34px 42px' }}
      >
        {/* Top Agency Header */}
        <div className="flex items-start justify-between gap-2">
          {/* Left English Brand */}
          <div className="w-[37%] pt-1">
            <div
              className="italic font-bold leading-none text-[#555555]"
              style={{ fontFamily: "'Times New Roman', Georgia, serif", fontSize: '36px' }}
            >
              Dar Basel
            </div>
            <div className="mt-1.5 text-[13.5px] leading-tight whitespace-nowrap">
              <span className="font-bold text-[#d4c300]">For Rec. Of Dom. </span>
              <span className="font-black text-black tracking-tight">BOSS AGENCY</span>
            </div>
          </div>

          {/* Center DB House Logo */}
          <div className="w-[24%] flex flex-col items-center justify-center pt-0.5">
            <svg width="112" height="62" viewBox="0 0 112 62" fill="none" xmlns="http://www.w3.org/2000/svg">
              {/* Yellow roof & house outline */}
              <polygon
                points="56,3 12,24 22,24 22,52 90,52 90,24 100,24"
                stroke="#dfd000"
                strokeWidth="3.2"
                fill="rgba(255,255,255,0.85)"
                strokeLinejoin="miter"
              />
              {/* 4-pane apex window */}
              <rect x="52" y="10" width="3.5" height="3.5" fill="#dfd000" />
              <rect x="57" y="10" width="3.5" height="3.5" fill="#dfd000" />
              <rect x="52" y="14.5" width="3.5" height="3.5" fill="#dfd000" />
              <rect x="57" y="14.5" width="3.5" height="3.5" fill="#dfd000" />
              {/* DB monogram */}
              <text
                x="30"
                y="45"
                fill="#52525b"
                fontSize="30"
                fontWeight="900"
                fontFamily="Arial, Helvetica, sans-serif"
              >
                D
              </text>
              <text
                x="53"
                y="49"
                fill="#3f3f46"
                fontSize="30"
                fontWeight="900"
                fontFamily="Arial, Helvetica, sans-serif"
              >
                B
              </text>
            </svg>
            <div
              className="text-[12px] font-bold tracking-tight -mt-1 text-[#b5aa1c]"
              style={{ fontFamily: "'Times New Roman', Georgia, serif" }}
            >
              Dar Basel
            </div>
          </div>

          {/* Right Arabic Brand */}
          <div className="w-[37%] pt-1 text-right" dir="rtl">
            <div
              className="font-black leading-none text-[#4b5563]"
              style={{ fontSize: '30px' }}
            >
              دار باســـــل
            </div>
            <div className="mt-2 font-bold text-[#d4c300]" style={{ fontSize: '15px' }}>
              لإستقدام العمالة المنزلية
            </div>
          </div>
        </div>

        {/* Address Block */}
        <div className="mt-1 mb-1.5 text-[10.5px] leading-snug text-[#374151]">
          <div className="text-right font-medium" dir="rtl">
            الجهراء - قطعة ٢ - شارع ٢ - قسيمة ٤٠٠٢ - مركز الثابت التجاري - السرداب مكتب رقم ٧
          </div>
          <div className="text-left font-medium">
            Jahra - Block 2 - Street 2 - Building 2004 - Al Thabit Comm. Center - Basement Office No. 7
          </div>
        </div>

        {/* Upper Split: Left Bio/Post + Right Face Photo */}
        <div className="flex items-start gap-3 mb-1.5">
          {/* Left 74% */}
          <div className="flex-1 min-w-0 flex flex-col gap-1.5">
            {/* Phone Bar */}
            <div
              className="px-2 py-0.5 text-[13px] font-extrabold tracking-wide flex items-center justify-between"
              style={{ backgroundColor: '#b8b7b0', color: '#fdf000' }}
            >
              <span>: 64445019 - 69996965</span>
              <span dir="rtl">ت: ٥٦٩٦٩٩٩٦ - ٩١٠٥٤٤٤٦</span>
            </div>

            {/* BIO DATA Box */}
            <table
              className="w-full border-collapse text-[11px] leading-tight bg-white"
              style={{ border: `1.5px solid ${yBorder}` }}
            >
              <tbody>
                <tr>
                  <td
                    colSpan={4}
                    className="px-2 py-1 font-bold"
                    style={{ border: `1px solid ${yBorder}` }}
                  >
                    <span
                      className="italic font-black mr-3"
                      style={{ fontFamily: "'Times New Roman', Georgia, serif", fontSize: '18px' }}
                    >
                      BIO DATA
                    </span>
                    <span className="font-bold text-[17px]">Date {currentYear}</span>
                  </td>
                </tr>
                <tr>
                  <td className="px-1.5 py-0.5 w-[20%]" style={{ border: `1px solid ${yBorder}` }}>
                    Ref No:
                  </td>
                  <td
                    className="px-2 py-0.5 w-[35%] font-bold uppercase"
                    style={{ border: `1px solid ${yBorder}` }}
                  >
                    {candidate.passportData?.issuingCountry || resolvedNationality || 'ETHIOPIA'}
                  </td>
                  <td className="px-2 py-0.5 w-[45%]" style={{ border: `1px solid ${yBorder}` }}>
                    To :
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Post Applied / Salary / Contract Table */}
            <div className="flex justify-center">
              <table
                className="w-[84%] border-collapse text-[11px] leading-tight bg-white"
                style={{ border: `1.5px solid ${yBorder}` }}
              >
                <tbody>
                  <tr>
                    <td className="px-2 py-0.5 w-[34%]" style={{ border: `1px solid ${yBorder}` }}>
                      Post Applied For
                    </td>
                    <td
                      className="px-2 py-0.5 w-[40%] font-black uppercase text-[12px]"
                      style={{ border: `1px solid ${yBorder}` }}
                    >
                      {candidate.personalInfo?.job || 'HOUSE MAID'}
                    </td>
                    <td
                      className="px-2 py-0.5 w-[26%] text-right font-semibold"
                      dir="rtl"
                      style={{ border: `1px solid ${yBorder}` }}
                    >
                      الوظيفة
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2 py-0.5" style={{ border: `1px solid ${yBorder}` }}>
                      Monthly Salary
                    </td>
                    <td
                      className="px-2 py-0.5 font-bold uppercase"
                      style={{ border: `1px solid ${yBorder}` }}
                    >
                      {candidate.salary || candidate.personalInfo?.salary || ''}
                    </td>
                    <td
                      className="px-2 py-0.5 text-right font-semibold"
                      dir="rtl"
                      style={{ border: `1px solid ${yBorder}` }}
                    >
                      الراتب الشهري
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2 py-0.5" style={{ border: `1px solid ${yBorder}` }}>
                      Contract Period
                    </td>
                    <td
                      className="px-2 py-0.5 font-semibold uppercase"
                      style={{ border: `1px solid ${yBorder}` }}
                    >
                      2 YEARS
                    </td>
                    <td
                      className="px-2 py-0.5 text-right font-semibold"
                      dir="rtl"
                      style={{ border: `1px solid ${yBorder}` }}
                    >
                      مدة العقد
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Face Photo Frame */}
          <div
            className="w-[152px] h-[168px] shrink-0 bg-white p-0.5"
            style={{ border: `2px solid ${yBorder}` }}
          >
            {resolvedFace ? (
              <img src={resolvedFace} className="w-full h-full object-cover" alt="Face" />
            ) : (
              <div className="w-full h-full bg-[#f3f4f6] flex items-center justify-center text-xs text-[#9ca3af] text-center">
                Face Photo
              </div>
            )}
          </div>
        </div>

        {/* Main Details + Passport + Full Body Grid */}
        <div
          className="w-full bg-white flex flex-col"
          style={{ border: `1.5px solid ${yBorder}` }}
        >
          {/* Full Width Name In Full Row */}
          <div className="flex items-stretch text-[11px]" style={{ borderBottom: `1px solid ${yBorder}` }}>
            <div
              className="w-[125px] shrink-0 px-2 py-0.5"
              style={{ borderRight: `1px solid ${yBorder}` }}
            >
              Name In Full
            </div>
            <div
              className="flex-1 px-2 py-0.5 font-black uppercase text-[12px] tracking-wide"
              style={{ borderRight: `1px solid ${yBorder}` }}
            >
              {fullName}
            </div>
            <div className="w-[110px] shrink-0 px-2 py-0.5 text-right font-semibold" dir="rtl">
              الاسم الكامل
            </div>
          </div>

          {/* Split Body: Left Details + Right Passport & Full Body Photo */}
          <div className="flex items-stretch">
            {/* Left Column (53%) */}
            <div
              className="w-[53%] shrink-0 flex flex-col text-[10.5px] leading-tight"
              style={{ borderRight: `1px solid ${yBorder}` }}
            >
              {/* Section: Details Of Application */}
              <div
                className="flex items-center justify-between px-1.5 py-0.5 font-semibold"
                style={{ borderBottom: `1px solid ${yBorder}` }}
              >
                <span>Details Of Application</span>
                <span dir="rtl">بيانات صاحب العمل</span>
              </div>

              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="px-1.5 py-[2.5px] w-[36%]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Nationality</td>
                    <td className="px-1.5 py-[2.5px] w-[38%] font-black uppercase" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{resolvedNationality}</td>
                    <td className="px-1.5 py-[2.5px] w-[26%] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>الجنسية</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Religion</td>
                    <td className="px-1.5 py-[2.5px] font-bold uppercase" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{candidate.personalInfo?.religion || ''}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>الديانة</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Date Of Birth</td>
                    <td className="px-1.5 py-[2.5px] font-bold" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{formatDate(candidate.passportData?.dateOfBirth)}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>تاريخ الميلاد</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Age</td>
                    <td className="px-1.5 py-[2.5px] font-bold" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{age}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>العمر</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Place Of Birth</td>
                    <td className="px-1.5 py-[2.5px] font-bold uppercase" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{candidate.passportData?.placeOfBirth || ''}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>مكان الميلاد</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Marital Status</td>
                    <td className="px-1.5 py-[2.5px] font-bold uppercase" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{candidate.personalInfo?.maritalStatus || ''}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>الحالة الاجتماعية</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>No. Of Children</td>
                    <td className="px-1.5 py-[2.5px] font-bold" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{candidate.personalInfo?.numberOfChildren ?? 0}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>عدد الأطفال</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Weight</td>
                    <td className="px-1.5 py-[2.5px] font-black" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{candidate.personalInfo?.weight ? `${candidate.personalInfo.weight} KG` : ''}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>الوزن</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Height</td>
                    <td className="px-1.5 py-[2.5px] font-black" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{formatHeight(candidate.personalInfo?.height)}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>الطول</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Complexion</td>
                    <td className="px-1.5 py-[2.5px] font-bold uppercase" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{(candidate.personalInfo as any)?.complexion || ''}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>لون البشرة</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Educational Qualification</td>
                    <td className="px-1.5 py-[2.5px] font-semibold uppercase" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{candidate.personalInfo?.educationLevel || ''}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>الدرجة العلمية</td>
                  </tr>
                </tbody>
              </table>

              {/* Knowledge of languages */}
              <div
                className="flex items-center justify-between px-1.5 py-0.5 font-semibold"
                style={{ borderBottom: `1px solid ${yBorder}` }}
              >
                <span>Knowledge of languages</span>
                <span dir="rtl">إجادة اللغات</span>
              </div>

              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="px-1.5 py-[2px] w-[26%]" style={{ borderBottom: `1px solid ${yBorder}` }}>English</td>
                    <td className="px-1.5 py-[2px] w-[24%] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>انجليزي</td>
                    <td className="px-1.5 py-[2px] w-[26%]" style={{ borderBottom: `1px solid ${yBorder}` }}>Arabic</td>
                    <td className="px-1.5 py-[2px] w-[24%] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>عربي</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2px]" style={{ borderBottom: `1px solid ${yBorder}` }}>Read</td>
                    <td className="px-1.5 py-[2px] font-bold text-center" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{engLangValue}</td>
                    <td className="px-1.5 py-[2px] font-bold text-center" style={{ borderBottom: `1px solid ${yBorder}` }}>{arabicLangValue}</td>
                    <td className="px-1.5 py-[2px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>قراءة</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2px]" style={{ borderBottom: `1px solid ${yBorder}` }}>Write</td>
                    <td className="px-1.5 py-[2px] font-bold text-center" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{engLangValue}</td>
                    <td className="px-1.5 py-[2px] font-bold text-center" style={{ borderBottom: `1px solid ${yBorder}` }}>{arabicLangValue}</td>
                    <td className="px-1.5 py-[2px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>كتابة</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2px]" style={{ borderBottom: `1px solid ${yBorder}` }}>Speak</td>
                    <td className="px-1.5 py-[2px] font-bold text-center" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{engLangValue}</td>
                    <td className="px-1.5 py-[2px] font-bold text-center" style={{ borderBottom: `1px solid ${yBorder}` }}>{arabicLangValue}</td>
                    <td className="px-1.5 py-[2px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>محادثة</td>
                  </tr>
                </tbody>
              </table>

              {/* Previous Employment Abroad */}
              <div
                className="flex items-center justify-between px-1.5 py-0.5 font-semibold"
                style={{ borderBottom: `1px solid ${yBorder}` }}
              >
                <span>Previous Employment Abroad</span>
                <span dir="rtl">الخبرة خارج البلد</span>
              </div>

              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="px-1.5 py-[2.5px] w-[34%]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Country</td>
                    <td className="px-1.5 py-[2.5px] w-[42%] font-bold uppercase text-center" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{expCountry}</td>
                    <td className="px-1.5 py-[2.5px] w-[24%] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>البلد</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Period</td>
                    <td className="px-1.5 py-[2.5px] font-semibold uppercase text-center" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{expPeriod}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>المدة</td>
                  </tr>
                </tbody>
              </table>

              {/* Work Experience Header */}
              <div
                className="flex items-center justify-center gap-12 px-1.5 py-0.5 font-semibold"
                style={{ borderBottom: `1px solid ${yBorder}` }}
              >
                <span>Work Experience</span>
                <span dir="rtl">خبرة العمل</span>
              </div>

              {/* Work Experience 3x2 Skills Grid */}
              <div className="grid grid-cols-3 text-[10px] flex-1">
                {/* Driving */}
                <div className="px-1.5 py-1 flex flex-col justify-between" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>
                  <div className="text-right text-[9.5px]" dir="rtl">القيادة</div>
                  <div className="mt-0.5">
                    <span>Driving </span>
                    <strong className="font-black">{hasSkill('DRIVING')}</strong>
                  </div>
                </div>
                {/* Washing */}
                <div className="px-1.5 py-1 flex flex-col justify-between" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>
                  <div className="text-right text-[9.5px]" dir="rtl">الغسيل</div>
                  <div className="mt-0.5">
                    <span>Washing </span>
                    <strong className="font-black">{hasSkill('WASHING')}</strong>
                  </div>
                </div>
                {/* Cleaning */}
                <div className="px-1.5 py-1 flex flex-col justify-between" style={{ borderBottom: `1px solid ${yBorder}` }}>
                  <div className="text-right text-[9.5px]" dir="rtl">التنظيف</div>
                  <div className="mt-0.5">
                    <span>Cleaning </span>
                    <strong className="font-black">{hasSkill('CLEANING')}</strong>
                  </div>
                </div>
                {/* Baby Sitting */}
                <div className="px-1.5 py-1 flex flex-col justify-between" style={{ borderRight: `1px solid ${yBorder}` }}>
                  <div className="text-right text-[9.5px]" dir="rtl">تربية الأطفال</div>
                  <div className="mt-0.5">
                    <span>Baby Sitting </span>
                    <strong className="font-black">{hasSkill('BABY SITTING')}</strong>
                  </div>
                </div>
                {/* Cooking */}
                <div className="px-1.5 py-1 flex flex-col justify-between" style={{ borderRight: `1px solid ${yBorder}` }}>
                  <div className="text-right text-[9.5px]" dir="rtl">الطبخ</div>
                  <div className="mt-0.5">
                    <span>Cooking </span>
                    <strong className="font-black">{hasSkill('COOKING')}</strong>
                  </div>
                </div>
                {/* Sewing */}
                <div className="px-1.5 py-1 flex flex-col justify-between">
                  <div className="text-right text-[9.5px]" dir="rtl">الخياطة</div>
                  <div className="mt-0.5">
                    <span>Sewing </span>
                    <strong className="font-black">{hasSkill('SEWING')}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column (47%): Passport Details + Framed Full Body Photo */}
            <div className="w-[47%] shrink-0 flex flex-col text-[10.5px] leading-tight">
              <div
                className="flex items-center justify-between px-1.5 py-0.5 font-semibold"
                style={{ borderBottom: `1px solid ${yBorder}` }}
              >
                <span>Passport details</span>
                <span dir="rtl">بيانات جواز سفر</span>
              </div>

              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    <td className="px-1.5 py-[2.5px] w-[30%]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Number</td>
                    <td className="px-1.5 py-[2.5px] w-[42%] font-black uppercase tracking-wide text-[13px] text-[#111827]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>
                      {candidate.passportData?.passportNumber || ''}
                    </td>
                    <td className="px-1.5 py-[2.5px] w-[28%] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>الرقم</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Date of issue</td>
                    <td className="px-1.5 py-[2.5px] font-bold" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{formatDate(candidate.passportData?.dateOfIssue)}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>تاريخ الصدور</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Date of exp.</td>
                    <td className="px-1.5 py-[2.5px] font-bold" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{formatDate(candidate.passportData?.dateOfExpiry)}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>تاريخ الانتهاء</td>
                  </tr>
                  <tr>
                    <td className="px-1.5 py-[2.5px]" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>Place of issue</td>
                    <td className="px-1.5 py-[2.5px] font-bold uppercase" style={{ borderBottom: `1px solid ${yBorder}`, borderRight: `1px solid ${yBorder}` }}>{candidate.passportData?.issuingCountry || 'ETHIOPIA'}</td>
                    <td className="px-1.5 py-[2.5px] text-right" dir="rtl" style={{ borderBottom: `1px solid ${yBorder}` }}>مكان الصدور</td>
                  </tr>
                </tbody>
              </table>

              {/* Framed Full Body Photo */}
              <div className="flex-1 p-3 flex items-center justify-center bg-white">
                <div
                  className="w-[245px] h-[360px] bg-white overflow-hidden"
                  style={{
                    border: '5px solid #dcd55c',
                    outline: '1px solid #a8a035',
                    boxShadow: '2px 3px 6px rgba(0, 0, 0, 0.35)',
                  }}
                >
                  {resolvedFullBody ? (
                    <img src={resolvedFullBody} className="w-full h-full object-cover" alt="Full Body" />
                  ) : (
                    <div className="w-full h-full bg-[#f3f4f6] flex items-center justify-center text-xs text-[#9ca3af] font-bold">
                      Full Body Photo
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Signature Row */}
        <div className="mt-2 px-2 flex items-center justify-between text-[11px] font-semibold">
          <span>التاريخ</span>
          <span>Applicant sign: ___________________________________</span>
          <span dir="rtl">:التوقيع الطالب</span>
        </div>

        {candidate.videoUrl && (
          <div className="mt-2">
            <CVVideoFooter videoUrl={candidate.videoUrl} />
          </div>
        )}
      </div>
    </div>
  );
}
