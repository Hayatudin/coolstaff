import { pool } from '../db';

export const DEFAULT_DEPLOYMENT_COUNTRIES = [
  { id: 'saudi-arabia', name: 'Saudi Arabia', sortOrder: 1 },
  { id: 'kuwait', name: 'Kuwait', sortOrder: 2 },
  { id: 'dubai', name: 'Dubai', sortOrder: 3 },
];

export const DEFAULT_TEMPLATE_COUNTRIES: Record<string, string> = {
  'ussus': 'saudi-arabia',
  'al-shablan': 'saudi-arabia',
  'al-shablan-2': 'saudi-arabia',
  'alm': 'saudi-arabia',
  'almala': 'saudi-arabia',
  'arous': 'saudi-arabia',
  'ka7': 'saudi-arabia',
  'ku2': 'saudi-arabia',
  'ma': 'saudi-arabia',
  'ra': 'saudi-arabia',
  'rs': 'saudi-arabia',
  'vision': 'saudi-arabia',
  'darbasel': 'kuwait',
  'kuwait-daera': 'kuwait',
  'dubai-daera': 'dubai',
};

let initialized = false;

export async function ensureCvCountriesInitialized(): Promise<void> {
  if (initialized) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`DeploymentCountry\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`name\` VARCHAR(191) NOT NULL,
      \`sortOrder\` INT NOT NULL DEFAULT 0,
      \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`DeploymentCountry_name_key\` (\`name\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`CvTemplateCountry\` (
      \`templateId\` VARCHAR(191) NOT NULL,
      \`countryId\` VARCHAR(191) NOT NULL,
      \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`templateId\`),
      INDEX \`CvTemplateCountry_countryId_idx\` (\`countryId\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);

  // Seed default countries only if table is empty so deletions by super_admin stick
  const [countRows]: any = await pool.query('SELECT COUNT(*) as cnt FROM `DeploymentCountry`');
  const existingCount = Number(countRows?.[0]?.cnt || 0);
  if (existingCount === 0) {
    for (const c of DEFAULT_DEPLOYMENT_COUNTRIES) {
      await pool.query(
        'INSERT IGNORE INTO `DeploymentCountry` (`id`, `name`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, NOW(3), NOW(3))',
        [c.id, c.name, c.sortOrder]
      );
    }
  }

  // Ensure every known template has a country mapping without overwriting existing super_admin moves
  const [countryRows]: any = await pool.query('SELECT id, name FROM `DeploymentCountry` ORDER BY sortOrder ASC, name ASC');
  const validCountryIds = new Set((countryRows || []).map((r: any) => r.id));
  const countryIdByLowerName = new Map<string, string>(
    (countryRows || []).map((r: any) => [String(r.name || '').trim().toLowerCase(), r.id])
  );
  const fallbackCountryId = countryRows?.[0]?.id || 'saudi-arabia';

  for (const [templateId, defaultCountryId] of Object.entries(DEFAULT_TEMPLATE_COUNTRIES)) {
    const targetCountryId = validCountryIds.has(defaultCountryId)
      ? defaultCountryId
      : countryIdByLowerName.get(defaultCountryId.toLowerCase()) || fallbackCountryId;
    await pool.query(
      'INSERT IGNORE INTO `CvTemplateCountry` (`templateId`, `countryId`, `updatedAt`) VALUES (?, ?, NOW(3))',
      [templateId, targetCountryId]
    );
  }

  initialized = true;
}

export async function getCvCountriesData() {
  try {
    await ensureCvCountriesInitialized();
  } catch (err) {
    console.warn('[CV-COUNTRIES] Auto-init warning:', err);
  }

  const [countryRows]: any = await pool.query(
    'SELECT `id`, `name`, `sortOrder` FROM `DeploymentCountry` ORDER BY `sortOrder` ASC, `name` ASC'
  );
  const [mappingRows]: any = await pool.query(
    'SELECT `templateId`, `countryId` FROM `CvTemplateCountry`'
  );

  const countryMap = new Map<string, { id: string; name: string; sortOrder: number; templateIds: string[] }>();
  for (const row of countryRows || []) {
    countryMap.set(row.id, {
      id: row.id,
      name: row.name,
      sortOrder: Number(row.sortOrder || 0),
      templateIds: [],
    });
  }

  const templateCountryMap: Record<string, { countryId: string; countryName: string }> = {};
  for (const m of mappingRows || []) {
    const c = countryMap.get(m.countryId);
    if (c) {
      c.templateIds.push(m.templateId);
      templateCountryMap[m.templateId] = { countryId: c.id, countryName: c.name };
    }
  }

  return {
    countries: Array.from(countryMap.values()),
    templateCountryMap,
  };
}

export function resetCvCountriesInitFlag() {
  initialized = false;
}
