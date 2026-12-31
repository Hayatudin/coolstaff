import { Router, Request, Response } from 'express';
import {
  db,
  pool,
  candidate as candidateTable,
  generatedCv as generatedCvTable,
  broker as brokerTable,
  user as userTable,
} from '../db';
import { desc, eq, inArray } from 'drizzle-orm';
import { resolveCandidateNationality, resolveCandidateSalary, resolveCandidateWorkExperience } from '../lib/cvHelpers';
import { ensureGeneratedCvTemplateAssignedAtColumn } from '../lib/db-healing';
import fs from 'fs';
import path from 'path';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
const ImageModule = require('docxtemplater-image-module-free');
import mammoth from 'mammoth';
import { chromium } from 'playwright';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import crypto from 'crypto';
import { decryptPath, sanitizeIncomingPath } from '../lib/crypto';

const VIDEO_CONTENT_TYPE_TO_EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/x-msvideo': 'avi',
  'video/x-matroska': 'mkv',
  'video/3gpp': '3gp',
};

function isYouTubeVideoUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.includes('youtube.com/') || lower.includes('youtu.be/') || lower.includes('youtube-nocookie.com/');
}

function inferServerVideoExt(sourcePath: string, contentType?: string | null): string {
  if (contentType) {
    const cleanType = contentType.split(';')[0].trim().toLowerCase();
    if (VIDEO_CONTENT_TYPE_TO_EXT[cleanType]) return VIDEO_CONTENT_TYPE_TO_EXT[cleanType];
  }
  const cleanUrl = sourcePath.split('?')[0].split('#')[0];
  const extMatch = cleanUrl.match(/\.([a-z0-9]{2,5})$/i);
  if (extMatch) {
    const ext = extMatch[1].toLowerCase();
    if (['mp4', 'mov', 'webm', 'avi', 'mkv', 'm4v', '3gp'].includes(ext)) {
      return ext;
    }
  }
  return 'mp4';
}

async function readServerCandidateVideoBuffer(candidate: any): Promise<{ buffer: Buffer; ext: string } | null> {
  const rawCandidates = [
    candidate?.videoUrl,
    candidate?.Youtube_URL,
    candidate?.__profileVideoUrl,
    candidate?.quickVideoUrl,
  ];
  const seen = new Set<string>();
  const publicRoot = path.resolve(process.cwd(), 'public');

  for (const raw of rawCandidates) {
    if (!raw || typeof raw !== 'string') continue;
    let trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);

    const assetsIdx = trimmed.indexOf('/api/assets/');
    if (assetsIdx !== -1) {
      trimmed = trimmed.slice(assetsIdx + '/api/assets/'.length).split('?')[0];
      if (!trimmed.startsWith('ENC-') && trimmed.includes('%')) {
        try {
          trimmed = decodeURIComponent(trimmed);
        } catch {
          // Keep original string on malformed URI sequences
        }
      }
    }

    if (trimmed.startsWith('ENC-')) {
      trimmed = decryptPath(trimmed);
    }

    if (!trimmed || isYouTubeVideoUrl(trimmed)) continue;

    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      const sanitized = sanitizeIncomingPath(trimmed).replace(/^\/+/, '');
      const fullPath = path.resolve(publicRoot, sanitized);
      if (!fullPath.startsWith(publicRoot + path.sep) && fullPath !== publicRoot) continue;
      try {
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          const buffer = await fs.promises.readFile(fullPath);
          if (buffer.length > 0) {
            return { buffer, ext: inferServerVideoExt(fullPath) };
          }
        }
      } catch {
        // Ignore unreadable local video and try next candidate source
      }
      continue;
    }

    try {
      const res = await fetch(trimmed);
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.startsWith('text/') || contentType.includes('application/json')) continue;
      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.length > 0) {
        return { buffer, ext: inferServerVideoExt(trimmed, contentType) };
      }
    } catch {
      // Ignore unreachable remote video and try next candidate source
    }
  }

  return null;
}

const router = Router();

interface BulkJob {
  progress: number;
  total: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  zipBuffer?: Buffer;
  error?: string;
  expiresAt: number;
}

const bulkJobs: Record<string, BulkJob> = {};

setInterval(() => {
  const now = Date.now();
  for (const [jobId, job] of Object.entries(bulkJobs)) {
    if (now > job.expiresAt) {
      delete bulkJobs[jobId];
      console.log(`[Bulk CV] Cleaned up expired job: ${jobId}`);
    }
  }
}, 5 * 60 * 1000);

const fetchImageAsBase64 = async (url: string) => {
  if (!url) return '';
  if (url.startsWith('data:')) {
    return url.split(',')[1] || url;
  }
  try {
    let cleanUrl = url.startsWith('http') ? new URL(url).pathname : url;
    if (cleanUrl.includes('/api/assets/')) {
      cleanUrl = cleanUrl.split('/api/assets/')[1];
    }
    const relativePath = cleanUrl.startsWith('/') ? cleanUrl.slice(1) : cleanUrl;
    const pathsToTry = [
      path.join(process.cwd(), 'public', relativePath),
      path.join(process.cwd(), relativePath),
      path.join(process.cwd(), '..', 'public', relativePath),
      path.join(process.cwd(), 'public', 'uploads', relativePath),
    ];
    for (const localPath of pathsToTry) {
      if (fs.existsSync(localPath)) {
        return fs.readFileSync(localPath, 'base64');
      }
    }
  } catch (e) {}

  if (url.startsWith('http')) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const arrayBuffer = await res.arrayBuffer();
        return Buffer.from(arrayBuffer).toString('base64');
      }
    } catch (e) {}
  }
  return '';
};

const calculateAge = (dob: Date | null | undefined) => {
  if (!dob) return '';
  const diff = Date.now() - dob.getTime();
  const ageDate = new Date(diff);
  return Math.abs(ageDate.getUTCFullYear() - 1970).toString();
};

const TEMPLATE_MAP: Record<string, string> = {
  'tmpl-alm': 'CV ALM.docx',
  'tmpl-almala': 'CV Almala.docx',
  'tmpl-arous': 'CV Almala.docx',
  'tmpl-darbasel': 'CV Almala.docx',
  'tmpl-dubai-daera': 'CV Almala.docx',
  'tmpl-kuwait-daera': 'CV Almala.docx',
  'tmpl-ka7': 'CV KA-7-v3.docx',
  'tmpl-ku2': 'CV KU2.docx',
  'tmpl-ma': 'CV MA.docx',
  'tmpl-ra': 'CV RA.docx',
  'tmpl-rs': 'CV Almala.docx',
  'tmpl-al-shablan': 'CV Al-shablan.docx',
  'tmpl-al-shablan-2': 'CV Almala.docx',
  'tmpl-ussus': 'CV Ussus.docx',
};

const TEMPLATE_NAMES: Record<string, string> = {
  'ussus': 'USSUS',
  'al-shablan': 'ALShablan',
  'al-shablan-2': 'ALShablan_2',
  'alm': 'ALMERSAH',
  'almala': 'ALMALA',
  'arous': 'AROUS',
  'darbasel': 'DARBASEL',
  'dubai-daera': 'DUBAI_DAERA',
  'kuwait-daera': 'KUWAIT_DAERA',
  'ka7': 'KAAFAAT',
  'ku2': 'KHUZAM',
  'ma': 'MA_Standard',
  'ra': 'RAYAAT',
  'rs': 'RS',
  'vision': 'Vision_Layout',
};

const buildServerCvFilename = (candidate: any, templateLabel?: string, fallbackPassport = '') => {
  const rawPassport =
    candidate?.passportNumber ||
    candidate?.passportData?.passportNumber ||
    fallbackPassport ||
    '';
  const pNo = String(rawPassport).replace(/[^a-zA-Z0-9]/g, '');
  const given = String(candidate?.givenNames || candidate?.passportData?.givenNames || '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_]/g, '');
  const sur = String(candidate?.surname || candidate?.passportData?.surname || '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_]/g, '');
  const namePart = [given, sur].filter(Boolean).join('_') || 'CV';
  const tmplPart = String(templateLabel || '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return [pNo, namePart, tmplPart].filter(Boolean).join('_') || 'CV';
};

router.post('/generate', async (req: Request, res: Response) => {
  try {
    const { candidateId, templateId, format, facePhoto, fullBodyPhoto } = req.body;

    if (!candidateId || !templateId) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const [cands]: any = await pool.query(
      'SELECT c.*, b.name as brokerName, b.isLocked as brokerIsLocked FROM Candidate c LEFT JOIN Broker b ON c.brokerId = b.id WHERE c.id = ? LIMIT 1',
      [candidateId]
    );
    if (!cands || cands.length === 0) {
      return res.status(404).json({ error: 'Candidate not found' });
    }
    const candidate = cands[0];

    if (candidate.passportNumber) {
      try {
        const [vps]: any = await pool.query(
          'SELECT facePhotoUrl, fullBodyPhotoUrl, videoUrl FROM `UploadedVideoProfile` WHERE UPPER(`passportNumber`) = ? LIMIT 1',
          [candidate.passportNumber.trim().toUpperCase()]
        );
        if (vps && vps.length > 0) {
          if (!candidate.facePhotoUrl) candidate.facePhotoUrl = vps[0].facePhotoUrl;
          if (!candidate.fullBodyPhotoUrl) candidate.fullBodyPhotoUrl = vps[0].fullBodyPhotoUrl;
          if (!candidate.videoUrl) candidate.videoUrl = vps[0].videoUrl;
        }
      } catch (_) {}
    }

    if (candidate.brokerName === 'Calling') {
      return res.status(400).json({ error: 'CV is not available for Calling candidates.' });
    }

    if (
      candidate.isLocked === 1 ||
      candidate.isLocked === true ||
      candidate.brokerIsLocked === 1 ||
      candidate.brokerIsLocked === true
    ) {
      return res.status(403).json({ error: 'This candidate is locked. CV downloading is restricted.' });
    }

    const templateRef = TEMPLATE_MAP[templateId];
    if (!templateRef) {
      return res.status(400).json({ error: `Invalid template ID: ${templateId}` });
    }

    if (format === 'pdf' || format === 'image' || format === 'jpg') {
      const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
      try {
        const page = await browser.newPage();
        const clientTemplateRoute = templateId.replace('tmpl-', '').toLowerCase();
        const printUrl = `${process.env.CLIENT_URL || 'http://localhost:3000'}/cv-print/${candidateId}/${clientTemplateRoute}`;

        await page.goto(printUrl, { waitUntil: 'networkidle' });

        let outputBuf: Buffer;
        let contentType: string;
        let extension: string;

        if (format === 'pdf') {
          outputBuf = await page.pdf({ format: 'A4', printBackground: true });
          contentType = 'application/pdf';
          extension = 'pdf';
        } else {
          outputBuf = await page.screenshot({ type: 'jpeg', fullPage: true });
          contentType = 'image/jpeg';
          extension = 'jpg';
        }

        await browser.close();
        const fn = buildServerCvFilename(
          candidate,
          String(templateId).replace(/^tmpl-/i, '').toUpperCase()
        );
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${fn}.${extension}"`);
        return res.send(outputBuf);
      } catch (err: any) {
        await browser.close();
        throw err;
      }
    }

    if (format === 'doc' || format === 'docx') {
      const templatePath = path.join(process.cwd(), 'templates', templateRef);
      if (!fs.existsSync(templatePath)) {
        return res.status(404).json({ error: `Template file not found: ${templateRef}` });
      }

      const content = fs.readFileSync(templatePath, 'binary');
      const zip = new PizZip(content);

      const docXmlFile = zip.file('word/document.xml');
      if (docXmlFile) {
        let docXml = docXmlFile.asText();
        docXml = docXml.replace(/<w:highlight[^>]*\/>/g, '');

        let isAlmFullBodyInjected = false;
        if (!docXml.includes('fullBodyPhoto') && docXml.includes('w:w="5265" w:h="8175"')) {
          docXml = docXml.replace(
            /(<w:framePr w:w="5265" w:h="8175"[^>]+x="150"[^>]+y="4320"\/>[\s\S]*?<\/w:pPr>)/,
            '$1<w:r><w:t>{%fullBodyPhoto}</w:t></w:r>'
          );
          isAlmFullBodyInjected = true;
        }

        if (!docXml.includes('fullBodyPhoto') && !isAlmFullBodyInjected) {
          const fullBodyInjection = `<w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>{%fullBodyPhoto}</w:t></w:r></w:p>`;
          docXml = docXml.replace('</w:body>', fullBodyInjection + '</w:body>');
        }

        if (templateId !== 'tmpl-ussus' && !docXml.includes('passport image') && !docXml.includes('passportPhoto')) {
          const passportInjection = `<w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>{%passport image}</w:t></w:r></w:p>`;
          docXml = docXml.replace('</w:body>', passportInjection + '</w:body>');
        }

        zip.file('word/document.xml', docXml);
      }

      const sizeOf = require('image-size');
      const imageOptions = {
        centered: true,
        getImage: (tagValue: string) => {
          if (!tagValue) return Buffer.from('');
          const base64Data = tagValue.split(',')[1] || tagValue;
          return Buffer.from(base64Data, 'base64');
        },
        getSize: (img: Buffer, tagValue: string, tagName: string) => {
          if (tagName === 'qrCode') return [100, 100];
          let maxWidth = 150, maxHeight = 180;
          if (tagName === 'facePhoto' || tagName === 'photo') {
            if (templateId === 'tmpl-ussus') { maxWidth = 220; maxHeight = 270; }
            else if (templateId === 'tmpl-al-shablan') { maxWidth = 150; maxHeight = 165; }
            else { maxWidth = 150; maxHeight = 180; }
          } else if (tagName === 'fullBodyPhoto') {
            if (templateId === 'tmpl-ussus') { maxWidth = 250; maxHeight = 500; }
            else if (templateId === 'tmpl-al-shablan') { maxWidth = 240; maxHeight = 600; }
            else { maxWidth = 320; maxHeight = 580; }
          } else if (tagName === 'passport image' || tagName === 'passportPhoto') {
            maxWidth = 550; maxHeight = 750;
          }
          try {
            const dimensions = sizeOf(img);
            const ratio = dimensions.width / dimensions.height;
            if (ratio > maxWidth / maxHeight) {
              return [maxWidth, Math.round(maxWidth / ratio)];
            } else {
              return [Math.round(maxHeight * ratio), maxHeight];
            }
          } catch (e) {
            return [maxWidth, maxHeight];
          }
        },
      };

      const doc = new Docxtemplater(zip, {
        paragraphLoop: true,
        linebreaks: true,
        modules: [new ImageModule(imageOptions)],
      });

      const parseJson = (val: any) => {
        if (!val) return [];
        if (typeof val === 'object') return val;
        try { return JSON.parse(val); } catch (_) { return []; }
      };

      const skillsArray = parseJson(candidate.skills).map(String);
      const langsArray = parseJson(candidate.languages).map(String);
      const resolvedExps = resolveCandidateWorkExperience(candidate);
      const resolvedNationality = resolveCandidateNationality(candidate);

      const isExperienced = resolvedExps.length > 0;
      const hasSkill = (keyword: string) => {
        const kw = keyword.toLowerCase();
        if (kw.includes('cook') || kw.includes('arabic')) {
          return isExperienced ? 'Yes' : 'No';
        }
        if (kw.includes('iron')) {
          return isExperienced ? (skillsArray.some((s: string) => s.toLowerCase().includes(kw)) ? 'Yes' : 'No') : 'No';
        }
        if (kw.includes('clean') || kw.includes('wash') || kw.includes('baby') || kw.includes('child')) {
          return 'Yes';
        }
        return skillsArray.some((s: string) => s.toLowerCase().includes(kw)) ? 'Yes' : 'No';
      };
      const hasLang = (keyword: string) => langsArray.some((l: string) => l.toLowerCase().includes(keyword.toLowerCase())) ? 'Yes' : 'No';

      const resolvedFaceUrl = facePhoto || candidate.facePhotoUrl || candidate.passportImageUrl || '';
      const resolvedBodyUrl = fullBodyPhoto || candidate.fullBodyPhotoUrl || resolvedFaceUrl;

      const [facePhotoData, fullBodyPhotoData, passportPhotoData] = await Promise.all([
        fetchImageAsBase64(resolvedFaceUrl),
        fetchImageAsBase64(resolvedBodyUrl),
        fetchImageAsBase64(candidate.passportImageUrl || '')
      ]);

      const qrCodeData = '';

      const formatValue = (val: any) => (val && val !== 'undefined' && val !== 'null' && String(val).trim() !== '' ? val : '-');

      const expCountryVal = resolvedExps.length > 0 ? resolvedExps.map(e => e.country).join(', ') : '-';
      const expPeriodVal = resolvedExps.length > 0 ? resolvedExps.map(e => `${e.yearsOfExperience} YEARS`).join(', ') : '-';
      const expPositionVal = resolvedExps.length > 0 ? resolvedExps.map(e => e.position || candidate.job || 'HOUSE MAID').join(', ') : '-';
      const expSummaryVal = resolvedExps.length > 0 ? resolvedExps.map(e => `${e.country} (${e.yearsOfExperience} YRS)`).join(', ') : 'Fresher';

      const dobDate = candidate.dateOfBirth ? new Date(candidate.dateOfBirth) : null;
      const issueDate = candidate.dateOfIssue ? new Date(candidate.dateOfIssue) : null;
      const expiryDate = candidate.dateOfExpiry ? new Date(candidate.dateOfExpiry) : null;

      const data = {
        refNumber: candidate.id.slice(-6).toUpperCase(),
        givenNames: formatValue(candidate.givenNames),
        surname: formatValue(candidate.surname),
        fullName: `${formatValue(candidate.givenNames)} ${formatValue(candidate.surname)}`.replace(/-/g, '').trim() || '-',
        passportNumber: formatValue(candidate.passportNumber),
        dateOfBirth: dobDate ? dobDate.toISOString().split('T')[0] : '-',
        dob: dobDate ? dobDate.toISOString().split('T')[0] : '-',
        gender: formatValue(candidate.gender),
        nationality: resolvedNationality,
        issuingCountry: formatValue(candidate.issuingCountry),
        dateOfIssue: issueDate ? issueDate.toISOString().split('T')[0] : '-',
        issueDate: issueDate ? issueDate.toISOString().split('T')[0] : '-',
        dateOfExpiry: expiryDate ? expiryDate.toISOString().split('T')[0] : '-',
        expiryDate: expiryDate ? expiryDate.toISOString().split('T')[0] : '-',
        issuePlace: formatValue(candidate.issuingCountry),
        maritalStatus: formatValue(candidate.maritalStatus),
        numberOfChildren: candidate.numberOfChildren || 0,
        religion: formatValue(candidate.religion),
        bloodType: formatValue(candidate.bloodType),
        height: formatValue(candidate.height),
        weight: formatValue(candidate.weight),
        phone: formatValue(candidate.phone),
        email: formatValue(candidate.email),
        address: formatValue(candidate.city),
        city: formatValue(candidate.city),
        state: formatValue(candidate.state),
        country: formatValue(candidate.country),
        educationLevel: formatValue(candidate.educationLevel),
        languages: langsArray.join(', ') || '-',
        workExperience: expSummaryVal,
        skills: skillsArray.join(', ') || '-',
        medicalStatus: formatValue(candidate.medicalStatus),
        knownConditions: formatValue(candidate.knownConditions),
        emergencyName: formatValue(candidate.emergencyContactName),
        emergencyPhone: formatValue(candidate.emergencyContactPhone),
        job: formatValue(candidate.job),
        age: calculateAge(dobDate),

        skillBaby: formatValue(hasSkill('baby')),
        skillChildren: formatValue(hasSkill('child')),
        skillTutor: formatValue(hasSkill('tutor')),
        skillComputer: formatValue(hasSkill('computer')),
        skillClean: formatValue(hasSkill('clean')),
        skillWash: formatValue(hasSkill('wash')),
        skillIron: formatValue(hasSkill('iron')),
        skillCook: formatValue(hasSkill('cook')),
        skillArabicCook: formatValue(hasSkill('arabic')),
        skillSew: formatValue(hasSkill('sew')),
        skillDrive: formatValue(hasSkill('driv')),
        skillDisabled: formatValue(hasSkill('disabl')),

        english: formatValue(hasLang('english')),
        arabic: formatValue(hasLang('arabic')),

        qrCode: qrCodeData,

        expCountry: expCountryVal,
        expPeriod: expPeriodVal,
        expPosition: expPositionVal,

        facePhoto: facePhotoData,
        photo: facePhotoData,
        fullBodyPhoto: fullBodyPhotoData,
        passportPhoto: passportPhotoData,
        'passport image': passportPhotoData,
        deadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString(),
        generatedAt: new Date().toLocaleDateString(),
        FULL_NAME: `${formatValue(candidate.givenNames)} ${formatValue(candidate.surname)}`.replace(/-/g, '').trim() || '-',
        NAME_AR: 'الاسم الكامل',
        PASSPORT_NO: formatValue(candidate.passportNumber),
        DOB: dobDate ? dobDate.toISOString().split('T')[0] : '-',
        NATIONALITY: resolvedNationality,
        GENDER: formatValue(candidate.gender),
        PHONE: formatValue(candidate.phone),
        phoneNumber: formatValue(candidate.phone),
        HEIGHT: formatValue(candidate.height),
        WEIGHT: formatValue(candidate.weight),
        EXPERIENCE: expSummaryVal,
        workPeriod: isExperienced ? 'Experienced' : 'Fresher',
        position: formatValue(candidate.job),
        salary: resolveCandidateSalary(candidate, 'SR'),
        SKILLS: skillsArray.join(', ') || '-',
        PLACE_OF_BIRTH: formatValue(candidate.placeOfBirth),
        AGE: calculateAge(dobDate),
      };

      doc.render(data);

      const docxBuf = doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });

      const fn = buildServerCvFilename(
        candidate,
        String(templateId).replace(/^tmpl-/i, '').toUpperCase()
      );
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${fn}.docx"`);
      return res.send(docxBuf);
    }

  } catch (error: any) {
    console.error('CV Generation Error:', error);
    res.status(500).json({ error: 'Failed to generate CV' });
  }
});

async function getLockedBrokerIdSet(): Promise<Set<string>> {
  try {
    const [rows]: any = await pool.query('SELECT id FROM `Broker` WHERE `isLocked` = 1');
    return new Set<string>((rows || []).map((b: any) => b.id).filter(Boolean));
  } catch {
    return new Set<string>();
  }
}

router.post('/bulk-generate', async (req: Request, res: Response) => {
  try {
    const { candidateIds, format, includeVideo } = req.body;
    const shouldIncludeVideo = includeVideo !== false;
    if (!Array.isArray(candidateIds) || candidateIds.length === 0 || !format) {
      return res.status(400).json({ error: 'Missing candidateIds or format' });
    }

    const jobId = crypto.randomUUID();
    bulkJobs[jobId] = {
      progress: 0,
      total: candidateIds.length,
      status: 'pending',
      expiresAt: Date.now() + 15 * 60 * 1000
    };

    res.json({ jobId });

    (async () => {
      bulkJobs[jobId].status = 'processing';
      const zip = new JSZip();

      try {
        const dbCandidates = await db.select().from(candidateTable).where(inArray(candidateTable.id, candidateIds));
        const lockedBrokerIds = await getLockedBrokerIdSet();

        const candidates = dbCandidates.filter(
          (c) =>
            c.isLocked !== true &&
            (c.isLocked as any) !== 1 &&
            !(c.brokerId && lockedBrokerIds.has(c.brokerId))
        );

        let videoProfileMap = new Map<string, any>();
        const passportListForVp = Array.from(
          new Set(candidates.map(c => (c.passportNumber || '').trim().toUpperCase()).filter(Boolean))
        );
        if (passportListForVp.length > 0) {
          try {
            const [videoProfiles]: any = await pool.query(
              'SELECT passportNumber, videoUrl, facePhotoUrl, fullBodyPhotoUrl FROM `UploadedVideoProfile` WHERE UPPER(TRIM(passportNumber)) IN (?)',
              [passportListForVp]
            );
            for (const vp of videoProfiles || []) {
              if (vp.passportNumber) {
                videoProfileMap.set(vp.passportNumber.trim().toUpperCase(), vp);
              }
            }
          } catch (_) {}
        }

        for (const c of candidates) {
          const pNum = (c.passportNumber || '').trim().toUpperCase();
          const profile = videoProfileMap.get(pNum);
          if (profile) {
            if (!c.facePhotoUrl) c.facePhotoUrl = profile.facePhotoUrl;
            if (!c.fullBodyPhotoUrl) c.fullBodyPhotoUrl = profile.fullBodyPhotoUrl;
            if (!c.videoUrl) c.videoUrl = profile.videoUrl;
            (c as any).__profileVideoUrl = profile.videoUrl || null;
          }
          if (!c.videoUrl && (c as any).quickVideoUrl) {
            c.videoUrl = (c as any).quickVideoUrl;
          }
        }

        if (format === 'doc' || format === 'docx') {
          const BATCH_SIZE = 20;
          const errors: string[] = [];
          const bulkCvRows = candidateIds.length > 0
            ? await db
                .select({
                  candidateId: generatedCvTable.candidateId,
                  templateId: generatedCvTable.templateId,
                  facePhotoUrl: generatedCvTable.facePhotoUrl,
                  fullBodyPhotoUrl: generatedCvTable.fullBodyPhotoUrl,
                })
                .from(generatedCvTable)
                .where(inArray(generatedCvTable.candidateId, candidateIds))
                .orderBy(desc(generatedCvTable.createdAt))
            : [];
          const bulkCvMap = new Map<string, typeof bulkCvRows>();
          for (const cvRow of bulkCvRows) {
            const arr = bulkCvMap.get(cvRow.candidateId);
            if (arr) arr.push(cvRow);
            else bulkCvMap.set(cvRow.candidateId, [cvRow]);
          }
          const templateBinaryCache = new Map<string, string>();

          for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
            const batch = candidates.slice(i, i + BATCH_SIZE);
            await Promise.all(batch.map(async (candidate) => {
              try {
                const cvs = bulkCvMap.get(candidate.id) || [];
                const firstCv = cvs[0];
                const rawTemplateId = firstCv ? firstCv.templateId : 'alm';
                const templateId = rawTemplateId.startsWith('tmpl-') ? rawTemplateId : `tmpl-${rawTemplateId}`;

                const templateRef = TEMPLATE_MAP[templateId] || 'CV ALM.docx';
                const templatePath = path.join(process.cwd(), 'templates', templateRef);
                let content = templateBinaryCache.get(templatePath);
                if (!content) {
                  if (!fs.existsSync(templatePath)) {
                    throw new Error(`Template not found: ${templateRef}`);
                  }
                  content = fs.readFileSync(templatePath, 'binary');
                  templateBinaryCache.set(templatePath, content);
                }
                const candidateZip = new PizZip(content);

                const docXmlFile = candidateZip.file('word/document.xml');
                if (docXmlFile) {
                  let docXml = docXmlFile.asText();
                  docXml = docXml.replace(/<w:highlight[^>]*\/>/g, '');

                  let isAlmFullBodyInjected = false;
                  if (!docXml.includes('fullBodyPhoto') && docXml.includes('w:w="5265" w:h="8175"')) {
                    docXml = docXml.replace(
                      /(<w:framePr w:w="5265" w:h="8175"[^>]+x="150"[^>]+y="4320"\/>[\s\S]*?<\/w:pPr>)/,
                      '$1<w:r><w:t>{%fullBodyPhoto}</w:t></w:r>'
                    );
                    isAlmFullBodyInjected = true;
                  }

                  if (!docXml.includes('fullBodyPhoto') && !isAlmFullBodyInjected) {
                    const fullBodyInjection = `<w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>{%fullBodyPhoto}</w:t></w:r></w:p>`;
                    docXml = docXml.replace('</w:body>', fullBodyInjection + '</w:body>');
                  }

                  if (templateId !== 'tmpl-ussus' && !docXml.includes('passport image') && !docXml.includes('passportPhoto')) {
                    const passportInjection = `<w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>{%passport image}</w:t></w:r></w:p>`;
                    docXml = docXml.replace('</w:body>', passportInjection + '</w:body>');
                  }

                  candidateZip.file('word/document.xml', docXml);
                }

                const resolvedFaceUrl = (firstCv ? firstCv.facePhotoUrl : null) || candidate.facePhotoUrl || candidate.passportImageUrl || '';
                const resolvedBodyUrl = (firstCv ? firstCv.fullBodyPhotoUrl : null) || candidate.fullBodyPhotoUrl || resolvedFaceUrl;

                const [facePhotoData, fullBodyPhotoData, passportPhotoData] = await Promise.all([
                  fetchImageAsBase64(resolvedFaceUrl),
                  fetchImageAsBase64(resolvedBodyUrl),
                  fetchImageAsBase64(candidate.passportImageUrl || '')
                ]);

                const qrCodeData = '';

                const parseJson = (val: any) => {
                  if (!val) return [];
                  if (typeof val === 'object') return val;
                  try { return JSON.parse(val); } catch (_) { return []; }
                };

                const skillsArray = parseJson(candidate.skills).map(String);
                const langsArray = parseJson(candidate.languages).map(String);
                const resolvedExps = resolveCandidateWorkExperience(candidate);
                const resolvedNationality = resolveCandidateNationality(candidate);

                const isExperienced = resolvedExps.length > 0;
                const hasSkill = (keyword: string) => {
                  const kw = keyword.toLowerCase();
                  if (kw.includes('cook') || kw.includes('arabic')) return isExperienced ? 'Yes' : 'No';
                  if (kw.includes('iron')) return isExperienced ? (skillsArray.some((s: string) => s.toLowerCase().includes(kw)) ? 'Yes' : 'No') : 'No';
                  if (kw.includes('clean') || kw.includes('wash') || kw.includes('baby') || kw.includes('child')) return 'Yes';
                  return skillsArray.some((s: string) => s.toLowerCase().includes(kw)) ? 'Yes' : 'No';
                };
                const hasLang = (keyword: string) => langsArray.some((l: string) => l.toLowerCase().includes(keyword.toLowerCase())) ? 'Yes' : 'No';

                const formatValue = (val: any) => (val && val !== 'undefined' && val !== 'null' && String(val).trim() !== '' ? val : '-');

                const expCountryVal = resolvedExps.length > 0 ? resolvedExps.map(e => e.country).join(', ') : '-';
                const expPeriodVal = resolvedExps.length > 0 ? resolvedExps.map(e => `${e.yearsOfExperience} YEARS`).join(', ') : '-';
                const expPositionVal = resolvedExps.length > 0 ? resolvedExps.map(e => e.position || candidate.job || 'HOUSE MAID').join(', ') : '-';
                const expSummaryVal = resolvedExps.length > 0 ? resolvedExps.map(e => `${e.country} (${e.yearsOfExperience} YRS)`).join(', ') : 'Fresher';

                const dobDate = candidate.dateOfBirth ? new Date(candidate.dateOfBirth) : null;

                const data = {
                  refNumber: candidate.id.slice(-6).toUpperCase(),
                  givenNames: formatValue(candidate.givenNames),
                  surname: formatValue(candidate.surname),
                  fullName: `${formatValue(candidate.givenNames)} ${formatValue(candidate.surname)}`.replace(/-/g, '').trim() || '-',
                  passportNumber: formatValue(candidate.passportNumber),
                  dateOfBirth: dobDate ? dobDate.toISOString().split('T')[0] : '-',
                  dob: dobDate ? dobDate.toISOString().split('T')[0] : '-',
                  gender: formatValue(candidate.gender),
                  nationality: resolvedNationality,
                  issuingCountry: formatValue(candidate.issuingCountry),
                  dateOfIssue: candidate.dateOfIssue ? candidate.dateOfIssue.toISOString().split('T')[0] : '-',
                  issueDate: candidate.dateOfIssue ? candidate.dateOfIssue.toISOString().split('T')[0] : '-',
                  dateOfExpiry: candidate.dateOfExpiry ? candidate.dateOfExpiry.toISOString().split('T')[0] : '-',
                  expiryDate: candidate.dateOfExpiry ? candidate.dateOfExpiry.toISOString().split('T')[0] : '-',
                  issuePlace: formatValue(candidate.issuingCountry),
                  maritalStatus: formatValue(candidate.maritalStatus),
                  numberOfChildren: candidate.numberOfChildren || 0,
                  religion: formatValue(candidate.religion),
                  bloodType: formatValue(candidate.bloodType),
                  height: formatValue(candidate.height),
                  weight: formatValue(candidate.weight),
                  phone: formatValue(candidate.phone),
                  email: formatValue(candidate.email),
                  address: formatValue(candidate.city),
                  city: formatValue(candidate.city),
                  state: formatValue(candidate.state),
                  country: formatValue(candidate.country),
                  educationLevel: formatValue(candidate.educationLevel),
                  languages: langsArray.join(', ') || '-',
                  workExperience: expSummaryVal,
                  skills: skillsArray.join(', ') || '-',
                  medicalStatus: formatValue(candidate.medicalStatus),
                  knownConditions: formatValue(candidate.knownConditions),
                  emergencyName: formatValue(candidate.emergencyContactName),
                  emergencyPhone: formatValue(candidate.emergencyContactPhone),
                  job: formatValue(candidate.job),
                  age: calculateAge(dobDate),

                  skillBaby: formatValue(hasSkill('baby')),
                  skillChildren: formatValue(hasSkill('child')),
                  skillTutor: formatValue(hasSkill('tutor')),
                  skillComputer: formatValue(hasSkill('computer')),
                  skillClean: formatValue(hasSkill('clean')),
                  skillWash: formatValue(hasSkill('wash')),
                  skillIron: formatValue(hasSkill('iron')),
                  skillCook: formatValue(hasSkill('cook')),
                  skillArabicCook: formatValue(hasSkill('arabic')),
                  skillSew: formatValue(hasSkill('sew')),
                  skillDrive: formatValue(hasSkill('driv')),
                  skillDisabled: formatValue(hasSkill('disabl')),

                  english: formatValue(hasLang('english')),
                  arabic: formatValue(hasLang('arabic')),

                  qrCode: qrCodeData,

                  expCountry: expCountryVal,
                  expPeriod: expPeriodVal,
                  expPosition: expPositionVal,

                  facePhoto: facePhotoData,
                  photo: facePhotoData,
                  fullBodyPhoto: fullBodyPhotoData,
                  passportPhoto: passportPhotoData,
                  'passport image': passportPhotoData,
                  deadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString(),
                  generatedAt: new Date().toLocaleDateString(),
                  FULL_NAME: `${formatValue(candidate.givenNames)} ${formatValue(candidate.surname)}`.replace(/-/g, '').trim() || '-',
                  NAME_AR: 'الاسم الكامل',
                  PASSPORT_NO: formatValue(candidate.passportNumber),
                  DOB: dobDate ? dobDate.toISOString().split('T')[0] : '-',
                  NATIONALITY: resolvedNationality,
                  GENDER: formatValue(candidate.gender),
                  PHONE: formatValue(candidate.phone),
                  phoneNumber: formatValue(candidate.phone),
                  HEIGHT: formatValue(candidate.height),
                  WEIGHT: formatValue(candidate.weight),
                  EXPERIENCE: expSummaryVal,
                  workPeriod: isExperienced ? 'Experienced' : 'Fresher',
                  position: formatValue(candidate.job),
                  salary: resolveCandidateSalary(candidate, 'SR'),
                  SKILLS: skillsArray.join(', ') || '-',
                  PLACE_OF_BIRTH: formatValue(candidate.placeOfBirth),
                  AGE: calculateAge(dobDate),
                };

                const sizeOf = require('image-size');
                const imageOptions = {
                  centered: true,
                  getImage: (tagValue: string) => {
                    if (!tagValue) return Buffer.from('');
                    const base64Data = tagValue.split(',')[1] || tagValue;
                    return Buffer.from(base64Data, 'base64');
                  },
                  getSize: (img: Buffer, tagValue: string, tagName: string) => {
                    if (tagName === 'qrCode') return [100, 100];
                    let maxWidth = 150, maxHeight = 180;
                    if (tagName === 'facePhoto' || tagName === 'photo') {
                      if (templateId === 'tmpl-ussus') { maxWidth = 220; maxHeight = 270; }
                      else if (templateId === 'tmpl-al-shablan') { maxWidth = 150; maxHeight = 165; }
                      else { maxWidth = 150; maxHeight = 180; }
                    } else if (tagName === 'fullBodyPhoto') {
                      if (templateId === 'tmpl-ussus') { maxWidth = 250; maxHeight = 500; }
                      else if (templateId === 'tmpl-al-shablan') { maxWidth = 240; maxHeight = 600; }
                      else { maxWidth = 320; maxHeight = 580; }
                    } else if (tagName === 'passport image' || tagName === 'passportPhoto') {
                      maxWidth = 550; maxHeight = 750;
                    }
                    try {
                      const dimensions = sizeOf(img);
                      const ratio = dimensions.width / dimensions.height;
                      if (ratio > maxWidth / maxHeight) {
                        return [maxWidth, Math.round(maxWidth / ratio)];
                      } else {
                        return [Math.round(maxHeight * ratio), maxHeight];
                      }
                    } catch (e) {
                      return [maxWidth, maxHeight];
                    }
                  }
                };

                const doc = new Docxtemplater(candidateZip, {
                  paragraphLoop: true,
                  linebreaks: true,
                  modules: [new ImageModule(imageOptions)],
                });

                doc.render(data);
                const docxBuf = doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });

                const templateKey = rawTemplateId.replace(/^tmpl-/i, '').toLowerCase();
                const templateLabel = TEMPLATE_NAMES[templateKey] || templateKey.toUpperCase();
                const safeName = buildServerCvFilename(candidate, templateLabel, candidate.id.slice(-6));

                zip.file(`${safeName}.docx`, docxBuf);
                if (shouldIncludeVideo) {
                  const videoAsset = await readServerCandidateVideoBuffer(candidate);
                  if (videoAsset) {
                    zip.file(`${safeName}.${videoAsset.ext}`, videoAsset.buffer, { compression: 'STORE' });
                  }
                }
              } catch (err: any) {
                console.error(`[Bulk CV] Error generating DOCX for candidate ${candidate.id}:`, err);
                errors.push(`Candidate ${candidate.givenNames} ${candidate.surname}: ${err.message}`);
              } finally {
                bulkJobs[jobId].progress += 1;
              }
            }));
          }

          if (errors.length === candidates.length) {
            throw new Error(`All DOCX generations failed: \n${errors.join('\n')}`);
          }
        } else if (format === 'pdf' || format === 'jpg' || format === 'image') {
          const BATCH_SIZE = 10;
          const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
          const errors: string[] = [];

          try {
            const queue = [...candidates];
            const workers = Array.from({ length: Math.min(BATCH_SIZE, queue.length) }, async () => {
              while (queue.length > 0) {
                const candidate = queue.shift();
                if (!candidate) break;

                const page = await browser.newPage();
                try {
                  const cvs = await db.select().from(generatedCvTable).where(eq(generatedCvTable.candidateId, candidate.id));
                  const firstCv = cvs[0];
                  const rawTemplateId = firstCv ? firstCv.templateId : 'alm';
                  const clientTemplateRoute = rawTemplateId.replace('tmpl-', '').toLowerCase();

                  const printUrl = `${process.env.CLIENT_URL || 'http://localhost:3000'}/cv-print/${candidate.id}/${clientTemplateRoute}`;

                  await page.goto(printUrl, { waitUntil: 'networkidle', timeout: 30000 });

                  let outputBuf: Buffer;
                  let extension: string;

                  if (format === 'pdf') {
                    outputBuf = await page.pdf({ format: 'A4', printBackground: true });
                    extension = 'pdf';
                  } else {
                    outputBuf = await page.screenshot({ type: 'jpeg', fullPage: true });
                    extension = 'jpg';
                  }

                  const templateLabel = TEMPLATE_NAMES[clientTemplateRoute] || clientTemplateRoute.toUpperCase();
                  const safeName = buildServerCvFilename(candidate, templateLabel, candidate.id.slice(-6));

                  zip.file(`${safeName}.${extension}`, outputBuf);
                  if (shouldIncludeVideo) {
                    const videoAsset = await readServerCandidateVideoBuffer(candidate);
                    if (videoAsset) {
                      zip.file(`${safeName}.${videoAsset.ext}`, videoAsset.buffer, { compression: 'STORE' });
                    }
                  }
                } catch (err: any) {
                  console.error(`[Bulk CV] Error rendering page for candidate ${candidate.id}:`, err);
                  errors.push(`Candidate ${candidate.givenNames} ${candidate.surname}: ${err.message}`);
                } finally {
                  await page.close();
                  bulkJobs[jobId].progress += 1;
                }
              }
            });

            await Promise.all(workers);
          } finally {
            await browser.close();
          }

          if (errors.length === candidates.length) {
            throw new Error(`All PDF/JPG generations failed: \n${errors.join('\n')}`);
          }
        }

        const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
        bulkJobs[jobId].zipBuffer = zipBuf;
        bulkJobs[jobId].status = 'completed';

        await db.update(candidateTable).set({ cvDownloaded: true }).where(inArray(candidateTable.id, candidateIds));

        await ensureGeneratedCvTemplateAssignedAtColumn();
        const now = new Date();
        for (const candidate of candidates) {
          try {
            const cvs = await db.select().from(generatedCvTable).where(eq(generatedCvTable.candidateId, candidate.id));
            if (cvs.length === 0) {
              await db.insert(generatedCvTable).values({
                candidateId: candidate.id,
                templateId: 'alm',
                facePhotoUrl: candidate.facePhotoUrl || '',
                fullBodyPhotoUrl: candidate.fullBodyPhotoUrl || '',
                templateAssignedAt: now,
              });
            }
          } catch (dbErr) {
            console.warn(`[Bulk CV] Failed to create default GeneratedCV for candidate ${candidate.id}`, dbErr);
          }
        }

      } catch (err: any) {
        console.error(`[Bulk CV] Job failed: ${jobId}`, err);
        bulkJobs[jobId].status = 'failed';
        bulkJobs[jobId].error = err.message || 'Generation failed';
      }
    })();
  } catch (error: any) {
    console.error('Bulk generate CV error:', error);
    res.status(500).json({ error: error?.message || 'Failed to initialize bulk generation' });
  }
});

router.get('/bulk-generate/status/:jobId', (req: Request, res: Response) => {
  const { jobId } = req.params;
  const job = bulkJobs[jobId];
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }
  res.json({
    progress: job.progress,
    total: job.total,
    status: job.status,
    error: job.error
  });
});

router.get('/bulk-generate/download/:jobId', (req: Request, res: Response) => {
  const { jobId } = req.params;
  const job = bulkJobs[jobId];
  if (!job) {
    return res.status(404).json({ error: 'Job not found or has expired' });
  }

  if (job.status !== 'completed' || !job.zipBuffer) {
    return res.status(400).json({ error: 'Job is not completed yet' });
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="CVs_Bulk_${Date.now()}.zip"`);
  res.send(job.zipBuffer);

  delete bulkJobs[jobId];
});

router.post('/candidates-batch', async (req: Request, res: Response) => {
  try {
    const { candidateIds } = req.body;
    if (!Array.isArray(candidateIds) || candidateIds.length === 0) {
      return res.status(400).json({ error: 'candidateIds must be a non-empty array' });
    }

    const dbCandidates = await db
      .select({
        id: candidateTable.id,
        shelfId: candidateTable.shelfId,
        cvDeadline: candidateTable.cvDeadline,
        passportNumber: candidateTable.passportNumber,
        surname: candidateTable.surname,
        givenNames: candidateTable.givenNames,
        dateOfBirth: candidateTable.dateOfBirth,
        gender: candidateTable.gender,
        nationality: candidateTable.nationality,
        issuingCountry: candidateTable.issuingCountry,
        dateOfIssue: candidateTable.dateOfIssue,
        dateOfExpiry: candidateTable.dateOfExpiry,
        placeOfBirth: candidateTable.placeOfBirth,
        idNumber: candidateTable.idNumber,
        job: candidateTable.job,
        maritalStatus: candidateTable.maritalStatus,
        numberOfChildren: candidateTable.numberOfChildren,
        religion: candidateTable.religion,
        bloodType: candidateTable.bloodType,
        height: candidateTable.height,
        weight: candidateTable.weight,
        phone: candidateTable.phone,
        email: candidateTable.email,
        address: candidateTable.address,
        city: candidateTable.city,
        state: candidateTable.state,
        country: candidateTable.country,
        educationLevel: candidateTable.educationLevel,
        languages: candidateTable.languages,
        workExperience: candidateTable.workExperience,
        skills: candidateTable.skills,
        medicalStatus: candidateTable.medicalStatus,
        biometricStatus: candidateTable.biometricStatus,
        medicalDate: candidateTable.medicalDate,
        biometricDate: candidateTable.biometricDate,
        knownConditions: candidateTable.knownConditions,
        emergencyContactName: candidateTable.emergencyContactName,
        emergencyContactRelation: candidateTable.emergencyContactRelation,
        emergencyContactPhone: candidateTable.emergencyContactPhone,
        emergencyContactAddress: candidateTable.emergencyContactAddress,
        additionalPhones: candidateTable.additionalPhones,
        brokerId: candidateTable.brokerId,
        passportImageUrl: candidateTable.passportImageUrl,
        facePhotoUrl: candidateTable.facePhotoUrl,
        fullBodyPhotoUrl: candidateTable.fullBodyPhotoUrl,
        isRequested: candidateTable.isRequested,
        visaOrContractNumber: candidateTable.visaOrContractNumber,
        isFlagged: candidateTable.isFlagged,
        isLocked: candidateTable.isLocked,
        cvDownloaded: candidateTable.cvDownloaded,
        videoUrl: candidateTable.videoUrl,
        quickVideoUrl: candidateTable.quickVideoUrl,
        deployedDate: candidateTable.deployedDate,
        registeredAt: candidateTable.registeredAt,
        status: candidateTable.status,
        visaSelected: candidateTable.visaSelected,
        visaDate: candidateTable.visaDate,
        salary: candidateTable.salary,
        registeredById: candidateTable.registeredById,
      })
      .from(candidateTable)
      .where(inArray(candidateTable.id, candidateIds));

    const lockedBrokerIds = await getLockedBrokerIdSet();

    const candidates = dbCandidates.filter(
      (c) =>
        c.isLocked !== true &&
        (c.isLocked as any) !== 1 &&
        !(c.brokerId && lockedBrokerIds.has(c.brokerId))
    );
    if (candidates.length === 0) {
      return res.json([]);
    }

    const formatDate = (date: Date | null | undefined) => date?.toISOString().split('T')[0] || '';
    const activeIds = candidates.map(c => c.id);
    const brokerIds = Array.from(new Set(candidates.map(c => c.brokerId).filter(Boolean) as string[]));
    const userIds = Array.from(new Set(candidates.map(c => c.registeredById).filter(Boolean) as string[]));
    const passportNumbers = Array.from(
      new Set(candidates.map(c => (c.passportNumber || '').trim().toUpperCase()).filter(Boolean))
    );

    const [cvRows, brokerRows, userRows, vpQueryResult] = await Promise.all([
      db
        .select({
          id: generatedCvTable.id,
          candidateId: generatedCvTable.candidateId,
          templateId: generatedCvTable.templateId,
          facePhotoUrl: generatedCvTable.facePhotoUrl,
          fullBodyPhotoUrl: generatedCvTable.fullBodyPhotoUrl,
        })
        .from(generatedCvTable)
        .where(inArray(generatedCvTable.candidateId, activeIds))
        .orderBy(desc(generatedCvTable.createdAt)),
      brokerIds.length > 0
        ? db.select().from(brokerTable).where(inArray(brokerTable.id, brokerIds))
        : Promise.resolve([]),
      userIds.length > 0
        ? db
            .select({ id: userTable.id, name: userTable.name })
            .from(userTable)
            .where(inArray(userTable.id, userIds))
        : Promise.resolve([]),
      passportNumbers.length > 0
        ? pool
            .query(
              'SELECT passportNumber, videoUrl, facePhotoUrl, fullBodyPhotoUrl FROM `UploadedVideoProfile` WHERE UPPER(TRIM(passportNumber)) IN (?)',
              [passportNumbers]
            )
            .catch(() => [[]])
        : Promise.resolve([[]]),
    ]);

    const cvMap = new Map<string, typeof cvRows>();
    for (const cv of cvRows) {
      const list = cvMap.get(cv.candidateId);
      if (list) list.push(cv);
      else cvMap.set(cv.candidateId, [cv]);
    }

    const brokerMap = new Map<string, any>();
    for (const b of brokerRows) brokerMap.set(b.id, b);

    const userMap = new Map<string, string>();
    for (const u of userRows) userMap.set(u.id, u.name || 'Admin');

    const batchVideoProfileMap = new Map<string, any>();
    const [vpRows]: any = vpQueryResult || [[]];
    if (Array.isArray(vpRows)) {
      for (const vp of vpRows) {
        if (vp.passportNumber) {
          batchVideoProfileMap.set(String(vp.passportNumber).trim().toUpperCase(), vp);
        }
      }
    }

    const parseJson = (val: any) => {
      if (!val) return [];
      if (typeof val === 'object') return val;
      try { return JSON.parse(val); } catch (_) { return []; }
    };

    const formatted = [];
    for (const c of candidates) {
      const cvs = cvMap.get(c.id) || [];
      const brokerObj = c.brokerId ? brokerMap.get(c.brokerId) || null : null;
      const registeredByName = (c.registeredById && userMap.get(c.registeredById)) || 'Admin';

      formatted.push({
        id: c.id,
        shelfId: c.shelfId,
        cvDeadline: formatDate(c.cvDeadline),
        passportData: {
          passportNumber: c.passportNumber,
          surname: c.surname,
          givenNames: c.givenNames,
          dateOfBirth: formatDate(c.dateOfBirth),
          gender: c.gender,
          nationality: c.nationality,
          issuingCountry: c.issuingCountry,
          dateOfIssue: formatDate(c.dateOfIssue),
          dateOfExpiry: formatDate(c.dateOfExpiry),
          placeOfBirth: c.placeOfBirth,
        },
        personalInfo: {
          idNumber: c.idNumber || c.passportNumber,
          job: c.job || '',
          maritalStatus: c.maritalStatus,
          numberOfChildren: c.numberOfChildren,
          religion: c.religion,
          bloodType: c.bloodType,
          height: c.height,
          weight: c.weight,
          phone: c.phone,
          email: c.email,
          address: c.address,
          city: c.city,
          state: c.state,
          country: c.country,
          educationLevel: c.educationLevel,
          languages: parseJson(c.languages),
          workExperience: parseJson(c.workExperience),
          skills: parseJson(c.skills),
          medicalStatus: c.medicalStatus,
          biometricStatus: c.biometricStatus,
          medicalDate: formatDate(c.medicalDate),
          biometricDate: formatDate(c.biometricDate),
          knownConditions: c.knownConditions,
          emergencyContactName: c.emergencyContactName,
          emergencyContactRelation: c.emergencyContactRelation,
          emergencyContactPhone: c.emergencyContactPhone,
          emergencyContactAddress: c.emergencyContactAddress,
          additionalPhones: parseJson(c.additionalPhones),
          brokerId: c.brokerId || '',
          cocDocumentUrl: '',
          medicalDocumentUrl: '',
          candidateIdImageUrl: '',
          relativeIdImageUrl: '',
          labourIdUrl: '',
          salary: resolveCandidateSalary(c, 'SR'),
        },
        brokerId: c.brokerId,
        broker: brokerObj,
        passportImageUrl: c.passportImageUrl || '',
        facePhotoUrl: c.facePhotoUrl || batchVideoProfileMap.get((c.passportNumber || '').trim().toUpperCase())?.facePhotoUrl || '',
        fullBodyPhotoUrl: c.fullBodyPhotoUrl || batchVideoProfileMap.get((c.passportNumber || '').trim().toUpperCase())?.fullBodyPhotoUrl || '',
        cocDocumentUrl: '',
        medicalDocumentUrl: '',
        candidateIdImageUrl: '',
        relativeIdImageUrl: '',
        labourIdUrl: '',
        isRequested: c.isRequested || false,
        visaOrContractNumber: c.visaOrContractNumber || null,
        isFlagged: c.isFlagged || false,
        isLocked: c.isLocked || false,
        cvDownloaded: c.cvDownloaded || false,
        videoUrl: c.videoUrl || (c as any).Youtube_URL || batchVideoProfileMap.get((c.passportNumber || '').trim().toUpperCase())?.videoUrl || c.quickVideoUrl || null,
        Youtube_URL: c.videoUrl || (c as any).Youtube_URL || batchVideoProfileMap.get((c.passportNumber || '').trim().toUpperCase())?.videoUrl || null,
        quickVideoUrl: c.quickVideoUrl || null,
        deployedDate: formatDate(c.deployedDate),
        registeredAt: c.registeredAt.toISOString(),
        status: c.status,
        visaSelected: c.visaSelected,
        visaDate: c.visaDate ? c.visaDate.toISOString() : null,
        salary: resolveCandidateSalary(c, 'SR'),
        generatedCVs: cvs.map((cv: any) => ({
          id: cv.id,
          templateId: cv.templateId,
          facePhotoUrl: cv.facePhotoUrl || '',
          fullBodyPhotoUrl: cv.fullBodyPhotoUrl || '',
        })),
        latestCVTemplate: cvs[0]?.templateId || null,
        registeredBy: registeredByName,
      });
    }

    res.json(formatted);
  } catch (error: any) {
    console.error('Candidates batch fetch error:', error);
    res.status(500).json({ error: error?.message || 'Failed to fetch candidates details' });
  }
});

export default router;
