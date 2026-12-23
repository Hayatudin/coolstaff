import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { CvCountriesResponse, DEFAULT_CV_COUNTRIES_DATA } from '@/lib/cvCountries';
import { type PageAccessMode, type SystemRoleDefinition } from '@/lib/role-config';

// --- Query Keys ---
export const QUERY_KEYS = {
  candidates: ['candidates'],
  quickRegistrations: ['quickRegistrations'],
  brokers: ['brokers'],
  brokerCandidates: ['broker-candidates'],
  leaders: ['leaders'],
  invoices: ['invoices'],
  deployments: ['deployments'],
  generatedCVs: ['generatedCVs'],
  passports: ['passports'],
  users: ['users'],
  notifications: ['notifications'],
  rolePermissions: ['rolePermissions'],
  roleSettings: ['roleSettings'],
  cvCountries: ['cvCountries'],
};

// --- API Fetchers ---
export async function fetchQuickRegistrationsApi() {
  const res = await api('/api/quick-registrations', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch quick registrations');
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function fetchBrokersApi() {
  const res = await api('/api/brokers', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch brokers');
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function fetchLeadersApi() {
  const res = await api('/api/leaders', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch leaders');
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function fetchInvoicesApi() {
  const res = await api('/api/invoices', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch invoices');
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function fetchDeploymentsApi() {
  const res = await api('/api/deployments', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch deployments');
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function fetchGeneratedCVsApi() {
  const res = await api('/api/generated-cvs?excludeLocked=1', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch generated CVs');
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function fetchPassportsApi() {
  const res = await api('/api/passports', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch passports');
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function fetchUsersApi() {
  const res = await api('/api/users', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch users');
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function fetchCandidateDetailApi(id: string) {
  if (!id) return null;
  const res = await api(`/api/candidates/${id}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch candidate details');
  return await res.json();
}

export async function fetchNotificationsApi() {
  const res = await api('/api/notifications', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch notifications');
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

// --- Hooks ---
export function useQuickRegistrationsQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.quickRegistrations,
    queryFn: fetchQuickRegistrationsApi,
    staleTime: 1000 * 60 * 5,
  });
}

export function useBrokersQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.brokers,
    queryFn: fetchBrokersApi,
    staleTime: 1000 * 60 * 5,
  });
}

export function useLeadersQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.leaders,
    queryFn: fetchLeadersApi,
    staleTime: 1000 * 60 * 5,
  });
}

export function useInvoicesQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.invoices,
    queryFn: fetchInvoicesApi,
    staleTime: 1000 * 60 * 5,
  });
}

export function useDeploymentsQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.deployments,
    queryFn: fetchDeploymentsApi,
    staleTime: 1000 * 60 * 5,
    refetchOnMount: 'always',
  });
}

export function useGeneratedCVsQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.generatedCVs,
    queryFn: fetchGeneratedCVsApi,
    staleTime: 1000 * 60 * 5,
    refetchOnMount: 'always',
  });
}

export function usePassportsQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.passports,
    queryFn: fetchPassportsApi,
    staleTime: 1000 * 60 * 5,
    refetchOnMount: 'always',
  });
}

export function useUsersQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.users,
    queryFn: fetchUsersApi,
    staleTime: 1000 * 60 * 5,
  });
}

export function useCandidateQuery(id: string) {
  return useQuery({
    queryKey: ['candidate', id],
    queryFn: () => fetchCandidateDetailApi(id),
    enabled: Boolean(id),
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
    refetchOnMount: 'always',
  });
}

export function useNotificationsQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.notifications,
    queryFn: fetchNotificationsApi,
    staleTime: 1000 * 60 * 2,
  });
}

export interface RoleSettingsResponse {
  permissions: Record<string, string[]>;
  accessModes: Record<string, Record<string, PageAccessMode>>;
  roles: SystemRoleDefinition[];
}

export async function fetchRoleSettingsApi(): Promise<RoleSettingsResponse> {
  try {
    const res = await api('/api/settings/role-permissions', { cache: 'no-store' });
    if (!res.ok) return { permissions: {}, accessModes: {}, roles: [] };
    const data = await res.json();
    return {
      permissions: data?.permissions || {},
      accessModes: data?.accessModes || {},
      roles: Array.isArray(data?.roles) ? data.roles : [],
    };
  } catch (err) {
    console.warn('Failed to fetch role settings:', err);
    return { permissions: {}, accessModes: {}, roles: [] };
  }
}

export function useRoleSettingsQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.roleSettings,
    queryFn: fetchRoleSettingsApi,
    staleTime: 1000 * 60 * 5,
  });
}

export async function fetchRolePermissionsApi(): Promise<Record<string, string[]>> {
  const data = await fetchRoleSettingsApi();
  return data.permissions || {};
}

export function useRolePermissionsQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.rolePermissions,
    queryFn: fetchRolePermissionsApi,
    staleTime: 1000 * 60 * 5, // 5 minutes cache
  });
}

export async function fetchCvCountriesApi(): Promise<CvCountriesResponse> {
  try {
    const res = await api('/api/settings/cv-countries', { cache: 'no-store' });
    if (!res.ok) return DEFAULT_CV_COUNTRIES_DATA;
    const data = await res.json();
    if (Array.isArray(data?.countries)) {
      return {
        countries: data.countries,
        templateCountryMap: data.templateCountryMap || {},
      };
    }
    return DEFAULT_CV_COUNTRIES_DATA;
  } catch (err) {
    console.warn('Failed to fetch CV countries:', err);
    return DEFAULT_CV_COUNTRIES_DATA;
  }
}

export function useCvCountriesQuery() {
  return useQuery({
    queryKey: QUERY_KEYS.cvCountries,
    queryFn: fetchCvCountriesApi,
    staleTime: 1000 * 60 * 2,
  });
}

// --- Global Candidate Patch Sync Helper (Prevents Stale-Fetch Rollbacks on Slow Networks) ---
export async function syncCandidatePatchAcrossCaches(
  queryClient: QueryClient,
  candidateId: string,
  patch: Record<string, any>
) {
  await Promise.all([
    queryClient.cancelQueries({ queryKey: QUERY_KEYS.candidates }),
    queryClient.cancelQueries({ queryKey: QUERY_KEYS.generatedCVs }),
    queryClient.cancelQueries({ queryKey: QUERY_KEYS.brokerCandidates }),
    queryClient.cancelQueries({ queryKey: ['candidate', candidateId] }),
  ]);

  queryClient.setQueryData<any[]>(QUERY_KEYS.candidates, (old) =>
    Array.isArray(old)
      ? old.map((c) => (c?.id === candidateId ? { ...c, ...patch } : c))
      : old
  );

  queryClient.setQueryData<any[]>(QUERY_KEYS.generatedCVs, (old) =>
    Array.isArray(old)
      ? old.map((cv) =>
          cv?.candidateId === candidateId || cv?.candidate?.id === candidateId
            ? {
                ...cv,
                candidate: cv.candidate ? { ...cv.candidate, ...patch } : cv.candidate,
              }
            : cv
        )
      : old
  );

  queryClient.setQueriesData<any>({ queryKey: QUERY_KEYS.brokerCandidates }, (old: any) => {
    if (Array.isArray(old)) {
      return old.map((c) => (c?.id === candidateId ? { ...c, ...patch } : c));
    }
    if (old && Array.isArray(old.candidates)) {
      return {
        ...old,
        candidates: old.candidates.map((c: any) =>
          c?.id === candidateId ? { ...c, ...patch } : c
        ),
      };
    }
    return old;
  });

  queryClient.setQueryData<any>(['candidate', candidateId], (old: any) =>
    old && typeof old === 'object' ? { ...old, ...patch } : old
  );

  // Mark secondary aggregate views stale without firing simultaneous heavy downloads right now
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.deployments, refetchType: 'none' }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.brokers, refetchType: 'none' }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.leaders, refetchType: 'none' }),
  ]);
}

// Sync broker lock/unlock state across Generated CVs, Candidates, Brokers, and Leaders caches
export async function syncBrokerLockAcrossCaches(
  queryClient: QueryClient,
  brokerId: string,
  isLocked: boolean
) {
  await Promise.all([
    queryClient.cancelQueries({ queryKey: QUERY_KEYS.candidates }),
    queryClient.cancelQueries({ queryKey: QUERY_KEYS.generatedCVs }),
    queryClient.cancelQueries({ queryKey: QUERY_KEYS.brokers }),
    queryClient.cancelQueries({ queryKey: ['broker-candidates', brokerId] }),
  ]);

  queryClient.setQueryData<any[]>(QUERY_KEYS.brokers, (old) =>
    Array.isArray(old)
      ? old.map((b) => (b?.id === brokerId ? { ...b, isLocked } : b))
      : old
  );

  queryClient.setQueryData<any[]>(QUERY_KEYS.candidates, (old) =>
    Array.isArray(old)
      ? old.map((c) =>
          c?.brokerId === brokerId || c?.broker?.id === brokerId
            ? {
                ...c,
                isLocked: isLocked ? true : c.isLocked,
                broker: c.broker ? { ...c.broker, isLocked } : c.broker,
              }
            : c
        )
      : old
  );

  queryClient.setQueryData<any[]>(QUERY_KEYS.generatedCVs, (old) =>
    Array.isArray(old)
      ? old.map((cv) =>
          cv?.candidate?.brokerId === brokerId || cv?.candidate?.broker?.id === brokerId
            ? {
                ...cv,
                candidate: {
                  ...cv.candidate,
                  broker: cv.candidate.broker ? { ...cv.candidate.broker, isLocked } : cv.candidate.broker,
                },
              }
            : cv
        )
      : old
  );

  queryClient.setQueryData<any>(['broker-candidates', brokerId], (old: any) =>
    old && typeof old === 'object' ? { ...old, isLocked } : old
  );

  await Promise.all([
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.generatedCVs, refetchType: 'active' }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.candidates, refetchType: 'active' }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.brokers, refetchType: 'active' }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.leaders, refetchType: 'none' }),
    queryClient.invalidateQueries({ queryKey: ['broker-candidates', brokerId], refetchType: 'active' }),
  ]);
}

// --- Global Query Cache Invalidation Helper Hook ---
export async function invalidateCandidateStateQueries(
  queryClient: QueryClient,
  candidateId?: string
) {
  await Promise.all([
    queryClient.cancelQueries({ queryKey: QUERY_KEYS.candidates }),
    queryClient.cancelQueries({ queryKey: QUERY_KEYS.brokerCandidates }),
    queryClient.cancelQueries({ queryKey: QUERY_KEYS.generatedCVs }),
  ]);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.candidates, refetchType: 'active' }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.generatedCVs, refetchType: 'active' }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.deployments, refetchType: 'none' }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.brokers, refetchType: 'none' }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.leaders, refetchType: 'none' }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.brokerCandidates, refetchType: 'active' }),
    ...(candidateId
      ? [queryClient.invalidateQueries({ queryKey: ['candidate', candidateId], refetchType: 'active' })]
      : []),
  ]);
}

export function useInvalidateQueries() {
  const queryClient = useQueryClient();
  return (key: keyof typeof QUERY_KEYS | (keyof typeof QUERY_KEYS)[]) => {
    const keys = Array.isArray(key) ? key : [key];
    keys.forEach(k => {
      if (QUERY_KEYS[k]) {
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS[k] });
        if (k === 'rolePermissions') {
          queryClient.invalidateQueries({ queryKey: QUERY_KEYS.roleSettings });
        } else if (k === 'roleSettings') {
          queryClient.invalidateQueries({ queryKey: QUERY_KEYS.rolePermissions });
        }
      }
    });
  };
}
