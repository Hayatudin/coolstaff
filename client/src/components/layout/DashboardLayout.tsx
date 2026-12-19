'use client';

import React, { Suspense, useState, useEffect } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import { cn } from '@/lib/utils';
import { useSession } from '@/lib/auth-client';
import { DASHBOARD_ROLES, canAccess, getFirstAllowedRoute, getRoleConfig, getRouteAccessMode, isDashboardRole, ROLE_CONFIG, Role } from '@/lib/role-config';
import { useRoleSettingsQuery } from '@/hooks/useQueryHooks';
import { ShieldAlert, WifiOff, RefreshCw, LogIn, Eye } from 'lucide-react';
import ClientErrorBoundary from '@/components/ui/ClientErrorBoundary';
import { setCurrentRouteViewOnly } from '@/lib/api';

function RegistrationEditParamWatcher({ onChange }: { onChange: (hasEdit: boolean) => void }) {
  const searchParams = useSearchParams();
  const hasEdit = Boolean(searchParams?.get('edit')?.trim());
  useEffect(() => {
    onChange(hasEdit);
  }, [hasEdit, onChange]);
  return null;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isAccessDenied, setIsAccessDenied] = useState(false);
  const [verifyTimedOut, setVerifyTimedOut] = useState(false);
  const [viewOnlyNotice, setViewOnlyNotice] = useState(false);
  const [hasEditQuery, setHasEditQuery] = useState(false);

  const { data: session, isPending, error: sessionError, refetch: refetchSession } = useSession();
  const { data: roleSettings, isLoading: isPermissionsLoading } = useRoleSettingsQuery();
  const customPermissions = roleSettings?.permissions;
  const customAccessModes = roleSettings?.accessModes;
  const dynamicRoles = roleSettings?.roles;
  const router = useRouter();
  const pathname = usePathname() || '/';

  const sessionStatus = (sessionError as any)?.status;
  const isConnectionError = Boolean(sessionError && sessionStatus !== 401);

  useEffect(() => {
    if (!isPending) {
      setVerifyTimedOut(false);
      return;
    }
    const timer = setTimeout(() => setVerifyTimedOut(true), 15000);
    return () => clearTimeout(timer);
  }, [isPending]);

  // Authentication & Role Authorization Guard
  useEffect(() => {
    if (isPending) return;

    if (!session?.user) {
      // Do not kick user out blindly when server/network is unreachable; let recovery card show
      if (isConnectionError) return;
      // User is unauthenticated — redirect cleanly to login without carrying over the previous page
      router.replace('/login');
      return;
    }

    if (isPermissionsLoading) return;

    const role = (String((session.user as any)?.role || 'user') as Role);

    // Verify role belongs to dashboard roles (built-in or custom role with permissions)
    if (!isDashboardRole(role, customPermissions, dynamicRoles)) {
      router.replace('/');
      return;
    }

    const isCallingEditingCandidate =
      role === 'calling' &&
      pathname === '/registration' &&
      (hasEditQuery || (typeof window !== 'undefined' && Boolean(new URLSearchParams(window.location.search).get('edit')?.trim())));

    // Role-based route access check
    if (!isCallingEditingCandidate && !canAccess(role, pathname, customPermissions)) {
      const allowedHome = getFirstAllowedRoute(role, customPermissions);

      // If user landed on /dashboard upon login but doesn't have /dashboard permission:
      if (pathname === '/dashboard' && allowedHome !== '/dashboard') {
        router.replace(allowedHome);
        return;
      }

      setIsAccessDenied(true);
      return;
    } else {
      setIsAccessDenied(false);
    }
  }, [session, isPending, isConnectionError, isPermissionsLoading, customPermissions, dynamicRoles, router, pathname, hasEditQuery]);

  const currentRole = String((session?.user as any)?.role || 'user');
  const isCallingEditingCandidateRoute =
    currentRole === 'calling' &&
    pathname === '/registration' &&
    (hasEditQuery || (typeof window !== 'undefined' && Boolean(new URLSearchParams(window.location.search).get('edit')?.trim())));
  const routeAccessMode = session?.user
    ? getRouteAccessMode(
        currentRole,
        isCallingEditingCandidateRoute ? '/candidates' : pathname,
        customAccessModes,
        customPermissions
      )
    : 'edit';
  const isViewOnly = Boolean(
    session?.user &&
      currentRole !== 'super_admin' &&
      !isAccessDenied &&
      routeAccessMode === 'view'
  );

  useEffect(() => {
    setCurrentRouteViewOnly(isViewOnly);
    setViewOnlyNotice(false);
    return () => {
      setCurrentRouteViewOnly(false);
    };
  }, [isViewOnly, pathname]);

  // Close mobile sidebar on route change or resize to desktop
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setIsMobileOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Prevent body scroll when mobile sidebar is open
  useEffect(() => {
    if (isMobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isMobileOpen]);

  if (isPending) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-lavender p-6">
        <div className="max-w-md w-full flex flex-col items-center gap-4 text-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-gray-700">Verifying session...</p>
            {verifyTimedOut && (
              <p className="text-xs text-gray-500 leading-relaxed">
                This is taking longer than usual. Your internet connection may be slow or the server may be restarting.
              </p>
            )}
          </div>
          {verifyTimedOut && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setVerifyTimedOut(false);
                  if (typeof refetchSession === 'function') refetchSession();
                  else window.location.reload();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
              >
                <RefreshCw size={13} /> Retry
              </button>
              <button
                type="button"
                onClick={() => router.replace('/login')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-gray-300 bg-white text-gray-700 text-xs font-bold hover:bg-gray-50 transition-colors cursor-pointer"
              >
                <LogIn size={13} /> Go to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!session?.user) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-lavender p-6">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-border shadow-lg text-center space-y-4">
          <div className={cn(
            'w-14 h-14 rounded-2xl mx-auto flex items-center justify-center',
            isConnectionError
              ? 'bg-amber-50 border border-amber-200 text-amber-600'
              : 'bg-indigo-50 border border-indigo-100 text-indigo-600'
          )}>
            {isConnectionError ? <WifiOff size={26} /> : <LogIn size={26} />}
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-extrabold text-gray-900">
              {isConnectionError ? 'Something went wrong' : 'Sign In Required'}
            </h2>
            <p className="text-sm text-gray-500 leading-relaxed">
              {isConnectionError
                ? 'We could not reach the server right now. Please try again or sign in.'
                : 'Redirecting you to the sign-in page...'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {isConnectionError && (
              <button
                type="button"
                onClick={() => {
                  if (typeof refetchSession === 'function') refetchSession();
                  else window.location.reload();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-white text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
              >
                <RefreshCw size={14} /> Retry Connection
              </button>
            )}
            <button
              type="button"
              onClick={() => router.replace('/login')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold hover:bg-gray-50 transition-colors cursor-pointer"
            >
              <LogIn size={14} /> Go to Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-lavender w-full overflow-hidden">
      <Suspense fallback={null}>
        <RegistrationEditParamWatcher onChange={setHasEditQuery} />
      </Suspense>
      {/* Desktop sidebar — hidden on mobile */}
      <div className="hidden lg:block">
        <Sidebar
          isCollapsed={isCollapsed}
          setIsCollapsed={setIsCollapsed}
          onNavigate={() => {}}
        />
      </div>

      {/* Mobile sidebar overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          onClick={() => setIsMobileOpen(false)}
        >
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
          {/* Sidebar drawer */}
          <div
            className="absolute left-0 top-0 h-full w-72 animate-slide-in-left"
            onClick={(e) => e.stopPropagation()}
          >
            <Sidebar
              isCollapsed={false}
              setIsCollapsed={() => {}}
              isMobile
              onNavigate={() => setIsMobileOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main content */}
      <div id="main-scroll-container" className="flex-1 flex flex-col h-screen relative overflow-y-auto scroll-smooth">
        <Topbar onMobileMenuToggle={() => setIsMobileOpen(!isMobileOpen)} />
        <main className="flex-1 p-3 sm:p-4 md:p-8">
          <ClientErrorBoundary context="dashboard">
            {isAccessDenied ? (
              <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6">
                <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-border shadow-sm space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center mx-auto shadow-sm">
                    <ShieldAlert size={28} />
                  </div>
                  <div>
                    <h2 className="text-xl font-black text-gray-900">Access Restricted</h2>
                    <p className="text-sm text-gray-500 mt-1">
                      Your role (<span className="font-bold text-gray-700">{getRoleConfig(String((session?.user as any)?.role || 'user'), dynamicRoles).label}</span>) does not have permission to view <code className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 font-mono text-xs">{pathname}</code>.
                    </p>
                  </div>
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      onClick={() => router.push(getFirstAllowedRoute((session?.user as any)?.role || 'super_admin', customPermissions))}
                      className="px-5 py-2.5 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-600 transition-colors cursor-pointer shadow-sm"
                    >
                      Go to Allowed Main Page
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {isViewOnly && (
                  <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Eye size={15} className="text-amber-600 shrink-0" />
                      <span>
                        <strong>View-Only Access:</strong> You can view and search this page, but creating, editing, or deleting is disabled for your role.
                      </span>
                    </div>
                    {viewOnlyNotice && (
                      <span className="text-[11px] font-bold text-rose-600 shrink-0">
                        Action blocked (read-only)
                      </span>
                    )}
                  </div>
                )}
                <div
                  onSubmitCapture={(e) => {
                    if (isViewOnly) {
                      e.preventDefault();
                      e.stopPropagation();
                      setViewOnlyNotice(true);
                      alert('View-only access: your role can only view this page and cannot make changes.');
                    }
                  }}
                >
                  {children}
                </div>
              </>
            )}
          </ClientErrorBoundary>
        </main>
      </div>
    </div>
  );
}
