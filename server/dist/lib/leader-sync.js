"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureAppSettingTable = ensureAppSettingTable;
exports.getDeletedLeaderSettingKey = getDeletedLeaderSettingKey;
exports.isLeaderDeletedFlag = isLeaderDeletedFlag;
exports.setLeaderDeletedFlag = setLeaderDeletedFlag;
exports.getOrCreateDaera2Leader = getOrCreateDaera2Leader;
exports.ensureDefaultDaeraLeadersIfNotDeleted = ensureDefaultDaeraLeadersIfNotDeleted;
exports.getOrCreateDaeraLeaders = getOrCreateDaeraLeaders;
exports.isLegacyOrOldLeaderName = isLegacyOrOldLeaderName;
exports.resolveOrCreateLeaderForCountry = resolveOrCreateLeaderForCountry;
exports.resolveBrokerForDeploymentCountry = resolveBrokerForDeploymentCountry;
exports.findOrCreateBrokerInDaera2ByName = findOrCreateBrokerInDaera2ByName;
exports.ensureBrokerInDaera2 = ensureBrokerInDaera2;
exports.ensureBrokerInDaera1 = ensureBrokerInDaera1;
exports.checkAndMoveCandidateToDaera2 = checkAndMoveCandidateToDaera2;
exports.moveCandidateToDaera1 = moveCandidateToDaera1;
exports.moveCandidatesCategory = moveCandidatesCategory;
exports.moveCandidateToLeader = moveCandidateToLeader;
exports.moveCandidatesToLeader = moveCandidatesToLeader;
exports.rebalanceDaeraOfficeCandidates = rebalanceDaeraOfficeCandidates;
const db_1 = require("../db");
async function ensureAppSettingTable() {
    try {
        await db_1.pool.query(`
      CREATE TABLE IF NOT EXISTS \`AppSetting\` (
        \`key\` VARCHAR(191) NOT NULL,
        \`value\` TEXT NULL,
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`key\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
    }
    catch (_) { }
}
function getDeletedLeaderSettingKey(leaderName) {
    const upper = (leaderName || '').trim().toUpperCase();
    if (upper === 'DAERA OFFICE' || upper === 'DAIRA OFFICE')
        return 'deleted_leader:DAERA_OFFICE';
    if (upper === 'DAERA OFFICE 2' || upper === 'DAIRA OFFICE 2')
        return 'deleted_leader:DAERA_OFFICE_2';
    return null;
}
async function isLeaderDeletedFlag(settingKey) {
    try {
        await ensureAppSettingTable();
        const [rows] = await db_1.pool.query('SELECT `value` FROM `AppSetting` WHERE `key` = ? LIMIT 1', [settingKey]);
        return rows?.[0]?.value === '1';
    }
    catch {
        return false;
    }
}
async function setLeaderDeletedFlag(settingKey, deleted) {
    try {
        await ensureAppSettingTable();
        if (deleted) {
            await db_1.pool.query('INSERT INTO `AppSetting` (`key`, `value`, `updatedAt`) VALUES (?, ?, NOW(3)) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `updatedAt` = NOW(3)', [settingKey, '1']);
        }
        else {
            await db_1.pool.query('DELETE FROM `AppSetting` WHERE `key` = ?', [settingKey]);
        }
    }
    catch (err) {
        console.warn('[LEADER-SYNC] Failed to update deleted leader setting flag:', err);
    }
}
/**
 * Legacy stub retained for import compatibility.
 * No longer auto-creates 'DAERA OFFICE' or 'DAERA OFFICE 2' leaders.
 */
async function getOrCreateDaera2Leader() {
    const [l2Rows] = await db_1.pool.query("SELECT id FROM Leader WHERE UPPER(name) IN ('DAERA OFFICE 2', 'DAIRA OFFICE 2') LIMIT 1");
    return l2Rows?.[0]?.id || null;
}
/**
 * Legacy startup hook — disabled auto-seeding of 'DAERA OFFICE' / 'DAERA OFFICE 2'
 * so renamed or deleted leaders are never recreated automatically.
 */
async function ensureDefaultDaeraLeadersIfNotDeleted() {
    await ensureAppSettingTable();
}
/**
 * Legacy lookup without auto-creating 'DAERA OFFICE' or 'DAERA OFFICE 2'.
 */
async function getOrCreateDaeraLeaders() {
    const [l1Rows] = await db_1.pool.query("SELECT id FROM Leader WHERE UPPER(name) IN ('DAERA OFFICE', 'DAIRA OFFICE') LIMIT 1");
    const daeraLeaderId = l1Rows?.[0]?.id || null;
    const daera2LeaderId = await getOrCreateDaera2Leader();
    return { daeraLeaderId, daera2LeaderId };
}
/**
 * Returns true for legacy/archived leader folders that new country registrations
 * should never be routed into.
 */
function isLegacyOrOldLeaderName(name) {
    const upper = (name || '').trim().toUpperCase();
    if (!upper)
        return false;
    return (upper === 'DAERA OFFICE' ||
        upper === 'DAIRA OFFICE' ||
        upper === 'DAERA OFFICE 2' ||
        upper === 'DAIRA OFFICE 2' ||
        upper === 'OLD' ||
        upper.startsWith('OLD '));
}
function normalizeCountryLeaderToken(val) {
    return (val || '')
        .trim()
        .toUpperCase()
        .replace(/[-_]+/g, ' ')
        .replace(/\s+/g, ' ');
}
/**
 * Matches a deploymentCountry value (e.g. "Saudi Arabia", "saudi-arabia", "Kuwait", "Dubai", "Qatar")
 * to its active Leader folder (e.g. "SAUDI", "KUWAIT", "DUBAI", "QATAR"), ignoring legacy/OLD folders.
 * If no matching active leader exists and autoCreate is true, creates one using the country's name.
 */
async function resolveOrCreateLeaderForCountry(deploymentCountry, autoCreate = true) {
    const rawCountry = typeof deploymentCountry === 'string' ? deploymentCountry.trim() : '';
    if (!rawCountry)
        return null;
    let canonicalName = rawCountry;
    let canonicalId = rawCountry;
    try {
        const [countryRows] = await db_1.pool.query('SELECT `id`, `name` FROM `DeploymentCountry` WHERE LOWER(`id`) = LOWER(?) OR LOWER(TRIM(`name`)) = LOWER(TRIM(?)) LIMIT 1', [rawCountry, rawCountry]);
        if (countryRows && countryRows.length > 0) {
            canonicalId = countryRows[0].id || rawCountry;
            canonicalName = countryRows[0].name || rawCountry;
        }
    }
    catch {
        // DeploymentCountry table may not exist yet; proceed with rawCountry
    }
    const fullToken = normalizeCountryLeaderToken(canonicalName);
    const idToken = normalizeCountryLeaderToken(canonicalId);
    const firstWord = fullToken.split(' ')[0] || '';
    if (!fullToken)
        return null;
    const [leaderRows] = await db_1.pool.query('SELECT id, name FROM Leader ORDER BY createdAt ASC');
    const activeLeaders = (leaderRows || [])
        .filter((l) => l?.id && l?.name && !isLegacyOrOldLeaderName(l.name))
        .map((l) => ({
        id: l.id,
        name: l.name,
        norm: normalizeCountryLeaderToken(l.name),
    }));
    // 1. Exact normalized match (e.g. "Kuwait" -> "KUWAIT", "Dubai" -> "DUBAI")
    let matched = activeLeaders.find((l) => l.norm === fullToken || l.norm === idToken);
    // 2. Country starts with active leader name (e.g. "SAUDI ARABIA" -> "SAUDI")
    if (!matched) {
        matched = activeLeaders.find((l) => l.norm.length >= 4 &&
            (fullToken.startsWith(`${l.norm} `) || idToken.startsWith(`${l.norm} `)));
    }
    // 3. Active leader name starts with full country name (e.g. "SAUDI ARABIA OFFICE")
    if (!matched) {
        matched = activeLeaders.find((l) => l.norm.startsWith(`${fullToken} `) || l.norm.startsWith(`${idToken} `));
    }
    // 4. First word exact match (e.g. "SAUDI" for "Saudi Arabia")
    if (!matched && firstWord.length >= 4) {
        matched = activeLeaders.find((l) => l.norm === firstWord);
    }
    if (matched) {
        return { id: matched.id, name: matched.name };
    }
    if (!autoCreate)
        return null;
    const newLeaderName = canonicalName.trim().toUpperCase();
    const newLeaderId = 'cl' + (0, db_1.generateId)().slice(0, 23);
    try {
        await db_1.pool.query('INSERT INTO Leader (id, name, createdAt) VALUES (?, ?, NOW(3))', [
            newLeaderId,
            newLeaderName,
        ]);
        console.log(`[LEADER-SYNC] Created country leader "${newLeaderName}" (${newLeaderId}) for "${canonicalName}"`);
        return { id: newLeaderId, name: newLeaderName };
    }
    catch (err) {
        // Handle concurrent creation or case-insensitive duplicate name
        const [retryRows] = await db_1.pool.query('SELECT id, name FROM Leader WHERE UPPER(TRIM(name)) = UPPER(TRIM(?)) LIMIT 1', [newLeaderName]);
        if (retryRows && retryRows.length > 0) {
            return { id: retryRows[0].id, name: retryRows[0].name };
        }
        throw err;
    }
}
/**
 * Resolves a broker (by brokerId or brokerName) into the matching active Leader folder
 * for the given deploymentCountry. If the broker does not yet exist under that country's
 * leader, it creates the broker inside that leader (or adopts an unused independent broker).
 */
async function resolveBrokerForDeploymentCountry(params) {
    const rawBrokerId = typeof params.brokerId === 'string' && params.brokerId.trim() ? params.brokerId.trim() : null;
    const rawBrokerName = typeof params.brokerName === 'string' && params.brokerName.trim() ? params.brokerName.trim() : null;
    let sourceRow = null;
    if (rawBrokerId) {
        const [rows] = await db_1.pool.query(`SELECT b.id, b.name, b.leaderId, b.createdAt, b.isLocked, l.name as leaderName
       FROM Broker b
       LEFT JOIN Leader l ON b.leaderId = l.id
       WHERE b.id = ? LIMIT 1`, [rawBrokerId]);
        if (rows && rows.length > 0) {
            sourceRow = rows[0];
        }
    }
    const cleanName = (sourceRow?.name || rawBrokerName || '').trim();
    if (!cleanName)
        return null;
    const brokerIsLocked = sourceRow
        ? sourceRow.isLocked === 1 || sourceRow.isLocked === true
        : Boolean(params.isLocked);
    const targetLeader = await resolveOrCreateLeaderForCountry(params.deploymentCountry, params.autoCreateLeader ?? true);
    if (!targetLeader) {
        if (sourceRow) {
            return {
                id: sourceRow.id,
                name: sourceRow.name,
                leaderId: sourceRow.leaderId || null,
                createdAt: sourceRow.createdAt,
                isLocked: brokerIsLocked,
                leader: sourceRow.leaderId ? { id: sourceRow.leaderId, name: sourceRow.leaderName || '' } : null,
            };
        }
        return await findOrCreateBrokerInDaera2ByName(cleanName, brokerIsLocked);
    }
    // Already under the right country leader
    if (sourceRow && sourceRow.leaderId === targetLeader.id) {
        return {
            id: sourceRow.id,
            name: sourceRow.name,
            leaderId: targetLeader.id,
            createdAt: sourceRow.createdAt,
            isLocked: brokerIsLocked,
            leader: targetLeader,
        };
    }
    // Reuse an existing broker with the same name under the target country leader
    const [existingInLeader] = await db_1.pool.query(`SELECT id, name, leaderId, createdAt, isLocked
     FROM Broker
     WHERE UPPER(TRIM(name)) = UPPER(TRIM(?)) AND leaderId = ?
     LIMIT 1`, [cleanName, targetLeader.id]);
    if (existingInLeader && existingInLeader.length > 0) {
        const row = existingInLeader[0];
        return {
            id: row.id,
            name: row.name,
            leaderId: targetLeader.id,
            createdAt: row.createdAt,
            isLocked: row.isLocked === 1 || row.isLocked === true,
            leader: targetLeader,
        };
    }
    // If the selected broker is a brand-new unused Independent broker (leaderId IS NULL),
    // attach it directly to the country leader instead of leaving an empty Independent duplicate.
    if (sourceRow && !sourceRow.leaderId) {
        try {
            const [candCntRows] = await db_1.pool.query('SELECT COUNT(id) as cnt FROM Candidate WHERE brokerId = ?', [sourceRow.id]);
            const [qrCntRows] = await db_1.pool.query('SELECT COUNT(id) as cnt FROM QuickRegistration WHERE brokerId = ?', [sourceRow.id]);
            const candCnt = Number(candCntRows?.[0]?.cnt || 0);
            const qrCnt = Number(qrCntRows?.[0]?.cnt || 0);
            if (candCnt === 0 && qrCnt === 0) {
                await db_1.pool.query('UPDATE Broker SET leaderId = ? WHERE id = ?', [targetLeader.id, sourceRow.id]);
                console.log(`[LEADER-SYNC] Assigned independent broker "${cleanName}" (${sourceRow.id}) to country leader "${targetLeader.name}"`);
                return {
                    id: sourceRow.id,
                    name: sourceRow.name,
                    leaderId: targetLeader.id,
                    createdAt: sourceRow.createdAt,
                    isLocked: brokerIsLocked,
                    leader: targetLeader,
                };
            }
        }
        catch (_) {
            // Fall through to creating a broker in the target leader
        }
    }
    // Create the broker inside the target country leader
    const newBrokerId = 'cb' + (0, db_1.generateId)().slice(0, 23);
    try {
        await db_1.pool.query('INSERT INTO Broker (id, name, leaderId, createdAt, isLocked) VALUES (?, ?, ?, NOW(3), ?)', [newBrokerId, cleanName, targetLeader.id, brokerIsLocked ? 1 : 0]);
        console.log(`[LEADER-SYNC] Created broker "${cleanName}" (${newBrokerId}) under country leader "${targetLeader.name}"`);
    }
    catch (insertErr) {
        const [retryRows] = await db_1.pool.query(`SELECT id, name, leaderId, createdAt, isLocked
       FROM Broker
       WHERE UPPER(TRIM(name)) = UPPER(TRIM(?)) AND leaderId = ?
       LIMIT 1`, [cleanName, targetLeader.id]);
        if (retryRows && retryRows.length > 0) {
            const row = retryRows[0];
            return {
                id: row.id,
                name: row.name,
                leaderId: targetLeader.id,
                createdAt: row.createdAt,
                isLocked: row.isLocked === 1 || row.isLocked === true,
                leader: targetLeader,
            };
        }
        throw insertErr;
    }
    return {
        id: newBrokerId,
        name: cleanName,
        leaderId: targetLeader.id,
        createdAt: new Date(),
        isLocked: brokerIsLocked,
        leader: targetLeader,
    };
}
/**
 * Finds an existing broker by name (trimmed, case-insensitive, preferring active country leaders
 * and excluding OLD / DAERA OFFICE / DAERA OFFICE 2) or creates an independent broker (leaderId = NULL).
 */
async function findOrCreateBrokerInDaera2ByName(name, isLocked = false) {
    const cleanName = (name || '').trim();
    const [existingRows] = await db_1.pool.query(`SELECT b.id, b.name, b.leaderId, b.createdAt, b.isLocked, l.name as leaderName
     FROM Broker b
     LEFT JOIN Leader l ON b.leaderId = l.id
     WHERE UPPER(TRIM(b.name)) = UPPER(TRIM(?))
     ORDER BY
       CASE
         WHEN l.id IS NOT NULL
           AND UPPER(TRIM(l.name)) NOT IN ('DAERA OFFICE', 'DAIRA OFFICE', 'DAERA OFFICE 2', 'DAIRA OFFICE 2')
           AND UPPER(TRIM(l.name)) NOT LIKE 'OLD %' THEN 3
         WHEN l.id IS NULL THEN 2
         ELSE 1
       END DESC,
       b.createdAt ASC
     LIMIT 1`, [cleanName]);
    if (existingRows && existingRows.length > 0) {
        const row = existingRows[0];
        return {
            id: row.id,
            name: row.name,
            leaderId: row.leaderId || null,
            createdAt: row.createdAt,
            isLocked: row.isLocked === 1 || row.isLocked === true,
            leader: row.leaderId ? { id: row.leaderId, name: row.leaderName || '' } : null,
        };
    }
    const newBrokerId = 'cb' + (0, db_1.generateId)().slice(0, 23);
    try {
        await db_1.pool.query('INSERT INTO Broker (id, name, leaderId, createdAt, isLocked) VALUES (?, ?, NULL, NOW(3), ?)', [newBrokerId, cleanName, isLocked ? 1 : 0]);
    }
    catch (dupErr) {
        const [retryRows] = await db_1.pool.query(`SELECT b.id, b.name, b.leaderId, b.createdAt, b.isLocked, l.name as leaderName
       FROM Broker b
       LEFT JOIN Leader l ON b.leaderId = l.id
       WHERE UPPER(TRIM(b.name)) = UPPER(TRIM(?))
       LIMIT 1`, [cleanName]);
        if (retryRows && retryRows.length > 0) {
            const row = retryRows[0];
            return {
                id: row.id,
                name: row.name,
                leaderId: row.leaderId || null,
                createdAt: row.createdAt,
                isLocked: row.isLocked === 1 || row.isLocked === true,
                leader: row.leaderId ? { id: row.leaderId, name: row.leaderName || '' } : null,
            };
        }
        throw dupErr;
    }
    const [createdRows] = await db_1.pool.query(`SELECT b.id, b.name, b.leaderId, b.createdAt, b.isLocked, l.name as leaderName
     FROM Broker b
     LEFT JOIN Leader l ON b.leaderId = l.id
     WHERE b.id = ? LIMIT 1`, [newBrokerId]);
    const created = createdRows?.[0];
    return {
        id: created?.id || newBrokerId,
        name: created?.name || cleanName,
        leaderId: created?.leaderId || null,
        createdAt: created?.createdAt || new Date(),
        isLocked: created?.isLocked === 1 || created?.isLocked === true,
        leader: created?.leaderId ? { id: created.leaderId, name: created.leaderName || '' } : null,
    };
}
/**
 * Keeps the selected broker under its own assigned leader (never auto-creates or moves to 'DAERA OFFICE 2').
 */
async function ensureBrokerInDaera2(brokerId) {
    return brokerId;
}
/**
 * Keeps the selected broker under its own assigned leader (never auto-creates 'DAERA OFFICE').
 */
async function ensureBrokerInDaera1(brokerId) {
    return brokerId;
}
/**
 * Syncs a candidate's GeneratedCV photo/agency fields when updated,
 * while preserving the candidate's own selected broker and leader (never creates or moves to 'DAERA OFFICE 2').
 */
async function checkAndMoveCandidateToDaera2(candidateId) {
    if (!candidateId)
        return;
    try {
        const [cands] = await db_1.pool.query(`SELECT c.id, c.brokerId, c.job, c.facePhotoUrl, c.fullBodyPhotoUrl, c.Youtube_URL, c.quickVideoUrl, c.agency, c.passportNumber,
              b.name as brokerName
       FROM Candidate c
       LEFT JOIN Broker b ON c.brokerId = b.id
       WHERE c.id = ? LIMIT 1`, [candidateId]);
        if (!cands || cands.length === 0)
            return;
        const cand = cands[0];
        const brokerName = cand.brokerName || 'Independent';
        // 2. Ensure GeneratedCV record exists for non-Calling candidates under their assigned agency
        const isCallingCandidate = brokerName.trim().toUpperCase() === 'CALLING' ||
            (cand.job || '').trim().toUpperCase() === 'CALLING';
        try {
            const [existingCvs] = await db_1.pool.query('SELECT id, templateId FROM GeneratedCV WHERE candidateId = ? LIMIT 1', [candidateId]);
            if (isCallingCandidate) {
                // Never overwrite a Calling candidate's company agency or selected CV template
                if (existingCvs && existingCvs.length > 0) {
                    await db_1.pool.query('UPDATE GeneratedCV SET facePhotoUrl = COALESCE(?, facePhotoUrl), fullBodyPhotoUrl = COALESCE(?, fullBodyPhotoUrl), updatedAt = NOW(3) WHERE candidateId = ?', [cand.facePhotoUrl || null, cand.fullBodyPhotoUrl || null, candidateId]);
                }
                return;
            }
            const validTemplates = ['ussus', 'al-shablan', 'al-shablan-2', 'alm', 'almala', 'arous', 'darbasel', 'dubai-daera', 'kuwait-daera', 'ka7', 'ku2', 'ma', 'ra', 'rs', 'vision'];
            const normalizeTmpl = (val) => {
                if (typeof val !== 'string')
                    return null;
                const clean = val.replace(/^tmpl-/i, '').trim().toLowerCase();
                return validTemplates.includes(clean) ? clean : null;
            };
            let targetAgency = normalizeTmpl(existingCvs?.[0]?.templateId) ||
                normalizeTmpl(cand.agency);
            if (!targetAgency) {
                const [qr] = await db_1.pool.query('SELECT agency FROM QuickRegistration WHERE promotedCandidateId = ? OR UPPER(TRIM(passportNumber)) = UPPER(TRIM(?)) LIMIT 1', [candidateId, cand.passportNumber || '']);
                if (qr && qr.length > 0) {
                    targetAgency = normalizeTmpl(qr[0].agency);
                }
            }
            if (!targetAgency) {
                if (existingCvs && existingCvs.length > 0) {
                    await db_1.pool.query('UPDATE GeneratedCV SET facePhotoUrl = COALESCE(?, facePhotoUrl), fullBodyPhotoUrl = COALESCE(?, fullBodyPhotoUrl), updatedAt = NOW(3) WHERE candidateId = ?', [cand.facePhotoUrl || null, cand.fullBodyPhotoUrl || null, candidateId]);
                }
                // No CV template has been assigned yet; keep Candidate.agency untouched and don't auto-create an 'alm' CV.
                return;
            }
            if (!existingCvs || existingCvs.length === 0) {
                const { ensureGeneratedCvTemplateAssignedAtColumn } = await Promise.resolve().then(() => __importStar(require('./db-healing')));
                await ensureGeneratedCvTemplateAssignedAtColumn();
                const newCvId = 'cv' + (0, db_1.generateId)().slice(0, 23);
                const now = new Date();
                await db_1.pool.query('INSERT INTO GeneratedCV (id, candidateId, templateId, facePhotoUrl, fullBodyPhotoUrl, createdAt, updatedAt, templateAssignedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [newCvId, candidateId, targetAgency, cand.facePhotoUrl || null, cand.fullBodyPhotoUrl || null, now, now, now]);
                console.log(`[LEADER-SYNC] Created GeneratedCV for candidate ${candidateId} under template "${targetAgency}"`);
            }
            else {
                await db_1.pool.query('UPDATE GeneratedCV SET facePhotoUrl = COALESCE(?, facePhotoUrl), fullBodyPhotoUrl = COALESCE(?, fullBodyPhotoUrl), updatedAt = NOW(3) WHERE candidateId = ?', [cand.facePhotoUrl || null, cand.fullBodyPhotoUrl || null, candidateId]);
            }
            // Ensure candidate.agency matches
            await db_1.pool.query('UPDATE Candidate SET agency = ? WHERE id = ?', [targetAgency, candidateId]);
        }
        catch (cvErr) {
            console.warn('[LEADER-SYNC] Error ensuring GeneratedCV:', cvErr);
        }
    }
    catch (err) {
        console.error('[LEADER-SYNC] Error in checkAndMoveCandidateToDaera2:', err);
        throw err;
    }
}
/**
 * Moves a candidate to DAERA OFFICE (the "Old" category).
 */
async function moveCandidateToDaera1(candidateId) {
    if (!candidateId)
        return;
    try {
        const [cands] = await db_1.pool.query(`SELECT c.id, c.brokerId, c.agency, c.passportNumber,
              b.name as brokerName, b.leaderId, b.isLocked,
              l.name as leaderName
       FROM Candidate c
       LEFT JOIN Broker b ON c.brokerId = b.id
       LEFT JOIN Leader l ON b.leaderId = l.id
       WHERE c.id = ? LIMIT 1`, [candidateId]);
        if (!cands || cands.length === 0)
            return;
        const cand = cands[0];
        const [oldLeaderRows] = await db_1.pool.query("SELECT id FROM Leader WHERE UPPER(TRIM(name)) IN ('DAERA OFFICE', 'DAIRA OFFICE') OR UPPER(TRIM(name)) LIKE 'OLD %' LIMIT 1");
        const daeraLeaderId = oldLeaderRows?.[0]?.id || null;
        if (!daeraLeaderId)
            return;
        const currentLeaderName = (cand.leaderName || '').toUpperCase().trim();
        const isAlreadyInD1 = currentLeaderName === 'DAERA OFFICE' ||
            currentLeaderName === 'DAIRA OFFICE' ||
            currentLeaderName.startsWith('OLD ') ||
            cand.leaderId === daeraLeaderId;
        let targetBrokerId = cand.brokerId;
        const currentBrokerId = cand.brokerId;
        const brokerName = cand.brokerName || 'Independent';
        if (!cand.brokerId || !isAlreadyInD1) {
            // Find or create matching broker in DAERA OFFICE
            const [existingBrokerInD1] = await db_1.pool.query(`SELECT id FROM Broker WHERE UPPER(TRIM(name)) = UPPER(TRIM(?)) AND leaderId = ? LIMIT 1`, [brokerName, daeraLeaderId]);
            if (existingBrokerInD1 && existingBrokerInD1.length > 0) {
                targetBrokerId = existingBrokerInD1[0].id;
            }
            else {
                targetBrokerId = 'cb' + (0, db_1.generateId)().slice(0, 23);
                try {
                    await db_1.pool.query('INSERT INTO Broker (id, name, leaderId, createdAt, isLocked) VALUES (?, ?, ?, NOW(3), ?)', [targetBrokerId, brokerName.trim(), daeraLeaderId, cand.isLocked ? 1 : 0]);
                }
                catch (insertErr) {
                    const [byName] = await db_1.pool.query('SELECT id FROM Broker WHERE UPPER(TRIM(name)) = UPPER(TRIM(?)) AND leaderId = ? LIMIT 1', [brokerName, daeraLeaderId]);
                    if (byName && byName.length > 0) {
                        targetBrokerId = byName[0].id;
                    }
                    else {
                        throw insertErr;
                    }
                }
            }
            // Move ONLY THIS candidate to the broker in DAERA OFFICE
            await db_1.pool.query('UPDATE Candidate SET brokerId = ? WHERE id = ?', [targetBrokerId, candidateId]);
            console.log(`[LEADER-SYNC] Moved candidate ${candidateId} to broker "${brokerName}" in DAERA OFFICE (${targetBrokerId})`);
            // Update QuickRegistration if applicable
            try {
                await db_1.pool.query('UPDATE QuickRegistration SET brokerId = ? WHERE promotedCandidateId = ?', [targetBrokerId, candidateId]);
            }
            catch (_) { }
            // Clean up original broker in DAERA OFFICE 2 if now empty
            if (currentBrokerId && currentBrokerId !== targetBrokerId) {
                const [remainingInD2] = await db_1.pool.query('SELECT COUNT(id) as count FROM Candidate WHERE brokerId = ?', [currentBrokerId]);
                if (remainingInD2 && Number(remainingInD2[0]?.count) === 0) {
                    const [qrCount] = await db_1.pool.query('SELECT COUNT(id) as count FROM QuickRegistration WHERE brokerId = ?', [currentBrokerId]);
                    if (!qrCount || Number(qrCount[0]?.count) === 0) {
                        await db_1.pool.query('DELETE FROM Broker WHERE id = ?', [currentBrokerId]);
                        console.log(`[LEADER-SYNC] Cleaned up empty broker "${brokerName}" (${currentBrokerId}) from DAERA OFFICE 2`);
                    }
                }
            }
        }
    }
    catch (err) {
        console.error('[LEADER-SYNC] Error in moveCandidateToDaera1:', err);
        throw err;
    }
}
/**
 * Moves multiple candidates to 'new' (DAERA OFFICE 2) or 'old' (DAERA OFFICE) sequentially
 * to prevent concurrent broker INSERT/DELETE race conditions on the (name, leaderId) index.
 */
async function moveCandidatesCategory(candidateIds, targetCategory) {
    if (!candidateIds || candidateIds.length === 0)
        return [];
    const moveFn = targetCategory === 'new' ? checkAndMoveCandidateToDaera2 : moveCandidateToDaera1;
    const results = [];
    for (const candidateId of candidateIds) {
        try {
            await moveFn(candidateId);
            results.push({ success: true, candidateId });
        }
        catch (err) {
            console.error(`[LEADER-SYNC] Error moving candidate ${candidateId} to ${targetCategory}:`, err);
            results.push({ success: false, candidateId, error: err?.message || String(err) });
        }
    }
    return results;
}
/**
 * Moves a single candidate to the given leader while keeping the candidate's current
 * broker name (reusing a matching broker under that leader or creating one if needed).
 */
async function moveCandidateToLeader(candidateId, targetLeaderId) {
    if (!candidateId)
        throw new Error('Candidate ID is required');
    if (!targetLeaderId)
        throw new Error('Target leader ID is required');
    const [leaderRows] = await db_1.pool.query('SELECT id, name FROM Leader WHERE id = ? LIMIT 1', [targetLeaderId]);
    if (!leaderRows || leaderRows.length === 0) {
        throw new Error('Target leader not found');
    }
    const targetLeader = leaderRows[0];
    const [cands] = await db_1.pool.query(`SELECT c.id, c.brokerId, c.isLocked,
            b.name as brokerName, b.leaderId, b.isLocked as brokerLocked
     FROM Candidate c
     LEFT JOIN Broker b ON c.brokerId = b.id
     WHERE c.id = ? LIMIT 1`, [candidateId]);
    if (!cands || cands.length === 0) {
        throw new Error(`Candidate ${candidateId} not found`);
    }
    const cand = cands[0];
    const brokerName = (cand.brokerName || 'Independent').trim() || 'Independent';
    const isBrokerLocked = cand.brokerLocked === 1 || cand.brokerLocked === true || cand.isLocked === 1 || cand.isLocked === true;
    if (cand.brokerId && cand.leaderId === targetLeaderId) {
        return {
            candidateId,
            targetBrokerId: cand.brokerId,
            brokerName,
            targetLeaderId: targetLeader.id,
            targetLeaderName: targetLeader.name,
        };
    }
    let targetBrokerId;
    const [existingBrokers] = await db_1.pool.query('SELECT id FROM Broker WHERE UPPER(TRIM(name)) = UPPER(TRIM(?)) AND leaderId = ? LIMIT 1', [brokerName, targetLeaderId]);
    if (existingBrokers && existingBrokers.length > 0) {
        targetBrokerId = existingBrokers[0].id;
    }
    else {
        targetBrokerId = 'cb' + (0, db_1.generateId)().slice(0, 23);
        try {
            await db_1.pool.query('INSERT INTO Broker (id, name, leaderId, createdAt, isLocked) VALUES (?, ?, ?, NOW(3), ?)', [targetBrokerId, brokerName, targetLeaderId, isBrokerLocked ? 1 : 0]);
        }
        catch (insertErr) {
            const [byName] = await db_1.pool.query('SELECT id FROM Broker WHERE UPPER(TRIM(name)) = UPPER(TRIM(?)) AND leaderId = ? LIMIT 1', [brokerName, targetLeaderId]);
            if (byName && byName.length > 0) {
                targetBrokerId = byName[0].id;
            }
            else {
                throw insertErr;
            }
        }
    }
    await db_1.pool.query('UPDATE Candidate SET brokerId = ? WHERE id = ?', [targetBrokerId, candidateId]);
    try {
        await db_1.pool.query('UPDATE QuickRegistration SET brokerId = ? WHERE promotedCandidateId = ?', [
            targetBrokerId,
            candidateId,
        ]);
    }
    catch (_) { }
    return {
        candidateId,
        targetBrokerId,
        brokerName,
        targetLeaderId: targetLeader.id,
        targetLeaderName: targetLeader.name,
    };
}
/**
 * Sequentially moves multiple candidates to a specific leader to avoid race conditions
 * on the Broker (name, leaderId) index.
 */
async function moveCandidatesToLeader(candidateIds, targetLeaderId) {
    if (!candidateIds || candidateIds.length === 0) {
        throw new Error('At least one candidateId is required');
    }
    if (!targetLeaderId) {
        throw new Error('Target leaderId is required');
    }
    const [leaderRows] = await db_1.pool.query('SELECT id, name FROM Leader WHERE id = ? LIMIT 1', [targetLeaderId]);
    if (!leaderRows || leaderRows.length === 0) {
        throw new Error('Target leader not found');
    }
    const targetLeader = { id: leaderRows[0].id, name: leaderRows[0].name };
    const results = [];
    for (const candidateId of candidateIds) {
        try {
            const moved = await moveCandidateToLeader(candidateId, targetLeaderId);
            results.push({
                success: true,
                candidateId,
                targetBrokerId: moved.targetBrokerId,
                brokerName: moved.brokerName,
            });
        }
        catch (err) {
            console.error(`[LEADER-SYNC] Error moving candidate ${candidateId} to leader ${targetLeaderId}:`, err);
            results.push({
                success: false,
                candidateId,
                error: err?.message || String(err),
            });
        }
    }
    return { results, targetLeader };
}
/**
 * Legacy rebalancing stub — disabled automatic moving of candidates between DAERA OFFICE leaders
 * so candidates stay under their assigned broker's own leader.
 */
async function rebalanceDaeraOfficeCandidates() {
    return { movedBackCount: 0 };
}
