"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AGENCY_ONLY_ROUTES = exports.DEFAULT_SYSTEM_ROLES = void 0;
exports.ensureRoleTablesInitialized = ensureRoleTablesInitialized;
exports.sanitizeRoutesForRole = sanitizeRoutesForRole;
exports.sanitizeAccessModesForRole = sanitizeAccessModesForRole;
exports.getRoleSettingsData = getRoleSettingsData;
exports.getValidRoleSet = getValidRoleSet;
const db_1 = require("../db");
exports.DEFAULT_SYSTEM_ROLES = [
    { role: 'super_admin', label: 'Super Admin', isSystem: true, sortOrder: 1 },
    { role: 'genaral', label: 'General', isSystem: true, sortOrder: 2 },
    { role: 'registrar', label: 'Registrar', isSystem: true, sortOrder: 3 },
    { role: 'processor', label: 'Processor', isSystem: true, sortOrder: 4 },
    { role: 'coordinator', label: 'Coordinator', isSystem: true, sortOrder: 5 },
    { role: 'accountant', label: 'Accountant', isSystem: true, sortOrder: 6 },
    { role: 'video_uploader', label: 'Video Uploader', isSystem: true, sortOrder: 7 },
    { role: 'agency', label: 'Agency', isSystem: true, sortOrder: 8 },
    { role: 'calling', label: 'Calling', isSystem: true, sortOrder: 9 },
    { role: 'user', label: 'User', isSystem: true, sortOrder: 10 },
];
exports.AGENCY_ONLY_ROUTES = ['/agency/available-candidates'];
let rolesInitialized = false;
async function ensureRoleTablesInitialized() {
    if (rolesInitialized)
        return;
    await db_1.pool.query(`
    CREATE TABLE IF NOT EXISTS \`RolePermission\` (
      \`role\` VARCHAR(64) NOT NULL,
      \`allowedRoutes\` JSON NOT NULL,
      \`accessModes\` JSON NULL,
      \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`role\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
    try {
        await db_1.pool.query('ALTER TABLE `RolePermission` ADD COLUMN `accessModes` JSON NULL');
    }
    catch (err) {
        const msg = err?.message || String(err);
        if (!msg.includes('Duplicate column') && !msg.includes('already exists')) {
            console.warn('[ROLE-PERMISSIONS] accessModes column check warning:', msg);
        }
    }
    await db_1.pool.query(`
    CREATE TABLE IF NOT EXISTS \`SystemRole\` (
      \`role\` VARCHAR(64) NOT NULL,
      \`label\` VARCHAR(128) NOT NULL,
      \`isSystem\` TINYINT(1) NOT NULL DEFAULT 0,
      \`sortOrder\` INT NOT NULL DEFAULT 100,
      \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`role\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
    const [countRows] = await db_1.pool.query('SELECT COUNT(*) as cnt FROM `SystemRole`');
    const existingCount = Number(countRows?.[0]?.cnt || 0);
    if (existingCount === 0) {
        for (const r of exports.DEFAULT_SYSTEM_ROLES) {
            await db_1.pool.query('INSERT IGNORE INTO `SystemRole` (`role`, `label`, `isSystem`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, NOW(3), NOW(3))', [r.role, r.label, r.isSystem ? 1 : 0, r.sortOrder]);
        }
    }
    else {
        // Always guarantee super_admin exists
        await db_1.pool.query('INSERT IGNORE INTO `SystemRole` (`role`, `label`, `isSystem`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, 1, 1, NOW(3), NOW(3))', ['super_admin', 'Super Admin']);
    }
    // Ensure any custom or user role already saved in RolePermission or User is also present in SystemRole
    try {
        const [rpRows] = await db_1.pool.query('SELECT `role` FROM `RolePermission`');
        const [userRoleRows] = await db_1.pool.query("SELECT DISTINCT `role` FROM `User` WHERE `role` IS NOT NULL AND TRIM(`role`) != ''");
        const [srRows] = await db_1.pool.query('SELECT `role` FROM `SystemRole`');
        const existingRoles = new Set((srRows || []).map((r) => String(r.role)));
        for (const row of [...(rpRows || []), ...(userRoleRows || [])]) {
            const rKey = String(row.role || '').trim();
            if (rKey && !existingRoles.has(rKey)) {
                existingRoles.add(rKey);
                const prettyLabel = rKey
                    .split(/[_-]+/)
                    .filter(Boolean)
                    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                    .join(' ');
                await db_1.pool.query('INSERT IGNORE INTO `SystemRole` (`role`, `label`, `isSystem`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, 0, 100, NOW(3), NOW(3))', [rKey, prettyLabel || rKey]);
            }
        }
    }
    catch { }
    rolesInitialized = true;
}
function sanitizeRoutesForRole(targetRole, routes) {
    const input = Array.isArray(routes) ? routes : [];
    const unique = Array.from(new Set([
        '/dashboard',
        ...input
            .filter((r) => typeof r === 'string' && r.trim().length > 0)
            .map((r) => r.trim()),
    ]));
    return targetRole === 'agency'
        ? unique
        : unique.filter((r) => !exports.AGENCY_ONLY_ROUTES.includes(r));
}
function sanitizeAccessModesForRole(targetRole, allowedRoutes, rawModes) {
    const input = rawModes && typeof rawModes === 'object' && !Array.isArray(rawModes) ? rawModes : {};
    const result = {};
    for (const route of allowedRoutes) {
        if (targetRole === 'super_admin') {
            result[route] = 'edit';
        }
        else {
            result[route] = input[route] === 'view' ? 'view' : 'edit';
        }
    }
    return result;
}
async function getRoleSettingsData() {
    try {
        await ensureRoleTablesInitialized();
    }
    catch (err) {
        console.warn('[ROLE-PERMISSIONS] Init warning:', err);
    }
    const [roleRows] = await db_1.pool.query('SELECT `role`, `label`, `isSystem`, `sortOrder` FROM `SystemRole` ORDER BY `sortOrder` ASC, `label` ASC');
    const [permRows] = await db_1.pool.query('SELECT `role`, `allowedRoutes`, `accessModes` FROM `RolePermission`');
    const permissions = {};
    const accessModes = {};
    for (const row of permRows || []) {
        let routes = [];
        if (typeof row.allowedRoutes === 'string') {
            try {
                routes = JSON.parse(row.allowedRoutes);
            }
            catch {
                routes = [];
            }
        }
        else if (Array.isArray(row.allowedRoutes)) {
            routes = row.allowedRoutes;
        }
        const hadDashboardExplicit = Array.isArray(routes) && routes.includes('/dashboard');
        const cleanRoutes = sanitizeRoutesForRole(row.role, routes);
        permissions[row.role] = cleanRoutes;
        let parsedModes = {};
        if (typeof row.accessModes === 'string') {
            try {
                parsedModes = JSON.parse(row.accessModes);
            }
            catch {
                parsedModes = {};
            }
        }
        else if (row.accessModes && typeof row.accessModes === 'object') {
            parsedModes = row.accessModes;
        }
        if (!hadDashboardExplicit && row.role !== 'super_admin' && parsedModes['/dashboard'] !== 'edit') {
            parsedModes = { ...parsedModes, '/dashboard': 'view' };
        }
        accessModes[row.role] = sanitizeAccessModesForRole(row.role, cleanRoutes, parsedModes);
    }
    const roles = Array.isArray(roleRows) && roleRows.length > 0
        ? roleRows.map((r) => ({
            role: String(r.role),
            label: String(r.label || r.role),
            isSystem: r.isSystem === 1 || r.isSystem === true,
            sortOrder: Number(r.sortOrder || 100),
        }))
        : exports.DEFAULT_SYSTEM_ROLES;
    return { permissions, accessModes, roles };
}
async function getValidRoleSet() {
    try {
        await ensureRoleTablesInitialized();
        const [rows] = await db_1.pool.query('SELECT `role` FROM `SystemRole`');
        const set = new Set((rows || []).map((r) => String(r.role)));
        exports.DEFAULT_SYSTEM_ROLES.forEach((r) => set.add(r.role));
        return set;
    }
    catch {
        return new Set(exports.DEFAULT_SYSTEM_ROLES.map((r) => r.role));
    }
}
