import { Router, Request, Response } from 'express';
import { db, pool, passport as passportTable, generateId } from '../db';
import { eq, desc } from 'drizzle-orm';
import { uploadToLocal } from '../lib/upload';
import fs from 'fs';
import path from 'path';

const router = Router();

let passportBrokerColEnsured = false;
let passportBrokerColPromise: Promise<void> | null = null;

async function ensurePassportBrokerColumn(): Promise<void> {
  if (passportBrokerColEnsured) return;
  if (!passportBrokerColPromise) {
    passportBrokerColPromise = (async () => {
      try {
        await pool.query('ALTER TABLE `Passport` ADD COLUMN `brokerName` VARCHAR(255) NULL');
      } catch (_) {
        // Ignore duplicate column error if already present
      }
      passportBrokerColEnsured = true;
    })().finally(() => {
      passportBrokerColPromise = null;
    });
  }
  await passportBrokerColPromise;
}

const getNextShelfNo = async (isRegisteredInSystem: boolean): Promise<string> => {
  const counterFileName = isRegisteredInSystem
    ? 'passport_shelf_counter.json'
    : 'passport_only_shelf_counter.json';
  const counterFilePath = path.join(process.cwd(), counterFileName);
  let currentCounter = 0;

  if (fs.existsSync(counterFilePath)) {
    try {
      const fileData = fs.readFileSync(counterFilePath, 'utf8');
      const parsed = JSON.parse(fileData);
      if (typeof parsed.counter === 'number') {
        currentCounter = parsed.counter;
      }
    } catch (e) {
      console.error(`Error reading ${counterFileName}:`, e);
    }
  }

  try {
    const querySql = isRegisteredInSystem
      ? "SELECT MAX(CAST(shelfNo AS UNSIGNED)) AS maxShelf FROM `Passport` WHERE `shelfNo` REGEXP '^[0-9]{1,4}$'"
      : "SELECT MAX(CASE WHEN `shelfNo` LIKE 'P-%' THEN CAST(SUBSTRING(`shelfNo`, 3) AS UNSIGNED) WHEN `shelfNo` REGEXP '^[0-9]{5,}$' THEN CAST(`shelfNo` AS UNSIGNED) ELSE 0 END) AS maxShelf FROM `Passport`";
    const [rows]: any = await pool.query(querySql);
    const dbMax = rows[0]?.maxShelf ? Number(rows[0].maxShelf) : 0;
    if (dbMax > currentCounter) {
      currentCounter = dbMax;
    }
  } catch (dbErr) {
    console.warn('Could not query max shelfNo from Passport table:', dbErr);
  }

  const nextNum = currentCounter + 1;
  const shelfNoStr = isRegisteredInSystem
    ? String(nextNum).padStart(3, '0')
    : String(nextNum).padStart(5, '0');

  try {
    fs.writeFileSync(counterFilePath, JSON.stringify({ counter: nextNum }), 'utf8');
  } catch (e) {
    console.error(`Error writing ${counterFileName}:`, e);
  }

  return shelfNoStr;
};

const PLACEHOLDER_NAMES = new Set(['', 'PASSPORT ONLY', 'UNREGISTERED', 'UNREGISTERED PASSPORT']);

async function loadSystemRegisteredMap(): Promise<{
  registeredMap: Map<string, { fullName: string; brokerName: string; source: 'candidate' }>;
  quickBrokerMap: Map<string, string>;
}> {
  const registeredMap = new Map<string, { fullName: string; brokerName: string; source: 'candidate' }>();
  const quickBrokerMap = new Map<string, string>();

  // Only check the Candidate table for system registration (QuickRegistration pending records stay in Passport Only)
  const [[candRows], [qrRows]]: any = await Promise.all([
    pool.query(
      `SELECT UPPER(TRIM(c.passportNumber)) AS pNo, c.surname, c.givenNames, b.name AS brokerName
       FROM \`Candidate\` c
       LEFT JOIN \`Broker\` b ON c.brokerId = b.id
       WHERE c.passportNumber IS NOT NULL AND TRIM(c.passportNumber) != ""`
    ),
    pool.query(
      `SELECT UPPER(TRIM(qr.passportNumber)) AS pNo, b.name AS brokerName
       FROM \`QuickRegistration\` qr
       LEFT JOIN \`Broker\` b ON qr.brokerId = b.id
       WHERE qr.passportNumber IS NOT NULL AND TRIM(qr.passportNumber) != "" AND b.name IS NOT NULL AND TRIM(b.name) != ""`
    ).catch(() => [[]]),
  ]);

  for (const r of candRows || []) {
    if (!r.pNo) continue;
    const fullName = `${r.surname || ''} ${r.givenNames || ''}`.trim().toUpperCase();
    const brokerName = String(r.brokerName || '').trim();
    registeredMap.set(r.pNo, { fullName, brokerName, source: 'candidate' });
  }

  for (const r of qrRows || []) {
    if (!r.pNo || !r.brokerName) continue;
    quickBrokerMap.set(r.pNo, String(r.brokerName).trim());
  }

  return { registeredMap, quickBrokerMap };
}

async function lookupSystemPassport(cleanPassportNumber: string): Promise<{
  foundInSystem: boolean;
  source: 'candidate' | null;
  fullName: string;
  brokerName: string;
}> {
  const [candRows]: any = await pool.query(
    `SELECT c.surname, c.givenNames, b.name AS brokerName
     FROM \`Candidate\` c
     LEFT JOIN \`Broker\` b ON c.brokerId = b.id
     WHERE UPPER(TRIM(c.passportNumber)) = ? LIMIT 1`,
    [cleanPassportNumber]
  );
  if (candRows && candRows.length > 0) {
    const c = candRows[0];
    return {
      foundInSystem: true,
      source: 'candidate',
      fullName: `${c.surname || ''} ${c.givenNames || ''}`.trim().toUpperCase(),
      brokerName: String(c.brokerName || '').trim(),
    };
  }

  // Not in Candidate table (Passport Only), but still check QuickRegistration for broker autofill convenience
  try {
    const [qrRows]: any = await pool.query(
      `SELECT b.name AS brokerName
       FROM \`QuickRegistration\` qr
       LEFT JOIN \`Broker\` b ON qr.brokerId = b.id
       WHERE UPPER(TRIM(qr.passportNumber)) = ?
       ORDER BY qr.createdAt DESC LIMIT 1`,
      [cleanPassportNumber]
    );
    if (qrRows && qrRows.length > 0 && qrRows[0].brokerName) {
      return {
        foundInSystem: false,
        source: null,
        fullName: '',
        brokerName: String(qrRows[0].brokerName).trim(),
      };
    }
  } catch (_) {}

  return { foundInSystem: false, source: null, fullName: '', brokerName: '' };
}

// GET /api/passports/lookup/:passportNumber
router.get('/lookup/:passportNumber', async (req: Request, res: Response) => {
  try {
    await ensurePassportBrokerColumn();
    const cleanPassportNumber = String(req.params.passportNumber || '').trim().toUpperCase();
    if (!cleanPassportNumber) {
      return res.status(400).json({ error: 'Passport number is required' });
    }

    const [existingPassportRows]: any = await pool.query(
      'SELECT id, shelfNo, status, fullName, brokerName FROM `Passport` WHERE UPPER(TRIM(passportNumber)) = ? LIMIT 1',
      [cleanPassportNumber]
    );
    const existingPassport = existingPassportRows?.[0] || null;
    const systemInfo = await lookupSystemPassport(cleanPassportNumber);

    res.json({
      alreadyRegisteredPassport: existingPassport
        ? {
            id: existingPassport.id,
            shelfNo: existingPassport.shelfNo,
            status: existingPassport.status,
            fullName: existingPassport.fullName || systemInfo.fullName || '',
            brokerName: existingPassport.brokerName || systemInfo.brokerName || '',
          }
        : null,
      foundInSystem: systemInfo.foundInSystem,
      source: systemInfo.source,
      fullName: systemInfo.fullName,
      brokerName: systemInfo.brokerName,
    });
  } catch (error: any) {
    console.error('Failed to lookup passport:', error);
    res.status(500).json({ error: 'Failed to lookup passport: ' + error.message });
  }
});

// GET /api/passports
router.get('/', async (req: Request, res: Response) => {
  try {
    await ensurePassportBrokerColumn();
    const [passports, { registeredMap, quickBrokerMap }] = await Promise.all([
      db.select().from(passportTable).orderBy(desc(passportTable.createdAt)),
      loadSystemRegisteredMap(),
    ]);

    const seenPassportNumbers = new Set<string>();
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
      const resolvedFullName =
        !isPlaceholder ? currentName : regInfo?.fullName || '';

      const storedBroker = String(p.brokerName || '').trim();
      const fallbackBroker = regInfo?.brokerName || (normalizedNumber ? quickBrokerMap.get(normalizedNumber) || '' : '');
      const resolvedBrokerName = storedBroker || fallbackBroker || null;

      if (isPlaceholder && regInfo?.fullName && regInfo.fullName !== currentName) {
        pool
          .query('UPDATE `Passport` SET `fullName` = ? WHERE `id` = ?', [regInfo.fullName, p.id])
          .catch(() => {});
      }

      enrichedPassports.push({
        ...p,
        passportNumber: normalizedNumber || p.passportNumber,
        fullName: resolvedFullName,
        brokerName: resolvedBrokerName,
        isRegisteredInSystem,
        registeredSource: regInfo?.source || null,
      });
    }

    res.json(enrichedPassports);
  } catch (error: any) {
    console.error('Failed to fetch passports:', error);
    res.status(500).json({ error: 'Failed to fetch passports: ' + error.message });
  }
});

// POST /api/passports
router.post('/', async (req: Request, res: Response) => {
  try {
    await ensurePassportBrokerColumn();
    const { passportNumber, fullName, passportImageUrl, brokerName } = req.body;

    if (!passportNumber || !passportNumber.trim()) {
      return res.status(400).json({ error: 'Passport number is required' });
    }

    const cleanBrokerName = typeof brokerName === 'string' ? brokerName.trim() : '';
    if (!cleanBrokerName) {
      return res.status(400).json({ error: 'Broker is required' });
    }

    const cleanPassportNumber = passportNumber.trim().toUpperCase();

    const [existingRows]: any = await pool.query(
      'SELECT id, shelfNo, status FROM `Passport` WHERE UPPER(TRIM(passportNumber)) = ? LIMIT 1',
      [cleanPassportNumber]
    );
    if (existingRows && existingRows.length > 0) {
      return res.status(400).json({
        error: `A passport with this Passport Number is already registered (Shelf #${existingRows[0].shelfNo}).`,
      });
    }

    const systemInfo = await lookupSystemPassport(cleanPassportNumber);
    const providedName = typeof fullName === 'string' ? fullName.trim().toUpperCase() : '';
    const cleanFullName = providedName || systemInfo.fullName || '';

    const savedImageUrl = await uploadToLocal(passportImageUrl, 'passports');
    const shelfNo = await getNextShelfNo(systemInfo.foundInSystem);
    const id = 'pp' + generateId().slice(0, 23);

    try {
      await db.insert(passportTable).values({
        id,
        shelfNo,
        fullName: cleanFullName,
        passportNumber: cleanPassportNumber,
        brokerName: cleanBrokerName,
        passportImageUrl: savedImageUrl,
        status: 'Available',
      });
    } catch (dbErr: any) {
      if (dbErr.code === 'ER_DUP_ENTRY' || dbErr.message?.includes('Duplicate entry')) {
        return res.status(400).json({ error: 'A passport with this Passport Number is already registered.' });
      }
      throw dbErr;
    }

    const [createdPassport] = await db.select().from(passportTable).where(eq(passportTable.id, id));
    res.status(201).json({
      ...createdPassport,
      isRegisteredInSystem: systemInfo.foundInSystem,
      registeredSource: systemInfo.source,
    });
  } catch (error: any) {
    console.error('Failed to create passport:', error);
    res.status(500).json({ error: 'Failed to create passport: ' + error.message });
  }
});

// PATCH / POST /api/passports/:id/broker
const handleUpdatePassportBroker = async (req: Request, res: Response) => {
  try {
    await ensurePassportBrokerColumn();
    const { id } = req.params;
    const cleanBrokerName = typeof req.body?.brokerName === 'string' ? req.body.brokerName.trim() : '';
    if (!cleanBrokerName) {
      return res.status(400).json({ error: 'Broker name is required.' });
    }

    const [existing]: any = await pool.query('SELECT id FROM `Passport` WHERE `id` = ? LIMIT 1', [id]);
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Passport record not found.' });
    }

    await pool.query('UPDATE `Passport` SET `brokerName` = ?, `updatedAt` = NOW() WHERE `id` = ?', [
      cleanBrokerName,
      id,
    ]);

    res.json({ success: true, id, brokerName: cleanBrokerName });
  } catch (error: any) {
    console.error('Failed to update passport broker:', error);
    res.status(500).json({ error: 'Failed to update broker: ' + error.message });
  }
};

router.patch('/:id/broker', handleUpdatePassportBroker);
router.post('/:id/broker', handleUpdatePassportBroker);

// PATCH /api/passports/:id/taken
router.patch('/:id/taken', async (req: Request, res: Response) => {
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

    await db.update(passportTable).set({
      status: 'PassportTaken',
      takenReason,
      takenByName: cleanTakerName,
      takenByPhone: cleanTakerPhone,
    }).where(eq(passportTable.id, id));

    res.json({ success: true, message: 'Passport marked as taken successfully' });
  } catch (error: any) {
    console.error('Failed to mark passport as taken:', error);
    res.status(500).json({ error: 'Failed to update passport: ' + error.message });
  }
});

// PATCH /api/passports/:id/return
router.patch('/:id/return', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    await db.update(passportTable).set({
      status: 'Available',
      takenReason: null,
      takenByName: null,
      takenByPhone: null,
    }).where(eq(passportTable.id, id));

    res.json({ success: true, message: 'Passport returned to available successfully' });
  } catch (error: any) {
    console.error('Failed to return passport:', error);
    res.status(500).json({ error: 'Failed to return passport: ' + error.message });
  }
});

// DELETE /api/passports/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    await db.delete(passportTable).where(eq(passportTable.id, id));

    res.json({ success: true, message: 'Passport deleted successfully' });
  } catch (error: any) {
    console.error('Failed to delete passport:', error);
    res.status(500).json({ error: 'Failed to delete passport: ' + error.message });
  }
});

export default router;
