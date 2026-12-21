"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = require("../db");
const drizzle_orm_1 = require("drizzle-orm");
const upload_1 = require("../lib/upload");
const auth_helper_1 = require("../lib/auth-helper");
const leader_sync_1 = require("../lib/leader-sync");
function formatDbError(error) {
    if (!error)
        return 'Unable to save right now. Please try again.';
    const cause = error?.cause?.cause || error?.cause || error;
    const code = String(cause?.code || error?.code || '');
    const errno = Number(cause?.errno || error?.errno || 0);
    const rawMessage = String(cause?.sqlMessage || cause?.message || error?.message || error || '');
    const lower = rawMessage.toLowerCase();
    if (code === 'ER_DUP_ENTRY' || errno === 1062 || lower.includes('duplicate entry')) {
        return 'A registration with this passport number already exists.';
    }
    if (['ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'PROTOCOL_CONNECTION_LOST', 'ENOTFOUND', 'ER_ACCESS_DENIED_ERROR'].includes(code) ||
        lower.includes('connection') ||
        lower.includes('timed out')) {
        return 'The network or server connection is temporarily unavailable. Please try again.';
    }
    if (code === 'ER_DATA_TOO_LONG' || errno === 1406) {
        return 'One of the entered fields is too long. Please shorten it and try again.';
    }
    if (lower.includes('failed query:') ||
        lower.includes('insert into') ||
        lower.includes('update `') ||
        lower.includes('values (')) {
        return 'Unable to save the registration right now. Please check your connection and try again.';
    }
    return 'Unable to save the registration right now. Please check your connection and try again.';
}
const parseJsonField = (val) => {
    if (!val)
        return null;
    if (typeof val === 'object')
        return val;
    try {
        return JSON.parse(val);
    }
    catch (_) {
        return null;
    }
};
const normalizeQuickStatus = (status) => {
    const lower = String(status || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (lower === 'musaned_hold' || lower === 'hold' || lower === 'on_hold' || lower === 'musanedhold') {
        return 'musaned_hold';
    }
    return lower || 'pending';
};
let quickRejectionColsEnsured = false;
let quickRejectionColsPromise = null;
async function ensureQuickRejectionColumns() {
    if (quickRejectionColsEnsured)
        return;
    if (!quickRejectionColsPromise) {
        quickRejectionColsPromise = (async () => {
            const statements = [
                'ALTER TABLE `QuickRegistration` ADD COLUMN `rejectedAt` DATETIME(3) NULL',
                'ALTER TABLE `QuickRegistration` ADD COLUMN `rejectedById` VARCHAR(191) NULL',
                'ALTER TABLE `QuickRegistration` ADD COLUMN `resubmittedAt` DATETIME(3) NULL',
                'ALTER TABLE `QuickRegistration` MODIFY COLUMN `verificationNotes` TEXT NULL',
            ];
            for (const stmt of statements) {
                try {
                    await db_1.pool.query(stmt);
                }
                catch (_) {
                    // Ignore duplicate column or non-critical modify errors
                }
            }
            quickRejectionColsEnsured = true;
        })().finally(() => {
            quickRejectionColsPromise = null;
        });
    }
    await quickRejectionColsPromise;
}
const QUICK_REG_SELECT = `
  SELECT qr.*,
         b.name as brokerName,
         c.brokerId as candidateBrokerId,
         c.quickVideoUrl as candidateQuickVideoUrl,
         c.Youtube_URL as candidateYoutubeUrl,
         c.laborID as candidateLaborID,
         c.labourIdUrl as candidateLabourIdUrl,
         cb.name as candidateBrokerName,
         u.name as registeredByName,
         ru.name as rejectedByName
  FROM QuickRegistration qr
  LEFT JOIN Broker b ON qr.brokerId = b.id
  LEFT JOIN Candidate c ON (
    c.id = qr.promotedCandidateId
    OR (qr.promotedCandidateId IS NULL AND UPPER(TRIM(c.passportNumber)) = UPPER(TRIM(qr.passportNumber)))
  )
  LEFT JOIN Broker cb ON c.brokerId = cb.id
  LEFT JOIN User u ON qr.registeredById = u.id
  LEFT JOIN User ru ON qr.rejectedById = ru.id
`;
const formatDateOnly = (val) => {
    if (!val)
        return null;
    const d = new Date(val);
    return isNaN(d.getTime()) ? String(val) : d.toISOString().split('T')[0];
};
function formatQuickRegistrationRow(r, fallbackRegisteredBy = 'Walk-in') {
    const resolvedBrokerId = (r.brokerName ? r.brokerId : null) || r.candidateBrokerId || r.brokerId || null;
    const resolvedBrokerName = r.brokerName || r.candidateBrokerName || null;
    return {
        id: r.id,
        passportNumber: r.passportNumber,
        surname: r.surname,
        givenNames: r.givenNames,
        dateOfBirth: formatDateOnly(r.dateOfBirth),
        gender: r.gender,
        nationality: r.nationality,
        dateOfExpiry: formatDateOnly(r.dateOfExpiry),
        issuingCountry: r.issuingCountry,
        placeOfBirth: r.placeOfBirth,
        educationLevel: r.educationLevel,
        jobExperience: r.jobExperience,
        maritalStatus: r.maritalStatus,
        numberOfChildren: r.numberOfChildren,
        passportImageUrl: r.passportImageUrl,
        religion: r.religion,
        brokerId: resolvedBrokerId,
        broker: resolvedBrokerId ? { id: resolvedBrokerId, name: resolvedBrokerName } : null,
        cocDocumentUrl: r.cocDocumentUrl,
        labourIdUrl: r.labourIdUrl || r.candidateLabourIdUrl || null,
        laborID: r.laborID || r.candidateLaborID || null,
        candidateIdImageUrl: r.candidateIdImageUrl,
        relativeIdImageUrl: r.relativeIdImageUrl,
        videoUrl: r.videoUrl || r.uploadedVideoUrl || r.candidateQuickVideoUrl || r.candidateYoutubeUrl || null,
        relativePhones: parseJsonField(r.relativePhones),
        verificationStatus: normalizeQuickStatus(r.verificationStatus),
        verificationNotes: r.verificationNotes || null,
        rejectionReason: r.verificationStatus === 'rejected' || r.verificationStatus === 'pending_review'
            ? r.verificationNotes || null
            : null,
        rejectedAt: r.rejectedAt ? new Date(r.rejectedAt).toISOString() : null,
        rejectedById: r.rejectedById || null,
        rejectedByName: r.rejectedByName || null,
        resubmittedAt: r.resubmittedAt ? new Date(r.resubmittedAt).toISOString() : null,
        promotedCandidateId: r.promotedCandidateId,
        agency: r.agency || 'daera',
        deploymentCountry: r.deploymentCountry || null,
        passportType: r.passportType || 'original',
        languages: parseJsonField(r.languages),
        allowVideo: r.allowVideo === 1 || r.allowVideo === true,
        registeredById: r.registeredById,
        registeredBy: r.registeredByName || fallbackRegisteredBy,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
    };
}
const router = (0, express_1.Router)();
// GET /api/quick-registrations/generate-client
router.get('/generate-client', (req, res) => {
    res.setHeader('Content-Type', 'text/plain');
    res.write('Starting build check on server...\n\n');
    res.write('✅ Drizzle ORM active!\n');
    res.end();
});
// GET /api/quick-registrations
router.get('/', async (req, res) => {
    try {
        await ensureQuickRejectionColumns();
        const [[rows], [uploadedVideos]] = await Promise.all([
            db_1.pool.query(`
        ${QUICK_REG_SELECT}
        ORDER BY qr.createdAt DESC
      `),
            db_1.pool
                .query('SELECT UPPER(TRIM(`passportNumber`)) AS pNo, `videoUrl` FROM `UploadedVideoProfile` WHERE `videoUrl` IS NOT NULL AND TRIM(`videoUrl`) != ""')
                .catch(() => [[]]),
        ]);
        const uploadedVideoMap = new Map();
        for (const uv of uploadedVideos || []) {
            if (uv?.pNo && uv?.videoUrl) {
                uploadedVideoMap.set(uv.pNo, uv.videoUrl);
            }
        }
        const uniqueRows = [];
        const seenIds = new Set();
        for (const r of rows || []) {
            if (!r?.id || seenIds.has(r.id))
                continue;
            seenIds.add(r.id);
            const pKey = String(r.passportNumber || '').trim().toUpperCase();
            if (!r.videoUrl && pKey && uploadedVideoMap.has(pKey)) {
                r.uploadedVideoUrl = uploadedVideoMap.get(pKey);
            }
            uniqueRows.push(r);
            // Auto-heal any QuickRegistration row whose brokerId was orphaned/null while a matching Candidate still has a brokerId
            if ((!r.brokerId || !r.brokerName) && r.candidateBrokerId) {
                db_1.pool.query('UPDATE QuickRegistration SET brokerId = ? WHERE id = ?', [r.candidateBrokerId, r.id]).catch(() => { });
            }
        }
        const registrations = uniqueRows.map((r) => formatQuickRegistrationRow(r, 'Walk-in'));
        res.json(registrations);
    }
    catch (error) {
        console.error('Failed to fetch quick registrations:', error);
        res.status(500).json({ error: 'Failed to fetch quick registrations' });
    }
});
// POST /api/quick-registrations
router.post('/', async (req, res) => {
    try {
        const body = req.body;
        if (!body.passportNumber) {
            return res.status(400).json({ error: 'Passport number is required' });
        }
        const pNum = body.passportNumber.trim();
        const [existingQr] = await db_1.pool.query('SELECT id FROM QuickRegistration WHERE LOWER(passportNumber) = LOWER(?) LIMIT 1', [pNum]);
        if (existingQr && existingQr.length > 0) {
            return res.status(400).json({ error: 'A quick registration with this passport number already exists.' });
        }
        const [existingCandidate] = await db_1.pool.query('SELECT id FROM Candidate WHERE LOWER(passportNumber) = LOWER(?) LIMIT 1', [pNum]);
        if (existingCandidate && existingCandidate.length > 0) {
            return res.status(400).json({ error: 'A full candidate registration with this passport number already exists.' });
        }
        let registeredById = body.registeredById || null;
        try {
            const session = await (0, auth_helper_1.getSession)(req);
            if (session?.user?.id) {
                registeredById = session.user.id;
            }
        }
        catch (sessionError) { }
        const [passportImageUrl, cocDocumentUrl, labourIdUrl, candidateIdImageUrl, relativeIdImageUrl, videoUrl] = await Promise.all([
            (0, upload_1.uploadToLocal)(body.passportImageUrl, 'passports'),
            (0, upload_1.uploadToLocal)(body.cocDocumentUrl, 'coc'),
            body.labourIdUrl && body.labourIdUrl.startsWith('data:') ? (0, upload_1.uploadToLocal)(body.labourIdUrl, 'labour-id') : Promise.resolve(body.labourIdUrl || null),
            (0, upload_1.uploadToLocal)(body.candidateIdImageUrl, 'candidate-id'),
            (0, upload_1.uploadToLocal)(body.relativeIdImageUrl, 'relative-id'),
            (0, upload_1.uploadToLocal)(body.videoUrl, 'videos'),
        ]);
        const qrId = (0, db_1.generateId)();
        const normalizedDeploymentCountry = typeof body.deploymentCountry === 'string' && body.deploymentCountry.trim()
            ? body.deploymentCountry.trim()
            : null;
        let rawBrokerId = typeof body.brokerId === 'string' && body.brokerId.trim() ? body.brokerId.trim() : null;
        const rawBrokerName = typeof body.brokerName === 'string' && body.brokerName.trim() ? body.brokerName.trim() : null;
        if (!rawBrokerId && !rawBrokerName) {
            return res.status(400).json({ error: 'Broker selection is required.' });
        }
        if (rawBrokerId) {
            const [brokerCheck] = await db_1.pool.query('SELECT id FROM Broker WHERE id = ? LIMIT 1', [rawBrokerId]);
            if (!brokerCheck || brokerCheck.length === 0) {
                return res.status(400).json({ error: 'Selected broker was not found. Please refresh and select a valid broker.' });
            }
        }
        const alignedBroker = await (0, leader_sync_1.resolveBrokerForDeploymentCountry)({
            brokerId: rawBrokerId,
            brokerName: rawBrokerName,
            deploymentCountry: normalizedDeploymentCountry,
        });
        const resolvedBrokerId = alignedBroker?.id || rawBrokerId;
        if (!resolvedBrokerId) {
            return res.status(400).json({ error: 'Broker selection is required.' });
        }
        const qrValues = {
            id: qrId,
            passportNumber: body.passportNumber || '',
            surname: body.surname || '',
            givenNames: body.givenNames || '',
            dateOfBirth: body.dateOfBirth || null,
            gender: body.gender || null,
            nationality: body.nationality || null,
            dateOfExpiry: body.dateOfExpiry || null,
            issuingCountry: body.issuingCountry || null,
            placeOfBirth: body.placeOfBirth || null,
            educationLevel: body.educationLevel || null,
            jobExperience: body.jobExperience || null,
            maritalStatus: body.maritalStatus || null,
            numberOfChildren: parseInt(body.numberOfChildren) || 0,
            passportImageUrl,
            religion: body.religion || null,
            brokerId: resolvedBrokerId,
            cocDocumentUrl: cocDocumentUrl || null,
            labourIdUrl: labourIdUrl || null,
            laborID: body.laborID || null,
            candidateIdImageUrl: candidateIdImageUrl || null,
            relativeIdImageUrl: relativeIdImageUrl || null,
            relativePhones: body.relativePhones ? JSON.stringify(body.relativePhones) : null,
            videoUrl: videoUrl || null,
            agency: body.agency || 'daera',
            deploymentCountry: normalizedDeploymentCountry,
            passportType: body.passportType || 'original',
            languages: body.languages ? JSON.stringify(body.languages) : null,
            allowVideo: body.allowVideo ?? false,
            registeredById,
        };
        try {
            await db_1.db.insert(db_1.quickRegistration).values(qrValues);
        }
        catch (insertErr) {
            const cause = insertErr?.cause?.cause || insertErr?.cause || insertErr;
            const msg = String(cause?.sqlMessage || cause?.message || insertErr?.message || insertErr);
            const code = String(cause?.code || insertErr?.code || '');
            if (msg.includes('deploymentCountry') || code === 'ER_BAD_FIELD_ERROR') {
                await db_1.pool.query('ALTER TABLE `QuickRegistration` ADD COLUMN `deploymentCountry` VARCHAR(191) NULL').catch(() => { });
                await db_1.db.insert(db_1.quickRegistration).values(qrValues);
            }
            else {
                throw insertErr;
            }
        }
        // Enrich any existing Passport-Only record for this passport without duplicating rows
        try {
            const qrFullName = `${body.surname || ''} ${body.givenNames || ''}`.trim().toUpperCase();
            if (qrFullName || passportImageUrl) {
                await db_1.pool.query(`UPDATE \`Passport\`
           SET \`fullName\` = CASE WHEN TRIM(COALESCE(\`fullName\`, '')) IN ('', 'PASSPORT ONLY', 'UNREGISTERED', 'UNREGISTERED PASSPORT') AND ? != '' THEN ? ELSE \`fullName\` END,
               \`passportImageUrl\` = COALESCE(\`passportImageUrl\`, ?)
           WHERE UPPER(TRIM(\`passportNumber\`)) = UPPER(TRIM(?))`, [qrFullName, qrFullName, passportImageUrl || null, pNum]);
            }
        }
        catch (_) { }
        const [rows] = await db_1.pool.query(`
      ${QUICK_REG_SELECT}
      WHERE qr.id = ? LIMIT 1
    `, [qrId]);
        res.status(201).json(formatQuickRegistrationRow(rows[0], 'Walk-in'));
    }
    catch (error) {
        console.error('Error creating quick registration:', error);
        res.status(500).json({ error: formatDbError(error) });
    }
});
// PUT /api/quick-registrations/:id
router.put('/:id', async (req, res) => {
    try {
        await ensureQuickRejectionColumns();
        const { id } = req.params;
        const body = req.body;
        const [existingRows] = await db_1.pool.query('SELECT id, brokerId, deploymentCountry, verificationStatus FROM QuickRegistration WHERE id = ? LIMIT 1', [id]);
        if (!existingRows || existingRows.length === 0) {
            return res.status(404).json({ error: 'Quick registration not found' });
        }
        const existingQr = existingRows[0];
        const [passportImageUrl, cocDocumentUrl, labourIdUrl, candidateIdImageUrl, relativeIdImageUrl, videoUrl] = await Promise.all([
            body.passportImageUrl !== undefined ? (0, upload_1.uploadToLocal)(body.passportImageUrl, 'passports') : undefined,
            body.cocDocumentUrl !== undefined ? (0, upload_1.uploadToLocal)(body.cocDocumentUrl, 'coc') : undefined,
            body.labourIdUrl !== undefined ? (0, upload_1.uploadToLocal)(body.labourIdUrl, 'labour-id') : undefined,
            body.candidateIdImageUrl !== undefined ? (0, upload_1.uploadToLocal)(body.candidateIdImageUrl, 'candidate-id') : undefined,
            body.relativeIdImageUrl !== undefined ? (0, upload_1.uploadToLocal)(body.relativeIdImageUrl, 'relative-id') : undefined,
            body.videoUrl !== undefined ? (0, upload_1.uploadToLocal)(body.videoUrl, 'videos') : undefined,
        ]);
        const updateFields = {};
        if (body.passportNumber !== undefined)
            updateFields.passportNumber = body.passportNumber;
        if (body.surname !== undefined)
            updateFields.surname = body.surname;
        if (body.givenNames !== undefined)
            updateFields.givenNames = body.givenNames;
        if (body.dateOfBirth !== undefined)
            updateFields.dateOfBirth = body.dateOfBirth ? new Date(body.dateOfBirth) : null;
        if (body.gender !== undefined)
            updateFields.gender = body.gender;
        if (body.nationality !== undefined)
            updateFields.nationality = body.nationality;
        if (body.dateOfExpiry !== undefined)
            updateFields.dateOfExpiry = body.dateOfExpiry ? new Date(body.dateOfExpiry) : null;
        if (body.issuingCountry !== undefined)
            updateFields.issuingCountry = body.issuingCountry;
        if (body.placeOfBirth !== undefined)
            updateFields.placeOfBirth = body.placeOfBirth;
        if (body.educationLevel !== undefined)
            updateFields.educationLevel = body.educationLevel;
        if (body.jobExperience !== undefined)
            updateFields.jobExperience = body.jobExperience;
        if (body.maritalStatus !== undefined)
            updateFields.maritalStatus = body.maritalStatus;
        if (body.numberOfChildren !== undefined)
            updateFields.numberOfChildren = parseInt(body.numberOfChildren) || 0;
        if (passportImageUrl !== undefined)
            updateFields.passportImageUrl = passportImageUrl;
        if (body.religion !== undefined)
            updateFields.religion = body.religion;
        if (body.brokerId !== undefined) {
            let resolvedBrokerId = typeof body.brokerId === 'string' && body.brokerId.trim() ? body.brokerId.trim() : null;
            if (!resolvedBrokerId) {
                return res.status(400).json({ error: 'Broker selection is required.' });
            }
            const [brokerCheck] = await db_1.pool.query('SELECT id FROM Broker WHERE id = ? LIMIT 1', [resolvedBrokerId]);
            if (!brokerCheck || brokerCheck.length === 0) {
                return res.status(400).json({ error: 'Selected broker was not found. Please refresh and select a valid broker.' });
            }
            updateFields.brokerId = resolvedBrokerId;
        }
        if (cocDocumentUrl !== undefined)
            updateFields.cocDocumentUrl = cocDocumentUrl;
        if (labourIdUrl !== undefined)
            updateFields.labourIdUrl = labourIdUrl;
        if (candidateIdImageUrl !== undefined)
            updateFields.candidateIdImageUrl = candidateIdImageUrl;
        if (relativeIdImageUrl !== undefined)
            updateFields.relativeIdImageUrl = relativeIdImageUrl;
        if (body.relativePhones !== undefined)
            updateFields.relativePhones = body.relativePhones ? JSON.stringify(body.relativePhones) : null;
        if (videoUrl !== undefined)
            updateFields.videoUrl = videoUrl;
        if (body.agency !== undefined)
            updateFields.agency = body.agency || 'daera';
        if (body.deploymentCountry !== undefined) {
            updateFields.deploymentCountry =
                typeof body.deploymentCountry === 'string' && body.deploymentCountry.trim()
                    ? body.deploymentCountry.trim()
                    : null;
        }
        // Align broker to the matching deployment country's active leader whenever broker or country is updated
        const effectiveCountry = body.deploymentCountry !== undefined ? updateFields.deploymentCountry : existingQr.deploymentCountry;
        const effectiveBrokerId = updateFields.brokerId !== undefined ? updateFields.brokerId : existingQr.brokerId;
        if (effectiveCountry && effectiveBrokerId && (body.brokerId !== undefined || body.deploymentCountry !== undefined)) {
            try {
                const aligned = await (0, leader_sync_1.resolveBrokerForDeploymentCountry)({
                    brokerId: effectiveBrokerId,
                    deploymentCountry: effectiveCountry,
                });
                if (aligned?.id) {
                    updateFields.brokerId = aligned.id;
                }
            }
            catch (alignErr) {
                console.warn('[QUICK-REG] Failed to align broker to deployment country leader on update:', alignErr);
            }
        }
        if (body.passportType !== undefined)
            updateFields.passportType = body.passportType || 'original';
        if (body.languages !== undefined)
            updateFields.languages = body.languages ? JSON.stringify(body.languages) : null;
        if (body.allowVideo !== undefined)
            updateFields.allowVideo = Boolean(body.allowVideo);
        if (body.laborID !== undefined)
            updateFields.laborID = body.laborID || null;
        if (body.action === 'musaned_hold' || body.action === 'unhold') {
            const session = await (0, auth_helper_1.getSession)(req);
            const role = String(session?.user?.role || '').trim().toLowerCase();
            if (!session?.user || role === 'user' || role === 'agency') {
                return res.status(403).json({ error: 'Not authorized to change status.' });
            }
            if (existingQr.verificationStatus === 'promoted') {
                return res.status(400).json({ error: 'Promoted candidates cannot be put on Musaned hold.' });
            }
            if (existingQr.verificationStatus === 'rejected' || existingQr.verificationStatus === 'pending_review') {
                return res.status(400).json({ error: 'Rejected candidates cannot be modified here.' });
            }
            const nextStatus = body.action === 'musaned_hold' ? 'musaned_hold' : 'pending';
            await db_1.pool.query('UPDATE `QuickRegistration` SET `verificationStatus` = ? WHERE `id` = ?', [nextStatus, id]);
            return res.json({ id, verificationStatus: nextStatus });
        }
        else if (body.action === 'reject' || body.action === 'approve') {
            const session = await (0, auth_helper_1.getSession)(req);
            const role = String(session?.user?.role || '').trim().toLowerCase();
            if (role !== 'super_admin') {
                return res.status(403).json({
                    error: body.action === 'reject'
                        ? 'Only Super Admin can reject quick registration candidates.'
                        : 'Only Super Admin can approve rejected quick registration candidates.',
                });
            }
            if (existingQr.verificationStatus === 'promoted') {
                return res.status(400).json({ error: 'Candidates already promoted to CV generation cannot be modified here.' });
            }
            if (body.action === 'reject') {
                const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
                if (!reason) {
                    return res.status(400).json({ error: 'Rejection reason is required.' });
                }
                const now = new Date();
                await db_1.pool.query(`UPDATE \`QuickRegistration\`
           SET \`verificationStatus\` = 'rejected',
               \`verificationNotes\` = ?,
               \`rejectedAt\` = ?,
               \`rejectedById\` = ?,
               \`resubmittedAt\` = NULL
           WHERE \`id\` = ?`, [reason, now, session?.user?.id || null, id]);
                return res.json({
                    id,
                    verificationStatus: 'rejected',
                    verificationNotes: reason,
                    rejectionReason: reason,
                    rejectedAt: now.toISOString(),
                    rejectedById: session?.user?.id || null,
                    rejectedByName: session?.user?.name || 'Super Admin',
                    resubmittedAt: null,
                });
            }
            else {
                await db_1.pool.query(`UPDATE \`QuickRegistration\`
           SET \`verificationStatus\` = 'pending',
               \`verificationNotes\` = NULL,
               \`rejectedAt\` = NULL,
               \`rejectedById\` = NULL,
               \`resubmittedAt\` = NULL
           WHERE \`id\` = ?`, [id]);
                return res.json({
                    id,
                    verificationStatus: 'pending',
                    verificationNotes: null,
                    rejectionReason: null,
                    rejectedAt: null,
                    rejectedById: null,
                    rejectedByName: null,
                    resubmittedAt: null,
                });
            }
        }
        else if (existingQr.verificationStatus === 'rejected' || existingQr.verificationStatus === 'pending_review') {
            // If this candidate was rejected (or already edited after rejection), mark as pending_review
            // and stamp resubmittedAt so Super Admin can easily review the change before verification continues.
            updateFields.verificationStatus = 'pending_review';
            updateFields.resubmittedAt = new Date();
        }
        else if (body.verificationStatus !== undefined &&
            existingQr.verificationStatus !== 'promoted') {
            const normalized = normalizeQuickStatus(body.verificationStatus);
            if (normalized === 'pending' || normalized === 'musaned_hold') {
                updateFields.verificationStatus = normalized;
            }
        }
        if (Object.keys(updateFields).length > 0) {
            await db_1.db.update(db_1.quickRegistration).set(updateFields).where((0, drizzle_orm_1.eq)(db_1.quickRegistration.id, id));
        }
        const [rows] = await db_1.pool.query(`
      ${QUICK_REG_SELECT}
      WHERE qr.id = ? LIMIT 1
    `, [id]);
        res.json(formatQuickRegistrationRow(rows[0], 'Registrar'));
    }
    catch (error) {
        console.error('Error updating quick registration:', error);
        res.status(500).json({ error: formatDbError(error) });
    }
});
// GET /api/quick-registrations/by-passport/:passportNumber
router.get('/by-passport/:passportNumber', async (req, res) => {
    try {
        await ensureQuickRejectionColumns();
        const { passportNumber } = req.params;
        const [rows] = await db_1.pool.query(`${QUICK_REG_SELECT}
       WHERE LOWER(qr.passportNumber) = LOWER(?) LIMIT 1`, [passportNumber]);
        if (!rows || rows.length === 0)
            return res.status(404).json({ error: 'Not found' });
        const row = rows[0];
        if ((!row.brokerId || !row.brokerName) && row.candidateBrokerId) {
            db_1.pool.query('UPDATE QuickRegistration SET brokerId = ? WHERE id = ?', [row.candidateBrokerId, row.id]).catch(() => { });
        }
        res.json(formatQuickRegistrationRow(row, 'Registrar'));
    }
    catch (error) {
        console.error('Failed to fetch quick registration by passport:', error);
        res.status(500).json({ error: 'Failed to fetch quick registration by passport' });
    }
});
// GET /api/quick-registrations/:id
router.get('/:id', async (req, res) => {
    try {
        await ensureQuickRejectionColumns();
        const { id } = req.params;
        const [rows] = await db_1.pool.query(`${QUICK_REG_SELECT}
       WHERE qr.id = ? LIMIT 1`, [id]);
        if (!rows || rows.length === 0)
            return res.status(404).json({ error: 'Not found' });
        const row = rows[0];
        if ((!row.brokerId || !row.brokerName) && row.candidateBrokerId) {
            db_1.pool.query('UPDATE QuickRegistration SET brokerId = ? WHERE id = ?', [row.candidateBrokerId, row.id]).catch(() => { });
        }
        res.json(formatQuickRegistrationRow(row, 'Registrar'));
    }
    catch (error) {
        console.error('Failed to fetch quick registration:', error);
        res.status(500).json({ error: 'Failed to fetch quick registration' });
    }
});
// POST / PATCH /api/quick-registrations/:id/reject (Super Admin only)
const handleRejectQuickRegistration = async (req, res) => {
    try {
        await ensureQuickRejectionColumns();
        const session = await (0, auth_helper_1.getSession)(req);
        const role = String(session?.user?.role || '').trim().toLowerCase();
        if (role !== 'super_admin') {
            return res.status(403).json({ error: 'Only Super Admin can reject quick registration candidates.' });
        }
        const { id } = req.params;
        const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
        if (!reason) {
            return res.status(400).json({ error: 'Rejection reason is required.' });
        }
        const [existingRows] = await db_1.pool.query('SELECT id, verificationStatus, promotedCandidateId FROM QuickRegistration WHERE id = ? LIMIT 1', [id]);
        if (!existingRows || existingRows.length === 0) {
            return res.status(404).json({ error: 'Quick registration not found.' });
        }
        const existing = existingRows[0];
        if (existing.verificationStatus === 'promoted' || existing.promotedCandidateId) {
            return res.status(400).json({ error: 'Candidates already promoted to CV generation cannot be rejected here.' });
        }
        const now = new Date();
        await db_1.pool.query(`UPDATE \`QuickRegistration\`
       SET \`verificationStatus\` = 'rejected',
           \`verificationNotes\` = ?,
           \`rejectedAt\` = ?,
           \`rejectedById\` = ?,
           \`resubmittedAt\` = NULL
       WHERE \`id\` = ?`, [reason, now, session?.user?.id || null, id]);
        res.json({
            id,
            verificationStatus: 'rejected',
            verificationNotes: reason,
            rejectionReason: reason,
            rejectedAt: now.toISOString(),
            rejectedById: session?.user?.id || null,
            rejectedByName: session?.user?.name || 'Super Admin',
            resubmittedAt: null,
        });
    }
    catch (error) {
        console.error('Failed to reject quick registration:', error);
        res.status(500).json({ error: formatDbError(error) });
    }
};
router.post('/:id/reject', handleRejectQuickRegistration);
router.patch('/:id/reject', handleRejectQuickRegistration);
// POST / PATCH /api/quick-registrations/:id/approve (Super Admin only - restore after reviewing edit)
const handleApproveQuickRegistration = async (req, res) => {
    try {
        await ensureQuickRejectionColumns();
        const session = await (0, auth_helper_1.getSession)(req);
        const role = String(session?.user?.role || '').trim().toLowerCase();
        if (role !== 'super_admin') {
            return res.status(403).json({ error: 'Only Super Admin can approve rejected quick registration candidates.' });
        }
        const { id } = req.params;
        const [existingRows] = await db_1.pool.query('SELECT id, verificationStatus FROM QuickRegistration WHERE id = ? LIMIT 1', [id]);
        if (!existingRows || existingRows.length === 0) {
            return res.status(404).json({ error: 'Quick registration not found.' });
        }
        if (existingRows[0].verificationStatus === 'promoted') {
            return res.status(400).json({ error: 'This candidate is already promoted.' });
        }
        await db_1.pool.query(`UPDATE \`QuickRegistration\`
       SET \`verificationStatus\` = 'pending',
           \`verificationNotes\` = NULL,
           \`rejectedAt\` = NULL,
           \`rejectedById\` = NULL,
           \`resubmittedAt\` = NULL
       WHERE \`id\` = ?`, [id]);
        res.json({
            id,
            verificationStatus: 'pending',
            verificationNotes: null,
            rejectionReason: null,
            rejectedAt: null,
            rejectedById: null,
            rejectedByName: null,
            resubmittedAt: null,
        });
    }
    catch (error) {
        console.error('Failed to approve quick registration:', error);
        res.status(500).json({ error: formatDbError(error) });
    }
};
router.post('/:id/approve', handleApproveQuickRegistration);
router.patch('/:id/approve', handleApproveQuickRegistration);
// POST / PATCH /api/quick-registrations/:id/hold (Toggle or set Musaned Hold status)
const handleHoldQuickRegistration = async (req, res) => {
    try {
        await ensureQuickRejectionColumns();
        const session = await (0, auth_helper_1.getSession)(req);
        const role = String(session?.user?.role || '').trim().toLowerCase();
        if (!session?.user || role === 'user' || role === 'agency') {
            return res.status(403).json({ error: 'Not authorized to update status.' });
        }
        const { id } = req.params;
        const [existingRows] = await db_1.pool.query('SELECT id, verificationStatus, promotedCandidateId FROM QuickRegistration WHERE id = ? LIMIT 1', [id]);
        if (!existingRows || existingRows.length === 0) {
            return res.status(404).json({ error: 'Quick registration not found.' });
        }
        const existing = existingRows[0];
        if (existing.verificationStatus === 'promoted' || existing.promotedCandidateId) {
            return res.status(400).json({ error: 'Promoted candidates cannot be put on Musaned hold.' });
        }
        if (existing.verificationStatus === 'rejected' || existing.verificationStatus === 'pending_review') {
            return res.status(400).json({ error: 'Rejected candidates cannot be put on Musaned hold.' });
        }
        const currentNormalized = normalizeQuickStatus(existing.verificationStatus);
        const requestedHold = typeof req.body?.hold === 'boolean'
            ? req.body.hold
            : req.body?.verificationStatus !== undefined
                ? normalizeQuickStatus(req.body.verificationStatus) === 'musaned_hold'
                : currentNormalized !== 'musaned_hold';
        const nextStatus = requestedHold ? 'musaned_hold' : 'pending';
        await db_1.pool.query('UPDATE `QuickRegistration` SET `verificationStatus` = ? WHERE `id` = ?', [
            nextStatus,
            id,
        ]);
        res.json({ id, verificationStatus: nextStatus });
    }
    catch (error) {
        console.error('Failed to update Musaned hold status:', error);
        res.status(500).json({ error: formatDbError(error) });
    }
};
router.post('/:id/hold', handleHoldQuickRegistration);
router.patch('/:id/hold', handleHoldQuickRegistration);
// DELETE /api/quick-registrations/:id
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const [rows] = await db_1.pool.query('SELECT id FROM QuickRegistration WHERE id = ? LIMIT 1', [id]);
        if (!rows || rows.length === 0) {
            return res.status(404).json({ error: 'Registration not found' });
        }
        await db_1.db.delete(db_1.quickRegistration).where((0, drizzle_orm_1.eq)(db_1.quickRegistration.id, id));
        res.json({ success: true, message: 'Deleted successfully' });
    }
    catch (error) {
        console.error('Failed to delete quick registration:', error);
        res.status(500).json({ error: error.message || 'Failed to delete registration' });
    }
});
exports.default = router;
