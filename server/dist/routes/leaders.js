"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = require("../db");
const drizzle_orm_1 = require("drizzle-orm");
const router = (0, express_1.Router)();
const leader_sync_1 = require("../lib/leader-sync");
// ALL /api/leaders/rebalance-daera
router.all('/rebalance-daera', async (req, res) => {
    try {
        const result = await (0, leader_sync_1.rebalanceDaeraOfficeCandidates)();
        res.json({ success: true, ...result });
    }
    catch (err) {
        res.status(500).json({ error: err.message || 'Failed to rebalance' });
    }
});
// GET /api/leaders
router.get('/', async (req, res) => {
    try {
        const [leaders] = await db_1.pool.query('SELECT id, name, createdAt FROM Leader ORDER BY name ASC');
        const [brokers] = await db_1.pool.query('SELECT id, name, leaderId, createdAt FROM Broker ORDER BY name ASC');
        const [lockRows] = await db_1.pool.query('SELECT id, isLocked FROM Broker');
        const lockMap = {};
        (lockRows || []).forEach((row) => {
            lockMap[row.id] = row.isLocked === 1 || row.isLocked === true;
        });
        // Count only available (pending visa) candidates, excluding visa-selected candidates
        const [countRows] = await db_1.pool.query('SELECT brokerId, COUNT(*) as count FROM Candidate WHERE brokerId IS NOT NULL AND (visaSelected IS NULL OR visaSelected = 0) GROUP BY brokerId');
        const countMap = {};
        (countRows || []).forEach((row) => {
            if (row.brokerId) {
                countMap[row.brokerId] = Number(row.count);
            }
        });
        const [allCountRows] = await db_1.pool.query('SELECT brokerId, COUNT(*) as count FROM Candidate WHERE brokerId IS NOT NULL GROUP BY brokerId');
        const allCountMap = {};
        (allCountRows || []).forEach((row) => {
            if (row.brokerId) {
                allCountMap[row.brokerId] = Number(row.count);
            }
        });
        const augmented = (leaders || []).map((leader) => {
            let leaderBrokers = (brokers || []).filter((b) => b.leaderId === leader.id);
            let mappedBrokers = leaderBrokers.map((b) => ({
                id: b.id,
                name: b.name,
                leaderId: b.leaderId,
                isLocked: lockMap[b.id] ?? false,
                createdAt: typeof b.createdAt === 'string' ? b.createdAt : b.createdAt.toISOString(),
                _count: {
                    candidates: countMap[b.id] || 0,
                    totalCandidates: allCountMap[b.id] || 0,
                }
            })).sort((a, b) => (a.name || '').trim().localeCompare((b.name || '').trim(), 'en', {
                sensitivity: 'base',
                numeric: true,
            }));
            const totalCandidates = mappedBrokers.reduce((sum, b) => sum + b._count.candidates, 0);
            return {
                id: leader.id,
                name: leader.name,
                createdAt: typeof leader.createdAt === 'string' ? leader.createdAt : leader.createdAt.toISOString(),
                brokers: mappedBrokers,
                _count: {
                    brokers: mappedBrokers.length
                },
                totalCandidates
            };
        });
        augmented.sort((a, b) => (a.name || '').trim().localeCompare((b.name || '').trim(), 'en', {
            sensitivity: 'base',
            numeric: true,
        }));
        res.json(augmented);
    }
    catch (error) {
        console.error('Error fetching leaders:', error);
        res.status(500).json({
            error: 'Failed to fetch leaders',
            message: error?.message || String(error)
        });
    }
});
// POST /api/leaders
router.post('/', async (req, res) => {
    try {
        const { name } = req.body;
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Leader name is required' });
        }
        const id = 'cl' + (0, db_1.generateId)().slice(0, 23);
        await db_1.pool.query('INSERT INTO Leader (id, name, createdAt) VALUES (?, ?, NOW(3))', [id, name.trim()]);
        const settingKey = (0, leader_sync_1.getDeletedLeaderSettingKey)(name.trim());
        if (settingKey) {
            await (0, leader_sync_1.setLeaderDeletedFlag)(settingKey, false);
        }
        const [rows] = await db_1.pool.query('SELECT id, name, createdAt FROM Leader WHERE id = ?', [id]);
        if (!rows || rows.length === 0) {
            throw new Error('Failed to retrieve newly created leader');
        }
        const createdLeader = rows[0];
        res.json({
            id: createdLeader.id,
            name: createdLeader.name,
            createdAt: typeof createdLeader.createdAt === 'string' ? createdLeader.createdAt : createdLeader.createdAt.toISOString(),
            brokers: [],
            _count: { brokers: 0 },
            totalCandidates: 0
        });
    }
    catch (error) {
        console.error('Error creating leader:', error);
        if (error.code === 'ER_DUP_ENTRY' || error.message?.includes('Duplicate entry')) {
            return res.status(400).json({ error: 'A leader with this name already exists' });
        }
        res.status(500).json({ error: 'Failed to create leader' });
    }
});
// POST /api/leaders/move-candidates
router.post('/move-candidates', async (req, res) => {
    try {
        const { candidateIds, candidateId, targetLeaderId } = req.body || {};
        const ids = Array.isArray(candidateIds)
            ? candidateIds.filter(Boolean)
            : candidateId
                ? [candidateId]
                : [];
        if (ids.length === 0 || !targetLeaderId) {
            return res.status(400).json({
                error: 'Valid candidateIds and targetLeaderId are required',
            });
        }
        const { results, targetLeader } = await (0, leader_sync_1.moveCandidatesToLeader)(ids, targetLeaderId);
        const succeededIds = results.filter(r => r.success).map(r => r.candidateId);
        const failedIds = results.filter(r => !r.success).map(r => r.candidateId);
        if (succeededIds.length === 0 && failedIds.length > 0) {
            return res.status(500).json({
                success: false,
                error: results[0]?.error || 'Failed to move candidates to leader',
                results,
                succeededIds,
                failedIds,
                targetLeader,
            });
        }
        res.json({
            success: failedIds.length === 0,
            results,
            succeededIds,
            failedIds,
            targetLeader,
            message: `Moved ${succeededIds.length} candidate(s) to "${targetLeader.name}"`,
        });
    }
    catch (error) {
        console.error('Failed to move candidates to leader:', error);
        const status = error?.message === 'Target leader not found' ? 404 : 500;
        res.status(status).json({ error: error.message || 'Failed to move candidates to leader' });
    }
});
// PATCH /api/leaders/:id
router.patch('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { name } = req.body;
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Leader name is required' });
        }
        const [rows] = await db_1.pool.query('SELECT id FROM Leader WHERE id = ?', [id]);
        if (!rows || rows.length === 0) {
            return res.status(404).json({ error: 'Leader not found' });
        }
        await db_1.db.update(db_1.leader).set({ name: name.trim() }).where((0, drizzle_orm_1.eq)(db_1.leader.id, id));
        res.json({ success: true, message: 'Leader name updated successfully' });
    }
    catch (error) {
        console.error('Failed to update leader name:', error);
        if (error.code === 'ER_DUP_ENTRY' || error.message?.includes('Duplicate entry')) {
            return res.status(400).json({ error: 'A leader with this name already exists' });
        }
        res.status(500).json({ error: 'Failed to update leader' });
    }
});
// DELETE /api/leaders/:id
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
        const [rows] = await db_1.pool.query('SELECT id, name FROM Leader WHERE id = ? LIMIT 1', [id]);
        if (!rows || rows.length === 0) {
            return res.status(404).json({ error: 'Leader not found' });
        }
        const leaderName = rows[0].name;
        await db_1.pool.query('UPDATE `Broker` SET `leaderId` = NULL WHERE `leaderId` = ?', [id]);
        await db_1.pool.query('DELETE FROM `Leader` WHERE `id` = ?', [id]);
        // Prevent startup healing or auto-sync from resurrecting a deliberately deleted default leader
        const settingKey = (0, leader_sync_1.getDeletedLeaderSettingKey)(leaderName);
        if (settingKey) {
            await (0, leader_sync_1.setLeaderDeletedFlag)(settingKey, true);
        }
        console.log(`[LEADER-DELETE] Deleted leader "${leaderName}" (${id}). Reason: ${reason || 'N/A'}`);
        res.json({
            success: true,
            deletedId: id,
            reason: reason || null,
            message: `Leader "${leaderName}" deleted successfully`,
        });
    }
    catch (error) {
        console.error('Failed to delete leader:', error);
        res.status(500).json({ error: error.message || 'Failed to delete leader' });
    }
});
exports.default = router;
