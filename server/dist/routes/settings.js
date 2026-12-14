"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = require("../db");
const auth_helper_1 = require("../lib/auth-helper");
const cv_countries_1 = require("../lib/cv-countries");
const leader_sync_1 = require("../lib/leader-sync");
const role_permissions_1 = require("../lib/role-permissions");
const router = (0, express_1.Router)();
// Helper to verify super admin role
async function checkSuperAdmin(req) {
    try {
        const session = await (0, auth_helper_1.getSession)(req);
        const userRole = session?.user?.role;
        if (userRole === 'super_admin')
            return true;
        // Upstream middleware check
        if (req.user?.role === 'super_admin')
            return true;
        return false;
    }
    catch (err) {
        console.warn('[SETTINGS] Error verifying super_admin session:', err);
        return false;
    }
}
// GET /api/settings/prices
router.get('/prices', async (req, res) => {
    try {
        const [rawRows] = await db_1.pool.query(`SELECT templateId, price, updatedAt FROM \`TemplatePrice\``);
        res.json(rawRows || []);
    }
    catch (error) {
        res.json([]);
    }
});
// POST /api/settings/prices
router.post('/prices', async (req, res) => {
    try {
        const { prices } = req.body;
        if (!prices || typeof prices !== 'object') {
            return res.status(400).json({ error: 'Invalid prices payload' });
        }
        for (const [templateId, price] of Object.entries(prices)) {
            if (typeof price !== 'string' && typeof price !== 'number')
                continue;
            const formattedPrice = String(price).trim();
            await db_1.pool.query(`INSERT INTO \`TemplatePrice\` (templateId, price, updatedAt) 
         VALUES (?, ?, NOW()) 
         ON DUPLICATE KEY UPDATE price = VALUES(price), updatedAt = NOW()`, [templateId, formattedPrice]);
        }
        res.json({ success: true, message: 'Prices updated successfully' });
    }
    catch (error) {
        console.error('Failed to update template prices:', error);
        res.status(500).json({ error: error.message || 'Failed to update prices' });
    }
});
// GET /api/settings/role-permissions
// Returns stored role permissions, view/edit modes, and role definitions from MySQL
router.get('/role-permissions', async (_req, res) => {
    try {
        const data = await (0, role_permissions_1.getRoleSettingsData)();
        res.json(data);
    }
    catch (error) {
        console.error('Failed to get role permissions:', error);
        res.json({ permissions: {}, accessModes: {}, roles: [] });
    }
});
// POST /api/settings/roles
// Super admins only: create a new role
router.post('/roles', async (req, res) => {
    try {
        const isSuperAdmin = await checkSuperAdmin(req);
        if (!isSuperAdmin) {
            return res.status(403).json({ error: 'Forbidden: Super admin privileges required' });
        }
        await (0, role_permissions_1.ensureRoleTablesInitialized)();
        const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        const rawLabel = typeof req.body?.label === 'string' ? req.body.label.trim() : rawName;
        if (!rawLabel) {
            return res.status(400).json({ error: 'Role name is required' });
        }
        const slugBase = (rawName || rawLabel)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 56);
        if (!slugBase || slugBase === 'super_admin' || slugBase === 'all') {
            return res.status(400).json({ error: 'Invalid or reserved role name' });
        }
        const [existing] = await db_1.pool.query('SELECT `role`, `label` FROM `SystemRole` WHERE `role` = ? OR LOWER(TRIM(`label`)) = LOWER(?) LIMIT 1', [slugBase, rawLabel]);
        if (existing && existing.length > 0) {
            return res.status(400).json({ error: `Role "${existing[0].label}" already exists` });
        }
        const [maxRows] = await db_1.pool.query('SELECT COALESCE(MAX(`sortOrder`), 10) as maxOrder FROM `SystemRole`');
        const nextOrder = Number(maxRows?.[0]?.maxOrder || 10) + 1;
        await db_1.pool.query('INSERT INTO `SystemRole` (`role`, `label`, `isSystem`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, 0, ?, NOW(3), NOW(3))', [slugBase, rawLabel, nextOrder]);
        const copyFromRole = typeof req.body?.copyFromRole === 'string' ? req.body.copyFromRole.trim() : '';
        let initialRoutes = (0, role_permissions_1.sanitizeRoutesForRole)(slugBase, req.body?.allowedRoutes);
        let initialModes = (0, role_permissions_1.sanitizeAccessModesForRole)(slugBase, initialRoutes, req.body?.accessModes);
        if (copyFromRole && initialRoutes.length === 0) {
            const current = await (0, role_permissions_1.getRoleSettingsData)();
            if (Array.isArray(current.permissions[copyFromRole])) {
                initialRoutes = (0, role_permissions_1.sanitizeRoutesForRole)(slugBase, current.permissions[copyFromRole]);
                initialModes = (0, role_permissions_1.sanitizeAccessModesForRole)(slugBase, initialRoutes, current.accessModes[copyFromRole]);
            }
        }
        else if (initialRoutes.length === 0) {
            initialRoutes = ['/dashboard'];
            initialModes = { '/dashboard': 'view' };
        }
        await db_1.pool.query(`INSERT INTO \`RolePermission\` (\`role\`, \`allowedRoutes\`, \`accessModes\`, \`updatedAt\`)
       VALUES (?, ?, ?, NOW(3))
       ON DUPLICATE KEY UPDATE \`allowedRoutes\` = VALUES(\`allowedRoutes\`), \`accessModes\` = VALUES(\`accessModes\`), \`updatedAt\` = NOW(3)`, [slugBase, JSON.stringify(initialRoutes), JSON.stringify(initialModes)]);
        const data = await (0, role_permissions_1.getRoleSettingsData)();
        res.status(201).json({
            success: true,
            role: data.roles.find((r) => r.role === slugBase) || { role: slugBase, label: rawLabel, isSystem: false, sortOrder: nextOrder },
            ...data,
        });
    }
    catch (error) {
        console.error('Failed to create role:', error);
        res.status(500).json({ error: error.message || 'Failed to create role' });
    }
});
// DELETE /api/settings/roles/:role
// Super admins only: delete a role (except super_admin) and reassign affected users to 'user'
router.delete('/roles/:role', async (req, res) => {
    try {
        const isSuperAdmin = await checkSuperAdmin(req);
        if (!isSuperAdmin) {
            return res.status(403).json({ error: 'Forbidden: Super admin privileges required' });
        }
        await (0, role_permissions_1.ensureRoleTablesInitialized)();
        const targetRole = String(req.params.role || '').trim();
        if (!targetRole || targetRole === 'super_admin') {
            return res.status(400).json({ error: 'Super Admin role cannot be deleted' });
        }
        const fallbackRole = targetRole === 'user' ? '' : 'user';
        if (fallbackRole) {
            await db_1.pool.query('UPDATE `User` SET `role` = ?, `agency` = NULL WHERE `role` = ?', [fallbackRole, targetRole]);
        }
        await db_1.pool.query('DELETE FROM `RolePermission` WHERE `role` = ?', [targetRole]);
        await db_1.pool.query('DELETE FROM `SystemRole` WHERE `role` = ?', [targetRole]);
        const data = await (0, role_permissions_1.getRoleSettingsData)();
        res.json({ success: true, ...data });
    }
    catch (error) {
        console.error('Failed to delete role:', error);
        res.status(500).json({ error: error.message || 'Failed to delete role' });
    }
});
// PUT /api/settings/role-permissions
// Super admins only: updates allowed routes and view/edit modes for roles
router.put('/role-permissions', async (req, res) => {
    try {
        const isSuperAdmin = await checkSuperAdmin(req);
        if (!isSuperAdmin) {
            return res.status(403).json({ error: 'Forbidden: Super admin privileges required' });
        }
        await (0, role_permissions_1.ensureRoleTablesInitialized)();
        const { permissions, accessModes, role, allowedRoutes, roleAccessModes } = req.body;
        // Batch update multiple roles
        if (permissions && typeof permissions === 'object') {
            for (const [r, routes] of Object.entries(permissions)) {
                if (!Array.isArray(routes))
                    continue;
                // Super admin permissions cannot be restricted to avoid lockout
                if (r === 'super_admin')
                    continue;
                const cleanRoutes = (0, role_permissions_1.sanitizeRoutesForRole)(r, routes);
                const rawModes = accessModes && typeof accessModes === 'object' ? accessModes[r] : undefined;
                const cleanModes = (0, role_permissions_1.sanitizeAccessModesForRole)(r, cleanRoutes, rawModes);
                await db_1.pool.query(`INSERT INTO \`RolePermission\` (\`role\`, \`allowedRoutes\`, \`accessModes\`, \`updatedAt\`)
           VALUES (?, ?, ?, NOW(3))
           ON DUPLICATE KEY UPDATE \`allowedRoutes\` = VALUES(\`allowedRoutes\`), \`accessModes\` = VALUES(\`accessModes\`), \`updatedAt\` = NOW(3)`, [r, JSON.stringify(cleanRoutes), JSON.stringify(cleanModes)]);
            }
            const data = await (0, role_permissions_1.getRoleSettingsData)();
            return res.json({ success: true, message: 'Role permissions updated successfully', ...data });
        }
        // Single role update
        if (role && Array.isArray(allowedRoutes)) {
            if (role === 'super_admin') {
                return res.status(400).json({ error: 'Super Admin permissions cannot be restricted' });
            }
            const cleanRoutes = (0, role_permissions_1.sanitizeRoutesForRole)(role, allowedRoutes);
            const cleanModes = (0, role_permissions_1.sanitizeAccessModesForRole)(role, cleanRoutes, roleAccessModes);
            await db_1.pool.query(`INSERT INTO \`RolePermission\` (\`role\`, \`allowedRoutes\`, \`accessModes\`, \`updatedAt\`)
         VALUES (?, ?, ?, NOW(3))
         ON DUPLICATE KEY UPDATE \`allowedRoutes\` = VALUES(\`allowedRoutes\`), \`accessModes\` = VALUES(\`accessModes\`), \`updatedAt\` = NOW(3)`, [role, JSON.stringify(cleanRoutes), JSON.stringify(cleanModes)]);
            const data = await (0, role_permissions_1.getRoleSettingsData)();
            return res.json({ success: true, message: `Permissions for role '${role}' updated successfully`, ...data });
        }
        return res.status(400).json({ error: 'Invalid payload: provide permissions object or role with allowedRoutes array' });
    }
    catch (error) {
        console.error('Failed to update role permissions:', error);
        res.status(500).json({ error: error.message || 'Failed to update role permissions' });
    }
});
// POST /api/settings/role-permissions/reset
// Super admins only: resets role permissions to system defaults
router.post('/role-permissions/reset', async (req, res) => {
    try {
        const isSuperAdmin = await checkSuperAdmin(req);
        if (!isSuperAdmin) {
            return res.status(403).json({ error: 'Forbidden: Super admin privileges required' });
        }
        const { role } = req.body;
        if (role) {
            await db_1.pool.query('DELETE FROM `RolePermission` WHERE `role` = ?', [role]);
            const data = await (0, role_permissions_1.getRoleSettingsData)();
            return res.json({ success: true, message: `Role '${role}' permissions reset to system default`, ...data });
        }
        else {
            await db_1.pool.query('DELETE FROM `RolePermission`');
            const data = await (0, role_permissions_1.getRoleSettingsData)();
            return res.json({ success: true, message: 'All role permissions reset to system defaults', ...data });
        }
    }
    catch (error) {
        console.error('Failed to reset role permissions:', error);
        return res.status(500).json({ error: error.message || 'Failed to reset role permissions' });
    }
});
// GET /api/settings/cv-countries
// Returns all deployment countries and which CV templates belong to each country
router.get('/cv-countries', async (_req, res) => {
    try {
        const data = await (0, cv_countries_1.getCvCountriesData)();
        res.json(data);
    }
    catch (error) {
        console.error('Failed to get CV countries:', error);
        res.status(500).json({ error: error.message || 'Failed to load deployment countries' });
    }
});
// POST /api/settings/cv-countries
// Super admin only: creates a new deployment country (and optionally moves templates into it)
router.post('/cv-countries', async (req, res) => {
    try {
        const isSuperAdmin = await checkSuperAdmin(req);
        if (!isSuperAdmin) {
            return res.status(403).json({ error: 'Forbidden: Super admin privileges required' });
        }
        await (0, cv_countries_1.ensureCvCountriesInitialized)();
        const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        if (!rawName) {
            return res.status(400).json({ error: 'Country name is required' });
        }
        const [existing] = await db_1.pool.query('SELECT `id`, `name` FROM `DeploymentCountry` WHERE LOWER(TRIM(`name`)) = LOWER(?) LIMIT 1', [rawName]);
        if (existing && existing.length > 0) {
            return res.status(400).json({ error: `Country "${existing[0].name}" already exists` });
        }
        const baseSlug = rawName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        let countryId = baseSlug || (0, db_1.generateId)().slice(0, 12);
        const [idCollision] = await db_1.pool.query('SELECT `id` FROM `DeploymentCountry` WHERE `id` = ? LIMIT 1', [countryId]);
        if (idCollision && idCollision.length > 0) {
            countryId = `${countryId}-${(0, db_1.generateId)().slice(0, 6)}`;
        }
        const [maxRows] = await db_1.pool.query('SELECT COALESCE(MAX(`sortOrder`), 0) as maxOrder FROM `DeploymentCountry`');
        const nextOrder = Number(maxRows?.[0]?.maxOrder || 0) + 1;
        await db_1.pool.query('INSERT INTO `DeploymentCountry` (`id`, `name`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, NOW(3), NOW(3))', [countryId, rawName, nextOrder]);
        // Automatically ensure a matching active Leader folder exists for the new country on the Brokers page
        await (0, leader_sync_1.resolveOrCreateLeaderForCountry)(rawName, true).catch((err) => {
            console.warn(`[SETTINGS] Failed to auto-create leader folder for country "${rawName}":`, err);
        });
        const templateIds = Array.isArray(req.body?.templateIds) ? req.body.templateIds : [];
        for (const rawTid of templateIds) {
            if (typeof rawTid !== 'string' || !rawTid.trim())
                continue;
            const cleanTid = rawTid.replace(/^tmpl-/i, '').trim().toLowerCase();
            await db_1.pool.query(`INSERT INTO \`CvTemplateCountry\` (\`templateId\`, \`countryId\`, \`updatedAt\`)
         VALUES (?, ?, NOW(3))
         ON DUPLICATE KEY UPDATE \`countryId\` = VALUES(\`countryId\`), \`updatedAt\` = NOW(3)`, [cleanTid, countryId]);
        }
        const data = await (0, cv_countries_1.getCvCountriesData)();
        res.status(201).json({
            success: true,
            country: data.countries.find((c) => c.id === countryId) || { id: countryId, name: rawName, sortOrder: nextOrder, templateIds },
            ...data,
        });
    }
    catch (error) {
        console.error('Failed to create deployment country:', error);
        res.status(500).json({ error: error.message || 'Failed to create deployment country' });
    }
});
// POST /api/settings/cv-countries/assign
// Super admin only: moves one or more CV templates into a target country
router.post('/cv-countries/assign', async (req, res) => {
    try {
        const isSuperAdmin = await checkSuperAdmin(req);
        if (!isSuperAdmin) {
            return res.status(403).json({ error: 'Forbidden: Super admin privileges required' });
        }
        await (0, cv_countries_1.ensureCvCountriesInitialized)();
        const countryId = typeof req.body?.countryId === 'string' ? req.body.countryId.trim() : '';
        if (!countryId) {
            return res.status(400).json({ error: 'Target countryId is required' });
        }
        const [countryRows] = await db_1.pool.query('SELECT `id`, `name` FROM `DeploymentCountry` WHERE `id` = ? LIMIT 1', [countryId]);
        if (!countryRows || countryRows.length === 0) {
            return res.status(404).json({ error: 'Target country not found' });
        }
        const rawList = Array.isArray(req.body?.templateIds)
            ? req.body.templateIds
            : typeof req.body?.templateId === 'string'
                ? [req.body.templateId]
                : [];
        const cleanIds = rawList
            .filter((t) => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.replace(/^tmpl-/i, '').trim().toLowerCase());
        if (cleanIds.length === 0) {
            return res.status(400).json({ error: 'At least one templateId is required' });
        }
        for (const tid of cleanIds) {
            await db_1.pool.query(`INSERT INTO \`CvTemplateCountry\` (\`templateId\`, \`countryId\`, \`updatedAt\`)
         VALUES (?, ?, NOW(3))
         ON DUPLICATE KEY UPDATE \`countryId\` = VALUES(\`countryId\`), \`updatedAt\` = NOW(3)`, [tid, countryId]);
        }
        const data = await (0, cv_countries_1.getCvCountriesData)();
        res.json({
            success: true,
            message: `Moved ${cleanIds.length} template(s) to ${countryRows[0].name}`,
            ...data,
        });
    }
    catch (error) {
        console.error('Failed to assign template to country:', error);
        res.status(500).json({ error: error.message || 'Failed to assign template to country' });
    }
});
// DELETE /api/settings/cv-countries/:id
// Super admin only: removes a deployment country (reassigns any templates inside it to fallback country)
router.delete('/cv-countries/:id', async (req, res) => {
    try {
        const isSuperAdmin = await checkSuperAdmin(req);
        if (!isSuperAdmin) {
            return res.status(403).json({ error: 'Forbidden: Super admin privileges required' });
        }
        await (0, cv_countries_1.ensureCvCountriesInitialized)();
        const { id } = req.params;
        const [allCountries] = await db_1.pool.query('SELECT `id`, `name` FROM `DeploymentCountry` ORDER BY `sortOrder` ASC, `name` ASC');
        if (!allCountries || allCountries.length <= 1) {
            return res.status(400).json({ error: 'Cannot delete the last remaining country' });
        }
        const exists = allCountries.some((c) => c.id === id);
        if (!exists) {
            return res.status(404).json({ error: 'Country not found' });
        }
        const fallback = allCountries.find((c) => c.id !== id);
        if (fallback) {
            await db_1.pool.query('UPDATE `CvTemplateCountry` SET `countryId` = ?, `updatedAt` = NOW(3) WHERE `countryId` = ?', [fallback.id, id]);
        }
        await db_1.pool.query('DELETE FROM `DeploymentCountry` WHERE `id` = ?', [id]);
        const data = await (0, cv_countries_1.getCvCountriesData)();
        res.json({ success: true, ...data });
    }
    catch (error) {
        console.error('Failed to delete deployment country:', error);
        res.status(500).json({ error: error.message || 'Failed to delete deployment country' });
    }
});
exports.default = router;
