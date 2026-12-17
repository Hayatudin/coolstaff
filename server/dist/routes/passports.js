"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = require("../db");
const drizzle_orm_1 = require("drizzle-orm");
const upload_1 = require("../lib/upload");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const router = (0, express_1.Router)();
const getNextShelfNo = async (isRegisteredInSystem) => {
    const counterFileName = isRegisteredInSystem
        ? 'passport_shelf_counter.json'
        : 'passport_only_shelf_counter.json';
    const counterFilePath = path_1.default.join(process.cwd(), counterFileName);
    let currentCounter = 0;
    if (fs_1.default.existsSync(counterFilePath)) {
        try {
            const fileData = fs_1.default.readFileSync(counterFilePath, 'utf8');
            const parsed = JSON.parse(fileData);
            if (typeof parsed.counter === 'number') {
                currentCounter = parsed.counter;
            }
        }
        catch (e) {
            console.error(`Error reading ${counterFileName}:`, e);
        }
    }
    try {
        const querySql = isRegisteredInSystem
            ? "SELECT MAX(CAST(shelfNo AS UNSIGNED)) AS maxShelf FROM `Passport` WHERE `shelfNo` REGEXP '^[0-9]+$'"
            : "SELECT MAX(CAST(SUBSTRING(shelfNo, 3) AS UNSIGNED)) AS maxShelf FROM `Passport` WHERE `shelfNo` LIKE 'P-%'";
        const [rows] = await db_1.pool.query(querySql);
        const dbMax = rows[0]?.maxShelf ? Number(rows[0].maxShelf) : 0;
        if (dbMax > currentCounter) {
            currentCounter = dbMax;
        }
    }
    catch (dbErr) {
        console.warn('Could not query max shelfNo from Passport table:', dbErr);
    }
    const nextNum = currentCounter + 1;
    const padded = String(nextNum).padStart(3, '0');
    const shelfNoStr = isRegisteredInSystem ? padded : `P-${padded}`;
    try {
        fs_1.default.writeFileSync(counterFilePath, JSON.stringify({ counter: nextNum }), 'utf8');
    }
    catch (e) {
        console.error(`Error writing ${counterFileName}:`, e);
    }
    return shelfNoStr;
};
const PLACEHOLDER_NAMES = new Set(['', 'PASSPORT ONLY', 'UNREGISTERED', 'UNREGISTERED PASSPORT']);
async function loadSystemRegisteredMap() {
    const registeredMap = new Map();
    const [qrRows] = await db_1.pool.query('SELECT UPPER(TRIM(passportNumber)) AS pNo, surname, givenNames FROM `QuickRegistration` WHERE passportNumber IS NOT NULL AND TRIM(passportNumber) != ""');
    for (const r of qrRows || []) {
        if (!r.pNo)
            continue;
        const fullName = `${r.surname || ''} ${r.givenNames || ''}`.trim().toUpperCase();
        registeredMap.set(r.pNo, { fullName, source: 'quickRegistration' });
    }
    const [candRows] = await db_1.pool.query('SELECT UPPER(TRIM(passportNumber)) AS pNo, surname, givenNames FROM `Candidate` WHERE passportNumber IS NOT NULL AND TRIM(passportNumber) != ""');
    for (const r of candRows || []) {
        if (!r.pNo)
            continue;
        const fullName = `${r.surname || ''} ${r.givenNames || ''}`.trim().toUpperCase();
        registeredMap.set(r.pNo, { fullName, source: 'candidate' });
    }
    return registeredMap;
}
async function lookupSystemPassport(cleanPassportNumber) {
    const [candRows] = await db_1.pool.query('SELECT surname, givenNames FROM `Candidate` WHERE UPPER(TRIM(passportNumber)) = ? LIMIT 1', [cleanPassportNumber]);
    if (candRows && candRows.length > 0) {
        const c = candRows[0];
        return {
            foundInSystem: true,
            source: 'candidate',
            fullName: `${c.surname || ''} ${c.givenNames || ''}`.trim().toUpperCase(),
        };
    }
    const [qrRows] = await db_1.pool.query('SELECT surname, givenNames FROM `QuickRegistration` WHERE UPPER(TRIM(passportNumber)) = ? LIMIT 1', [cleanPassportNumber]);
    if (qrRows && qrRows.length > 0) {
        const q = qrRows[0];
        return {
            foundInSystem: true,
            source: 'quickRegistration',
            fullName: `${q.surname || ''} ${q.givenNames || ''}`.trim().toUpperCase(),
        };
    }
    return { foundInSystem: false, source: null, fullName: '' };
}
// GET /api/passports/lookup/:passportNumber
router.get('/lookup/:passportNumber', async (req, res) => {
    try {
        const cleanPassportNumber = String(req.params.passportNumber || '').trim().toUpperCase();
        if (!cleanPassportNumber) {
            return res.status(400).json({ error: 'Passport number is required' });
        }
        const [existingPassportRows] = await db_1.pool.query('SELECT id, shelfNo, status, fullName FROM `Passport` WHERE UPPER(TRIM(passportNumber)) = ? LIMIT 1', [cleanPassportNumber]);
        const existingPassport = existingPassportRows?.[0] || null;
        const systemInfo = await lookupSystemPassport(cleanPassportNumber);
        res.json({
            alreadyRegisteredPassport: existingPassport
                ? {
                    id: existingPassport.id,
                    shelfNo: existingPassport.shelfNo,
                    status: existingPassport.status,
                    fullName: existingPassport.fullName || systemInfo.fullName || '',
                }
                : null,
            foundInSystem: systemInfo.foundInSystem,
            source: systemInfo.source,
            fullName: systemInfo.fullName,
        });
    }
    catch (error) {
        console.error('Failed to lookup passport:', error);
        res.status(500).json({ error: 'Failed to lookup passport: ' + error.message });
    }
});
// GET /api/passports
router.get('/', async (req, res) => {
    try {
        const [passports, registeredMap] = await Promise.all([
            db_1.db.select().from(db_1.passport).orderBy((0, drizzle_orm_1.desc)(db_1.passport.createdAt)),
            loadSystemRegisteredMap(),
        ]);
        const seenPassportNumbers = new Set();
        const enrichedPassports = [];
        for (const p of passports) {
            const normalizedNumber = String(p.passportNumber || '').trim().toUpperCase();
            if (normalizedNumber && seenPassportNumbers.has(normalizedNumber)) {
                continue;
            }
            if (normalizedNumber) {
                seenPassportNumbers.add(normalizedNumber);
            }
            const regInfo = normalizedNumber ? registeredMap.get(normalizedNumber) : undefined;
            const isRegisteredInSystem = Boolean(regInfo);
            const currentName = String(p.fullName || '').trim();
            const isPlaceholder = PLACEHOLDER_NAMES.has(currentName.toUpperCase());
            const resolvedFullName = !isPlaceholder ? currentName : regInfo?.fullName || '';
            if (isPlaceholder && regInfo?.fullName && regInfo.fullName !== currentName) {
                db_1.pool
                    .query('UPDATE `Passport` SET `fullName` = ? WHERE `id` = ?', [regInfo.fullName, p.id])
                    .catch(() => { });
            }
            enrichedPassports.push({
                ...p,
                passportNumber: normalizedNumber || p.passportNumber,
                fullName: resolvedFullName,
                isRegisteredInSystem,
                registeredSource: regInfo?.source || null,
            });
        }
        res.json(enrichedPassports);
    }
    catch (error) {
        console.error('Failed to fetch passports:', error);
        res.status(500).json({ error: 'Failed to fetch passports: ' + error.message });
    }
});
// POST /api/passports
router.post('/', async (req, res) => {
    try {
        const { passportNumber, fullName, passportImageUrl } = req.body;
        if (!passportNumber || !passportNumber.trim()) {
            return res.status(400).json({ error: 'Passport number is required' });
        }
        const cleanPassportNumber = passportNumber.trim().toUpperCase();
        const [existingRows] = await db_1.pool.query('SELECT id, shelfNo, status FROM `Passport` WHERE UPPER(TRIM(passportNumber)) = ? LIMIT 1', [cleanPassportNumber]);
        if (existingRows && existingRows.length > 0) {
            return res.status(400).json({
                error: `A passport with this Passport Number is already registered (Shelf #${existingRows[0].shelfNo}).`,
            });
        }
        const systemInfo = await lookupSystemPassport(cleanPassportNumber);
        const providedName = typeof fullName === 'string' ? fullName.trim().toUpperCase() : '';
        const cleanFullName = providedName || systemInfo.fullName || '';
        const savedImageUrl = await (0, upload_1.uploadToLocal)(passportImageUrl, 'passports');
        const shelfNo = await getNextShelfNo(systemInfo.foundInSystem);
        const id = 'pp' + (0, db_1.generateId)().slice(0, 23);
        try {
            await db_1.db.insert(db_1.passport).values({
                id,
                shelfNo,
                fullName: cleanFullName,
                passportNumber: cleanPassportNumber,
                passportImageUrl: savedImageUrl,
                status: 'Available',
            });
        }
        catch (dbErr) {
            if (dbErr.code === 'ER_DUP_ENTRY' || dbErr.message?.includes('Duplicate entry')) {
                return res.status(400).json({ error: 'A passport with this Passport Number is already registered.' });
            }
            throw dbErr;
        }
        const [createdPassport] = await db_1.db.select().from(db_1.passport).where((0, drizzle_orm_1.eq)(db_1.passport.id, id));
        res.status(201).json({
            ...createdPassport,
            isRegisteredInSystem: systemInfo.foundInSystem,
            registeredSource: systemInfo.source,
        });
    }
    catch (error) {
        console.error('Failed to create passport:', error);
        res.status(500).json({ error: 'Failed to create passport: ' + error.message });
    }
});
// PATCH /api/passports/:id/taken
router.patch('/:id/taken', async (req, res) => {
    try {
        const { id } = req.params;
        const { takenReason, takenByName, takenByPhone } = req.body;
        if (!takenReason || !['Medical', 'Terminate'].includes(takenReason)) {
            return res.status(400).json({ error: "Invalid or missing 'takenReason'. Must be 'Medical' or 'Terminate'." });
        }
        if (!takenByName || !takenByName.trim()) {
            return res.status(400).json({ error: "Person name who took the passport is required." });
        }
        if (takenReason === 'Terminate' && (!takenByPhone || !takenByPhone.trim())) {
            return res.status(400).json({ error: "Phone number is required for Terminate." });
        }
        const cleanTakerName = takenByName.trim().toUpperCase();
        const cleanTakerPhone = takenByPhone ? takenByPhone.trim() : null;
        await db_1.db.update(db_1.passport).set({
            status: 'PassportTaken',
            takenReason,
            takenByName: cleanTakerName,
            takenByPhone: cleanTakerPhone,
        }).where((0, drizzle_orm_1.eq)(db_1.passport.id, id));
        res.json({ success: true, message: 'Passport marked as taken successfully' });
    }
    catch (error) {
        console.error('Failed to mark passport as taken:', error);
        res.status(500).json({ error: 'Failed to update passport: ' + error.message });
    }
});
// PATCH /api/passports/:id/return
router.patch('/:id/return', async (req, res) => {
    try {
        const { id } = req.params;
        await db_1.db.update(db_1.passport).set({
            status: 'Available',
            takenReason: null,
            takenByName: null,
            takenByPhone: null,
        }).where((0, drizzle_orm_1.eq)(db_1.passport.id, id));
        res.json({ success: true, message: 'Passport returned to available successfully' });
    }
    catch (error) {
        console.error('Failed to return passport:', error);
        res.status(500).json({ error: 'Failed to return passport: ' + error.message });
    }
});
// DELETE /api/passports/:id
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await db_1.db.delete(db_1.passport).where((0, drizzle_orm_1.eq)(db_1.passport.id, id));
        res.json({ success: true, message: 'Passport deleted successfully' });
    }
    catch (error) {
        console.error('Failed to delete passport:', error);
        res.status(500).json({ error: 'Failed to delete passport: ' + error.message });
    }
});
exports.default = router;
