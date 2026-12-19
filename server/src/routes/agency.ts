import { Router, Request, Response } from 'express';
import {
  db,
  pool,
  candidate as candidateTable,
  generatedCv as generatedCvTable,
  invoice as invoiceTable,
  broker as brokerTable,
  user as userTable,
  notification as notificationTable,
} from '../db';
import { eq, count, inArray } from 'drizzle-orm';
import { getSession } from '../lib/auth-helper';
import { encryptPath } from '../lib/crypto';
import { buildGeneratedCvsList } from './generated-cvs';

const router = Router();

// Auto-verify and create missing columns in Candidate table to prevent crashes on stale databases
async function ensureCandidateColumns() {
  try {
    const [columns]: any = await pool.query('SHOW COLUMNS FROM `Candidate`');
    const existingFields = new Set(columns.map((c: any) => c.Field.toLowerCase()));
    
    const requiredColumns = [
      { name: 'embassyIssue', definition: "VARCHAR(191) DEFAULT 'No'" },
      { name: 'cocStatus', definition: "VARCHAR(191) DEFAULT 'No'" },
      { name: 'tasheerStatus', definition: "VARCHAR(191) DEFAULT 'No'" },
      { name: 'wakalaStatus', definition: "VARCHAR(191) DEFAULT 'Unpaid'" },
      { name: 'qrCodeStatus', definition: "VARCHAR(191) DEFAULT 'No'" },
      { name: 'selectedType', definition: "VARCHAR(191) DEFAULT 'Private'" },
      { name: 'travelDate', definition: "DATETIME(3) NULL" },
      { name: 'agencyStatus', definition: "VARCHAR(191) DEFAULT 'Under Process'" }
    ];

    for (const col of requiredColumns) {
      if (!existingFields.has(col.name.toLowerCase())) {
        console.log(`[DATABASE SETUP] Column '${col.name}' is missing in Candidate table. Adding it...`);
        await pool.query(`ALTER TABLE \`Candidate\` ADD COLUMN \`${col.name}\` ${col.definition}`);
      }
    }
  } catch (err) {
    console.error('[DATABASE SETUP] Failed to verify/add Candidate columns:', err);
  }
}

// Kick off checking asynchronously
ensureCandidateColumns();

// Email-to-agency template ID resolver fallback mapping
function inferAgencyFromEmail(email: string): string | null {
  const e = email.toLowerCase();
  if (e.includes('ussus')) return 'ussus';
  if (e.includes('arous')) return 'arous';
  if (e.includes('darbasel') || e.includes('derbasil')) return 'darbasel';
  if (e.includes('dubai-daera') || e.includes('dubaidaera') || e.includes('dubai-daira') || e.includes('dubaidaira') || e.includes('dubai')) return 'dubai-daera';
  if (e.includes('kuwait-daera') || e.includes('kuwaitdaera') || e.includes('kuwait-daira') || e.includes('kuwaitdaira') || e.includes('kuwait')) return 'kuwait-daera';
  if (e.includes('khuzam') || e.includes('ku2')) return 'ku2';
  if (e.includes('kafaat') || e.includes('ka7')) return 'ka7';
  if (e.includes('almala')) return 'almala';
  if (e.includes('almersah') || e.includes('alaalam') || e.includes('alm')) return 'alm';
  if (e.includes('rayaat') || e.includes('ra')) return 'ra';
  if (e.includes('shablan-2') || e.includes('shablan2')) return 'al-shablan-2';
  if (e.includes('shablan')) return 'al-shablan';
  if (e.includes('vision')) return 'vision';
  if (e.includes('ma')) return 'ma';
  if (/(^|[^a-z])rs([^a-z]|$)/i.test(e) || e.includes('rsagency') || e.includes('rsmega')) return 'rs';
  return null;
}

// Check and auto-heal agency value in database
async function resolveAndHealAgency(user: any): Promise<string | null> {
  if (user.agency) return user.agency;
  
  if (user.email) {
    const inferred = inferAgencyFromEmail(user.email);
    if (inferred) {
      console.log(`[AUTH-HEAL] Inferred agency '${inferred}' for user '${user.email}'. Auto-healing user record in DB...`);
      try {
        await db.update(userTable).set({ agency: inferred }).where(eq(userTable.id, user.id));
      } catch (err) {
        console.error('[AUTH-HEAL] Failed to update user agency in DB:', err);
      }
      return inferred;
    }
  }
  return null;
}

// GET /api/agency/debug-info
router.get('/debug-info', async (req: Request, res: Response) => {
  try {
    const session = await getSession(req);
    if (!session || !session.user) {
      return res.json({ error: 'No session found on server headers' });
    }

    const role = session.user.role;
    const agencyName = await resolveAndHealAgency(session.user);

    const candCountRes = await db.select({ value: count() }).from(candidateTable);
    const cvCountRes = await db.select({ value: count() }).from(generatedCvTable);
    
    const uniqueTemplates = await db
      .select({
        templateId: generatedCvTable.templateId,
        count: count(generatedCvTable.id),
      })
      .from(generatedCvTable)
      .groupBy(generatedCvTable.templateId);

    const sampleCandidates = await db
      .select({
        id: candidateTable.id,
        givenNames: candidateTable.givenNames,
        surname: candidateTable.surname,
        agency: candidateTable.agency,
      })
      .from(candidateTable)
      .limit(5);

    res.json({
      sessionUser: {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        role: role,
        agency: agencyName
      },
      databaseStats: {
        totalCandidates: candCountRes[0]?.value || 0,
        totalCVs: cvCountRes[0]?.value || 0,
        uniqueTemplates: uniqueTemplates.map(t => ({ templateId: t.templateId, count: t.count })),
        sampleCandidates
      }
    });
  } catch (err: any) {
    res.json({ error: err.message || String(err) });
  }
});

// GET /api/agency/candidates
router.get('/candidates', async (req: Request, res: Response) => {
  try {
    const session = await getSession(req);
    if (!session || !session.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const role = session.user.role;
    if (role !== 'agency' && role !== 'super_admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const agencyName = await resolveAndHealAgency(session.user);
    if (role === 'agency' && !agencyName) {
      return res.status(400).json({ error: 'User is not assigned to any agency' });
    }

    const { agency } = req.query;
    
    let sqlQuery = 'SELECT c.*, b.name as brokerName FROM `Candidate` c LEFT JOIN `Broker` b ON c.brokerId = b.id';
    const sqlParams: any[] = [];
    const whereClauses: string[] = ['c.`agencySelected` = 1'];
    
    if (role === 'agency') {
      const agencyStr = agencyName!.replace(/^tmpl-/i, '').toLowerCase().trim();
      whereClauses.push('(LOWER(c.`agency`) = ? OR c.`id` IN (SELECT `candidateId` FROM `GeneratedCV` WHERE REPLACE(LOWER(`templateId`), \'tmpl-\', \'\') = ?))');
      whereClauses.push('(c.`isFlagged` IS NULL OR c.`isFlagged` = 0)');
      whereClauses.push('(b.`isLocked` IS NULL OR b.`isLocked` = 0)');
      sqlParams.push(agencyStr, agencyStr);
    } else {
      if (agency && agency !== 'all') {
        const agencyStr = String(agency).replace(/^tmpl-/i, '').toLowerCase().trim();
        whereClauses.push('(LOWER(c.`agency`) = ? OR c.`id` IN (SELECT `candidateId` FROM `GeneratedCV` WHERE REPLACE(LOWER(`templateId`), \'tmpl-\', \'\') = ?))');
        sqlParams.push(agencyStr, agencyStr);
      }
    }
    
    if (whereClauses.length > 0) {
      sqlQuery += ' WHERE ' + whereClauses.join(' AND ');
    }
    
    sqlQuery += ' ORDER BY c.`registeredAt` DESC';
    
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const [rawCands]: any = await pool.query(sqlQuery, sqlParams);
    let dbCandidates: any[] = [];
    
    if (rawCands.length > 0) {
      const candidateIds = rawCands.map((c: any) => c.id);
      const allCVs = await db
        .select({ id: generatedCvTable.id, templateId: generatedCvTable.templateId, candidateId: generatedCvTable.candidateId })
        .from(generatedCvTable)
        .where(inArray(generatedCvTable.candidateId, candidateIds));
      
      const allInvoices = await db
        .select({ candidateId: invoiceTable.candidateId, lmisQrCodeUrl: invoiceTable.lmisQrCodeUrl })
        .from(invoiceTable)
        .where(inArray(invoiceTable.candidateId, candidateIds));
      
      dbCandidates = rawCands.map((c: any) => ({
        ...c,
        generatedCVs: allCVs.filter(cv => cv.candidateId === c.id),
        invoices: allInvoices.filter(i => i.candidateId === c.id),
        broker: c.brokerName ? { name: c.brokerName } : null
      }));
    }

    const agencyVideoProfileMap = new Map<string, any>();
    try {
      const [vpRows]: any = await pool.query(
        'SELECT passportNumber, videoUrl, facePhotoUrl, fullBodyPhotoUrl FROM `UploadedVideoProfile`'
      );
      if (Array.isArray(vpRows)) {
        for (const p of vpRows) {
          if (p.passportNumber) {
            agencyVideoProfileMap.set(String(p.passportNumber).trim().toUpperCase(), p);
          }
        }
      }
    } catch {
      // Ignore if UploadedVideoProfile table is unavailable
    }

    res.json(dbCandidates.map((c: any) => {
      const invoicesList = c.invoices || [];
      const hasQrCode = invoicesList.some((inv: any) => inv.lmisQrCodeUrl && inv.lmisQrCodeUrl.trim() !== '');
      const candPassportKey = (c.passportNumber || '').trim().toUpperCase();
      const candVideoProfile = candPassportKey ? agencyVideoProfileMap.get(candPassportKey) : null;
      return {
        id: c.id,
        givenNames: c.givenNames,
        surname: c.surname,
        passportNumber: c.passportNumber,
        embassyIssue: c.embassyIssue || 'No',
        cocStatus: c.cocStatus || 'No',
        medicalStatus: c.medicalStatus || 'Pending',
        tasheerStatus: c.tasheerStatus || 'No',
        wakalaStatus: c.wakalaStatus || 'Unpaid',
        qrCodeStatus: hasQrCode ? 'Yes' : 'No',
        selectedType: c.selectedType || 'Private',
        travelDate: c.deployedDate ? new Date(c.deployedDate).toISOString() : null,
        agencyStatus: c.agencyStatus || 'Under Process',
        latestCVTemplate: c.generatedCVs?.[0]?.templateId || null,
        broker: c.broker,
        agency: c.agency,
        religion: c.religion,
        job: c.job,
        city: c.city,
        dateOfBirth: c.dateOfBirth ? new Date(c.dateOfBirth).toISOString() : null,
        videoUrl: encryptPath(c.videoUrl || (c as any).Youtube_URL || candVideoProfile?.videoUrl || c.quickVideoUrl || null) || null,
        quickVideoUrl: encryptPath(c.quickVideoUrl || null) || null,
        registeredAt: c.registeredAt ? new Date(c.registeredAt).toISOString() : null,
        allowVideo: c.allowVideo ?? false,
        visaDate: c.visaDate ? new Date(c.visaDate).toISOString() : null
      };
    }));

  } catch (err) {
    console.error('[AGENCY] Failed to fetch candidates', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/agency/available-candidates
router.get('/available-candidates', async (req: Request, res: Response) => {
  try {
    const session = await getSession(req);
    if (!session || !session.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const role = session.user.role;
    // Available Candidates is exclusive to the agency role
    if (role !== 'agency') {
      return res.status(403).json({ error: 'Forbidden: Available Candidates is only accessible to agency accounts' });
    }

    const agencyName = await resolveAndHealAgency(session.user);
    if (!agencyName) {
      return res.status(400).json({ error: 'User is not assigned to any agency' });
    }

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

    // Mirror the Generated CVs page "New" folder for this agency's template so the counts always match
    const agencyTemplateId = agencyName.replace(/^tmpl-/i, '').toLowerCase().trim();
    const allGeneratedCvs = await buildGeneratedCvsList();

    // Candidates already selected by an agency live on the Contracts page instead
    let agencySelectedIds = new Set<string>();
    try {
      const [selRows]: any = await pool.query('SELECT `id` FROM `Candidate` WHERE `agencySelected` = 1');
      agencySelectedIds = new Set((selRows || []).map((r: any) => r.id));
    } catch (_) {}

    const cvByCandidate = new Map<string, any>();
    for (const cv of allGeneratedCvs) {
      const cand = cv.candidate;
      if (!cand) continue;
      // Same base filters as the Generated CVs page
      if (cand.isRequested) continue;
      if (cand.personalInfo?.medicalStatus === 'Unfit' || cand.medicalStatus === 'Unfit') continue;
      if (cand.visaSelected) continue;
      if (cand.isFlagged) continue;
      // Exclude legacy/Old leader folders; active leaders (SAUDI, DUBAI, KUWAIT, etc.) and independent brokers are New/Available
      const leaderName = String(cand.broker?.leader?.name || '').toUpperCase().trim();
      const isOldLeader =
        leaderName === 'DAERA OFFICE' ||
        leaderName === 'DAIRA OFFICE' ||
        leaderName.startsWith('OLD') ||
        /\bOLD\b/.test(leaderName);
      if (isOldLeader) continue;
      // Folder for this agency's CV template
      const normalizedTemplateId = String(cv.templateId || '').replace(/^tmpl-/i, '').toLowerCase().trim();
      if (normalizedTemplateId !== agencyTemplateId) continue;
      if (cand.isLocked === true || cand.broker?.isLocked === true) continue;
      if (agencySelectedIds.has(cand.id)) continue;
      if (!cvByCandidate.has(cand.id)) cvByCandidate.set(cand.id, cv);
    }

    const matchedIds = Array.from(cvByCandidate.keys());
    let dbCandidates: any[] = [];

    if (matchedIds.length > 0) {
      const placeholders = matchedIds.map(() => '?').join(',');
      const [rawCands]: any = await pool.query(
        `SELECT c.*, b.name as brokerName FROM \`Candidate\` c LEFT JOIN \`Broker\` b ON c.brokerId = b.id WHERE c.\`id\` IN (${placeholders}) ORDER BY c.\`registeredAt\` DESC`,
        matchedIds
      );
      dbCandidates = (rawCands || []).map((c: any) => {
        const cv = cvByCandidate.get(c.id);
        return {
          ...c,
          facePhotoUrl: c.facePhotoUrl || cv?.facePhotoUrl || null,
          fullBodyPhotoUrl: c.fullBodyPhotoUrl || cv?.fullBodyPhotoUrl || null,
          generatedCVs: cv ? [{ id: cv.id, templateId: cv.templateId, candidateId: c.id }] : [],
          broker: c.brokerName ? { name: c.brokerName } : null
        };
      });
    }

    let videoProfileMap = new Map<string, any>();
    try {
      const [profiles]: any = await pool.query(
        'SELECT passportNumber, videoUrl, facePhotoUrl, fullBodyPhotoUrl FROM `UploadedVideoProfile` WHERE `videoUrl` IS NOT NULL AND `videoUrl` != \'\''
      );
      for (const p of profiles) {
        videoProfileMap.set(p.passportNumber.trim().toUpperCase(), p);
      }
    } catch (_) {}

    res.json(dbCandidates.map((c: any) => {
      const pNum = (c.passportNumber || '').trim().toUpperCase();
      const profile = videoProfileMap.get(pNum);
      
      const candidateVideo = (c as any).Youtube_URL || c.videoUrl || null;
      const videoUrlVal = candidateVideo || profile?.videoUrl || c.quickVideoUrl || null;
      const facePhotoUrlVal = profile ? (profile.facePhotoUrl || c.facePhotoUrl) : c.facePhotoUrl;
      const fullBodyPhotoUrlVal = profile ? (profile.fullBodyPhotoUrl || c.fullBodyPhotoUrl) : c.fullBodyPhotoUrl;
      const allowVideoVal = Boolean(videoUrlVal);

      return {
        id: c.id,
        givenNames: c.givenNames,
        surname: c.surname,
        passportNumber: c.passportNumber,
        embassyIssue: c.embassyIssue || 'No',
        cocStatus: c.cocStatus || 'No',
        medicalStatus: c.medicalStatus || 'Pending',
        tasheerStatus: c.tasheerStatus || 'No',
        wakalaStatus: c.wakalaStatus || 'Unpaid',
        qrCodeStatus: 'No',
        selectedType: c.selectedType || 'Private',
        travelDate: c.deployedDate ? new Date(c.deployedDate).toISOString() : null,
        agencyStatus: c.agencyStatus || 'Under Process',
        latestCVTemplate: c.generatedCVs?.[0]?.templateId || null,
        broker: c.broker,
        agency: c.agency,
        religion: c.religion,
        job: c.job,
        city: c.city,
        dateOfBirth: c.dateOfBirth ? new Date(c.dateOfBirth).toISOString() : null,
        videoUrl: encryptPath(videoUrlVal) || null,
        registeredAt: c.registeredAt ? new Date(c.registeredAt).toISOString() : null,
        facePhotoUrl: encryptPath(facePhotoUrlVal) || null,
        fullBodyPhotoUrl: encryptPath(fullBodyPhotoUrlVal) || null,
        passportImageUrl: encryptPath(c.passportImageUrl) || null,
        nationality: c.nationality,
        gender: c.gender,
        educationLevel: c.educationLevel,
        maritalStatus: c.maritalStatus,
        workExperience: c.workExperience,
        skills: c.skills,
        allowVideo: allowVideoVal,
        visaDate: c.visaDate ? new Date(c.visaDate).toISOString() : null
      };
    }));

  } catch (err) {
    console.error('[AGENCY] Failed to fetch available candidates', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/agency/candidates/:id/select
router.post('/candidates/:id/select', async (req: Request, res: Response) => {
  try {
    const session = await getSession(req);
    if (!session || !session.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const role = session.user.role;
    if (role !== 'agency' && role !== 'super_admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { id } = req.params;
    const agencyName = await resolveAndHealAgency(session.user);
    if (role === 'agency' && !agencyName) {
      return res.status(400).json({ error: 'User is not assigned to any agency' });
    }

    const [candRows]: any = await pool.query('SELECT * FROM `Candidate` WHERE `id` = ? LIMIT 1', [id]);
    const candidate = candRows?.[0];
    if (!candidate) {
      return res.status(404).json({ error: 'Candidate not found' });
    }

    if (role === 'agency') {
      if (candidate.isFlagged) {
        return res.status(403).json({ error: 'Forbidden: Candidate is flagged' });
      }

      if (candidate.brokerId) {
        const [brokerRow]: any = await pool.query('SELECT `isLocked` FROM `Broker` WHERE `id` = ? LIMIT 1', [candidate.brokerId]);
        if (brokerRow?.[0] && (brokerRow[0].isLocked === 1 || brokerRow[0].isLocked === true)) {
          return res.status(403).json({ error: 'Forbidden: Candidate is locked or their broker is locked' });
        }
      }

      if (candidate.isLocked === 1 || candidate.isLocked === true) {
        return res.status(403).json({ error: 'Forbidden: Candidate is locked' });
      }
    }

    const agencyLabel = agencyName ? agencyName.toUpperCase() : 'AGENCY';

    await pool.query('UPDATE `Candidate` SET `agencySelected` = 1 WHERE `id` = ?', [id]);

    try {
      await db.insert(notificationTable).values({
        title: 'Candidate Selected',
        message: `Candidate ${candidate.givenNames} ${candidate.surname} (${candidate.passportNumber}) has been selected by agency ${agencyLabel}.`,
        candidateId: candidate.id
      });
    } catch (notifErr) {
      console.warn('[AGENCY] Failed to insert select notification:', notifErr);
    }

    const [updatedRows]: any = await pool.query('SELECT * FROM `Candidate` WHERE `id` = ? LIMIT 1', [id]);
    res.json(updatedRows?.[0] || null);

  } catch (err) {
    console.error('[AGENCY] Failed to select candidate', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/agency/candidates/:id/deselect
router.post('/candidates/:id/deselect', async (req: Request, res: Response) => {
  try {
    const session = await getSession(req);
    if (!session || !session.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const role = session.user.role;
    if (role !== 'agency' && role !== 'super_admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { id } = req.params;
    const agencyName = await resolveAndHealAgency(session.user);
    if (role === 'agency' && !agencyName) {
      return res.status(400).json({ error: 'User is not assigned to any agency' });
    }

    const [candRows]: any = await pool.query('SELECT * FROM `Candidate` WHERE `id` = ? LIMIT 1', [id]);
    const candidate = candRows?.[0];
    if (!candidate) {
      return res.status(404).json({ error: 'Candidate not found' });
    }

    const agencyLabel = agencyName ? agencyName.toUpperCase() : 'AGENCY';

    await pool.query('UPDATE `Candidate` SET `agencySelected` = 0 WHERE `id` = ?', [id]);

    try {
      await db.insert(notificationTable).values({
        title: 'Candidate Deselected',
        message: `Candidate ${candidate.givenNames} ${candidate.surname} (${candidate.passportNumber}) has been deselected by agency ${agencyLabel} and returned to available candidates.`,
        candidateId: candidate.id
      });
    } catch (notifErr) {
      console.warn('[AGENCY] Failed to insert deselect notification:', notifErr);
    }

    const [updatedRows]: any = await pool.query('SELECT * FROM `Candidate` WHERE `id` = ? LIMIT 1', [id]);
    res.json(updatedRows?.[0] || null);

  } catch (err) {
    console.error('[AGENCY] Failed to deselect candidate', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/agency/candidates/:id
router.patch('/candidates/:id', async (req: Request, res: Response) => {
  try {
    const session = await getSession(req);
    if (!session || !session.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const role = session.user.role;
    if (!['super_admin', 'agency', 'processor', 'coordinator', 'accountant', 'genaral'].includes(role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { id } = req.params;
    const { 
      embassyIssue, 
      cocStatus, 
      medicalStatus, 
      tasheerStatus, 
      wakalaStatus, 
      qrCodeStatus, 
      selectedType, 
      travelDate, 
      agencyStatus 
    } = req.body;

    const updateData: any = {};
    if (embassyIssue !== undefined) updateData.embassyIssue = embassyIssue;
    if (cocStatus !== undefined) updateData.cocStatus = cocStatus;
    if (medicalStatus !== undefined) updateData.medicalStatus = medicalStatus;
    if (tasheerStatus !== undefined) updateData.tasheerStatus = tasheerStatus;
    if (wakalaStatus !== undefined) updateData.wakalaStatus = wakalaStatus;
    if (qrCodeStatus !== undefined) updateData.qrCodeStatus = qrCodeStatus;
    if (selectedType !== undefined) updateData.selectedType = selectedType;
    if (travelDate !== undefined) {
      updateData.travelDate = travelDate ? new Date(travelDate) : null;
    }
    if (agencyStatus !== undefined) updateData.agencyStatus = agencyStatus;

    if (Object.keys(updateData).length > 0) {
      await db.update(candidateTable).set(updateData).where(eq(candidateTable.id, id));
    }

    const [rawCands]: any = await pool.query('SELECT * FROM `Candidate` WHERE `id` = ? LIMIT 1', [id]);
    if (rawCands[0]) {
      const c = rawCands[0];
      res.json({
        id: c.id,
        givenNames: c.givenNames,
        surname: c.surname,
        passportNumber: c.passportNumber,
        embassyIssue: c.embassyIssue,
        cocStatus: c.cocStatus,
        medicalStatus: c.medicalStatus,
        tasheerStatus: c.tasheerStatus,
        wakalaStatus: c.wakalaStatus,
        qrCodeStatus: c.qrCodeStatus,
        selectedType: c.selectedType,
        travelDate: c.travelDate ? new Date(c.travelDate).toISOString() : null,
        agencyStatus: c.agencyStatus
      });
    } else {
      res.status(404).json({ error: 'Candidate not found' });
    }

  } catch (err) {
    console.error('[AGENCY] Failed to patch candidate', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
