import { Router, Request, Response } from 'express';
import {
  db,
  pool,
  candidate as candidateTable,
  generatedCv as generatedCvTable,
  broker as brokerTable,
  generateId,
} from '../db';
import { eq, inArray, and, ne } from 'drizzle-orm';
import { uploadToLocal } from '../lib/upload';
import { resolveCandidateSalary, normalizeTemplateKey } from '../lib/cvHelpers';
import { ensureGeneratedCvTemplateAssignedAtColumn } from '../lib/db-healing';

const router = Router();

const sanitizeListMedia = (val: any, maxLen = 50000): string => {
  if (!val || typeof val !== 'string') return '';
  if (val.startsWith('data:') && val.length > maxLen) return '';
  return val;
};

const formatCandidate = (c: any) => {
  if (!c) return null;
  const formatDate = (date: Date | null | undefined) => date ? new Date(date).toISOString().split('T')[0] : '';
  const parseJson = (val: any) => {
    if (!val) return [];
    if (typeof val === 'object') return val;
    try { return JSON.parse(val); } catch (_) { return []; }
  };
  const safePassportImg = sanitizeListMedia(c.passportImageUrl, 50000);
  const safeFacePhoto = sanitizeListMedia(c.facePhotoUrl, 50000);
  const safeFullBodyPhoto = sanitizeListMedia(c.fullBodyPhotoUrl, 50000);
  const safeCoc = sanitizeListMedia(c.cocDocumentUrl, 20000);
  const safeMedical = sanitizeListMedia(c.medicalDocumentUrl, 20000);
  const safeCandId = sanitizeListMedia(c.candidateIdImageUrl, 20000);
  const safeRelId = sanitizeListMedia(c.relativeIdImageUrl, 20000);
  const safeLabourId = sanitizeListMedia(c.labourIdUrl, 20000);
  const safeVideo = sanitizeListMedia(c.videoUrl || (c as any).Youtube_URL || c.quickVideoUrl, 20000) || null;
  const safeQuickVideo = sanitizeListMedia(c.quickVideoUrl, 10000) || null;
  return {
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
      cocDocumentUrl: safeCoc,
      medicalDocumentUrl: safeMedical,
      candidateIdImageUrl: safeCandId,
      relativeIdImageUrl: safeRelId,
      labourIdUrl: safeLabourId,
      laborID: c.laborID || null,
      salary: resolveCandidateSalary(c, 'SR'),
    },
    brokerId: c.brokerId,
    broker: c.broker,
    laborID: c.laborID || null,
    agency: c.agency || 'daera',
    passportImageUrl: safePassportImg,
    facePhotoUrl: safeFacePhoto,
    fullBodyPhotoUrl: safeFullBodyPhoto,
    cocDocumentUrl: safeCoc,
    medicalDocumentUrl: safeMedical,
    candidateIdImageUrl: safeCandId,
    relativeIdImageUrl: safeRelId,
    labourIdUrl: safeLabourId,
    isRequested: c.isRequested || false,
    visaOrContractNumber: c.visaOrContractNumber || null,
    isFlagged: c.isFlagged || false,
    isLocked: c.isLocked === 1 || c.isLocked === true,
    videoUrl: safeVideo,
    quickVideoUrl: safeQuickVideo,
    allowVideo: Boolean(c.allowVideo || safeVideo || safeQuickVideo),
    registeredAt: c.registeredAt ? new Date(c.registeredAt).toISOString() : new Date().toISOString(),
    status: c.status,
    visaSelected: c.visaSelected,
    visaDate: c.visaDate ? new Date(c.visaDate).toISOString() : null,
    salary: resolveCandidateSalary(c, 'SR'),
    deploymentCountry: c.deploymentCountry || null,
    cvDownloaded: false as boolean,
  };
};

async function getBrokerLockMap(): Promise<Record<string, boolean>> {
  try {
    const [rows]: any = await pool.query('SELECT id, isLocked FROM Broker');
    const map: Record<string, boolean> = {};
    for (const row of rows) {
      map[row.id] = row.isLocked === 1 || row.isLocked === true;
    }
    return map;
  } catch (e) {
    return {};
  }
}

// Shared builder for the Generated CVs list (used by GET /api/generated-cvs and the
// agency Available Candidates endpoint so both always show the same candidates).
export async function buildGeneratedCvsList(): Promise<any[]> {
    await ensureGeneratedCvTemplateAssignedAtColumn();
    const cvRowsList = await db.select().from(generatedCvTable);
    const candidateIds = cvRowsList.map(cv => cv.candidateId);

    const candidatesList = candidateIds.length > 0
      ? await db.select().from(candidateTable).where(inArray(candidateTable.id, candidateIds))
      : [];

    let videoProfileMap = new Map<string, any>();
    try {
      const [videoProfiles]: any = await pool.query(
        'SELECT passportNumber, videoUrl, facePhotoUrl, fullBodyPhotoUrl FROM `UploadedVideoProfile`'
      );
      for (const vp of videoProfiles || []) {
        if (vp.passportNumber) {
          videoProfileMap.set(vp.passportNumber.trim().toUpperCase(), vp);
        }
      }
    } catch (_) {}

    // Fetch all brokers and their leaders so client can accurately distinguish DAERA OFFICE vs DAERA OFFICE 2
    let brokerMap = new Map<string, any>();
    try {
      const [allBrokers]: any = await pool.query(
        'SELECT b.id, b.name, b.leaderId, b.isLocked, l.name as leaderName FROM Broker b LEFT JOIN Leader l ON b.leaderId = l.id'
      );
      for (const b of allBrokers || []) {
        brokerMap.set(b.id, {
          id: b.id,
          name: b.name,
          leaderId: b.leaderId,
          isLocked: Boolean(b.isLocked),
          leader: b.leaderId ? { id: b.leaderId, name: b.leaderName || '' } : null,
        });
      }
    } catch (_) {}

    let qrLaborMap = new Map<string, string>();
    try {
      const [qrRows]: any = await pool.query(
        'SELECT UPPER(TRIM(passportNumber)) AS pNo, laborID FROM `QuickRegistration` WHERE laborID IS NOT NULL AND TRIM(laborID) != ""'
      );
      for (const qr of qrRows || []) {
        if (qr.pNo && qr.laborID) {
          qrLaborMap.set(qr.pNo, String(qr.laborID).trim());
        }
      }
    } catch (_) {}

    const candMap = new Map(candidatesList.map(c => {
      const pNum = (c.passportNumber || '').trim().toUpperCase();
      const profile = videoProfileMap.get(pNum);
      const facePhotoUrl = profile?.facePhotoUrl || c.facePhotoUrl || c.passportImageUrl || '';
      const fullBodyPhotoUrl = profile?.fullBodyPhotoUrl || c.fullBodyPhotoUrl || '';
      const resolvedLaborId = c.laborID || (pNum ? qrLaborMap.get(pNum) || null : null);
      return [c.id, { 
        ...c, 
        laborID: resolvedLaborId,
        facePhotoUrl,
        fullBodyPhotoUrl,
        videoUrl: c.videoUrl || (c as any).Youtube_URL || profile?.videoUrl || c.quickVideoUrl || null,
        quickVideoUrl: c.quickVideoUrl || null,
        broker: c.brokerId ? brokerMap.get(c.brokerId) || null : null 
      }];
    }));

    const generatedCVs = cvRowsList.map(cv => {
      const candObj = candMap.get(cv.candidateId) || null;
      return {
        ...cv,
        templateAssignedAt: cv.templateAssignedAt || cv.createdAt || new Date(),
        facePhotoUrl: cv.facePhotoUrl || candObj?.facePhotoUrl || candObj?.passportImageUrl || null,
        fullBodyPhotoUrl: cv.fullBodyPhotoUrl || candObj?.fullBodyPhotoUrl || null,
        candidate: candObj,
      };
    });

    try {
      const candidatesWithAgency = await db
        .select()
        .from(candidateTable)
        .where(inArray(candidateTable.agency, ['ussus', 'al-shablan', 'al-shablan-2', 'alm', 'almala', 'arous', 'darbasel', 'dubai-daera', 'kuwait-daera', 'ka7', 'ku2', 'ma', 'ra', 'rs', 'vision']));

      const existingCandidateIds = new Set(generatedCVs.map(cv => cv.candidateId));
      for (const cand of candidatesWithAgency) {
        if (!existingCandidateIds.has(cand.id)) {
          existingCandidateIds.add(cand.id);
          const pNum = (cand.passportNumber || '').trim().toUpperCase();
          const profile = videoProfileMap.get(pNum);
          const facePhotoUrl = profile?.facePhotoUrl || cand.facePhotoUrl || cand.passportImageUrl || null;
          const fullBodyPhotoUrl = profile?.fullBodyPhotoUrl || cand.fullBodyPhotoUrl || null;
          const brokerObj = cand.brokerId ? brokerMap.get(cand.brokerId) || null : null;
          const mergedCand = {
            ...cand,
            laborID: cand.laborID || (pNum ? qrLaborMap.get(pNum) || null : null),
            facePhotoUrl: facePhotoUrl || '',
            fullBodyPhotoUrl: fullBodyPhotoUrl || '',
            videoUrl: cand.videoUrl || (cand as any).Youtube_URL || profile?.videoUrl || cand.quickVideoUrl || null,
            quickVideoUrl: cand.quickVideoUrl || null,
            broker: brokerObj
          };
          generatedCVs.push({
            id: `dummy-${cand.id}`,
            candidateId: cand.id,
            templateId: cand.agency!.toLowerCase(),
            facePhotoUrl: facePhotoUrl,
            fullBodyPhotoUrl: fullBodyPhotoUrl,
            createdAt: cand.registeredAt || new Date(),
            updatedAt: cand.registeredAt || new Date(),
            templateAssignedAt: cand.registeredAt || new Date(),
            candidate: mergedCand
          } as any);
        }
      }

      // Also ensure candidates in active leaders (or independent) with photo/video are included in generatedCVs under their agency
      const [d2Candidates]: any = await pool.query(
        `SELECT c.*, b.leaderId, l.name as leaderName 
         FROM Candidate c 
         LEFT JOIN Broker b ON c.brokerId = b.id 
         LEFT JOIN Leader l ON b.leaderId = l.id 
         WHERE l.id IS NULL
            OR (UPPER(TRIM(l.name)) NOT IN ('DAERA OFFICE', 'DAIRA OFFICE') AND UPPER(TRIM(l.name)) NOT LIKE 'OLD%')`
      ).catch(() => [[]]);

      const validAgencyTemplates = ['ussus', 'al-shablan', 'al-shablan-2', 'alm', 'almala', 'arous', 'darbasel', 'dubai-daera', 'kuwait-daera', 'ka7', 'ku2', 'ma', 'ra', 'rs', 'vision'];
      for (const cand of d2Candidates || []) {
        const pNum = (cand.passportNumber || '').trim().toUpperCase();
        const profile = videoProfileMap.get(pNum);

        // Filter out candidates who haven't changed/updated photo or video
        const hasPhoto = Boolean(
          (cand.facePhotoUrl && cand.facePhotoUrl.trim()) ||
          (cand.fullBodyPhotoUrl && cand.fullBodyPhotoUrl.trim()) ||
          (profile?.facePhotoUrl && profile.facePhotoUrl.trim()) ||
          (profile?.fullBodyPhotoUrl && profile.fullBodyPhotoUrl.trim())
        );
        const hasVideo = Boolean(
          (cand.Youtube_URL && cand.Youtube_URL.trim()) ||
          (cand.quickVideoUrl && cand.quickVideoUrl.trim()) ||
          (profile?.videoUrl && profile.videoUrl.trim())
        );

        if (!hasPhoto && !hasVideo) {
          continue;
        }

        if (!existingCandidateIds.has(cand.id)) {
          existingCandidateIds.add(cand.id);
          const facePhotoUrl = profile?.facePhotoUrl || cand.facePhotoUrl || cand.passportImageUrl || null;
          const fullBodyPhotoUrl = profile?.fullBodyPhotoUrl || cand.fullBodyPhotoUrl || null;
          const brokerObj = cand.brokerId ? brokerMap.get(cand.brokerId) || null : null;
          
          let tId = (cand.agency && validAgencyTemplates.includes(cand.agency.toLowerCase())) ? cand.agency.toLowerCase() : null;
          if (!tId) {
            const [qr]: any = await pool.query(
              'SELECT agency FROM QuickRegistration WHERE promotedCandidateId = ? OR UPPER(TRIM(passportNumber)) = UPPER(TRIM(?)) LIMIT 1',
              [cand.id, pNum]
            ).catch(() => [[]]);
            if (qr && qr.length > 0) {
              const qrOff = qr[0].agency;
              if (qrOff && validAgencyTemplates.includes(qrOff.toLowerCase())) {
                tId = qrOff.toLowerCase();
              }
            }
          }
          if (!tId) continue;

          const mergedCand = {
            ...cand,
            laborID: cand.laborID || (pNum ? qrLaborMap.get(pNum) || null : null),
            facePhotoUrl: facePhotoUrl || '',
            fullBodyPhotoUrl: fullBodyPhotoUrl || '',
            videoUrl: cand.videoUrl || (cand as any).Youtube_URL || profile?.videoUrl || cand.quickVideoUrl || null,
            quickVideoUrl: cand.quickVideoUrl || null,
            broker: brokerObj
          };
          generatedCVs.push({
            id: `d2-${cand.id}`,
            candidateId: cand.id,
            templateId: tId,
            facePhotoUrl,
            fullBodyPhotoUrl,
            createdAt: cand.registeredAt || new Date(),
            updatedAt: cand.registeredAt || new Date(),
            templateAssignedAt: cand.registeredAt || new Date(),
            candidate: mergedCand
          } as any);
        }
      }
    } catch (err) {
      console.warn('[GENERATED-CVS] Could not fetch missing candidates dynamically:', err);
    }
    
    const lockMap = await getBrokerLockMap();
    let cvDownloadedMap: Record<string, boolean> = {};
    try {
      const [rawRows]: any = await pool.query('SELECT id, cvDownloaded FROM `Candidate`');
      for (const row of rawRows) {
        cvDownloadedMap[row.id] = row.cvDownloaded === 1 || row.cvDownloaded === true;
      }
    } catch (e) {}

    const mappedCVs = generatedCVs
      .filter((cv: any) => cv.candidate?.broker?.name !== 'Calling' && cv.candidate?.job !== 'Calling')
      .map((cv: any) => {
        const formattedCandidateObj = formatCandidate(cv.candidate);
        if (formattedCandidateObj) {
          formattedCandidateObj.isLocked = Boolean(
            cv.candidate?.isLocked === 1 || cv.candidate?.isLocked === true
          );
          formattedCandidateObj.cvDownloaded = cvDownloadedMap[formattedCandidateObj.id] ?? false;
          if (formattedCandidateObj.broker) {
            formattedCandidateObj.broker.isLocked = Boolean(
              lockMap[formattedCandidateObj.broker.id] ?? formattedCandidateObj.broker.isLocked
            );
          }
        }
        return {
          ...cv,
          facePhotoUrl: sanitizeListMedia(cv.facePhotoUrl, 50000) || null,
          fullBodyPhotoUrl: sanitizeListMedia(cv.fullBodyPhotoUrl, 50000) || null,
          candidate: formattedCandidateObj
        };
      });
    
    return mappedCVs;
}

// GET /api/generated-cvs
router.get('/', async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const allCvs = await buildGeneratedCvsList();
    const excludeLocked = req.query.excludeLocked === '1' || req.query.excludeLocked === 'true';
    const result = excludeLocked
      ? allCvs.filter(
          (cv: any) =>
            cv?.candidate?.isLocked !== true && cv?.candidate?.broker?.isLocked !== true
        )
      : allCvs;
    res.json(result);
  } catch (error) {
    console.error('Error fetching generated CVs:', error);
    res.status(500).json({ error: 'Failed to fetch generated CVs' });
  }
});

// POST /api/generated-cvs
router.post('/', async (req: Request, res: Response) => {
  try {
    const { candidateId, templateId, facePhotoUrl, fullBodyPhotoUrl } = req.body;
    
    if (!candidateId || !templateId) {
      return res.status(400).json({ error: 'Missing candidateId or templateId' });
    }
    
    const cands = await db.select().from(candidateTable).where(eq(candidateTable.id, candidateId));
    if (cands.length === 0) {
      return res.status(404).json({ error: 'Candidate not found' });
    }
    const candidate = cands[0];

    await ensureGeneratedCvTemplateAssignedAtColumn();
    const existingCvs = await db.select().from(generatedCvTable).where(eq(generatedCvTable.candidateId, candidateId));
    const duplicateCV = existingCvs[0];

    const now = new Date();
    const deadline = new Date(now);
    deadline.setDate(deadline.getDate() + 30);
    const cleanTemplateId = normalizeTemplateKey(templateId);

    // Safely attempt to upload photos — if they fail, fall back to existing URLs
    let faceUrl: string | null = null;
    let fullBodyUrl: string | null = null;
    try {
      [faceUrl, fullBodyUrl] = await Promise.all([
        uploadToLocal(facePhotoUrl, 'faces'),
        uploadToLocal(fullBodyPhotoUrl, 'fullbody')
      ]);
    } catch (uploadErr) {
      console.warn('[GENERATED-CVS] Photo upload failed, using existing URLs:', uploadErr);
      faceUrl = candidate.facePhotoUrl || candidate.passportImageUrl || null;
      fullBodyUrl = candidate.fullBodyPhotoUrl || null;
    }

    const hasPhotoChanged = Boolean(
      (faceUrl && faceUrl !== (candidate.facePhotoUrl || '')) ||
      (fullBodyUrl && fullBodyUrl !== (candidate.fullBodyPhotoUrl || ''))
    );

    if (duplicateCV) {
      const isTemplateChanged = normalizeTemplateKey(duplicateCV.templateId) !== cleanTemplateId;
      const cvUpdate: any = { templateId };
      if (isTemplateChanged) {
        cvUpdate.templateAssignedAt = now;
      } else if (!duplicateCV.templateAssignedAt) {
        cvUpdate.templateAssignedAt = duplicateCV.createdAt || now;
      }
      if (faceUrl) cvUpdate.facePhotoUrl = faceUrl;
      if (fullBodyUrl) cvUpdate.fullBodyPhotoUrl = fullBodyUrl;
      await db.update(generatedCvTable).set(cvUpdate).where(eq(generatedCvTable.id, duplicateCV.id));

      const candUpdate: any = { cvDeadline: deadline, agency: cleanTemplateId };
      if (faceUrl) candUpdate.facePhotoUrl = faceUrl;
      if (fullBodyUrl) candUpdate.fullBodyPhotoUrl = fullBodyUrl;
      await db.update(candidateTable).set(candUpdate).where(eq(candidateTable.id, candidateId));

      // Only move to "New" (DAERA OFFICE 2) if a photo was actually changed
      if (hasPhotoChanged) {
        try {
          const { checkAndMoveCandidateToDaera2 } = await import('../lib/leader-sync');
          await checkAndMoveCandidateToDaera2(candidateId);
        } catch (moveErr) {
          console.warn('[GENERATED-CVS] Failed to move candidate to DAERA OFFICE 2 on photo update:', moveErr);
        }
      }

      const [updatedCV] = await db.select().from(generatedCvTable).where(eq(generatedCvTable.id, duplicateCV.id));
      return res.json(updatedCV);
    }
    
    const newCvId = generateId();
    await db.insert(generatedCvTable).values({
      id: newCvId,
      candidateId,
      templateId,
      facePhotoUrl: faceUrl,
      fullBodyPhotoUrl: fullBodyUrl,
      templateAssignedAt: now,
    });

    const candUpdate: any = { cvDeadline: deadline, agency: cleanTemplateId };
    if (faceUrl) candUpdate.facePhotoUrl = faceUrl;
    if (fullBodyUrl) candUpdate.fullBodyPhotoUrl = fullBodyUrl;
    await db.update(candidateTable).set(candUpdate).where(eq(candidateTable.id, candidateId));

    // Only move to "New" (DAERA OFFICE 2) if a photo was actually changed
    if (hasPhotoChanged) {
      try {
        const { checkAndMoveCandidateToDaera2 } = await import('../lib/leader-sync');
        await checkAndMoveCandidateToDaera2(candidateId);
      } catch (moveErr) {
        console.warn('[GENERATED-CVS] Failed to move candidate to DAERA OFFICE 2 on photo update:', moveErr);
      }
    }

    const [generatedCV] = await db.select().from(generatedCvTable).where(eq(generatedCvTable.id, newCvId));
    res.json(generatedCV);
  } catch (error) {
    console.error('Error saving generated CV:', error);
    res.status(500).json({ error: 'Failed to save generated CV' });
  }
});

// PATCH /api/generated-cvs/:id
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { templateId } = req.body;
    
    if (!templateId) {
      return res.status(400).json({ error: 'Missing templateId' });
    }
    
    await ensureGeneratedCvTemplateAssignedAtColumn();
    const now = new Date();
    const cleanTemplateId = normalizeTemplateKey(templateId);

    if (id.startsWith('dummy-') || id.startsWith('d2-')) {
      const candidateId = id.replace(/^(dummy|d2)-/, '');
      const cands = await db.select().from(candidateTable).where(eq(candidateTable.id, candidateId));
      if (cands.length === 0) {
        return res.status(404).json({ error: 'Candidate not found' });
      }
      const candidate = cands[0];

      const deadline = new Date(now);
      deadline.setDate(deadline.getDate() + 30);

      const existingForCandidate = await db
        .select()
        .from(generatedCvTable)
        .where(eq(generatedCvTable.candidateId, candidateId));

      if (existingForCandidate.length > 0) {
        const target = existingForCandidate[0];
        const isTemplateChanged = normalizeTemplateKey(target.templateId) !== cleanTemplateId;
        await db
          .update(generatedCvTable)
          .set({
            templateId,
            ...(isTemplateChanged ? { templateAssignedAt: now } : {}),
          })
          .where(eq(generatedCvTable.id, target.id));
        await db.update(candidateTable).set({ cvDeadline: deadline, agency: cleanTemplateId }).where(eq(candidateTable.id, candidateId));
        const [updatedExisting] = await db.select().from(generatedCvTable).where(eq(generatedCvTable.id, target.id));
        return res.json(updatedExisting);
      }

      const newCvId = generateId();
      await db.insert(generatedCvTable).values({
        id: newCvId,
        candidateId,
        templateId,
        facePhotoUrl: candidate.facePhotoUrl || candidate.passportImageUrl || null,
        fullBodyPhotoUrl: candidate.fullBodyPhotoUrl || null,
        templateAssignedAt: now,
      });

      await db.update(candidateTable).set({ cvDeadline: deadline, agency: cleanTemplateId }).where(eq(candidateTable.id, candidateId));

      const [newCV] = await db.select().from(generatedCvTable).where(eq(generatedCvTable.id, newCvId));
      return res.json(newCV);
    }

    const existingCVs = await db.select().from(generatedCvTable).where(eq(generatedCvTable.id, id));
    if (existingCVs.length === 0) {
      return res.status(404).json({ error: 'Generated CV not found' });
    }
    const existingCV = existingCVs[0];

    const duplicateCVs = await db.select().from(generatedCvTable).where(
      and(
        eq(generatedCvTable.candidateId, existingCV.candidateId),
        eq(generatedCvTable.templateId, templateId),
        ne(generatedCvTable.id, id)
      )
    );

    if (duplicateCVs.length > 0) {
      return res.json(duplicateCVs[0]);
    }

    const isTemplateChanged = normalizeTemplateKey(existingCV.templateId) !== cleanTemplateId;
    await db
      .update(generatedCvTable)
      .set({
        templateId,
        ...(isTemplateChanged ? { templateAssignedAt: now } : {}),
      })
      .where(eq(generatedCvTable.id, id));
    await pool.query('UPDATE `Candidate` SET `cvDownloaded` = 0, `agency` = ? WHERE `id` = ?', [cleanTemplateId, existingCV.candidateId]);

    const [updatedCV] = await db.select().from(generatedCvTable).where(eq(generatedCvTable.id, id));
    res.json(updatedCV);
  } catch (error) {
    console.error('Error updating generated CV:', error);
    res.status(500).json({ error: 'Failed to update generated CV' });
  }
});

// DELETE /api/generated-cvs/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    if (id.startsWith('dummy-') || id.startsWith('d2-')) {
      const candidateId = id.replace(/^(dummy|d2)-/, '');
      await db.update(candidateTable).set({ agency: 'daera' }).where(eq(candidateTable.id, candidateId));
      return res.json({ success: true });
    }

    const existingCVs = await db.select().from(generatedCvTable).where(eq(generatedCvTable.id, id));
    if (existingCVs.length === 0) {
      return res.status(404).json({ error: 'Generated CV not found' });
    }

    await db.delete(generatedCvTable).where(eq(generatedCvTable.id, id));
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting generated CV:', error);
    res.status(500).json({ error: 'Failed to delete generated CV' });
  }
});

// POST /api/generated-cvs/move-category
router.post('/move-category', async (req: Request, res: Response) => {
  try {
    const { candidateIds, candidateId, targetCategory } = req.body;
    const ids: string[] = Array.isArray(candidateIds)
      ? candidateIds.filter(Boolean)
      : candidateId
      ? [candidateId]
      : [];

    if (ids.length === 0 || (targetCategory !== 'new' && targetCategory !== 'old')) {
      return res.status(400).json({
        error: 'Valid candidateIds and targetCategory ("new" or "old") are required',
      });
    }

    const { moveCandidatesCategory } = await import('../lib/leader-sync');
    const results = await moveCandidatesCategory(ids, targetCategory);
    const succeededIds = results.filter(r => r.success).map(r => r.candidateId);
    const failedIds = results.filter(r => !r.success).map(r => r.candidateId);

    if (succeededIds.length === 0 && failedIds.length > 0) {
      return res.status(500).json({
        success: false,
        error: 'Failed to move candidates between categories',
        results,
        succeededIds,
        failedIds,
        targetCategory,
      });
    }

    res.json({
      success: failedIds.length === 0,
      results,
      succeededIds,
      failedIds,
      targetCategory,
    });
  } catch (error) {
    console.error('Error moving candidates category:', error);
    res.status(500).json({ error: 'Failed to move candidate category' });
  }
});

export default router;
