import { Router, Request, Response } from 'express';
import { db, pool, leader as leaderTable, broker as brokerTable, generateId } from '../db';
import { eq } from 'drizzle-orm';

const router = Router();

import {
  rebalanceDaeraOfficeCandidates,
  getDeletedLeaderSettingKey,
  setLeaderDeletedFlag,
  moveCandidatesToLeader,
} from '../lib/leader-sync';

// ALL /api/leaders/rebalance-daera
router.all('/rebalance-daera', async (req: Request, res: Response) => {
  try {
    const result = await rebalanceDaeraOfficeCandidates();
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to rebalance' });
  }
});

// GET /api/leaders
router.get('/', async (req: Request, res: Response) => {
  try {
    const [leaders]: any = await pool.query('SELECT id, name, createdAt FROM Leader ORDER BY name ASC');
    const [brokers]: any = await pool.query('SELECT id, name, leaderId, createdAt FROM Broker ORDER BY name ASC');
    const [lockRows]: any = await pool.query('SELECT id, isLocked FROM Broker');

    const lockMap: Record<string, boolean> = {};
    (lockRows || []).forEach((row: any) => {
      lockMap[row.id] = row.isLocked === 1 || row.isLocked === true;
    });

    // Count only available (pending visa) candidates, excluding visa-selected candidates
    const [countRows]: any = await pool.query(
      'SELECT brokerId, COUNT(*) as count FROM Candidate WHERE brokerId IS NOT NULL AND (visaSelected IS NULL OR visaSelected = 0) GROUP BY brokerId'
    );
    const countMap: Record<string, number> = {};
    (countRows || []).forEach((row: any) => {
      if (row.brokerId) {
        countMap[row.brokerId] = Number(row.count);
      }
    });

    const [allCountRows]: any = await pool.query(
      'SELECT brokerId, COUNT(*) as count FROM Candidate WHERE brokerId IS NOT NULL GROUP BY brokerId'
    );
    const allCountMap: Record<string, number> = {};
    (allCountRows || []).forEach((row: any) => {
      if (row.brokerId) {
        allCountMap[row.brokerId] = Number(row.count);
      }
    });

    const augmented = (leaders || []).map((leader: any) => {
      let leaderBrokers = (brokers || []).filter((b: any) => b.leaderId === leader.id);

      let mappedBrokers = leaderBrokers.map((b: any) => ({
        id: b.id,
        name: b.name,
        leaderId: b.leaderId,
        isLocked: lockMap[b.id] ?? false,
        createdAt: typeof b.createdAt === 'string' ? b.createdAt : b.createdAt.toISOString(),
        _count: {
          candidates: countMap[b.id] || 0,
          totalCandidates: allCountMap[b.id] || 0,
        }
      })).sort((a: any, b: any) =>
        (a.name || '').trim().localeCompare((b.name || '').trim(), 'en', {
          sensitivity: 'base',
          numeric: true,
        })
      );

      const totalCandidates = mappedBrokers.reduce(
        (sum: number, b: any) => sum + b._count.candidates,
        0
      );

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

    augmented.sort((a: any, b: any) =>
      (a.name || '').trim().localeCompare((b.name || '').trim(), 'en', {
        sensitivity: 'base',
        numeric: true,
      })
    );

    res.json(augmented);
  } catch (error: any) {
    console.error('Error fetching leaders:', error);
    res.status(500).json({
      error: 'Failed to fetch leaders',
      message: error?.message || String(error)
    });
  }
});

// POST /api/leaders
router.post('/', async (req: Request, res: Response) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Leader name is required' });
    }

    const id = 'cl' + generateId().slice(0, 23);

    await pool.query(
      'INSERT INTO Leader (id, name, createdAt) VALUES (?, ?, NOW(3))',
      [id, name.trim()]
    );

    const settingKey = getDeletedLeaderSettingKey(name.trim());
    if (settingKey) {
      await setLeaderDeletedFlag(settingKey, false);
    }

    const [rows]: any = await pool.query('SELECT id, name, createdAt FROM Leader WHERE id = ?', [id]);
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
  } catch (error: any) {
    console.error('Error creating leader:', error);
    if (error.code === 'ER_DUP_ENTRY' || error.message?.includes('Duplicate entry')) {
      return res.status(400).json({ error: 'A leader with this name already exists' });
    }
    res.status(500).json({ error: 'Failed to create leader' });
  }
});

// POST /api/leaders/move-candidates
router.post('/move-candidates', async (req: Request, res: Response) => {
  try {
    const { candidateIds, candidateId, targetLeaderId } = req.body || {};
    const ids: string[] = Array.isArray(candidateIds)
      ? candidateIds.filter(Boolean)
      : candidateId
      ? [candidateId]
      : [];

    if (ids.length === 0 || !targetLeaderId) {
      return res.status(400).json({
        error: 'Valid candidateIds and targetLeaderId are required',
      });
    }

    const { results, targetLeader } = await moveCandidatesToLeader(ids, targetLeaderId);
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
  } catch (error: any) {
    console.error('Failed to move candidates to leader:', error);
    const status = error?.message === 'Target leader not found' ? 404 : 500;
    res.status(status).json({ error: error.message || 'Failed to move candidates to leader' });
  }
});

// PATCH /api/leaders/:id
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Leader name is required' });
    }

    const [rows]: any = await pool.query('SELECT id FROM Leader WHERE id = ?', [id]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'Leader not found' });
    }

    await db.update(leaderTable).set({ name: name.trim() }).where(eq(leaderTable.id, id));

    res.json({ success: true, message: 'Leader name updated successfully' });
  } catch (error: any) {
    console.error('Failed to update leader name:', error);
    if (error.code === 'ER_DUP_ENTRY' || error.message?.includes('Duplicate entry')) {
      return res.status(400).json({ error: 'A leader with this name already exists' });
    }
    res.status(500).json({ error: 'Failed to update leader' });
  }
});

// DELETE /api/leaders/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    const [rows]: any = await pool.query('SELECT id, name FROM Leader WHERE id = ? LIMIT 1', [id]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'Leader not found' });
    }

    const leaderName = rows[0].name;

    await pool.query('UPDATE `Broker` SET `leaderId` = NULL WHERE `leaderId` = ?', [id]);
    await pool.query('DELETE FROM `Leader` WHERE `id` = ?', [id]);

    // Prevent startup healing or auto-sync from resurrecting a deliberately deleted default leader
    const settingKey = getDeletedLeaderSettingKey(leaderName);
    if (settingKey) {
      await setLeaderDeletedFlag(settingKey, true);
    }

    console.log(`[LEADER-DELETE] Deleted leader "${leaderName}" (${id}). Reason: ${reason || 'N/A'}`);

    res.json({
      success: true,
      deletedId: id,
      reason: reason || null,
      message: `Leader "${leaderName}" deleted successfully`,
    });
  } catch (error: any) {
    console.error('Failed to delete leader:', error);
    res.status(500).json({ error: error.message || 'Failed to delete leader' });
  }
});

export default router;
