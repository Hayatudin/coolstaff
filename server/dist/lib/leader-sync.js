"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureAppSettingTable = ensureAppSettingTable;
exports.getDeletedLeaderSettingKey = getDeletedLeaderSettingKey;
exports.isLeaderDeletedFlag = isLeaderDeletedFlag;
exports.setLeaderDeletedFlag = setLeaderDeletedFlag;
exports.getOrCreateDaera2Leader = getOrCreateDaera2Leader;
exports.ensureDefaultDaeraLeadersIfNotDeleted = ensureDefaultDaeraLeadersIfNotDeleted;
exports.getOrCreateDaeraLeaders = getOrCreateDaeraLeaders;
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
 * Ensures 'DAERA OFFICE 2' leader exists without recreating 'DAERA OFFICE' if an admin deleted it.
 */
async function getOrCreateDaera2Leader() {
    const [l2Rows] = await db_1.pool.query("SELECT id FROM Leader WHERE UPPER(name) IN ('DAERA OFFICE 2', 'DAIRA OFFICE 2') LIMIT 1");
    if (l2Rows?.[0]?.id) {
        return l2Rows[0].id;
    }
    const daera2LeaderId = 'cl' + (0, db_1.generateId)().slice(0, 23);
    await db_1.pool.query("INSERT INTO Leader (id, name, createdAt) VALUES (?, 'DAERA OFFICE 2', NOW(3))", [daera2LeaderId]);
    return daera2LeaderId;
}
/**
 * Called on startup: only seeds DAERA OFFICE / DAERA OFFICE 2 if they were not explicitly deleted.
 */
async function ensureDefaultDaeraLeadersIfNotDeleted() {
    const isD1Deleted = await isLeaderDeletedFlag('deleted_leader:DAERA_OFFICE');
    if (!isD1Deleted) {
        const [l1Rows] = await db_1.pool.query("SELECT id FROM Leader WHERE UPPER(name) IN ('DAERA OFFICE', 'DAIRA OFFICE') LIMIT 1");
        if (!l1Rows?.[0]?.id) {
            const daeraLeaderId = 'cl' + (0, db_1.generateId)().slice(0, 23);
            await db_1.pool.query("INSERT INTO Leader (id, name, createdAt) VALUES (?, 'DAERA OFFICE', NOW(3))", [daeraLeaderId]);
        }
    }
    const isD2Deleted = await isLeaderDeletedFlag('deleted_leader:DAERA_OFFICE_2');
    if (!isD2Deleted) {
        const [l2Rows] = await db_1.pool.query("SELECT id FROM Leader WHERE UPPER(name) IN ('DAERA OFFICE 2', 'DAIRA OFFICE 2') LIMIT 1");
        if (!l2Rows?.[0]?.id) {
            const daera2LeaderId = 'cl' + (0, db_1.generateId)().slice(0, 23);
            await db_1.pool.query("INSERT INTO Leader (id, name, createdAt) VALUES (?, 'DAERA OFFICE 2', NOW(3))", [daera2LeaderId]);
        }
    }
}
/**
 * Ensures that both 'DAERA OFFICE' and 'DAERA OFFICE 2' leaders exist in the database.
 */
async function getOrCreateDaeraLeaders() {
    // 1. Leader: DAERA OFFICE
    const [l1Rows] = await db_1.pool.query("SELECT id FROM Leader WHERE UPPER(name) IN ('DAERA OFFICE', 'DAIRA OFFICE') LIMIT 1");
    let daeraLeaderId = l1Rows?.[0]?.id;
    if (!daeraLeaderId) {
        daeraLeaderId = 'cl' + (0, db_1.generateId)().slice(0, 23);
        await db_1.pool.query("INSERT INTO Leader (id, name, createdAt) VALUES (?, 'DAERA OFFICE', NOW(3))", [daeraLeaderId]);
    }
    // 2. Leader: DAERA OFFICE 2
    const daera2LeaderId = await getOrCreateDaera2Leader();
    return { daeraLeaderId, daera2LeaderId };
}
/**
 * Finds an existing broker by name (trimmed, case-insensitive) under 'DAERA OFFICE 2'
 * or creates one under 'DAERA OFFICE 2' if it does not exist yet.
 */
async function findOrCreateBrokerInDaera2ByName(name, isLocked = false) {
    const cleanName = (name || '').trim();
    const daera2LeaderId = await getOrCreateDaera2Leader();
    const [existingRows] = await db_1.pool.query(`SELECT b.id, b.name, b.leaderId, b.createdAt, b.isLocked, l.name as leaderName
     FROM Broker b
     JOIN Leader l ON b.leaderId = l.id
     WHERE UPPER(TRIM(b.name)) = UPPER(TRIM(?))
       AND (b.leaderId = ? OR UPPER(TRIM(l.name)) IN ('DAERA OFFICE 2', 'DAIRA OFFICE 2'))
     ORDER BY (b.leaderId = ?) DESC, b.createdAt ASC
     LIMIT 1`, [cleanName, daera2LeaderId, daera2LeaderId]);
    if (existingRows && existingRows.length > 0) {
        const row = existingRows[0];
        return {
            id: row.id,
            name: row.name,
            leaderId: row.leaderId,
            createdAt: row.createdAt,
            isLocked: row.isLocked === 1 || row.isLocked === true,
            leader: { id: row.leaderId, name: row.leaderName || 'DAERA OFFICE 2' },
        };
    }
    const newBrokerId = 'cb' + (0, db_1.generateId)().slice(0, 23);
    try {
        await db_1.pool.query('INSERT INTO Broker (id, name, leaderId, createdAt, isLocked) VALUES (?, ?, ?, NOW(3), ?)', [newBrokerId, cleanName, daera2LeaderId, isLocked ? 1 : 0]);
    }
    catch (dupErr) {
        const [retryRows] = await db_1.pool.query(`SELECT b.id, b.name, b.leaderId, b.createdAt, b.isLocked, l.name as leaderName
       FROM Broker b
       JOIN Leader l ON b.leaderId = l.id
       WHERE UPPER(TRIM(b.name)) = UPPER(TRIM(?))
         AND (b.leaderId = ? OR UPPER(TRIM(l.name)) IN ('DAERA OFFICE 2', 'DAIRA OFFICE 2'))
       LIMIT 1`, [cleanName, daera2LeaderId]);
        if (retryRows && retryRows.length > 0) {
            const row = retryRows[0];
            return {
                id: row.id,
                name: row.name,
                leaderId: row.leaderId,
                createdAt: row.createdAt,
                isLocked: row.isLocked === 1 || row.isLocked === true,
                leader: { id: row.leaderId, name: row.leaderName || 'DAERA OFFICE 2' },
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
        leaderId: created?.leaderId || daera2LeaderId,
        createdAt: created?.createdAt || new Date(),
        isLocked: created?.isLocked === 1 || created?.isLocked === true,
        leader: { id: created?.leaderId || daera2LeaderId, name: created?.leaderName || 'DAERA OFFICE 2' },
    };
}
/**
 * Ensures that for newly registered candidates (or during quick registration),
 * the candidate's broker belongs to 'DAERA OFFICE 2' (the 'new' category).
 * If a matching broker already exists in DAERA OFFICE 2, reuses it without duplicating;
 * otherwise creates it in DAERA OFFICE 2.
 */
async function ensureBrokerInDaera2(brokerId) {
    if (!brokerId)
        return brokerId;
    try {
        const daera2LeaderId = await getOrCreateDaera2Leader();
        const [bRows] = await db_1.pool.query(`SELECT b.id, b.name, b.leaderId, b.isLocked, l.name as leaderName
       FROM Broker b
       LEFT JOIN Leader l ON b.leaderId = l.id
       WHERE b.id = ? LIMIT 1`, [brokerId]);
        if (!bRows || bRows.length === 0)
            return brokerId;
        const b = bRows[0];
        const currentLeaderName = (b.leaderName || '').trim().toUpperCase();
        // If broker is already in DAERA OFFICE 2, return directly
        if (b.leaderId === daera2LeaderId ||
            currentLeaderName === 'DAERA OFFICE 2' ||
            currentLeaderName === 'DAIRA OFFICE 2') {
            return brokerId;
        }
        // Reuse existing matching broker in DAERA OFFICE 2 or create one there
        const targetBroker = await findOrCreateBrokerInDaera2ByName(b.name || '', b.isLocked === 1 || b.isLocked === true);
        return targetBroker.id;
    }
    catch (e) {
        console.warn('[LEADER-SYNC] Failed to ensure broker in DAERA OFFICE 2:', e);
        return brokerId;
    }
}
/**
 * Ensures that a broker belongs to 'DAERA OFFICE' (for legacy backward compatibility).
 */
async function ensureBrokerInDaera1(brokerId) {
    if (!brokerId)
        return brokerId;
    try {
        const { daeraLeaderId, daera2LeaderId } = await getOrCreateDaeraLeaders();
        const [bRows] = await db_1.pool.query('SELECT id, name, leaderId, isLocked FROM Broker WHERE id = ? LIMIT 1', [brokerId]);
        if (!bRows || bRows.length === 0)
            return brokerId;
        const b = bRows[0];
        if (!b.leaderId) {
            await db_1.pool.query('UPDATE Broker SET leaderId = ? WHERE id = ?', [daeraLeaderId, brokerId]);
            return brokerId;
        }
        if (b.leaderId === daera2LeaderId) {
            const [d1Brokers] = await db_1.pool.query('SELECT id FROM Broker WHERE UPPER(name) = UPPER(?) AND leaderId = ? LIMIT 1', [b.name, daeraLeaderId]);
            if (d1Brokers && d1Brokers.length > 0) {
                return d1Brokers[0].id;
            }
            else {
                const newD1BrokerId = 'cb' + (0, db_1.generateId)().slice(0, 23);
                try {
                    await db_1.pool.query('INSERT INTO Broker (id, name, leaderId, createdAt, isLocked) VALUES (?, ?, ?, NOW(3), ?)', [newD1BrokerId, b.name, daeraLeaderId, b.isLocked ? 1 : 0]);
                    return newD1BrokerId;
                }
                catch (dupErr) {
                    return brokerId;
                }
            }
        }
        return brokerId;
    }
    catch (e) {
        console.warn('[LEADER-SYNC] Failed to ensure broker in DAERA OFFICE:', e);
        return brokerId;
    }
}
/**
 * Moves a candidate to DAERA OFFICE 2 (the "New" category) and ensures their
 * GeneratedCV record is present under their assigned agency.
 */
async function checkAndMoveCandidateToDaera2(candidateId) {
    if (!candidateId)
        return;
    try {
        // 1. Fetch candidate with broker and leader details
        const [cands] = await db_1.pool.query(`SELECT c.id, c.brokerId, c.job, c.facePhotoUrl, c.fullBodyPhotoUrl, c.Youtube_URL, c.quickVideoUrl, c.agency, c.passportNumber,
              b.name as brokerName, b.leaderId, b.isLocked,
              l.name as leaderName
       FROM Candidate c
       LEFT JOIN Broker b ON c.brokerId = b.id
       LEFT JOIN Leader l ON b.leaderId = l.id
       WHERE c.id = ? LIMIT 1`, [candidateId]);
        if (!cands || cands.length === 0)
            return;
        const cand = cands[0];
        const daera2LeaderId = await getOrCreateDaera2Leader();
        const currentLeaderName = (cand.leaderName || '').toUpperCase().trim();
        const isAlreadyInD2 = currentLeaderName === 'DAERA OFFICE 2' || currentLeaderName === 'DAIRA OFFICE 2' || cand.leaderId === daera2LeaderId;
        let targetBrokerId = cand.brokerId;
        const currentBrokerId = cand.brokerId;
        const brokerName = cand.brokerName || 'Independent';
        if (!cand.brokerId || !isAlreadyInD2) {
            // Find or create matching broker in DAERA OFFICE 2
            const [existingBrokerInD2] = await db_1.pool.query(`SELECT id FROM Broker WHERE UPPER(TRIM(name)) = UPPER(TRIM(?)) AND leaderId = ? LIMIT 1`, [brokerName, daera2LeaderId]);
            if (existingBrokerInD2 && existingBrokerInD2.length > 0) {
                targetBrokerId = existingBrokerInD2[0].id;
            }
            else {
                targetBrokerId = 'cb' + (0, db_1.generateId)().slice(0, 23);
                try {
                    await db_1.pool.query('INSERT INTO Broker (id, name, leaderId, createdAt, isLocked) VALUES (?, ?, ?, NOW(3), ?)', [targetBrokerId, brokerName.trim(), daera2LeaderId, cand.isLocked ? 1 : 0]);
                }
                catch (insertErr) {
                    const [byName] = await db_1.pool.query('SELECT id FROM Broker WHERE UPPER(TRIM(name)) = UPPER(TRIM(?)) AND leaderId = ? LIMIT 1', [brokerName, daera2LeaderId]);
                    if (byName && byName.length > 0) {
                        targetBrokerId = byName[0].id;
                    }
                    else {
                        throw insertErr;
                    }
                }
            }
            // Move ONLY THIS candidate to the broker in DAERA OFFICE 2
            await db_1.pool.query('UPDATE Candidate SET brokerId = ? WHERE id = ?', [targetBrokerId, candidateId]);
            console.log(`[LEADER-SYNC] Moved candidate ${candidateId} to broker "${brokerName}" in DAERA OFFICE 2 (${targetBrokerId})`);
            // Update QuickRegistration if applicable
            try {
                await db_1.pool.query('UPDATE QuickRegistration SET brokerId = ? WHERE promotedCandidateId = ?', [targetBrokerId, candidateId]);
            }
            catch (_) { }
            // Clean up original broker in DAERA OFFICE if now empty
            if (currentBrokerId && currentBrokerId !== targetBrokerId) {
                const [remainingInOld] = await db_1.pool.query('SELECT COUNT(id) as count FROM Candidate WHERE brokerId = ?', [currentBrokerId]);
                if (remainingInOld && Number(remainingInOld[0]?.count) === 0) {
                    if (targetBrokerId) {
                        try {
                            await db_1.pool.query('UPDATE QuickRegistration SET brokerId = ? WHERE brokerId = ?', [targetBrokerId, currentBrokerId]);
                        }
                        catch (_) { }
                    }
                    const [qrCount] = await db_1.pool.query('SELECT COUNT(id) as count FROM QuickRegistration WHERE brokerId = ?', [currentBrokerId]);
                    if (!qrCount || Number(qrCount[0]?.count) === 0) {
                        await db_1.pool.query('DELETE FROM Broker WHERE id = ?', [currentBrokerId]);
                        console.log(`[LEADER-SYNC] Cleaned up empty broker "${brokerName}" (${currentBrokerId}) from DAERA OFFICE`);
                    }
                }
            }
        }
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
            const validTemplates = ['ussus', 'al-shablan', 'alm', 'almala', 'arous', 'darbasel', 'kuwait-daera', 'ka7', 'ku2', 'ma', 'ra', 'vision'];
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
                const newCvId = 'cv' + (0, db_1.generateId)().slice(0, 23);
                await db_1.pool.query('INSERT INTO GeneratedCV (id, candidateId, templateId, facePhotoUrl, fullBodyPhotoUrl, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, NOW(3), NOW(3))', [newCvId, candidateId, targetAgency, cand.facePhotoUrl || null, cand.fullBodyPhotoUrl || null]);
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
        const { daeraLeaderId } = await getOrCreateDaeraLeaders();
        const currentLeaderName = (cand.leaderName || '').toUpperCase().trim();
        const isAlreadyInD1 = currentLeaderName === 'DAERA OFFICE' || currentLeaderName === 'DAIRA OFFICE' || cand.leaderId === daeraLeaderId;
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
 * Scans DAERA OFFICE 2 and moves any candidate who does NOT have BOTH
 * photo (face or full body) AND video (Youtube_URL or quickVideoUrl)
 * back to DAERA OFFICE under their broker.
 * Then cleans up any brokers in DAERA OFFICE 2 that are left with 0 candidates.
 */
async function rebalanceDaeraOfficeCandidates() {
    try {
        // Only rebalance into DAERA OFFICE if DAERA OFFICE exists (never recreate a deleted leader)
        const [l1Rows] = await db_1.pool.query("SELECT id FROM Leader WHERE UPPER(name) IN ('DAERA OFFICE', 'DAIRA OFFICE') LIMIT 1");
        const daeraLeaderId = l1Rows?.[0]?.id || null;
        if (!daeraLeaderId) {
            return { movedBackCount: 0 };
        }
        // 1. Fetch all candidates under brokers assigned to ANY DAERA OFFICE 2 leader
        const [d2Cands] = await db_1.pool.query(`SELECT c.id, c.brokerId, c.facePhotoUrl, c.fullBodyPhotoUrl, c.Youtube_URL, c.quickVideoUrl, c.passportNumber,
              b.name as brokerName, b.isLocked
       FROM Candidate c
       JOIN Broker b ON c.brokerId = b.id
       JOIN Leader l ON b.leaderId = l.id
       WHERE UPPER(l.name) IN ('DAERA OFFICE 2', 'DAIRA OFFICE 2')`);
        let movedBackCount = 0;
        for (const cand of d2Cands || []) {
            const pNum = (cand.passportNumber || '').trim().toUpperCase();
            let hasVp = false;
            if (pNum) {
                try {
                    const [vp] = await db_1.pool.query('SELECT videoUrl, facePhotoUrl, fullBodyPhotoUrl FROM `UploadedVideoProfile` WHERE UPPER(`passportNumber`) = ? LIMIT 1', [pNum]);
                    if (vp && vp.length > 0) {
                        hasVp = Boolean(vp[0].videoUrl || vp[0].facePhotoUrl || vp[0].fullBodyPhotoUrl);
                    }
                }
                catch (_) { }
            }
            const hasPhoto = Boolean((cand.facePhotoUrl && cand.facePhotoUrl.trim() !== '') ||
                (cand.fullBodyPhotoUrl && cand.fullBodyPhotoUrl.trim() !== ''));
            const hasVideo = Boolean((cand.Youtube_URL && cand.Youtube_URL.trim() !== '') ||
                (cand.quickVideoUrl && cand.quickVideoUrl.trim() !== ''));
            // Check if candidate has a GeneratedCV record
            let hasGenCv = false;
            try {
                const [genCvs] = await db_1.pool.query('SELECT id FROM `GeneratedCV` WHERE `candidateId` = ? LIMIT 1', [cand.id]);
                hasGenCv = Boolean(genCvs && genCvs.length > 0);
            }
            catch (_) { }
            // Candidates with photo, video, or GeneratedCV stay in DAERA OFFICE 2
            if (hasPhoto || hasVideo || hasVp || hasGenCv) {
                continue;
            }
            // Candidate does NOT have updated photo or video — MUST move back to DAERA OFFICE
            const brokerName = cand.brokerName || 'Independent';
            // Find or create broker with same name in DAERA OFFICE
            let targetD1BrokerId;
            const [existingD1] = await db_1.pool.query('SELECT id FROM Broker WHERE UPPER(name) = UPPER(?) AND leaderId = ? LIMIT 1', [brokerName, daeraLeaderId]);
            if (existingD1 && existingD1.length > 0) {
                targetD1BrokerId = existingD1[0].id;
            }
            else {
                targetD1BrokerId = 'cb' + (0, db_1.generateId)().slice(0, 23);
                try {
                    await db_1.pool.query('INSERT INTO Broker (id, name, leaderId, createdAt, isLocked) VALUES (?, ?, ?, NOW(3), ?)', [targetD1BrokerId, brokerName, daeraLeaderId, cand.isLocked ? 1 : 0]);
                }
                catch (insertErr) {
                    const [byName] = await db_1.pool.query('SELECT id FROM Broker WHERE UPPER(name) = UPPER(?) AND leaderId = ? LIMIT 1', [brokerName, daeraLeaderId]);
                    if (byName && byName.length > 0) {
                        targetD1BrokerId = byName[0].id;
                    }
                    else {
                        console.error('[LEADER-SYNC] Could not insert broker into DAERA OFFICE:', insertErr);
                        continue;
                    }
                }
            }
            // Move candidate back to DAERA OFFICE
            await db_1.pool.query('UPDATE Candidate SET brokerId = ? WHERE id = ?', [targetD1BrokerId, cand.id]);
            try {
                await db_1.pool.query('UPDATE QuickRegistration SET brokerId = ? WHERE promotedCandidateId = ?', [targetD1BrokerId, cand.id]);
            }
            catch (_) { }
            movedBackCount++;
        }
        // 2. Clean up any brokers in DAERA OFFICE 2 that now have 0 candidates
        const [d2Brokers] = await db_1.pool.query(`SELECT b.id, b.name 
       FROM Broker b 
       JOIN Leader l ON b.leaderId = l.id 
       WHERE UPPER(l.name) IN ('DAERA OFFICE 2', 'DAIRA OFFICE 2')`);
        for (const b of d2Brokers || []) {
            const [countRes] = await db_1.pool.query('SELECT COUNT(id) as count FROM Candidate WHERE brokerId = ?', [b.id]);
            if (countRes && Number(countRes[0]?.count) === 0) {
                const [qrCount] = await db_1.pool.query('SELECT COUNT(id) as count FROM QuickRegistration WHERE brokerId = ?', [b.id]);
                if (!qrCount || Number(qrCount[0]?.count) === 0) {
                    await db_1.pool.query('DELETE FROM Broker WHERE id = ?', [b.id]);
                    console.log(`[LEADER-SYNC] Cleaned up empty broker "${b.name}" (${b.id}) from DAERA OFFICE 2`);
                }
            }
        }
        console.log(`[LEADER-SYNC] Rebalanced DAERA OFFICE 2: moved ${movedBackCount} non-updated candidates back to DAERA OFFICE.`);
        return { movedBackCount };
    }
    catch (err) {
        console.error('[LEADER-SYNC] Rebalancing error:', err);
        return { movedBackCount: 0 };
    }
}
