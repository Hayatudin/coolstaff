import { pool } from '../db';

export type AccessMode = 'view' | 'edit';

export interface SystemRoleRecord {
  role: string;
  label: string;
  isSystem: boolean;
  sortOrder: number;
}

export const DEFAULT_SYSTEM_ROLES: SystemRoleRecord[] = [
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

export const AGENCY_ONLY_ROUTES = ['/agency/available-candidates'];

let rolesInitialized = false;

export async function ensureRoleTablesInitialized(): Promise<void> {
  if (rolesInitialized) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`RolePermission\` (
      \`role\` VARCHAR(64) NOT NULL,
      \`allowedRoutes\` JSON NOT NULL,
      \`accessModes\` JSON NULL,
      \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`role\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);

  try {
    await pool.query('ALTER TABLE `RolePermission` ADD COLUMN `accessModes` JSON NULL');
  } catch (err: any) {
    const msg = err?.message || String(err);
    if (!msg.includes('Duplicate column') && !msg.includes('already exists')) {
      console.warn('[ROLE-PERMISSIONS] accessModes column check warning:', msg);
    }
  }

  await pool.query(`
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

  const [countRows]: any = await pool.query('SELECT COUNT(*) as cnt FROM `SystemRole`');
  const existingCount = Number(countRows?.[0]?.cnt || 0);
  if (existingCount === 0) {
    for (const r of DEFAULT_SYSTEM_ROLES) {
      await pool.query(
        'INSERT IGNORE INTO `SystemRole` (`role`, `label`, `isSystem`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, NOW(3), NOW(3))',
        [r.role, r.label, r.isSystem ? 1 : 0, r.sortOrder]
      );
    }
  } else {
    // Always guarantee super_admin exists
    await pool.query(
      'INSERT IGNORE INTO `SystemRole` (`role`, `label`, `isSystem`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, 1, 1, NOW(3), NOW(3))',
      ['super_admin', 'Super Admin']
    );
  }

  // Ensure any custom or user role already saved in RolePermission or User is also present in SystemRole
  try {
    const [rpRows]: any = await pool.query('SELECT `role` FROM `RolePermission`');
    const [userRoleRows]: any = await pool.query(
      "SELECT DISTINCT `role` FROM `User` WHERE `role` IS NOT NULL AND TRIM(`role`) != ''"
    );
    const [srRows]: any = await pool.query('SELECT `role` FROM `SystemRole`');
    const existingRoles = new Set((srRows || []).map((r: any) => String(r.role)));
    for (const row of [...(rpRows || []), ...(userRoleRows || [])]) {
      const rKey = String(row.role || '').trim();
      if (rKey && !existingRoles.has(rKey)) {
        existingRoles.add(rKey);
        const prettyLabel = rKey
          .split(/[_-]+/)
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
        await pool.query(
          'INSERT IGNORE INTO `SystemRole` (`role`, `label`, `isSystem`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, 0, 100, NOW(3), NOW(3))',
          [rKey, prettyLabel || rKey]
        );
      }
    }
  } catch {}

  rolesInitialized = true;
}

export function sanitizeRoutesForRole(targetRole: string, routes: unknown): string[] {
  const input = Array.isArray(routes) ? routes : [];
  const unique = Array.from(
    new Set([
      '/dashboard',
      ...input
        .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
        .map((r) => r.trim()),
    ])
  );
  return targetRole === 'agency'
    ? unique
    : unique.filter((r) => !AGENCY_ONLY_ROUTES.includes(r));
}

export function sanitizeAccessModesForRole(
  targetRole: string,
  allowedRoutes: string[],
  rawModes: unknown
): Record<string, AccessMode> {
  const input = rawModes && typeof rawModes === 'object' && !Array.isArray(rawModes) ? (rawModes as Record<string, any>) : {};
  const result: Record<string, AccessMode> = {};
  for (const route of allowedRoutes) {
    if (targetRole === 'super_admin') {
      result[route] = 'edit';
    } else {
      result[route] = input[route] === 'view' ? 'view' : 'edit';
    }
  }
  return result;
}

export async function getRoleSettingsData() {
  try {
    await ensureRoleTablesInitialized();
  } catch (err) {
    console.warn('[ROLE-PERMISSIONS] Init warning:', err);
  }

  const [roleRows]: any = await pool.query(
    'SELECT `role`, `label`, `isSystem`, `sortOrder` FROM `SystemRole` ORDER BY `sortOrder` ASC, `label` ASC'
  );
  const [permRows]: any = await pool.query(
    'SELECT `role`, `allowedRoutes`, `accessModes` FROM `RolePermission`'
  );

  const permissions: Record<string, string[]> = {};
  const accessModes: Record<string, Record<string, AccessMode>> = {};

  for (const row of permRows || []) {
    let routes: string[] = [];
    if (typeof row.allowedRoutes === 'string') {
      try {
        routes = JSON.parse(row.allowedRoutes);
      } catch {
        routes = [];
      }
    } else if (Array.isArray(row.allowedRoutes)) {
      routes = row.allowedRoutes;
    }
    const hadDashboardExplicit = Array.isArray(routes) && routes.includes('/dashboard');
    const cleanRoutes = sanitizeRoutesForRole(row.role, routes);
    permissions[row.role] = cleanRoutes;

    let parsedModes: any = {};
    if (typeof row.accessModes === 'string') {
      try {
        parsedModes = JSON.parse(row.accessModes);
      } catch {
        parsedModes = {};
      }
    } else if (row.accessModes && typeof row.accessModes === 'object') {
      parsedModes = row.accessModes;
    }
    if (!hadDashboardExplicit && row.role !== 'super_admin' && parsedModes['/dashboard'] !== 'edit') {
      parsedModes = { ...parsedModes, '/dashboard': 'view' };
    }
    accessModes[row.role] = sanitizeAccessModesForRole(row.role, cleanRoutes, parsedModes);
  }

  const roles: SystemRoleRecord[] = Array.isArray(roleRows) && roleRows.length > 0
    ? roleRows.map((r: any) => ({
        role: String(r.role),
        label: String(r.label || r.role),
        isSystem: r.isSystem === 1 || r.isSystem === true,
        sortOrder: Number(r.sortOrder || 100),
      }))
    : DEFAULT_SYSTEM_ROLES;

  return { permissions, accessModes, roles };
}

export async function getValidRoleSet(): Promise<Set<string>> {
  try {
    await ensureRoleTablesInitialized();
    const [rows]: any = await pool.query('SELECT `role` FROM `SystemRole`');
    const set = new Set<string>((rows || []).map((r: any) => String(r.role)));
    DEFAULT_SYSTEM_ROLES.forEach((r) => set.add(r.role));
    return set;
  } catch {
    return new Set(DEFAULT_SYSTEM_ROLES.map((r) => r.role));
  }
}
