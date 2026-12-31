"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = require("../db");
const drizzle_orm_1 = require("drizzle-orm");
const upload_1 = require("../lib/upload");
const auth_helper_1 = require("../lib/auth-helper");
const crypto_1 = require("../lib/crypto");
const leader_sync_1 = require("../lib/leader-sync");
const cvHelpers_1 = require("../lib/cvHelpers");
const db_healing_1 = require("../lib/db-healing");
const router = (0, express_1.Router)();
const VALID_AGENCY_TEMPLATES = ['ussus', 'al-shablan', 'al-shablan-2', 'alm', 'almala', 'arous', 'darbasel', 'dubai-daera', 'kuwait-daera', 'ka7', 'ku2', 'ma', 'ra', 'rs', 'vision'];
const normalizeTemplateId = (val) => {
    if (typeof val !== 'string')
        return null;
    const clean = val.replace(/^tmpl-/i, '').trim().toLowerCase();
    return VALID_AGENCY_TEMPLATES.includes(clean) ? clean : null;
};
function extractDbErrorInfo(error) {
    const cause = error?.cause?.cause || error?.cause || error;
    const code = String(cause?.code || error?.code || '');
    const errno = Number(cause?.errno || error?.errno || 0);
    const rawMessage = String(cause?.sqlMessage || cause?.message || error?.message || error || '');
    return { code, errno, rawMessage };
}
function isDuplicateEntryError(error) {
    const { code, errno, rawMessage } = extractDbErrorInfo(error);
    return code === 'ER_DUP_ENTRY' || errno === 1062 || rawMessage.includes('Duplicate entry');
}
function isMissingColumnError(error, columnName) {
    const { code, errno, rawMessage } = extractDbErrorInfo(error);
    const isBadField = code === 'ER_BAD_FIELD_ERROR' || errno === 1054 || rawMessage.includes('Unknown column');
    if (!isBadField)
        return false;
    if (!columnName)
        return true;
    return rawMessage.toLowerCase().includes(columnName.toLowerCase());
}
function formatDbError(error) {
    if (!error)
        return 'Unable to save right now. Please try again.';
    const { code, errno, rawMessage } = extractDbErrorInfo(error);
    const lower = rawMessage.toLowerCase();
    if (isDuplicateEntryError(error)) {
        return 'A candidate with this Passport Number already exists in the system.';
    }
    if (['ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'PROTOCOL_CONNECTION_LOST', 'ENOTFOUND', 'ER_ACCESS_DENIED_ERROR', 'ER_CON_COUNT_ERROR'].includes(code) ||
        lower.includes('connection') ||
        lower.includes('timed out') ||
        lower.includes('socket')) {
        return 'The network or server connection is temporarily unavailable. Please try again.';
    }
    if (code === 'ER_TRUNCATED_WRONG_VALUE' ||
        code === 'ER_WRONG_VALUE' ||
        errno === 1292 ||
        lower.includes('incorrect datetime') ||
        lower.includes('invalid date')) {
        return 'One of the dates entered is invalid. Please check Date of Birth, Issue Date, and Expiry Date.';
    }
    if (code === 'ER_DATA_TOO_LONG' || errno === 1406 || lower.includes('data too long')) {
        return 'One of the entered fields is too long. Please shorten it and try again.';
    }
    if (code === 'ER_BAD_NULL_ERROR' || errno === 1048 || lower.includes('cannot be null')) {
        return 'Some required information is missing. Please fill in all required fields and try again.';
    }
    if (code === 'ER_NO_REFERENCED_ROW_2' || errno === 1452 || lower.includes('foreign key constraint')) {
        return 'Selected broker or account reference is invalid. Please refresh the page and try again.';
    }
    // Never expose raw SQL statements (e.g. "Failed query: insert into `Candidate` ...") to clients
    if (lower.includes('failed query:') ||
        lower.includes('insert into') ||
        lower.includes('update `') ||
        lower.includes('select `') ||
        lower.includes('values (')) {
        return 'Unable to save the candidate right now. Please check your connection and try again.';
    }
    return 'Unable to save the candidate right now. Please check your connection and try again.';
}
function safeDate(val, fallback = null) {
    if (val === undefined || val === null || val === '')
        return fallback;
    if (val instanceof Date) {
        return isNaN(val.getTime()) ? fallback : val;
    }
    const str = String(val).trim();
    if (!str || str === '0000-00-00' || str.toLowerCase() === 'invalid date' || str.toLowerCase() === 'n/a') {
        return fallback;
    }
    const parsed = new Date(str);
    if (isNaN(parsed.getTime()))
        return fallback;
    // Guard MySQL DATETIME valid year range (1000-9999)
    const year = parsed.getUTCFullYear();
    if (year < 1000 || year > 9999)
        return fallback;
    return parsed;
}
function safeNonNullString(val, fallback = '') {
    if (val === undefined || val === null)
        return fallback;
    const s = String(val).trim();
    return s || fallback;
}
function safeNonNegativeInt(val, fallback = 0) {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0)
        return fallback;
    return Math.floor(n);
}
const isVisaSelectedFlag = (val) => val === 1 || val === true;
const setNoCacheHeaders = (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
};
// GET /api/candidates
router.get('/', async (req, res) => {
    try {
        setNoCacheHeaders(res);
        const session = await (0, auth_helper_1.getSession)(req);
        const role = session?.user?.role;
        const isSuperAdmin = role === 'super_admin';
        const [dbCandidates] = await db_1.pool.query('SELECT * FROM `Candidate` ORDER BY `registeredAt` DESC');
        const [users] = await db_1.pool.query('SELECT `id`, `name` FROM `User`').catch(() => [[]]);
        const userMap = new Map((users || []).map((u) => [u.id, u.name]));
        const [brokers] = await db_1.pool.query('SELECT b.`id`, b.`name`, b.`isLocked`, b.`leaderId`, l.`name` as `leaderName` FROM `Broker` b LEFT JOIN `Leader` l ON b.`leaderId` = l.`id`').catch(() => [[]]);
        const brokerMap = new Map((brokers || []).map((b) => [b.id, { id: b.id, name: b.name, isLocked: b.isLocked === 1 || b.isLocked === true, leaderId: b.leaderId, leader: b.leaderId ? { id: b.leaderId, name: b.leaderName } : null }]));
        const candidateIds = (dbCandidates || []).map((c) => c.id).filter(Boolean);
        const passportNumbers = (dbCandidates || [])
            .map((c) => (c.passportNumber || '').trim().toUpperCase())
            .filter(Boolean);
        const invoiceMap = new Map();
        const cvMap = new Map();
        const videoProfileMap = new Map();
        if (candidateIds.length > 0) {
            const CHUNK_SIZE = 800;
            for (let i = 0; i < candidateIds.length; i += CHUNK_SIZE) {
                const idChunk = candidateIds.slice(i, i + CHUNK_SIZE);
                const [invoices] = await db_1.pool
                    .query('SELECT `candidateId`, `isDelivered` FROM `Invoice` WHERE `candidateId` IN (?)', [idChunk])
                    .catch(() => [[]]);
                for (const inv of invoices || []) {
                    const list = invoiceMap.get(inv.candidateId) || [];
                    list.push({ isDelivered: inv.isDelivered === 1 || inv.isDelivered === true });
                    invoiceMap.set(inv.candidateId, list);
                }
                const [cvs] = await db_1.pool
                    .query('SELECT `id`, `candidateId`, `templateId` FROM `GeneratedCV` WHERE `candidateId` IN (?) ORDER BY `createdAt` DESC', [idChunk])
                    .catch(() => [[]]);
                for (const cv of cvs || []) {
                    const list = cvMap.get(cv.candidateId) || [];
                    list.push({ id: cv.id, templateId: cv.templateId });
                    cvMap.set(cv.candidateId, list);
                }
            }
        }
        if (passportNumbers.length > 0) {
            const CHUNK_SIZE = 800;
            for (let i = 0; i < passportNumbers.length; i += CHUNK_SIZE) {
                const pChunk = passportNumbers.slice(i, i + CHUNK_SIZE);
                const [profiles] = await db_1.pool
                    .query('SELECT `passportNumber`, `videoUrl`, `facePhotoUrl`, `fullBodyPhotoUrl` FROM `UploadedVideoProfile` WHERE UPPER(TRIM(`passportNumber`)) IN (?) AND `videoUrl` IS NOT NULL AND `videoUrl` != \'\'', [pChunk])
                    .catch(() => [[]]);
                for (const p of profiles || []) {
                    if (p.passportNumber) {
                        videoProfileMap.set(p.passportNumber.trim().toUpperCase(), p);
                    }
                }
            }
        }
        const quickLaborMap = new Map();
        if (passportNumbers.length > 0 || candidateIds.length > 0) {
            const CHUNK_SIZE = 800;
            for (let i = 0; i < Math.max(passportNumbers.length, candidateIds.length); i += CHUNK_SIZE) {
                const pChunk = passportNumbers.slice(i, i + CHUNK_SIZE);
                const idChunk = candidateIds.slice(i, i + CHUNK_SIZE);
                const [qrs] = await db_1.pool
                    .query('SELECT UPPER(TRIM(`passportNumber`)) as pNum, `promotedCandidateId`, `laborID`, `labourIdUrl` FROM `QuickRegistration` WHERE (`laborID` IS NOT NULL AND `laborID` != \'\') AND (UPPER(TRIM(`passportNumber`)) IN (?) OR `promotedCandidateId` IN (?))', [pChunk.length > 0 ? pChunk : ['__none__'], idChunk.length > 0 ? idChunk : ['__none__']])
                    .catch(() => [[]]);
                for (const qr of qrs || []) {
                    if (qr.pNum && qr.laborID) {
                        quickLaborMap.set(qr.pNum, { laborID: qr.laborID, labourIdUrl: qr.labourIdUrl });
                    }
                    if (qr.promotedCandidateId && qr.laborID) {
                        quickLaborMap.set(qr.promotedCandidateId, { laborID: qr.laborID, labourIdUrl: qr.labourIdUrl });
                    }
                }
            }
        }
        const parseJsonField = (field) => {
            if (!field)
                return [];
            if (typeof field === 'object')
                return field;
            try {
                return JSON.parse(field);
            }
            catch (_) {
                return [];
            }
        };
        const formatDate = (date) => {
            if (!date)
                return null;
            try {
                return new Date(date).toISOString().split('T')[0];
            }
            catch (_) {
                return null;
            }
        };
        const candidates = (dbCandidates || []).map((c) => {
            const pNum = (c.passportNumber || '').trim().toUpperCase();
            const profile = videoProfileMap.get(pNum);
            const qrData = quickLaborMap.get(pNum) || quickLaborMap.get(c.id);
            let facePhotoUrlVal = profile ? (profile.facePhotoUrl || c.facePhotoUrl) : c.facePhotoUrl;
            if (facePhotoUrlVal && facePhotoUrlVal.startsWith('data:') && facePhotoUrlVal.length > 50000) {
                facePhotoUrlVal = '';
            }
            let fullBodyPhotoUrlVal = profile ? (profile.fullBodyPhotoUrl || c.fullBodyPhotoUrl) : c.fullBodyPhotoUrl;
            if (fullBodyPhotoUrlVal && fullBodyPhotoUrlVal.startsWith('data:') && fullBodyPhotoUrlVal.length > 50000) {
                fullBodyPhotoUrlVal = '';
            }
            let passportImageUrlVal = c.passportImageUrl;
            if (passportImageUrlVal && passportImageUrlVal.startsWith('data:') && passportImageUrlVal.length > 50000) {
                passportImageUrlVal = '';
            }
            let videoUrlVal = c.Youtube_URL || c.videoUrl || (profile ? profile.videoUrl : null);
            let laborIdText = c.laborID || qrData?.laborID || null;
            let actualLabourIdUrl = c.labourIdUrl || qrData?.labourIdUrl || null;
            // Auto-heal Candidate record if laborID was found from QuickRegistration
            if (!c.laborID && qrData?.laborID) {
                db_1.pool.query('UPDATE `Candidate` SET `laborID` = ? WHERE `id` = ?', [qrData.laborID, c.id]).catch(() => { });
            }
            if (videoUrlVal && videoUrlVal.startsWith('data:') && videoUrlVal.length > 50000) {
                videoUrlVal = '';
            }
            const allowVideoVal = (profile || videoUrlVal) ? true : (c.allowVideo === 1 || c.allowVideo === true);
            const sanitizeDataUrl = (val) => {
                if (typeof val === 'string' && val.startsWith('data:') && val.length > 20000) {
                    return '';
                }
                return val;
            };
            let quickVideoVal = c.quickVideoUrl || null;
            if (typeof quickVideoVal === 'string' && quickVideoVal.startsWith('data:') && quickVideoVal.length > 10000) {
                quickVideoVal = null;
            }
            return {
                id: c.id,
                shelfId: c.shelfId || null,
                cvDeadline: formatDate(c.cvDeadline),
                passportData: {
                    passportNumber: c.passportNumber || '',
                    surname: c.surname || '',
                    givenNames: c.givenNames || '',
                    dateOfBirth: formatDate(c.dateOfBirth) || '',
                    gender: c.gender || '',
                    nationality: c.nationality || '',
                    issuingCountry: c.issuingCountry || '',
                    dateOfIssue: formatDate(c.dateOfIssue),
                    dateOfExpiry: formatDate(c.dateOfExpiry),
                    placeOfBirth: c.placeOfBirth || '',
                },
                personalInfo: {
                    idNumber: c.idNumber || c.passportNumber || '',
                    job: c.job || '',
                    maritalStatus: c.maritalStatus || '',
                    numberOfChildren: c.numberOfChildren || 0,
                    religion: c.religion || '',
                    bloodType: c.bloodType || 'O+',
                    height: c.height || null,
                    weight: c.weight || null,
                    phone: c.phone || '',
                    email: c.email || '',
                    address: c.address || '',
                    city: c.city || '',
                    state: c.state || '',
                    country: c.country || '',
                    educationLevel: c.educationLevel || '',
                    languages: parseJsonField(c.languages),
                    workExperience: parseJsonField(c.workExperience),
                    skills: parseJsonField(c.skills),
                    medicalStatus: c.medicalStatus || 'Pending',
                    biometricStatus: c.biometricStatus || 'Pending',
                    medicalDate: formatDate(c.medicalDate),
                    biometricDate: formatDate(c.biometricDate),
                    knownConditions: c.knownConditions || null,
                    emergencyContactName: c.emergencyContactName || null,
                    emergencyContactRelation: c.emergencyContactRelation || null,
                    emergencyContactPhone: c.emergencyContactPhone || null,
                    emergencyContactAddress: c.emergencyContactAddress || null,
                    additionalPhones: parseJsonField(c.additionalPhones),
                    brokerId: c.brokerId || '',
                    cocDocumentUrl: (0, crypto_1.encryptPath)(sanitizeDataUrl(c.cocDocumentUrl)),
                    medicalDocumentUrl: (0, crypto_1.encryptPath)(sanitizeDataUrl(c.medicalDocumentUrl)),
                    candidateIdImageUrl: (0, crypto_1.encryptPath)(sanitizeDataUrl(c.candidateIdImageUrl)),
                    relativeIdImageUrl: (0, crypto_1.encryptPath)(sanitizeDataUrl(c.relativeIdImageUrl)),
                    labourIdUrl: (0, crypto_1.encryptPath)(sanitizeDataUrl(actualLabourIdUrl)),
                    laborID: laborIdText || null,
                    salary: (0, cvHelpers_1.resolveCandidateSalary)(c, 'SR'),
                },
                passportImageUrl: (0, crypto_1.encryptPath)(passportImageUrlVal),
                facePhotoUrl: (0, crypto_1.encryptPath)(facePhotoUrlVal),
                fullBodyPhotoUrl: (0, crypto_1.encryptPath)(fullBodyPhotoUrlVal),
                cocDocumentUrl: (0, crypto_1.encryptPath)(sanitizeDataUrl(c.cocDocumentUrl)),
                medicalDocumentUrl: (0, crypto_1.encryptPath)(sanitizeDataUrl(c.medicalDocumentUrl)),
                candidateIdImageUrl: (0, crypto_1.encryptPath)(sanitizeDataUrl(c.candidateIdImageUrl)),
                relativeIdImageUrl: (0, crypto_1.encryptPath)(sanitizeDataUrl(c.relativeIdImageUrl)),
                labourIdUrl: (0, crypto_1.encryptPath)(sanitizeDataUrl(actualLabourIdUrl)),
                laborID: laborIdText || null,
                status: c.status || 'pending',
                isRequested: c.isRequested === 1 || c.isRequested === true,
                isFlagged: c.isFlagged === 1 || c.isFlagged === true,
                flaggedAt: formatDate(c.flaggedAt) ? new Date(c.flaggedAt).toISOString() : null,
                visaOrContractNumber: c.visaOrContractNumber || null,
                videoUrl: (0, crypto_1.encryptPath)(videoUrlVal),
                isLocked: c.isLocked === 1 || c.isLocked === true || (brokerMap.get(c.brokerId)?.isLocked || false),
                cvDownloaded: c.cvDownloaded === 1 || c.cvDownloaded === true,
                deployedDate: c.deployedDate ? new Date(c.deployedDate).toISOString() : null,
                registeredAt: c.registeredAt ? new Date(c.registeredAt).toISOString() : new Date().toISOString(),
                broker: brokerMap.get(c.brokerId) || null,
                visaSelected: c.visaSelected === 1 || c.visaSelected === true,
                visaDate: c.visaDate ? new Date(c.visaDate).toISOString() : null,
                salary: (0, cvHelpers_1.resolveCandidateSalary)(c, 'SR'),
                price: isSuperAdmin ? (c.price || null) : null,
                generatedCVs: cvMap.get(c.id) || [],
                latestCVTemplate: (cvMap.get(c.id)?.[0]?.templateId) || null,
                registeredBy: userMap.get(c.registeredById) || 'Admin',
                hasInvoice: (invoiceMap.get(c.id)?.length ?? 0) > 0,
                isInvoiceDelivered: invoiceMap.get(c.id)?.some((i) => i.isDelivered) || false,
                agency: c.agency || 'daera',
                deploymentCountry: c.deploymentCountry || null,
                agencyStatus: c.agencyStatus || 'On process',
                allowVideo: allowVideoVal,
                quickVideoUrl: (0, crypto_1.encryptPath)(quickVideoVal)
            };
        });
        res.json(candidates);
    }
    catch (error) {
        console.error('Failed to fetch candidates:', error);
        res.status(500).json({ error: 'Failed to fetch candidates' });
    }
});
// POST /api/candidates/promote-from-quick
router.post('/promote-from-quick', async (req, res) => {
    try {
        const { quickRegistrationId } = req.body;
        if (!quickRegistrationId) {
            return res.status(400).json({ error: 'quickRegistrationId is required' });
        }
        const [qrRows] = await db_1.pool.query('SELECT * FROM `QuickRegistration` WHERE `id` = ? LIMIT 1', [quickRegistrationId]);
        if (!qrRows || qrRows.length === 0) {
            return res.status(404).json({ error: 'Quick registration not found' });
        }
        const qr = qrRows[0];
        if (qr.verificationStatus === 'rejected' || qr.verificationStatus === 'pending_review') {
            return res.status(403).json({
                error: qr.verificationStatus === 'rejected'
                    ? `This candidate was rejected (${qr.verificationNotes || 'No reason provided'}) and cannot go to CV generation until edited and approved by Super Admin.`
                    : 'This rejected candidate has been edited and is awaiting Super Admin review before going to CV generation.',
            });
        }
        let videoUrl = qr.videoUrl || null;
        let allowVideo = qr.allowVideo === 1 || qr.allowVideo === true;
        const [cands] = await db_1.pool.query('SELECT * FROM `Candidate` WHERE LOWER(`passportNumber`) = LOWER(?) LIMIT 1', [qr.passportNumber]);
        if (!cands || cands.length === 0) {
            return res.status(404).json({ error: `No candidate found with passport number ${qr.passportNumber}. Please complete full registration first.` });
        }
        const candidate = cands[0];
        const setClauses = [];
        const params = [];
        if (qr.cocDocumentUrl) {
            setClauses.push('`cocDocumentUrl` = ?');
            params.push(qr.cocDocumentUrl);
        }
        if (qr.labourIdUrl) {
            setClauses.push('`labourIdUrl` = ?');
            params.push(qr.labourIdUrl);
        }
        if (qr.laborID) {
            setClauses.push('`laborID` = ?');
            params.push(qr.laborID);
        }
        if (qr.candidateIdImageUrl) {
            setClauses.push('`candidateIdImageUrl` = ?');
            params.push(qr.candidateIdImageUrl);
        }
        if (qr.relativeIdImageUrl) {
            setClauses.push('`relativeIdImageUrl` = ?');
            params.push(qr.relativeIdImageUrl);
        }
        let hasRemoteVideo = false;
        if (videoUrl) {
            if (videoUrl.startsWith('http')) {
                setClauses.push('`Youtube_URL` = ?');
                params.push(videoUrl);
                hasRemoteVideo = true;
            }
            else {
                setClauses.push('`quickVideoUrl` = ?');
                params.push(videoUrl);
            }
        }
        if (!hasRemoteVideo) {
            try {
                const pNum = (qr.passportNumber || '').trim().toUpperCase();
                if (pNum) {
                    const [matchingVideos] = await db_1.pool.query('SELECT videoUrl FROM `PreRegisteredVideo` WHERE UPPER(`passportNumber`) = ? LIMIT 1', [pNum]);
                    if (matchingVideos && matchingVideos.length > 0) {
                        setClauses.push('`Youtube_URL` = ?');
                        params.push(matchingVideos[0].videoUrl);
                    }
                }
            }
            catch (err) {
                console.error('Failed to auto-match pre-registered video during promotion:', err);
            }
        }
        if (qr.agency) {
            setClauses.push('`agency` = ?');
            params.push(qr.agency);
        }
        if (qr.deploymentCountry) {
            setClauses.push('`deploymentCountry` = ?');
            params.push(qr.deploymentCountry);
        }
        setClauses.push('`allowVideo` = ?');
        params.push(allowVideo ? 1 : 0);
        if (setClauses.length > 0) {
            params.push(candidate.id);
            await db_1.pool.query(`UPDATE \`Candidate\` SET ${setClauses.join(', ')} WHERE \`id\` = ?`, params);
        }
        await db_1.pool.query(`UPDATE \`QuickRegistration\` SET \`promotedAt\` = NOW(), \`promotedCandidateId\` = ?, \`verificationStatus\` = 'promoted' WHERE \`id\` = ?`, [candidate.id, quickRegistrationId]);
        res.json({
            success: true,
            candidateId: candidate.id,
            message: `Documents successfully pushed to candidate ${candidate.passportNumber}`,
        });
    }
    catch (error) {
        console.error('Failed to promote quick registration:', error);
        res.status(500).json({ error: error?.message || 'Failed to promote quick registration' });
    }
});
// POST /api/candidates
router.post('/', async (req, res) => {
    try {
        const body = req.body;
        let registeredById = body.registeredById || null;
        let userRole = null;
        try {
            const session = await (0, auth_helper_1.getSession)(req);
            if (session?.user?.id) {
                registeredById = session.user.id;
                userRole = session?.user?.role;
            }
        }
        catch (sessionError) {
            console.error('Failed to get session in POST candidate route:', sessionError);
        }
        const [passportImageUrl, facePhotoUrl, fullBodyPhotoUrl, cocDocumentUrl, medicalDocumentUrl, candidateIdImageUrl, relativeIdImageUrl, labourIdUrl, videoUrl] = await Promise.all([
            (0, upload_1.uploadToLocal)(body.passportImageUrl, 'passports'),
            (0, upload_1.uploadToLocal)(body.facePhotoUrl, 'faces'),
            (0, upload_1.uploadToLocal)(body.fullBodyPhotoUrl, 'fullbody'),
            (0, upload_1.uploadToLocal)(body.personalInfo?.cocDocumentUrl, 'coc'),
            (0, upload_1.uploadToLocal)(body.personalInfo?.medicalDocumentUrl, 'medical'),
            (0, upload_1.uploadToLocal)(body.personalInfo?.candidateIdImageUrl, 'candidate-id'),
            (0, upload_1.uploadToLocal)(body.personalInfo?.relativeIdImageUrl, 'relative-id'),
            (0, upload_1.uploadToLocal)(body.personalInfo?.labourIdUrl, 'labour-id'),
            (0, upload_1.uploadToLocal)(body.videoUrl, 'videos')
        ]);
        let laborIdVal = body.laborID || body.personalInfo?.laborID || null;
        let resolvedLabourIdUrl = labourIdUrl || null;
        if (!laborIdVal || !resolvedLabourIdUrl) {
            try {
                let qrRows = [];
                if (body.quickRegistrationId) {
                    const [rows] = await db_1.pool.query('SELECT `laborID`, `labourIdUrl` FROM `QuickRegistration` WHERE `id` = ? LIMIT 1', [body.quickRegistrationId]);
                    qrRows = rows;
                }
                else if (body.passportData?.passportNumber) {
                    const [rows] = await db_1.pool.query('SELECT `laborID`, `labourIdUrl` FROM `QuickRegistration` WHERE UPPER(TRIM(`passportNumber`)) = UPPER(TRIM(?)) ORDER BY `createdAt` DESC LIMIT 1', [body.passportData.passportNumber]);
                    qrRows = rows;
                }
                if (qrRows && qrRows.length > 0) {
                    if (!laborIdVal && qrRows[0].laborID) {
                        laborIdVal = qrRows[0].laborID;
                    }
                    if (!resolvedLabourIdUrl && qrRows[0].labourIdUrl) {
                        resolvedLabourIdUrl = qrRows[0].labourIdUrl;
                    }
                }
            }
            catch (qrErr) {
                console.warn('Failed to lookup laborID from QuickRegistration during candidate creation:', qrErr);
            }
        }
        const fs = require('fs');
        const path = require('path');
        const counterFilePath = path.join(process.cwd(), 'shelf_counter.json');
        let currentCounter = 0;
        if (fs.existsSync(counterFilePath)) {
            try {
                const data = fs.readFileSync(counterFilePath, 'utf8');
                const parsed = JSON.parse(data);
                if (typeof parsed.counter === 'number') {
                    currentCounter = parsed.counter;
                }
            }
            catch (e) { }
        }
        if (currentCounter === 0) {
            const [lastCand] = await db_1.pool.query('SELECT `shelfId` FROM `Candidate` WHERE `shelfId` IS NOT NULL ORDER BY `shelfId` DESC LIMIT 1');
            if (lastCand && lastCand.length > 0 && lastCand[0].shelfId) {
                const parsed = parseInt(lastCand[0].shelfId, 10);
                if (!isNaN(parsed))
                    currentCounter = parsed;
            }
        }
        const nextNum = currentCounter + 1;
        try {
            fs.writeFileSync(counterFilePath, JSON.stringify({ counter: nextNum }), 'utf8');
        }
        catch (e) { }
        const nextShelfId = body.shelfId || String(nextNum).padStart(3, '0');
        let matchedPreRegisteredVideoUrl = null;
        try {
            const pNum = (body.passportData.passportNumber || '').trim().toUpperCase();
            if (pNum) {
                const [matchingVideos] = await db_1.pool.query('SELECT videoUrl FROM `PreRegisteredVideo` WHERE UPPER(`passportNumber`) = ? LIMIT 1', [pNum]);
                if (matchingVideos && matchingVideos.length > 0) {
                    matchedPreRegisteredVideoUrl = matchingVideos[0].videoUrl;
                }
            }
        }
        catch (err) { }
        const isCallingCandidate = Boolean(userRole === 'calling' ||
            body.personalInfo?.brokerId === 'calling-broker' ||
            body.isCalling);
        // Resolve CV template (`office` / `templateId` / `agency`) and `Candidate.agency`
        // plus `deploymentCountry` BEFORE aligning brokerId to the country's leader folder.
        let finalTemplateId = null;
        let candidateAgency = 'daera';
        let candidateDeploymentCountry = (typeof body.deploymentCountry === 'string' && body.deploymentCountry.trim()) ||
            (typeof body.personalInfo?.deploymentCountry === 'string' && body.personalInfo.deploymentCountry.trim()) ||
            null;
        if (isCallingCandidate) {
            finalTemplateId =
                normalizeTemplateId(body.office) ||
                    normalizeTemplateId(body.templateId) ||
                    normalizeTemplateId(body.agency);
            const rawAgency = typeof body.agency === 'string' ? body.agency.trim().toLowerCase() : '';
            if (rawAgency) {
                candidateAgency = rawAgency;
            }
            else if (finalTemplateId) {
                candidateAgency = finalTemplateId;
            }
        }
        else {
            let resolvedAgency = normalizeTemplateId(body.office) ||
                normalizeTemplateId(body.templateId) ||
                normalizeTemplateId(body.agency);
            const rawAgency = typeof body.agency === 'string' ? body.agency.trim().toLowerCase() : '';
            let qrAgency = null;
            if (!resolvedAgency || !rawAgency || !candidateDeploymentCountry) {
                try {
                    let qrRows = [];
                    if (body.quickRegistrationId) {
                        const [qr] = await db_1.pool.query('SELECT agency, deploymentCountry FROM QuickRegistration WHERE id = ? LIMIT 1', [body.quickRegistrationId]);
                        qrRows = qr || [];
                    }
                    else if (body.passportData?.passportNumber) {
                        const [qr] = await db_1.pool.query('SELECT agency, deploymentCountry FROM QuickRegistration WHERE UPPER(TRIM(passportNumber)) = UPPER(TRIM(?)) LIMIT 1', [body.passportData.passportNumber]);
                        qrRows = qr || [];
                    }
                    if (qrRows.length > 0) {
                        if (typeof qrRows[0].agency === 'string') {
                            qrAgency = qrRows[0].agency.trim().toLowerCase() || null;
                            if (!resolvedAgency)
                                resolvedAgency = normalizeTemplateId(qrRows[0].agency);
                        }
                        if (!candidateDeploymentCountry && typeof qrRows[0].deploymentCountry === 'string' && qrRows[0].deploymentCountry.trim()) {
                            candidateDeploymentCountry = qrRows[0].deploymentCountry.trim();
                        }
                    }
                }
                catch (_) { }
            }
            // Only create an initial GeneratedCV when a valid CV template was explicitly chosen;
            // never auto-assign 'alm' (ALMERSAH) by default before a CV agency is selected.
            finalTemplateId = resolvedAgency;
            candidateAgency = resolvedAgency || rawAgency || qrAgency || 'daera';
        }
        // Align broker (including 'Calling' broker) into the active Leader folder matching deploymentCountry
        let finalBrokerId = body.personalInfo?.brokerId || null;
        if (isCallingCandidate) {
            try {
                const alignedCalling = await (0, leader_sync_1.resolveBrokerForDeploymentCountry)({
                    brokerName: 'Calling',
                    deploymentCountry: candidateDeploymentCountry,
                });
                if (alignedCalling?.id) {
                    finalBrokerId = alignedCalling.id;
                }
            }
            catch (brokerErr) {
                console.error('Failed to resolve or create Calling broker for country:', brokerErr);
            }
        }
        else if (finalBrokerId || body.personalInfo?.brokerName) {
            try {
                const alignedBroker = await (0, leader_sync_1.resolveBrokerForDeploymentCountry)({
                    brokerId: finalBrokerId,
                    brokerName: body.personalInfo?.brokerName || null,
                    deploymentCountry: candidateDeploymentCountry,
                });
                if (alignedBroker?.id) {
                    finalBrokerId = alignedBroker.id;
                }
            }
            catch (brokerErr) {
                console.warn('Failed to align candidate broker to deployment country leader:', brokerErr);
            }
        }
        const passportDataInput = body.passportData || {};
        const personalInfoInput = body.personalInfo || {};
        const cleanPassportNumber = safeNonNullString(passportDataInput.passportNumber);
        if (!cleanPassportNumber) {
            return res.status(400).json({ error: 'Passport Number is required.' });
        }
        // Block rejected / pending-review QuickRegistration entries from proceeding to Candidate/CV generation
        try {
            const [blockedQrRows] = body.quickRegistrationId
                ? await db_1.pool.query('SELECT `id`, `verificationStatus`, `verificationNotes` FROM `QuickRegistration` WHERE `id` = ? LIMIT 1', [body.quickRegistrationId])
                : await db_1.pool.query('SELECT `id`, `verificationStatus`, `verificationNotes` FROM `QuickRegistration` WHERE UPPER(TRIM(`passportNumber`)) = UPPER(TRIM(?)) ORDER BY `createdAt` DESC LIMIT 1', [cleanPassportNumber]);
            if (blockedQrRows && blockedQrRows.length > 0) {
                const bQr = blockedQrRows[0];
                if (bQr.verificationStatus === 'rejected' || bQr.verificationStatus === 'pending_review') {
                    return res.status(403).json({
                        error: bQr.verificationStatus === 'rejected'
                            ? `This candidate was rejected (${bQr.verificationNotes || 'No reason provided'}) and cannot go to CV generation until edited and approved by Super Admin.`
                            : 'This rejected candidate has been edited and is awaiting Super Admin review before going to CV generation.',
                    });
                }
            }
        }
        catch (_) { }
        // Check duplicate passport cleanly before inserting so retries or duplicates return a clear 400
        const [existingPassportRows] = await db_1.pool.query('SELECT `id` FROM `Candidate` WHERE UPPER(TRIM(`passportNumber`)) = UPPER(TRIM(?)) LIMIT 1', [cleanPassportNumber]);
        if (existingPassportRows && existingPassportRows.length > 0) {
            return res.status(400).json({ error: 'A candidate with this Passport Number already exists in the system.' });
        }
        // Validate foreign keys so stale localStorage user IDs or deleted brokers never cause FK crashes
        if (registeredById) {
            try {
                const [uCheck] = await db_1.pool.query('SELECT `id` FROM `User` WHERE `id` = ? LIMIT 1', [registeredById]);
                if (!uCheck || uCheck.length === 0) {
                    registeredById = null;
                }
            }
            catch (_) { }
        }
        if (finalBrokerId) {
            try {
                const [bCheck] = await db_1.pool.query('SELECT `id` FROM `Broker` WHERE `id` = ? LIMIT 1', [finalBrokerId]);
                if (!bCheck || bCheck.length === 0) {
                    finalBrokerId = null;
                }
            }
            catch (_) { }
        }
        const candidateId = (0, db_1.generateId)();
        const candidateValues = {
            id: candidateId,
            shelfId: nextShelfId,
            passportNumber: cleanPassportNumber,
            surname: safeNonNullString(passportDataInput.surname),
            givenNames: safeNonNullString(passportDataInput.givenNames),
            dateOfBirth: safeDate(passportDataInput.dateOfBirth, new Date()),
            gender: safeNonNullString(passportDataInput.gender, 'Female'),
            nationality: safeNonNullString(passportDataInput.nationality, 'ETHIOPIAN'),
            issuingCountry: safeNonNullString(passportDataInput.issuingCountry, 'ETHIOPIA'),
            dateOfIssue: safeDate(passportDataInput.dateOfIssue, new Date()),
            dateOfExpiry: safeDate(passportDataInput.dateOfExpiry, new Date()),
            placeOfBirth: safeNonNullString(passportDataInput.placeOfBirth || personalInfoInput.city, 'ETHIOPIA'),
            maritalStatus: safeNonNullString(personalInfoInput.maritalStatus, 'Single'),
            numberOfChildren: safeNonNegativeInt(personalInfoInput.numberOfChildren, 0),
            religion: safeNonNullString(personalInfoInput.religion, 'Non muslim'),
            bloodType: safeNonNullString(personalInfoInput.bloodType, 'O+'),
            height: personalInfoInput.height || null,
            weight: personalInfoInput.weight || null,
            phone: personalInfoInput.phone || null,
            additionalPhones: Array.isArray(personalInfoInput.additionalPhones) ? personalInfoInput.additionalPhones : [],
            email: personalInfoInput.email || null,
            address: personalInfoInput.address || null,
            city: personalInfoInput.city || null,
            state: personalInfoInput.state || null,
            country: personalInfoInput.country || null,
            idNumber: personalInfoInput.idNumber || null,
            job: personalInfoInput.job || null,
            educationLevel: personalInfoInput.educationLevel || null,
            languages: Array.isArray(personalInfoInput.languages) ? personalInfoInput.languages : [],
            workExperience: Array.isArray(personalInfoInput.workExperience) ? personalInfoInput.workExperience : [],
            skills: Array.isArray(personalInfoInput.skills) ? personalInfoInput.skills : [],
            medicalStatus: safeNonNullString(personalInfoInput.medicalStatus, 'Pending'),
            biometricStatus: safeNonNullString(personalInfoInput.biometricStatus, 'Pending'),
            medicalDate: safeDate(personalInfoInput.medicalDate, null),
            biometricDate: safeDate(personalInfoInput.biometricDate, null),
            knownConditions: personalInfoInput.knownConditions || null,
            emergencyContactName: personalInfoInput.emergencyContactName || null,
            emergencyContactRelation: personalInfoInput.emergencyContactRelation || null,
            emergencyContactPhone: personalInfoInput.emergencyContactPhone || null,
            emergencyContactAddress: personalInfoInput.emergencyContactAddress || null,
            passportImageUrl: passportImageUrl || null,
            facePhotoUrl: facePhotoUrl || null,
            fullBodyPhotoUrl: fullBodyPhotoUrl || null,
            cocDocumentUrl: cocDocumentUrl || null,
            medicalDocumentUrl: medicalDocumentUrl || null,
            candidateIdImageUrl: candidateIdImageUrl || null,
            relativeIdImageUrl: relativeIdImageUrl || null,
            labourIdUrl: resolvedLabourIdUrl || null,
            laborID: laborIdVal || null,
            status: safeNonNullString(body.status, 'pending'),
            salary: (0, cvHelpers_1.resolveCandidateSalary)({
                salary: personalInfoInput.salary,
                workExperience: personalInfoInput.workExperience,
                nationality: passportDataInput.nationality,
            }, 'SR'),
            agency: candidateAgency,
            deploymentCountry: candidateDeploymentCountry || null,
            brokerId: finalBrokerId || null,
            registeredById: registeredById || null,
            allowVideo: Boolean(body.allowVideo ?? false),
            videoUrl: matchedPreRegisteredVideoUrl || (videoUrl && videoUrl.startsWith('http') ? videoUrl : null),
            quickVideoUrl: videoUrl && !videoUrl.startsWith('http') ? videoUrl : null,
        };
        try {
            await db_1.db.insert(db_1.candidate).values(candidateValues);
        }
        catch (insertErr) {
            if (isMissingColumnError(insertErr, 'deploymentCountry')) {
                await db_1.pool.query('ALTER TABLE `Candidate` ADD COLUMN `deploymentCountry` VARCHAR(191) NULL').catch(() => { });
                await db_1.db.insert(db_1.candidate).values(candidateValues);
            }
            else if (isMissingColumnError(insertErr, 'laborID')) {
                await db_1.pool.query('ALTER TABLE `Candidate` ADD COLUMN `laborID` VARCHAR(191) NULL').catch(() => { });
                await db_1.db.insert(db_1.candidate).values(candidateValues);
            }
            else {
                throw insertErr;
            }
        }
        // Ensure candidate has initial GeneratedCV record under their selected office/template
        if (finalTemplateId) {
            try {
                await (0, db_healing_1.ensureGeneratedCvTemplateAssignedAtColumn)();
                const cvId = 'cv' + (0, db_1.generateId)().slice(0, 23);
                const now = new Date();
                await db_1.pool.query('INSERT INTO GeneratedCV (id, candidateId, templateId, facePhotoUrl, fullBodyPhotoUrl, createdAt, updatedAt, templateAssignedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [cvId, candidateId, finalTemplateId, facePhotoUrl || null, fullBodyPhotoUrl || null, now, now, now]);
            }
            catch (cvErr) {
                console.warn('[AUTO-CV] Failed to create initial GeneratedCV:', cvErr);
            }
        }
        if (isCallingCandidate) {
            const deadline = new Date();
            deadline.setDate(deadline.getDate() + 30);
            await db_1.db.update(db_1.candidate).set({ cvDeadline: deadline }).where((0, drizzle_orm_1.eq)(db_1.candidate.id, candidateId));
        }
        if (body.quickRegistrationId) {
            try {
                const [qrRows] = await db_1.pool.query(`SELECT \`allowVideo\`, \`laborID\`, \`deploymentCountry\` FROM \`QuickRegistration\` WHERE \`id\` = ?`, [body.quickRegistrationId]);
                if (qrRows && qrRows.length > 0) {
                    const qrAllowVideo = qrRows[0].allowVideo === 1 || qrRows[0].allowVideo === true;
                    const candUpdates = { allowVideo: qrAllowVideo };
                    if (qrRows[0].laborID && !laborIdVal) {
                        candUpdates.laborID = qrRows[0].laborID;
                    }
                    if (qrRows[0].deploymentCountry && !candidateDeploymentCountry) {
                        candUpdates.deploymentCountry = qrRows[0].deploymentCountry;
                    }
                    await db_1.db.update(db_1.candidate).set(candUpdates).where((0, drizzle_orm_1.eq)(db_1.candidate.id, candidateId));
                }
                await db_1.pool.query(`UPDATE \`QuickRegistration\`
           SET \`promotedAt\` = NOW(),
               \`promotedCandidateId\` = ?,
               \`verificationStatus\` = 'promoted',
               \`brokerId\` = COALESCE(?, \`brokerId\`),
               \`deploymentCountry\` = COALESCE(?, \`deploymentCountry\`)
           WHERE \`id\` = ?`, [candidateId, finalBrokerId || null, candidateDeploymentCountry || null, body.quickRegistrationId]);
            }
            catch (promotionError) {
                console.error(`Failed to update QuickRegistration promotion:`, promotionError);
            }
        }
        else if (body.passportData?.passportNumber) {
            try {
                await db_1.pool.query(`UPDATE \`QuickRegistration\`
           SET \`promotedAt\` = NOW(),
               \`promotedCandidateId\` = ?,
               \`verificationStatus\` = 'promoted',
               \`brokerId\` = COALESCE(?, \`brokerId\`),
               \`deploymentCountry\` = COALESCE(?, \`deploymentCountry\`)
           WHERE UPPER(TRIM(\`passportNumber\`)) = UPPER(TRIM(?)) AND \`promotedCandidateId\` IS NULL`, [candidateId, finalBrokerId || null, candidateDeploymentCountry || null, body.passportData.passportNumber]);
            }
            catch (_) { }
        }
        // Check if candidate has both image & video to move to DAERA OFFICE 2
        if (!isCallingCandidate) {
            try {
                await (0, leader_sync_1.checkAndMoveCandidateToDaera2)(candidateId);
            }
            catch (moveErr) {
                console.warn('Failed to check and move candidate to DAERA OFFICE 2 on create:', moveErr);
            }
        }
        // Enrich any existing Passport-Only record for this passport without duplicating rows
        try {
            const candFullName = `${safeNonNullString(passportDataInput.surname)} ${safeNonNullString(passportDataInput.givenNames)}`.trim().toUpperCase();
            if (candFullName || passportImageUrl) {
                await db_1.pool.query(`UPDATE \`Passport\`
           SET \`fullName\` = CASE WHEN TRIM(COALESCE(\`fullName\`, '')) IN ('', 'PASSPORT ONLY', 'UNREGISTERED', 'UNREGISTERED PASSPORT') AND ? != '' THEN ? ELSE \`fullName\` END,
               \`passportImageUrl\` = COALESCE(\`passportImageUrl\`, ?)
           WHERE UPPER(TRIM(\`passportNumber\`)) = UPPER(TRIM(?))`, [candFullName, candFullName, passportImageUrl || null, cleanPassportNumber]);
            }
        }
        catch (_) { }
        const [createdCand] = await db_1.pool.query('SELECT * FROM `Candidate` WHERE `id` = ? LIMIT 1', [candidateId]);
        res.status(201).json(createdCand[0]);
    }
    catch (error) {
        console.error('Failed to create candidate:', error?.cause || error);
        if (isDuplicateEntryError(error)) {
            return res.status(400).json({ error: 'A candidate with this Passport Number already exists in the system.' });
        }
        res.status(500).json({ error: formatDbError(error) });
    }
});
// GET /api/candidates/by-passport/:passportNumber
router.get('/by-passport/:passportNumber', async (req, res) => {
    try {
        const { passportNumber } = req.params;
        const [rows] = await db_1.pool.query('SELECT givenNames, surname FROM `Candidate` WHERE UPPER(TRIM(`passportNumber`)) = UPPER(TRIM(?)) LIMIT 1', [passportNumber]);
        if (!rows || rows.length === 0) {
            return res.json({ found: false, source: null });
        }
        const c = rows[0];
        return res.json({
            found: true,
            source: 'candidate',
            fullName: `${c.surname} ${c.givenNames}`.trim().toUpperCase()
        });
    }
    catch (err) {
        console.error('Failed to lookup candidate by passport:', err);
        res.status(500).json({ error: 'Failed to look up candidate: ' + err.message });
    }
});
// GET /api/candidates/:id
router.get('/:id', async (req, res) => {
    try {
        setNoCacheHeaders(res);
        const session = await (0, auth_helper_1.getSession)(req);
        const role = session?.user?.role;
        const isSuperAdmin = role === 'super_admin';
        const { id } = req.params;
        const [rows] = await db_1.pool.query('SELECT * FROM `Candidate` WHERE `id` = ? LIMIT 1', [id]);
        if (!rows || rows.length === 0)
            return res.status(404).json({ error: 'Not found' });
        const c = rows[0];
        let broker = null;
        if (c.brokerId) {
            const [brokerRows] = await db_1.pool.query('SELECT `id`, `name`, `isLocked` FROM `Broker` WHERE `id` = ? LIMIT 1', [c.brokerId]);
            if (brokerRows && brokerRows.length > 0) {
                broker = {
                    id: brokerRows[0].id,
                    name: brokerRows[0].name,
                    isLocked: brokerRows[0].isLocked === 1 || brokerRows[0].isLocked === true
                };
            }
        }
        const [generatedCVs] = await db_1.pool.query('SELECT `id`, `templateId` FROM `GeneratedCV` WHERE `candidateId` = ? ORDER BY `createdAt` DESC LIMIT 1', [id]);
        let registeredByName = 'Admin';
        if (c.registeredById) {
            try {
                const [userRows] = await db_1.pool.query('SELECT `name` FROM `User` WHERE `id` = ? LIMIT 1', [c.registeredById]);
                if (userRows && userRows.length > 0 && userRows[0].name) {
                    registeredByName = userRows[0].name;
                }
            }
            catch (_) { }
        }
        const youtubeUrl = c.Youtube_URL || null;
        const candidateDeployedDate = c.deployedDate ? new Date(c.deployedDate).toISOString() : null;
        const candidateIsLocked = c.isLocked === 1 || c.isLocked === true;
        const candidateCvDownloaded = c.cvDownloaded === 1 || c.cvDownloaded === true;
        const candidatePrice = c.price || null;
        if (role === 'agency') {
            const isLocked = (broker?.isLocked) || candidateIsLocked;
            if (c.isFlagged || isLocked) {
                return res.status(403).json({ error: 'Forbidden: You do not have access to this candidate' });
            }
        }
        let uploadedFacePhotoUrl = null;
        let uploadedFullBodyPhotoUrl = null;
        let uploadedVideoUrl = null;
        if (c.passportNumber) {
            try {
                const pNum = c.passportNumber.trim().toUpperCase();
                const [profileRows] = await db_1.pool.query(`SELECT facePhotoUrl, fullBodyPhotoUrl, videoUrl FROM \`UploadedVideoProfile\` WHERE UPPER(\`passportNumber\`) = ? LIMIT 1`, [pNum]);
                if (profileRows && profileRows.length > 0) {
                    uploadedFacePhotoUrl = profileRows[0].facePhotoUrl || null;
                    uploadedFullBodyPhotoUrl = profileRows[0].fullBodyPhotoUrl || null;
                    uploadedVideoUrl = profileRows[0].videoUrl || null;
                }
            }
            catch (_) { }
        }
        const parseJsonField = (field) => {
            if (!field)
                return [];
            if (typeof field === 'object')
                return field;
            try {
                return JSON.parse(field);
            }
            catch (_) {
                return [];
            }
        };
        const formatDate = (date) => {
            if (!date)
                return null;
            try {
                return new Date(date).toISOString().split('T')[0];
            }
            catch (_) {
                return null;
            }
        };
        let laborIdText = c.laborID;
        let actualLabourIdUrl = c.labourIdUrl || null;
        if (!laborIdText || !actualLabourIdUrl) {
            try {
                const [qrs] = await db_1.pool.query('SELECT `laborID`, `labourIdUrl` FROM `QuickRegistration` WHERE `promotedCandidateId` = ? OR UPPER(TRIM(`passportNumber`)) = UPPER(TRIM(?)) ORDER BY `createdAt` DESC LIMIT 1', [c.id, c.passportNumber || '']);
                if (qrs && qrs.length > 0) {
                    if (!laborIdText && qrs[0].laborID) {
                        laborIdText = qrs[0].laborID;
                        db_1.pool.query('UPDATE `Candidate` SET `laborID` = ? WHERE `id` = ?', [laborIdText, c.id]).catch(() => { });
                    }
                    if (!actualLabourIdUrl && qrs[0].labourIdUrl) {
                        actualLabourIdUrl = qrs[0].labourIdUrl;
                        db_1.pool.query('UPDATE `Candidate` SET `labourIdUrl` = ? WHERE `id` = ?', [actualLabourIdUrl, c.id]).catch(() => { });
                    }
                }
            }
            catch (_) { }
        }
        const candidate = {
            id: c.id,
            shelfId: c.shelfId || null,
            cvDeadline: formatDate(c.cvDeadline),
            passportData: {
                passportNumber: c.passportNumber || '',
                surname: c.surname || '',
                givenNames: c.givenNames || '',
                dateOfBirth: formatDate(c.dateOfBirth) || '',
                gender: c.gender || '',
                nationality: c.nationality || '',
                issuingCountry: c.issuingCountry || '',
                dateOfIssue: formatDate(c.dateOfIssue),
                dateOfExpiry: formatDate(c.dateOfExpiry),
                placeOfBirth: c.placeOfBirth || '',
            },
            personalInfo: {
                idNumber: c.idNumber || c.passportNumber || '',
                job: c.job || '',
                maritalStatus: c.maritalStatus || '',
                numberOfChildren: c.numberOfChildren || 0,
                religion: c.religion || '',
                bloodType: c.bloodType || 'O+',
                height: c.height || null,
                weight: c.weight || null,
                phone: c.phone || '',
                email: c.email || '',
                address: c.address || '',
                city: c.city || '',
                state: c.state || '',
                country: c.country || '',
                educationLevel: c.educationLevel || '',
                languages: parseJsonField(c.languages),
                workExperience: parseJsonField(c.workExperience),
                skills: parseJsonField(c.skills),
                medicalStatus: c.medicalStatus || 'Pending',
                biometricStatus: c.biometricStatus || 'Pending',
                medicalDate: formatDate(c.medicalDate),
                biometricDate: formatDate(c.biometricDate),
                knownConditions: c.knownConditions || null,
                emergencyContactName: c.emergencyContactName || null,
                emergencyContactRelation: c.emergencyContactRelation || null,
                emergencyContactPhone: c.emergencyContactPhone || null,
                emergencyContactAddress: c.emergencyContactAddress || null,
                additionalPhones: parseJsonField(c.additionalPhones),
                brokerId: c.brokerId || '',
                cocDocumentUrl: (0, crypto_1.encryptPath)(c.cocDocumentUrl),
                medicalDocumentUrl: (0, crypto_1.encryptPath)(c.medicalDocumentUrl),
                candidateIdImageUrl: (0, crypto_1.encryptPath)(c.candidateIdImageUrl),
                relativeIdImageUrl: (0, crypto_1.encryptPath)(c.relativeIdImageUrl),
                labourIdUrl: (0, crypto_1.encryptPath)(actualLabourIdUrl),
                laborID: laborIdText || null,
                salary: (0, cvHelpers_1.resolveCandidateSalary)(c, 'SR'),
            },
            passportImageUrl: (0, crypto_1.encryptPath)(c.passportImageUrl),
            facePhotoUrl: (0, crypto_1.encryptPath)(uploadedFacePhotoUrl || c.facePhotoUrl),
            fullBodyPhotoUrl: (0, crypto_1.encryptPath)(uploadedFullBodyPhotoUrl || c.fullBodyPhotoUrl),
            cocDocumentUrl: (0, crypto_1.encryptPath)(c.cocDocumentUrl),
            medicalDocumentUrl: (0, crypto_1.encryptPath)(c.medicalDocumentUrl),
            candidateIdImageUrl: (0, crypto_1.encryptPath)(c.candidateIdImageUrl),
            relativeIdImageUrl: (0, crypto_1.encryptPath)(c.relativeIdImageUrl),
            labourIdUrl: (0, crypto_1.encryptPath)(actualLabourIdUrl),
            laborID: laborIdText || null,
            status: c.status || 'pending',
            isRequested: c.isRequested === 1 || c.isRequested === true,
            visaOrContractNumber: c.visaOrContractNumber || null,
            videoUrl: (0, crypto_1.encryptPath)(youtubeUrl || uploadedVideoUrl || c.videoUrl || null),
            Youtube_URL: youtubeUrl || uploadedVideoUrl || null,
            quickVideoUrl: (0, crypto_1.encryptPath)(c.quickVideoUrl || null),
            deployedDate: candidateDeployedDate,
            registeredAt: c.registeredAt ? new Date(c.registeredAt).toISOString() : new Date().toISOString(),
            broker: broker,
            visaSelected: c.visaSelected === 1 || c.visaSelected === true,
            visaDate: c.visaDate ? new Date(c.visaDate).toISOString() : null,
            salary: (0, cvHelpers_1.resolveCandidateSalary)(c, 'SR'),
            isFlagged: c.isFlagged === 1 || c.isFlagged === true,
            isLocked: candidateIsLocked || (broker?.isLocked || false),
            cvDownloaded: candidateCvDownloaded,
            latestCVTemplate: generatedCVs?.[0]?.templateId || null,
            registeredBy: registeredByName,
            agency: c.agency || 'daera',
            deploymentCountry: c.deploymentCountry || null,
            allowVideo: (youtubeUrl || uploadedVideoUrl || c.quickVideoUrl) ? true : (c.allowVideo === 1 || c.allowVideo === true),
            price: isSuperAdmin ? candidatePrice : null,
        };
        res.json(candidate);
    }
    catch (error) {
        console.error('Failed to fetch candidate details:', error);
        res.status(500).json({ error: 'Failed to fetch candidate details' });
    }
});
// PUT /api/candidates/:id
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const body = req.body;
        const isExplicitCancelVisa = body.cancelVisa === true;
        delete body.cancelVisa;
        const priceVal = body.price;
        delete body.price;
        if (body.personalInfo)
            delete body.personalInfo.price;
        const laborIdVal = body.laborID !== undefined ? body.laborID : body.personalInfo?.laborID;
        delete body.laborID;
        delete body.registeredById;
        if (body.personalInfo) {
            delete body.personalInfo.laborID;
            delete body.personalInfo.registeredById;
        }
        const [passportImageUrl, facePhotoUrl, fullBodyPhotoUrl, cocDocumentUrl, medicalDocumentUrl, candidateIdImageUrl, relativeIdImageUrl, labourIdUrl, videoUrl] = await Promise.all([
            (0, upload_1.uploadToLocal)(body.passportImageUrl, 'passports'),
            (0, upload_1.uploadToLocal)(body.facePhotoUrl, 'faces'),
            (0, upload_1.uploadToLocal)(body.fullBodyPhotoUrl, 'fullbody'),
            (0, upload_1.uploadToLocal)(body.personalInfo?.cocDocumentUrl, 'coc'),
            (0, upload_1.uploadToLocal)(body.personalInfo?.medicalDocumentUrl, 'medical'),
            (0, upload_1.uploadToLocal)(body.personalInfo?.candidateIdImageUrl, 'candidate-id'),
            (0, upload_1.uploadToLocal)(body.personalInfo?.relativeIdImageUrl, 'relative-id'),
            (0, upload_1.uploadToLocal)(body.personalInfo?.labourIdUrl, 'labour-id'),
            (0, upload_1.uploadToLocal)(body.videoUrl, 'videos')
        ]);
        const [existingRows] = await db_1.pool.query(`SELECT c.passportNumber, c.visaDate, c.visaSelected, c.isRequested, c.status, c.visaOrContractNumber,
              c.registeredById, c.Youtube_URL, c.quickVideoUrl, c.facePhotoUrl, c.fullBodyPhotoUrl, c.agency,
              c.brokerId, c.deploymentCountry, c.job, b.name as brokerName, l.name as currentLeaderName
       FROM Candidate c
       LEFT JOIN Broker b ON c.brokerId = b.id
       LEFT JOIN Leader l ON b.leaderId = l.id
       WHERE c.id = ? LIMIT 1`, [id]);
        const existingCandidate = existingRows?.[0];
        if (!existingCandidate) {
            return res.status(404).json({ error: 'Candidate not found' });
        }
        const editSession = await (0, auth_helper_1.getSession)(req);
        const editRole = editSession?.user?.role;
        if (editRole === 'calling') {
            const isExistingCalling = String(existingCandidate.brokerName || '').trim().toUpperCase() === 'CALLING' ||
                String(existingCandidate.job || '').trim().toUpperCase() === 'CALLING';
            if (!isExistingCalling) {
                return res.status(403).json({ error: 'Calling role can only edit Calling candidates.' });
            }
        }
        const wasVisaSelected = isVisaSelectedFlag(existingCandidate?.visaSelected);
        let nextVisaSelected;
        let nextIsRequested;
        let nextStatus;
        let visaDateVal = existingCandidate?.visaDate || null;
        if (wasVisaSelected && !isExplicitCancelVisa) {
            nextVisaSelected = true;
            nextIsRequested = true;
            nextStatus =
                existingCandidate?.status &&
                    !['pending', 'available'].includes(String(existingCandidate.status).toLowerCase())
                    ? existingCandidate.status
                    : 'visa selected';
            visaDateVal = existingCandidate?.visaDate || new Date();
        }
        else if (isExplicitCancelVisa) {
            nextVisaSelected = false;
            nextIsRequested = false;
            nextStatus = 'pending';
            visaDateVal = null;
        }
        else if (body.visaSelected === true) {
            nextVisaSelected = true;
            nextIsRequested = true;
            nextStatus = body.status || 'visa selected';
            visaDateVal = existingCandidate?.visaDate || new Date();
        }
        else {
            nextVisaSelected = false;
            nextIsRequested = body.isRequested ?? isVisaSelectedFlag(existingCandidate?.isRequested);
            nextStatus = body.status || existingCandidate?.status || 'pending';
        }
        const updateFields = {
            passportNumber: safeNonNullString(body.passportData?.passportNumber, existingCandidate?.passportNumber || ''),
            surname: safeNonNullString(body.passportData?.surname),
            givenNames: safeNonNullString(body.passportData?.givenNames),
            dateOfBirth: safeDate(body.passportData?.dateOfBirth, new Date()),
            gender: safeNonNullString(body.passportData?.gender, 'Female'),
            nationality: safeNonNullString(body.passportData?.nationality, 'ETHIOPIAN'),
            issuingCountry: safeNonNullString(body.passportData?.issuingCountry, 'ETHIOPIA'),
            dateOfIssue: safeDate(body.passportData?.dateOfIssue, new Date()),
            dateOfExpiry: safeDate(body.passportData?.dateOfExpiry, new Date()),
            placeOfBirth: safeNonNullString(body.passportData?.placeOfBirth || body.personalInfo?.city, 'ETHIOPIA'),
            idNumber: body.personalInfo?.idNumber || null,
            job: body.personalInfo?.job || null,
            maritalStatus: safeNonNullString(body.personalInfo?.maritalStatus, 'Single'),
            numberOfChildren: safeNonNegativeInt(body.personalInfo?.numberOfChildren, 0),
            religion: safeNonNullString(body.personalInfo?.religion, 'Non muslim'),
            bloodType: safeNonNullString(body.personalInfo?.bloodType, 'O+'),
            height: body.personalInfo?.height || null,
            weight: body.personalInfo?.weight || null,
            phone: body.personalInfo?.phone || null,
            email: body.personalInfo?.email || null,
            address: body.personalInfo?.address || null,
            city: body.personalInfo?.city || null,
            state: body.personalInfo?.state || null,
            country: body.personalInfo?.country || null,
            educationLevel: body.personalInfo?.educationLevel || null,
            languages: Array.isArray(body.personalInfo?.languages) ? body.personalInfo.languages : [],
            workExperience: Array.isArray(body.personalInfo?.workExperience) ? body.personalInfo.workExperience : [],
            skills: Array.isArray(body.personalInfo?.skills) ? body.personalInfo.skills : [],
            medicalStatus: safeNonNullString(body.personalInfo?.medicalStatus, 'Pending'),
            biometricStatus: safeNonNullString(body.personalInfo?.biometricStatus, 'Pending'),
            medicalDate: safeDate(body.personalInfo?.medicalDate, null),
            biometricDate: safeDate(body.personalInfo?.biometricDate, null),
            knownConditions: body.personalInfo?.knownConditions || null,
            emergencyContactName: body.personalInfo?.emergencyContactName || null,
            emergencyContactRelation: body.personalInfo?.emergencyContactRelation || null,
            emergencyContactPhone: body.personalInfo?.emergencyContactPhone || null,
            emergencyContactAddress: body.personalInfo?.emergencyContactAddress || null,
            additionalPhones: Array.isArray(body.personalInfo?.additionalPhones) ? body.personalInfo.additionalPhones : [],
            brokerId: body.personalInfo?.brokerId || null,
            status: nextStatus,
            isRequested: nextIsRequested,
            visaSelected: nextVisaSelected,
            agency: body.agency || existingCandidate?.agency || 'daera',
            ...(body.deploymentCountry !== undefined || body.personalInfo?.deploymentCountry !== undefined
                ? {
                    deploymentCountry: typeof (body.deploymentCountry ?? body.personalInfo?.deploymentCountry) === 'string' &&
                        (body.deploymentCountry ?? body.personalInfo?.deploymentCountry).trim()
                        ? (body.deploymentCountry ?? body.personalInfo?.deploymentCountry).trim()
                        : null,
                }
                : {}),
            salary: (0, cvHelpers_1.resolveCandidateSalary)({
                salary: body.personalInfo?.salary ?? existingCandidate?.salary,
                workExperience: Array.isArray(body.personalInfo?.workExperience)
                    ? body.personalInfo.workExperience
                    : existingCandidate?.workExperience,
                nationality: body.passportData?.nationality ?? existingCandidate?.nationality,
            }, 'SR'),
            allowVideo: videoUrl ? true : (body.allowVideo ?? false),
            visaDate: visaDateVal,
            ...(wasVisaSelected && !isExplicitCancelVisa && existingCandidate?.visaOrContractNumber
                ? { visaOrContractNumber: existingCandidate.visaOrContractNumber }
                : isExplicitCancelVisa
                    ? { visaOrContractNumber: null }
                    : {}),
        };
        if (passportImageUrl)
            updateFields.passportImageUrl = passportImageUrl;
        if (facePhotoUrl)
            updateFields.facePhotoUrl = facePhotoUrl;
        if (fullBodyPhotoUrl)
            updateFields.fullBodyPhotoUrl = fullBodyPhotoUrl;
        if (cocDocumentUrl)
            updateFields.cocDocumentUrl = cocDocumentUrl;
        if (medicalDocumentUrl)
            updateFields.medicalDocumentUrl = medicalDocumentUrl;
        if (candidateIdImageUrl)
            updateFields.candidateIdImageUrl = candidateIdImageUrl;
        if (relativeIdImageUrl)
            updateFields.relativeIdImageUrl = relativeIdImageUrl;
        if (labourIdUrl)
            updateFields.labourIdUrl = labourIdUrl;
        if (priceVal !== undefined)
            updateFields.price = priceVal;
        if (laborIdVal !== undefined)
            updateFields.laborID = laborIdVal || null;
        // Never overwrite or stamp registeredById on profile/template updates; preserve the original registrar.
        let replacedCandidateVideoUrl = undefined;
        if (videoUrl) {
            const isUnchangedEntryVideo = !existingCandidate?.Youtube_URL &&
                existingCandidate?.quickVideoUrl &&
                videoUrl === existingCandidate.quickVideoUrl;
            if (!isUnchangedEntryVideo) {
                // Save added/replaced video directly to Candidate.Youtube_URL so it overrides the entry page video
                updateFields.videoUrl = videoUrl;
                updateFields.allowVideo = true;
                replacedCandidateVideoUrl = videoUrl;
            }
        }
        else if (body.videoUrl === null || body.videoUrl === '') {
            updateFields.videoUrl = null;
            replacedCandidateVideoUrl = null;
        }
        if (body.isFlagged !== undefined) {
            updateFields.isFlagged = Boolean(body.isFlagged);
            updateFields.flaggedAt = body.isFlagged ? new Date() : null;
        }
        // Align broker to the matching country's active leader when deploymentCountry or broker changes
        // (preserving archived OLD / DAERA OFFICE candidates unless their deploymentCountry is explicitly changed)
        {
            const hasCountryInput = body.deploymentCountry !== undefined || body.personalInfo?.deploymentCountry !== undefined;
            const nextCountry = hasCountryInput
                ? updateFields.deploymentCountry
                : existingCandidate?.deploymentCountry || null;
            const prevCountryNorm = String(existingCandidate?.deploymentCountry || '').trim().toLowerCase();
            const nextCountryNorm = String(nextCountry || '').trim().toLowerCase();
            const countryChanged = hasCountryInput && nextCountryNorm !== '' && nextCountryNorm !== prevCountryNorm;
            const requestedBrokerId = updateFields.brokerId || existingCandidate?.brokerId || null;
            const brokerChanged = Boolean(requestedBrokerId && requestedBrokerId !== existingCandidate?.brokerId);
            const currentLeaderUpper = String(existingCandidate?.currentLeaderName || '').trim().toUpperCase();
            const isArchivedOldLeader = currentLeaderUpper === 'DAERA OFFICE' ||
                currentLeaderUpper === 'DAIRA OFFICE' ||
                currentLeaderUpper.startsWith('OLD ');
            const isDaera2OrUnassigned = !currentLeaderUpper ||
                currentLeaderUpper === 'DAERA OFFICE 2' ||
                currentLeaderUpper === 'DAIRA OFFICE 2';
            if (nextCountry && requestedBrokerId && (countryChanged || (!isArchivedOldLeader && (brokerChanged || isDaera2OrUnassigned)))) {
                try {
                    const aligned = await (0, leader_sync_1.resolveBrokerForDeploymentCountry)({
                        brokerId: requestedBrokerId,
                        deploymentCountry: nextCountry,
                    });
                    if (aligned?.id) {
                        updateFields.brokerId = aligned.id;
                    }
                }
                catch (alignErr) {
                    console.warn('[CANDIDATE PUT] Failed to align broker to country leader:', alignErr);
                }
            }
        }
        await db_1.db.update(db_1.candidate).set(updateFields).where((0, drizzle_orm_1.eq)(db_1.candidate.id, id));
        // Detect whether face photo, full-body photo, or video was actually changed
        const isFacePhotoChanged = Boolean(facePhotoUrl &&
            ((typeof body.facePhotoUrl === 'string' && body.facePhotoUrl.startsWith('data:')) ||
                facePhotoUrl !== (existingCandidate?.facePhotoUrl || '')));
        const isFullBodyPhotoChanged = Boolean(fullBodyPhotoUrl &&
            ((typeof body.fullBodyPhotoUrl === 'string' && body.fullBodyPhotoUrl.startsWith('data:')) ||
                fullBodyPhotoUrl !== (existingCandidate?.fullBodyPhotoUrl || '')));
        const isVideoChanged = Boolean(replacedCandidateVideoUrl &&
            replacedCandidateVideoUrl !== (existingCandidate?.Youtube_URL || '') &&
            replacedCandidateVideoUrl !== (existingCandidate?.quickVideoUrl || ''));
        // Keep UploadedVideoProfile in sync when video or photos are replaced via Edit Profile
        const syncPassport = (body.passportData?.passportNumber || existingCandidate?.passportNumber || '').trim().toUpperCase();
        if (syncPassport && (replacedCandidateVideoUrl !== undefined || isFacePhotoChanged || isFullBodyPhotoChanged)) {
            const vpSetClauses = [];
            const vpParams = [];
            if (replacedCandidateVideoUrl !== undefined) {
                vpSetClauses.push('`videoUrl` = ?');
                vpParams.push(replacedCandidateVideoUrl || '');
            }
            if (isFacePhotoChanged && facePhotoUrl) {
                vpSetClauses.push('`facePhotoUrl` = ?');
                vpParams.push(facePhotoUrl);
            }
            if (isFullBodyPhotoChanged && fullBodyPhotoUrl) {
                vpSetClauses.push('`fullBodyPhotoUrl` = ?');
                vpParams.push(fullBodyPhotoUrl);
            }
            if (vpSetClauses.length > 0) {
                vpParams.push(syncPassport);
                await db_1.pool.query(`UPDATE \`UploadedVideoProfile\` SET ${vpSetClauses.join(', ')} WHERE UPPER(TRIM(\`passportNumber\`)) = ?`, vpParams).catch(() => { });
            }
        }
        if (facePhotoUrl || fullBodyPhotoUrl) {
            try {
                const cvUpdate = {};
                if (facePhotoUrl)
                    cvUpdate.facePhotoUrl = facePhotoUrl;
                if (fullBodyPhotoUrl)
                    cvUpdate.fullBodyPhotoUrl = fullBodyPhotoUrl;
                await db_1.db.update(db_1.generatedCv).set(cvUpdate).where((0, drizzle_orm_1.eq)(db_1.generatedCv.candidateId, id));
            }
            catch (_) { }
        }
        // Only move candidate to "New" (DAERA OFFICE 2) when their photo or video was actually changed
        if (isFacePhotoChanged || isFullBodyPhotoChanged || isVideoChanged) {
            try {
                await (0, leader_sync_1.checkAndMoveCandidateToDaera2)(id);
            }
            catch (moveErr) {
                console.warn('Failed to move candidate to DAERA OFFICE 2 on photo/video update:', moveErr);
            }
        }
        const [updatedRows] = await db_1.pool.query('SELECT * FROM Candidate WHERE id = ? LIMIT 1', [id]);
        const updatedRow = updatedRows[0];
        res.json(updatedRow
            ? {
                ...updatedRow,
                visaSelected: isVisaSelectedFlag(updatedRow.visaSelected),
                isRequested: isVisaSelectedFlag(updatedRow.isRequested),
            }
            : null);
    }
    catch (error) {
        console.error('Failed to update candidate:', error?.cause || error);
        if (isDuplicateEntryError(error)) {
            return res.status(400).json({ error: 'A candidate with this Passport Number already exists.' });
        }
        res.status(500).json({ error: formatDbError(error) });
    }
});
// PATCH /api/candidates/bulk-cv-downloaded
router.patch('/bulk-cv-downloaded', async (req, res) => {
    try {
        const { candidateIds, cvDownloaded } = req.body;
        if (!Array.isArray(candidateIds) || candidateIds.length === 0) {
            return res.status(400).json({ error: 'candidateIds must be a non-empty array' });
        }
        await db_1.db
            .update(db_1.candidate)
            .set({ cvDownloaded: Boolean(cvDownloaded) })
            .where((0, drizzle_orm_1.inArray)(db_1.candidate.id, candidateIds));
        if (cvDownloaded) {
            await (0, db_healing_1.ensureGeneratedCvTemplateAssignedAtColumn)();
            const now = new Date();
            for (const id of candidateIds) {
                try {
                    const existingCVs = await db_1.db.select().from(db_1.generatedCv).where((0, drizzle_orm_1.eq)(db_1.generatedCv.candidateId, id));
                    if (existingCVs.length === 0) {
                        const [cands] = await db_1.pool.query('SELECT facePhotoUrl, fullBodyPhotoUrl, agency FROM Candidate WHERE id = ? LIMIT 1', [id]);
                        const resolvedTemplateId = cands?.[0] ? normalizeTemplateId(cands[0].agency) : null;
                        if (cands && cands.length > 0 && resolvedTemplateId) {
                            await db_1.db.insert(db_1.generatedCv).values({
                                candidateId: id,
                                templateId: resolvedTemplateId,
                                facePhotoUrl: cands[0].facePhotoUrl || '',
                                fullBodyPhotoUrl: cands[0].fullBodyPhotoUrl || '',
                                templateAssignedAt: now,
                            });
                        }
                    }
                }
                catch (_) { }
            }
        }
        res.json({ success: true, updatedCount: candidateIds.length });
    }
    catch (error) {
        console.error('Failed to bulk update cvDownloaded:', error);
        res.status(500).json({ error: error?.message || 'Failed to bulk update cvDownloaded' });
    }
});
// PATCH /api/candidates/:id
router.patch('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const body = req.body;
        const isExplicitCancelVisa = body.cancelVisa === true ||
            (body.visaSelected === false && body.visaOrContractNumber === null);
        delete body.cancelVisa;
        if (body.medicalStatus === 'Unfit') {
            body.isRequested = true;
            await db_1.db.delete(db_1.generatedCv).where((0, drizzle_orm_1.eq)(db_1.generatedCv.candidateId, id));
        }
        let isFlaggedVal = body.isFlagged !== undefined ? Boolean(body.isFlagged) : undefined;
        let isLockedVal = body.isLocked !== undefined ? Boolean(body.isLocked) : undefined;
        let cvDownloadedVal = body.cvDownloaded !== undefined ? Boolean(body.cvDownloaded) : undefined;
        let priceVal = body.price;
        let laborIdVal = body.laborID !== undefined ? body.laborID : body.personalInfo?.laborID;
        let videoUrlVal = body.videoUrl;
        let allowVideoVal = body.allowVideo;
        let deployedDateVal = body.deployedDate;
        let quickVideoUrlVal = body.quickVideoUrl;
        delete body.isFlagged;
        delete body.isLocked;
        delete body.cvDownloaded;
        delete body.price;
        delete body.laborID;
        delete body.videoUrl;
        delete body.allowVideo;
        delete body.deployedDate;
        delete body.quickVideoUrl;
        delete body.Youtube_URL;
        delete body.visaDate;
        delete body.registeredById;
        if (body.personalInfo) {
            delete body.personalInfo.price;
            delete body.personalInfo.laborID;
            delete body.personalInfo.registeredById;
        }
        const updateFields = { ...body };
        if (isFlaggedVal !== undefined) {
            updateFields.isFlagged = isFlaggedVal;
            updateFields.flaggedAt = isFlaggedVal ? new Date() : null;
        }
        if (isLockedVal !== undefined)
            updateFields.isLocked = isLockedVal;
        if (cvDownloadedVal !== undefined)
            updateFields.cvDownloaded = cvDownloadedVal;
        if (priceVal !== undefined)
            updateFields.price = priceVal;
        if (laborIdVal !== undefined)
            updateFields.laborID = laborIdVal || null;
        if (allowVideoVal !== undefined)
            updateFields.allowVideo = Boolean(allowVideoVal);
        if (deployedDateVal !== undefined)
            updateFields.deployedDate = deployedDateVal ? new Date(deployedDateVal) : null;
        const [existingPatchRows] = await db_1.pool.query(`SELECT c.passportNumber, c.facePhotoUrl, c.fullBodyPhotoUrl, c.Youtube_URL, c.quickVideoUrl,
              c.visaSelected, c.isRequested, c.visaDate, c.visaOrContractNumber, c.status,
              c.brokerId, c.deploymentCountry, l.name as currentLeaderName
       FROM \`Candidate\` c
       LEFT JOIN \`Broker\` b ON c.brokerId = b.id
       LEFT JOIN \`Leader\` l ON b.leaderId = l.id
       WHERE c.\`id\` = ? LIMIT 1`, [id]);
        const existingBeforePatch = existingPatchRows?.[0];
        const wasVisaSelected = isVisaSelectedFlag(existingBeforePatch?.visaSelected);
        if (isExplicitCancelVisa) {
            updateFields.visaSelected = false;
            updateFields.isRequested = false;
            updateFields.visaOrContractNumber = null;
            updateFields.visaDate = null;
            updateFields.status = body.status || 'pending';
        }
        else if (body.visaSelected === true) {
            updateFields.visaSelected = true;
            updateFields.isRequested = true;
            updateFields.status = body.status || 'visa selected';
            updateFields.visaDate = existingBeforePatch?.visaDate || new Date();
        }
        else if (wasVisaSelected) {
            // Once selected, visaSelected remains true unless explicitly cancelled
            updateFields.visaSelected = true;
            updateFields.isRequested = true;
            if (updateFields.status !== undefined &&
                ['pending', 'available'].includes(String(updateFields.status).toLowerCase())) {
                delete updateFields.status;
            }
            if (updateFields.visaOrContractNumber === null) {
                delete updateFields.visaOrContractNumber;
            }
        }
        let syncedPatchVideoUrl = undefined;
        if (videoUrlVal !== undefined) {
            if (!videoUrlVal) {
                updateFields.videoUrl = null;
                syncedPatchVideoUrl = null;
            }
            else if (typeof videoUrlVal === 'string' && videoUrlVal.startsWith('data:')) {
                const uploadedVid = await (0, upload_1.uploadToLocal)(videoUrlVal, 'videos');
                if (uploadedVid) {
                    updateFields.videoUrl = uploadedVid;
                    updateFields.allowVideo = true;
                    syncedPatchVideoUrl = uploadedVid;
                }
            }
            else {
                const sanitizedVideoUrl = (0, crypto_1.sanitizeIncomingPath)(videoUrlVal);
                if (sanitizedVideoUrl) {
                    updateFields.videoUrl = sanitizedVideoUrl;
                    syncedPatchVideoUrl = sanitizedVideoUrl;
                }
            }
        }
        if (quickVideoUrlVal !== undefined) {
            updateFields.quickVideoUrl = (0, crypto_1.sanitizeIncomingPath)(quickVideoUrlVal) || null;
        }
        if (body.facePhotoUrl) {
            updateFields.facePhotoUrl = await (0, upload_1.uploadToLocal)(body.facePhotoUrl, 'faces');
        }
        if (body.fullBodyPhotoUrl) {
            updateFields.fullBodyPhotoUrl = await (0, upload_1.uploadToLocal)(body.fullBodyPhotoUrl, 'fullbody');
        }
        if (body.passportImageUrl && typeof body.passportImageUrl === 'string' && body.passportImageUrl.startsWith('data:')) {
            updateFields.passportImageUrl = await (0, upload_1.uploadToLocal)(body.passportImageUrl, 'passports');
        }
        if (updateFields.deploymentCountry !== undefined || updateFields.brokerId !== undefined) {
            const nextCountry = updateFields.deploymentCountry !== undefined
                ? (typeof updateFields.deploymentCountry === 'string' && updateFields.deploymentCountry.trim()
                    ? updateFields.deploymentCountry.trim()
                    : null)
                : existingBeforePatch?.deploymentCountry || null;
            if (updateFields.deploymentCountry !== undefined) {
                updateFields.deploymentCountry = nextCountry;
            }
            const prevCountryNorm = String(existingBeforePatch?.deploymentCountry || '').trim().toLowerCase();
            const nextCountryNorm = String(nextCountry || '').trim().toLowerCase();
            const countryChanged = updateFields.deploymentCountry !== undefined && nextCountryNorm !== '' && nextCountryNorm !== prevCountryNorm;
            const requestedBrokerId = updateFields.brokerId || existingBeforePatch?.brokerId || null;
            const brokerChanged = Boolean(updateFields.brokerId && updateFields.brokerId !== existingBeforePatch?.brokerId);
            const currentLeaderUpper = String(existingBeforePatch?.currentLeaderName || '').trim().toUpperCase();
            const isArchivedOldLeader = currentLeaderUpper === 'DAERA OFFICE' ||
                currentLeaderUpper === 'DAIRA OFFICE' ||
                currentLeaderUpper.startsWith('OLD ');
            const isDaera2OrUnassigned = !currentLeaderUpper ||
                currentLeaderUpper === 'DAERA OFFICE 2' ||
                currentLeaderUpper === 'DAIRA OFFICE 2';
            if (nextCountry && requestedBrokerId && (countryChanged || (!isArchivedOldLeader && (brokerChanged || isDaera2OrUnassigned)))) {
                try {
                    const aligned = await (0, leader_sync_1.resolveBrokerForDeploymentCountry)({
                        brokerId: requestedBrokerId,
                        deploymentCountry: nextCountry,
                    });
                    if (aligned?.id) {
                        updateFields.brokerId = aligned.id;
                    }
                }
                catch (alignErr) {
                    console.warn('[CANDIDATE PATCH] Failed to align broker to country leader:', alignErr);
                }
            }
        }
        if (Object.keys(updateFields).length > 0) {
            await db_1.db.update(db_1.candidate).set(updateFields).where((0, drizzle_orm_1.eq)(db_1.candidate.id, id));
        }
        const isFacePhotoChanged = Boolean(updateFields.facePhotoUrl &&
            ((typeof body.facePhotoUrl === 'string' && body.facePhotoUrl.startsWith('data:')) ||
                updateFields.facePhotoUrl !== (existingBeforePatch?.facePhotoUrl || '')));
        const isFullBodyPhotoChanged = Boolean(updateFields.fullBodyPhotoUrl &&
            ((typeof body.fullBodyPhotoUrl === 'string' && body.fullBodyPhotoUrl.startsWith('data:')) ||
                updateFields.fullBodyPhotoUrl !== (existingBeforePatch?.fullBodyPhotoUrl || '')));
        const isNewVideoChanged = Boolean((syncedPatchVideoUrl &&
            syncedPatchVideoUrl !== (existingBeforePatch?.Youtube_URL || '') &&
            syncedPatchVideoUrl !== (existingBeforePatch?.quickVideoUrl || '')) ||
            (updateFields.quickVideoUrl &&
                updateFields.quickVideoUrl !== (existingBeforePatch?.quickVideoUrl || '')));
        const pNum = (existingBeforePatch?.passportNumber || '').trim().toUpperCase();
        if (pNum && (syncedPatchVideoUrl !== undefined || isFacePhotoChanged || isFullBodyPhotoChanged)) {
            const vpSetClauses = [];
            const vpParams = [];
            if (syncedPatchVideoUrl !== undefined) {
                vpSetClauses.push('`videoUrl` = ?');
                vpParams.push(syncedPatchVideoUrl || '');
            }
            if (isFacePhotoChanged && updateFields.facePhotoUrl) {
                vpSetClauses.push('`facePhotoUrl` = ?');
                vpParams.push(updateFields.facePhotoUrl);
            }
            if (isFullBodyPhotoChanged && updateFields.fullBodyPhotoUrl) {
                vpSetClauses.push('`fullBodyPhotoUrl` = ?');
                vpParams.push(updateFields.fullBodyPhotoUrl);
            }
            if (vpSetClauses.length > 0) {
                vpParams.push(pNum);
                await db_1.pool.query(`UPDATE \`UploadedVideoProfile\` SET ${vpSetClauses.join(', ')} WHERE UPPER(TRIM(\`passportNumber\`)) = ?`, vpParams).catch(() => { });
            }
        }
        if (updateFields.facePhotoUrl || updateFields.fullBodyPhotoUrl) {
            try {
                const cvUpdate = {};
                if (updateFields.facePhotoUrl)
                    cvUpdate.facePhotoUrl = updateFields.facePhotoUrl;
                if (updateFields.fullBodyPhotoUrl)
                    cvUpdate.fullBodyPhotoUrl = updateFields.fullBodyPhotoUrl;
                await db_1.db.update(db_1.generatedCv).set(cvUpdate).where((0, drizzle_orm_1.eq)(db_1.generatedCv.candidateId, id));
            }
            catch (_) { }
        }
        // Only move candidate to "New" (DAERA OFFICE 2) when face/full-body photo or video was actually added/changed
        if (isFacePhotoChanged || isFullBodyPhotoChanged || isNewVideoChanged) {
            try {
                await (0, leader_sync_1.checkAndMoveCandidateToDaera2)(id);
            }
            catch (moveErr) {
                console.warn('Failed to move candidate to DAERA OFFICE 2 on PATCH:', moveErr);
            }
        }
        if (cvDownloadedVal === true) {
            await (0, db_healing_1.ensureGeneratedCvTemplateAssignedAtColumn)();
            const existingCVs = await db_1.db.select().from(db_1.generatedCv).where((0, drizzle_orm_1.eq)(db_1.generatedCv.candidateId, id));
            if (existingCVs.length === 0) {
                const [cands] = await db_1.pool.query('SELECT facePhotoUrl, fullBodyPhotoUrl, agency FROM Candidate WHERE id = ? LIMIT 1', [id]);
                const resolvedTemplateId = cands?.[0] ? normalizeTemplateId(cands[0].agency) : null;
                if (cands && cands.length > 0 && resolvedTemplateId) {
                    await db_1.db.insert(db_1.generatedCv).values({
                        candidateId: id,
                        templateId: resolvedTemplateId,
                        facePhotoUrl: cands[0].facePhotoUrl || '',
                        fullBodyPhotoUrl: cands[0].fullBodyPhotoUrl || '',
                        templateAssignedAt: new Date(),
                    });
                }
            }
        }
        const [updatedRows] = await db_1.pool.query('SELECT * FROM Candidate WHERE id = ? LIMIT 1', [id]);
        const updatedRow = updatedRows[0];
        res.json(updatedRow
            ? {
                ...updatedRow,
                visaSelected: isVisaSelectedFlag(updatedRow.visaSelected),
                isRequested: isVisaSelectedFlag(updatedRow.isRequested),
            }
            : null);
    }
    catch (error) {
        console.error('Failed to update candidate:', error);
        res.status(500).json({ error: formatDbError(error) });
    }
});
// DELETE /api/candidates/:id
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await db_1.db.delete(db_1.generatedCv).where((0, drizzle_orm_1.eq)(db_1.generatedCv.candidateId, id)).catch(() => { });
        await db_1.db.delete(db_1.invoice).where((0, drizzle_orm_1.eq)(db_1.invoice.candidateId, id)).catch(() => { });
        await db_1.db.delete(db_1.notification).where((0, drizzle_orm_1.eq)(db_1.notification.candidateId, id)).catch(() => { });
        await db_1.pool.query(`UPDATE \`QuickRegistration\` SET \`promotedCandidateId\` = NULL, \`verificationStatus\` = 'pending' WHERE \`promotedCandidateId\` = ?`, [id]).catch(() => { });
        await db_1.db.delete(db_1.candidate).where((0, drizzle_orm_1.eq)(db_1.candidate.id, id));
        res.json({ success: true });
    }
    catch (error) {
        console.error('Failed to delete candidate:', error);
        res.status(500).json({ error: error?.message || 'Failed to delete candidate' });
    }
});
exports.default = router;
