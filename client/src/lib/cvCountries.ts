export interface DeploymentCountryItem {
  id: string;
  name: string;
  sortOrder: number;
  templateIds: string[];
}

export interface CvCountriesResponse {
  countries: DeploymentCountryItem[];
  templateCountryMap: Record<string, { countryId: string; countryName: string }>;
}

export const DEFAULT_CV_COUNTRIES_DATA: CvCountriesResponse = {
  countries: [
    {
      id: 'saudi-arabia',
      name: 'Saudi Arabia',
      sortOrder: 1,
      templateIds: ['ussus', 'al-shablan', 'al-shablan-2', 'alm', 'almala', 'arous', 'ka7', 'ku2', 'ma', 'ra', 'rs', 'vision'],
    },
    {
      id: 'kuwait',
      name: 'Kuwait',
      sortOrder: 2,
      templateIds: ['darbasel', 'kuwait-daera'],
    },
    {
      id: 'dubai',
      name: 'Dubai',
      sortOrder: 3,
      templateIds: ['dubai-daera'],
    },
  ],
  templateCountryMap: {
    'ussus': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'al-shablan': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'al-shablan-2': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'alm': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'almala': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'arous': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'ka7': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'ku2': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'ma': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'ra': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'rs': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'vision': { countryId: 'saudi-arabia', countryName: 'Saudi Arabia' },
    'darbasel': { countryId: 'kuwait', countryName: 'Kuwait' },
    'kuwait-daera': { countryId: 'kuwait', countryName: 'Kuwait' },
    'dubai-daera': { countryId: 'dubai', countryName: 'Dubai' },
  },
};

export function findCountryMatch(
  countries: DeploymentCountryItem[],
  countryValue?: string | null
): DeploymentCountryItem | null {
  if (!countryValue || typeof countryValue !== 'string') return null;
  const trimmed = countryValue.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  return (
    countries.find(
      (c) => c.id.toLowerCase() === lower || c.name.trim().toLowerCase() === lower
    ) || null
  );
}

export function filterTemplatesForCountry<T extends { id: string }>(
  templates: T[],
  countryValue: string | null | undefined,
  countries: DeploymentCountryItem[]
): { matchedCountry: DeploymentCountryItem | null; templates: T[] } {
  const matched = findCountryMatch(countries, countryValue);
  if (!matched) {
    return { matchedCountry: null, templates };
  }
  const allowed = new Set(matched.templateIds.map((t) => t.toLowerCase()));
  return {
    matchedCountry: matched,
    templates: templates.filter((t) => allowed.has(t.id.toLowerCase())),
  };
}

export function matchesCountryFilter(
  candidateCountryValue: string | null | undefined,
  selectedCountryValue: string,
  countries: DeploymentCountryItem[]
): boolean {
  if (!selectedCountryValue || !selectedCountryValue.trim()) return true;
  if (!candidateCountryValue || !candidateCountryValue.trim()) return false;

  const selectedMatched = findCountryMatch(countries, selectedCountryValue);
  const candidateMatched = findCountryMatch(countries, candidateCountryValue);
  if (selectedMatched && candidateMatched) {
    return selectedMatched.id === candidateMatched.id;
  }

  return candidateCountryValue.trim().toLowerCase() === selectedCountryValue.trim().toLowerCase();
}
