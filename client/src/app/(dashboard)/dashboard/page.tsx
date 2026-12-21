'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cn, getFileUrl } from '@/lib/utils';
import { api } from '@/lib/api';
import Button from '@/components/ui/Button';
import { 
  Users, UserPlus, ExternalLink, Loader2, MoreVertical, CheckCircle2, 
  Trash2, Edit3, Eye, ClipboardList, Flag, Bell, TrendingUp, Calendar, 
  Sparkles, CheckCircle, ArrowUpRight, ArrowDownRight, UserCheck, ShieldCheck,
  Filter, Layers, X, Info, ShieldAlert, Building2, CheckCheck, LogIn, LogOut, Clock
} from 'lucide-react';
import Input from '@/components/ui/Input';
import { Candidate } from '@/types';
import { useSession } from '@/lib/auth-client';
import { canRoleAccessRoute } from '@/lib/role-config';
import { useCandidates } from '@/hooks/useCandidates';
import { 
  useQuickRegistrationsQuery, 
  useGeneratedCVsQuery, 
  useNotificationsQuery,
  useInvalidateQueries,
  syncCandidatePatchAcrossCaches,
} from '@/hooks/useQueryHooks';
import { useQueryClient } from '@tanstack/react-query';

const MUSANED_URL = 'https://accounts.wahid.sa/auth/realms/wahid/protocol/openid-connect/auth?client_id=etawtheeq-fe&redirect_uri=https%3A%2F%2Ftawtheeq.musaned.com.sa%2Flogin&state=1afbc6a5-ab04-454a-864e-2139d00d05a5&response_mode=fragment&response_type=code&scope=openid&nonce=c08d47d0-27af-41b3-8812-5ea7548fd14e&code_challenge=mlx9pnpSqR2PmNC1onUouVnZeV3FM3T2f8ELMWSHvds&code_challenge_method=S256';

type DateInterval = 'all' | 'today' | 'week' | 'month' | 'quarter' | 'year';
type MetricFilter = 'all' | 'candidates' | 'requested' | 'quick' | 'fit';

export default function DashboardPage() {
  const router = useRouter();
  const invalidateQueries = useInvalidateQueries();
  const queryClient = useQueryClient();
  const {
    candidates: allCandidates,
    isLoading,
    error: candidatesError,
    mutate: setAllCandidates,
    refetch: refetchCandidates,
  } = useCandidates();
  const {
    data: quickRegistrations = [],
    isLoading: quickLoading,
    error: quickRegError,
    refetch: refetchQuickRegs,
  } = useQuickRegistrationsQuery();
  const {
    data: generatedCVs = [],
    error: cvError,
    refetch: refetchCVs,
  } = useGeneratedCVsQuery();
  const {
    data: notifications = [],
    refetch: refetchNotifications,
  } = useNotificationsQuery();

  const safeCandidates = useMemo(() => (Array.isArray(allCandidates) ? allCandidates : []), [allCandidates]);
  const safeQuickRegistrations = useMemo(() => (Array.isArray(quickRegistrations) ? quickRegistrations : []), [quickRegistrations]);
  const safeGeneratedCVs = useMemo(() => (Array.isArray(generatedCVs) ? generatedCVs : []), [generatedCVs]);
  const safeNotifications = useMemo(() => (Array.isArray(notifications) ? notifications : []), [notifications]);
  const connectionErrorMessage = candidatesError || (quickRegError as Error | null)?.message || (cvError as Error | null)?.message || null;

  const [openMenuId, setOpenMenuId] = React.useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number } | null>(null);
  const [viewDoc, setViewDoc] = React.useState<string | null>(null);
  const [visaModalId, setVisaModalId] = React.useState<string | null>(null);
  const [visaNumberInput, setVisaNumberInput] = React.useState('');
  const [cancelVisaModalId, setCancelVisaModalId] = React.useState<string | null>(null);
  const [cancelVisaNumberInput, setCancelVisaNumberInput] = React.useState('');
  
  // Interactive Controls: Date Range
  const [dateInterval, setDateInterval] = useState<DateInterval>('all');
  const [metricFilter, setMetricFilter] = useState<MetricFilter>('all');
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);

  const { data: session } = useSession();
  const userRole = ((session?.user as any)?.role ?? 'user') as string;
  const userName = session?.user?.name || 'Admin';

  const canSee = (route: string) => canRoleAccessRoute(userRole, route);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (menuRef.current && menuRef.current.contains(target)) ||
        (dropdownRef.current && dropdownRef.current.contains(target))
      ) {
        return;
      }
      setOpenMenuId(null);
      setMenuCoords(null);
    };

    const handleScrollOrResize = () => {
      setOpenMenuId(null);
      setMenuCoords(null);
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, []);

  // Filter helper by date interval
  const filterByDate = <T extends Record<string, any>>(items: T[]): T[] => {
    if (dateInterval === 'all') return items;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    return items.filter(item => {
      const rawDate = item.createdAt || item.dateOfRegistration || item.passportData?.dateOfIssue;
      if (!rawDate) return true;
      const d = new Date(rawDate);
      if (isNaN(d.getTime())) return true;

      switch (dateInterval) {
        case 'today':
          return d >= startOfToday;
        case 'week': {
          const weekAgo = new Date(startOfToday);
          weekAgo.setDate(weekAgo.getDate() - 7);
          return d >= weekAgo;
        }
        case 'month': {
          const monthAgo = new Date(startOfToday);
          monthAgo.setMonth(monthAgo.getMonth() - 1);
          return d >= monthAgo;
        }
        case 'quarter': {
          const quarterAgo = new Date(startOfToday);
          quarterAgo.setMonth(quarterAgo.getMonth() - 3);
          return d >= quarterAgo;
        }
        case 'year': {
          const yearAgo = new Date(startOfToday);
          yearAgo.setFullYear(yearAgo.getFullYear() - 1);
          return d >= yearAgo;
        }
        default:
          return true;
      }
    });
  };

  // Filtered candidate dataset based on date range
  const filteredCandidates = useMemo(() => {
    return filterByDate(safeCandidates);
  }, [safeCandidates, dateInterval]);

  // Filtered quick registrations dataset based on date range
  const filteredQuickRegistrations = useMemo(() => {
    return filterByDate(safeQuickRegistrations);
  }, [safeQuickRegistrations, dateInterval]);

  // Top 4 Card Metrics Calculation
  const totalCandidatesCount = filteredCandidates.length;

  const visaSelectedCount = useMemo(() => {
    return filteredCandidates.filter(c => c.isRequested || c.visaSelected || c.status === 'visa selected').length;
  }, [filteredCandidates]);
  
  const quickRegCount = filteredQuickRegistrations.length;

  const pendingQuickCount = useMemo(() => {
    return filteredQuickRegistrations.filter(r => r.verificationStatus !== 'promoted').length;
  }, [filteredQuickRegistrations]);

  const flaggedCandidatesCount = useMemo(() => {
    return filteredCandidates.filter(c => c.isFlagged).length;
  }, [filteredCandidates]);

  const conversionRate = totalCandidatesCount > 0 ? Math.round((visaSelectedCount / totalCandidatesCount) * 100) : 0;

  // Real Notifications Metrics & Unread Count (Matching Topbar API)
  const unreadNotificationCount = useMemo(() => {
    return safeNotifications.filter((n: any) => !n.isRead).length;
  }, [safeNotifications]);

  // Group real notifications into Today, Yesterday, and Earlier for iOS timeline UI
  const groupedNotifications = useMemo(() => {
    const today: any[] = [];
    const yesterday: any[] = [];
    const earlier: any[] = [];

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

    safeNotifications.forEach((n: any) => {
      const time = new Date(n.createdAt).getTime();
      if (isNaN(time)) {
        today.push(n);
      } else if (time >= startOfToday) {
        today.push(n);
      } else if (time >= startOfYesterday) {
        yesterday.push(n);
      } else {
        earlier.push(n);
      }
    });

    return { today, yesterday, earlier };
  }, [safeNotifications]);

  // Mark single notification as read & decrement counter
  const handleMarkNotificationRead = async (notifId: string, candidateId?: string) => {
    try {
      await api('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: notifId }),
      });
      invalidateQueries('notifications');
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }

    if (candidateId) {
      router.push(`/candidates/${candidateId}`);
    }
  };

  // Mark all notifications as read
  const handleMarkAllNotificationsRead = async () => {
    try {
      await api('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAllRead: true }),
      });
      invalidateQueries('notifications');
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err);
    }
  };

  // Exact Agency CV counts matching Generated CVs page (`/generated-cvs`) in DECREASING order
  const agencyBreakdown = useMemo(() => {
    // Filter active CVs exactly as generated-cvs/page.tsx does:
    const activeCVs = safeGeneratedCVs.filter((c: any) => 
      c?.candidate &&
      !c.candidate.isRequested && 
      c.candidate.personalInfo?.medicalStatus !== 'Unfit' && 
      c.candidate.medicalStatus !== 'Unfit' && 
      !c.candidate.visaSelected &&
      !c.candidate.isFlagged &&
      c.candidate.isLocked !== true &&
      c.candidate.broker?.isLocked !== true
    );

    const templates = [
      { id: 'ussus', name: 'USSUS', color: '#06b6d4' },
      { id: 'al-shablan', name: 'AL-Shablan', color: '#eab308' },
      { id: 'al-shablan-2', name: 'AL-Shablan 2', color: '#7c3aed' },
      { id: 'alm', name: 'ALMERSAH', color: '#3b82f6' },
      { id: 'almala', name: 'ALMALA', color: '#14b8a6' },
      { id: 'arous', name: 'AROUS', color: '#b45309' },
      { id: 'darbasel', name: 'Darbasel', color: '#ca8a04' },
      { id: 'dubai-daera', name: 'Dubai Daera', color: '#9333ea' },
      { id: 'kuwait-daera', name: 'Kuwait Daera', color: '#0284c7' },
      { id: 'ka7', name: 'KAAFAAT', color: '#10b981' },
      { id: 'ku2', name: 'KHUZAM', color: '#6366f1' },
      { id: 'ma', name: 'MA Standard', color: '#f97316' },
      { id: 'ra', name: 'RAYAAT', color: '#a855f7' },
      { id: 'rs', name: 'RS', color: '#0369a1' },
      { id: 'vision', name: 'Vision Layout', color: '#0a5c4e' },
    ];

    const counts: Record<string, number> = {};
    templates.forEach(t => {
      counts[t.id] = activeCVs.filter((c: any) => c.templateId === t.id).length;
    });

    const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;

    // Create agency list with counts and sort in decreasing order
    const list = templates.map((t) => {
      const count = counts[t.id] || 0;
      const percentage = Math.round((count / total) * 100);
      return { id: t.id, name: t.name, count, percentage, color: t.color };
    });

    // Sort in decreasing order by count
    list.sort((a, b) => b.count - a.count);

    return list;
  }, [safeGeneratedCVs]);

  const totalGeneratedCVsCount = useMemo(() => {
    return agencyBreakdown.reduce((sum, a) => sum + a.count, 0);
  }, [agencyBreakdown]);

  // Dynamic trend chart series points
  const chartPoints = useMemo(() => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const now = new Date();
    const points: { label: string; candCount: number; visaCount: number }[] = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now);
      if (dateInterval === 'today' || dateInterval === 'week') {
        d.setDate(d.getDate() - i * 2);
        points.push({
          label: `${d.getDate()} ${months[d.getMonth()]}`,
          candCount: Math.max(1, Math.floor((totalCandidatesCount * (6 - i)) / 6)),
          visaCount: Math.max(0, Math.floor((visaSelectedCount * (6 - i)) / 6)),
        });
      } else {
        d.setMonth(d.getMonth() - i);
        points.push({
          label: months[d.getMonth()],
          candCount: Math.max(1, Math.floor((totalCandidatesCount * (6 - i)) / 6)),
          visaCount: Math.max(0, Math.floor((visaSelectedCount * (6 - i)) / 6)),
        });
      }
    }
    return points;
  }, [totalCandidatesCount, visaSelectedCount, dateInterval]);

  const toggleRequested = async (id: string, current: boolean, visaNum?: string) => {
    const cand = allCandidates.find(c => c.id === id);
    setOpenMenuId(null);
    setVisaModalId(null);
    setVisaNumberInput('');
    setCancelVisaModalId(null);
    setCancelVisaNumberInput('');

    if (!current && cand && (!cand.generatedCVs || cand.generatedCVs.length === 0) && cand.personalInfo?.job !== 'Calling') {
      alert("Generate CV first. The candidate must have a Generated CV to be marked as Visa Selected.");
      return;
    }

    try {
      const bodyPayload: any = { 
        isRequested: !current,
        visaSelected: !current,
        status: !current ? 'visa selected' : 'pending'
      };
      if (!current && visaNum) {
        bodyPayload.visaOrContractNumber = visaNum;
      } else if (current) {
        bodyPayload.visaOrContractNumber = null;
        bodyPayload.cancelVisa = true;
      }

      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['candidates'] }),
        queryClient.cancelQueries({ queryKey: ['generatedCVs'] }),
        queryClient.cancelQueries({ queryKey: ['broker-candidates'] }),
      ]);

      const res = await api(`/api/candidates/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      if (!res.ok) throw new Error();
      const updatedCandidate = await res.json().catch(() => null);
      const nextVisaSelected = updatedCandidate?.visaSelected !== undefined ? Boolean(updatedCandidate.visaSelected) : !current;
      const nextIsRequested = updatedCandidate?.isRequested !== undefined ? Boolean(updatedCandidate.isRequested) : !current;
      const nextStatus = updatedCandidate?.status || (nextVisaSelected ? 'visa selected' : 'pending');
      const nextVisaNum =
        updatedCandidate?.visaOrContractNumber !== undefined
          ? updatedCandidate.visaOrContractNumber
          : bodyPayload.visaOrContractNumber;

      await syncCandidatePatchAcrossCaches(queryClient, id, {
        isRequested: nextIsRequested,
        visaSelected: nextVisaSelected,
        status: nextStatus,
        visaDate: updatedCandidate?.visaDate ?? (nextVisaSelected ? new Date().toISOString() : null),
        visaOrContractNumber: nextVisaNum,
      });
    } catch { alert('Failed to update status'); }
  };

  const deleteCandidate = async (id: string) => {
    setOpenMenuId(null);
    if (!confirm('Are you sure you want to delete this candidate? This action cannot be undone.')) return;
    try {
      const res = await api(`/api/candidates/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setAllCandidates(prev => prev.filter(c => c.id !== id));
    } catch { alert('Failed to delete candidate'); }
  };

  return (
    <div className="space-y-6 animate-fade-in pb-12 text-slate-800">
      
      {/* ════════════════════════════════════════════════════════════════════════
          1. TOP GREETING & HEADER
      ════════════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            Hey {userName}, Welcome back!
          </h1>
          <p className="text-sm font-medium text-slate-500 mt-1">
            Here is your recruitment overview and operation statistics for today.
          </p>
        </div>
      </div>

      {connectionErrorMessage && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-2xl text-xs font-medium">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert size={16} className="text-amber-600 shrink-0" />
            <span className="truncate">
              Server connection issue: {connectionErrorMessage}. Please check your network or try again.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              refetchCandidates();
              refetchQuickRegs();
              refetchCVs();
              refetchNotifications();
            }}
            className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
          2. TOP 4 CARDS ROW (Card 1 Blue: Total Candidates)
      ════════════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1 (Blue background): Total Candidates */}
        <div className="bg-gradient-to-br from-[#2A276C] via-[#35327D] to-[#4A479C] text-white p-5 rounded-2xl shadow-sm border border-indigo-900/40 relative overflow-hidden flex flex-col justify-between min-h-[160px]">
          <div className="flex items-center justify-between relative z-10">
            <span className="text-[10px] font-black uppercase tracking-widest bg-white/15 px-2.5 py-1 rounded-lg backdrop-blur-md text-white/90">
              Total Candidates
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
          </div>

          <div className="relative z-10 my-2">
            <h3 className="text-3xl sm:text-4xl font-extrabold tracking-tight">{totalCandidatesCount}</h3>
          </div>

          <div className="flex items-center justify-between relative z-10 pt-2 border-t border-white/10 text-xs">
            <span className="text-white/70 text-[11px]">Registered Candidates</span>
            <span className="text-emerald-300 font-semibold text-[11px]">+14% this month</span>
          </div>
        </div>

        {/* Card 2: Visa Selected */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-none hover:border-slate-300 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 size={20} />
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-600">
              {conversionRate}% Conversion
            </span>
          </div>

          <div className="mt-3">
            <p className="text-xs font-semibold text-slate-400">Visa Selected</p>
            <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">{visaSelectedCount}</h3>
          </div>

          <p className="text-[11px] text-slate-400 mt-2 border-t border-slate-100 pt-2 font-medium">
            Confirmed for employer visas
          </p>
        </div>

        {/* Card 3: Quick Registration */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-none hover:border-slate-300 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <ClipboardList size={20} />
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700">
              {pendingQuickCount} Pending
            </span>
          </div>

          <div className="mt-3">
            <p className="text-xs font-semibold text-slate-400">Quick Registration</p>
            <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">{quickRegCount}</h3>
          </div>

          <p className="text-[11px] text-slate-400 mt-2 border-t border-slate-100 pt-2 font-medium">
            Musaned fast entry pipeline
          </p>
        </div>

        {/* Card 4: Flagged Candidates */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-none hover:border-slate-300 transition-all flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <Flag size={20} />
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700">
              Attention Required
            </span>
          </div>

          <div className="mt-3">
            <p className="text-xs font-semibold text-slate-400">Flagged Candidates</p>
            <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">{flaggedCandidatesCount}</h3>
          </div>

          <p className="text-[11px] text-slate-400 mt-2 border-t border-slate-100 pt-2 font-medium">
            Candidates marked for review
          </p>
        </div>

      </div>

      {/* ════════════════════════════════════════════════════════════════════════
          3. DATE INTERVAL SEGMENT FILTER BAR
      ════════════════════════════════════════════════════════════════════════ */}
      <div className="flex items-center justify-between flex-wrap gap-3 bg-white p-2.5 rounded-2xl border border-slate-200/80">
        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
          <span className="text-xs font-bold text-slate-400 px-3 uppercase tracking-wider hidden sm:inline">Interval:</span>
          {(['all', 'today', 'week', 'month', 'quarter', 'year'] as DateInterval[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setDateInterval(tab)}
              className={cn(
                "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer capitalize whitespace-nowrap",
                dateInterval === tab
                  ? "bg-[#2A276C] text-white shadow-sm"
                  : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              )}
            >
              {tab === 'all' ? 'All Time' : tab === 'week' ? 'This Week' : tab === 'month' ? 'This Month' : tab === 'year' ? 'This Year' : tab}
            </button>
          ))}
        </div>

        <div className="text-xs font-semibold text-slate-400 px-3">
          Showing <span className="text-slate-900 font-extrabold">{totalCandidatesCount}</span> records
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════════════
          4. MIDDLE SECTION: RECRUITMENT STATS, AGENCY STATS & NOTIFICATIONS TIMELINE
      ════════════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        
        {/* Column 1: Recruitment Statistics (5 cols) */}
        <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200/80 space-y-3 flex flex-col justify-between">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Recruitment Statistics</h2>
              <p className="text-xs text-slate-400 font-medium">Registrations vs Visa Approved</p>
            </div>
            
            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="flex items-center gap-1 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2A276C]" /> Reg
              </span>
              <span className="flex items-center gap-1 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Visa
              </span>
            </div>
          </div>

          <div className="pt-1">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900">{totalCandidatesCount}</span>
              <span className="text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                +{conversionRate}% rate
              </span>
            </div>
          </div>

          {/* Minimized Bar Chart */}
          <div className="h-56 w-full pt-2 relative">
            <svg className="w-full h-full overflow-visible" viewBox="0 0 350 180">
              {[35, 70, 105, 140].map((y, idx) => (
                <line key={idx} x1="0" y1={y} x2="350" y2={y} stroke="#f1f5f9" strokeWidth="1" strokeDasharray="3 3" />
              ))}

              {chartPoints.map((pt, idx) => {
                const step = 350 / chartPoints.length;
                const x = idx * step + step / 2;
                const maxVal = Math.max(1, totalCandidatesCount);
                const candH = Math.max(10, (pt.candCount / maxVal) * 125);
                const visaH = Math.max(5, (pt.visaCount / maxVal) * 125);

                return (
                  <g key={idx} className="group cursor-pointer">
                    <rect
                      x={x - 10}
                      y={160 - candH}
                      width="8"
                      height={candH}
                      rx="3"
                      fill="#2A276C"
                    />
                    <rect
                      x={x + 2}
                      y={160 - visaH}
                      width="8"
                      height={visaH}
                      rx="3"
                      fill="#10B981"
                    />
                    <text x={x} y="176" textAnchor="middle" fontSize="10" fill="#94a3b8" fontWeight="600">
                      {pt.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Column 2: Agency Statistics (Dynamic Multi-Color SVG Donut Ring + Decreasing Order List: 4 cols) */}
        <div className="lg:col-span-4 bg-white p-5 rounded-2xl border border-slate-200/80 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 size={18} className="text-[#2A276C]" />
              <h2 className="text-base font-extrabold text-slate-900">Agency Statistics</h2>
            </div>
            <Link href="/generated-cvs" className="text-[11px] font-bold text-primary hover:underline bg-slate-100 px-2.5 py-1 rounded-lg">
              9 Agencies
            </Link>
          </div>

          {/* SVG Multi-Segment Donut Ring showing real agency proportions & colors */}
          <div className="relative flex items-center justify-center my-2">
            <svg className="w-36 h-36 transform -rotate-90" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="38"
                stroke="#f1f5f9"
                strokeWidth="10"
                fill="transparent"
              />
              {(() => {
                let accumulatedLength = 0;
                const circumference = 2 * Math.PI * 38; // ~238.761
                const total = totalGeneratedCVsCount || 1;

                return agencyBreakdown.map((agency) => {
                  if (agency.count === 0) return null;
                  const segmentLength = (agency.count / total) * circumference;
                  const strokeDasharray = `${segmentLength} ${circumference - segmentLength}`;
                  const strokeDashoffset = -accumulatedLength;
                  accumulatedLength += segmentLength;

                  return (
                    <circle
                      key={agency.id}
                      cx="50"
                      cy="50"
                      r="38"
                      stroke={agency.color}
                      strokeWidth="10"
                      strokeDasharray={strokeDasharray}
                      strokeDashoffset={strokeDashoffset}
                      fill="transparent"
                      className="transition-all duration-500 hover:opacity-80 cursor-pointer"
                    />
                  );
                });
              })()}
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-black text-slate-900">{totalGeneratedCVsCount}</span>
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Total CVs</span>
            </div>
          </div>

          {/* Agency Breakdown List (Decreasing order by candidate count) */}
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {agencyBreakdown.map((agency) => (
              <div key={agency.id} className="flex items-center justify-between text-xs font-medium py-1 border-b border-slate-50 hover:bg-slate-50/50 px-1 rounded-md transition-colors">
                <div className="flex items-center gap-2 truncate">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: agency.color }} />
                  <span className="text-slate-800 font-bold truncate">{agency.name}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-slate-400 text-[11px] font-semibold">{agency.percentage}%</span>
                  <span className="text-slate-900 font-extrabold text-xs w-8 text-right">{agency.count}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Column 3: Real Notifications Stream (Matches Navbar API stream & iOS Timeline UI: 3 cols) */}
        <div className="lg:col-span-3 bg-white p-5 rounded-2xl border border-slate-200/80 flex flex-col justify-between space-y-3 shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-extrabold text-slate-900 tracking-tight">
              Notifications
            </h2>
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-[#2A276C] text-[10px] font-black">
                {unreadNotificationCount > 0 ? unreadNotificationCount : notifications.length}
              </span>
              <button 
                onClick={() => setShowNotificationsModal(true)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
                title="View All Notifications"
              >
                <MoreVertical size={16} />
              </button>
            </div>
          </div>

          {/* Timeline Feed Stream matching Inspiration UI with REAL Notifications */}
          <div className="space-y-4 flex-1 overflow-y-auto max-h-[310px] pr-1.5">
            {notifications.length > 0 ? (
              <>
                {/* Today Section */}
                {groupedNotifications.today.length > 0 && (
                  <div>
                    <p className="text-xs font-extrabold text-slate-900 mb-3">Today</p>
                    <div className="relative space-y-3.5 pl-2">
                      <div className="absolute left-[14px] top-3 bottom-3 w-[1.5px] bg-slate-200/70 -z-0" />
                      {groupedNotifications.today.map((notif: any) => (
                        <div 
                          key={notif.id}
                          onClick={() => handleMarkNotificationRead(notif.id, notif.candidateId)}
                          className={cn(
                            "relative z-10 flex items-start gap-3 group cursor-pointer p-1 rounded-xl transition-all",
                            !notif.isRead ? "bg-indigo-50/40" : "hover:bg-slate-50"
                          )}
                        >
                          <div className={cn(
                            "w-7 h-7 rounded-xl border flex items-center justify-center transition-colors shrink-0 shadow-2xs",
                            !notif.isRead 
                              ? "bg-[#2A276C] text-white border-[#2A276C]" 
                              : "bg-slate-100 border-slate-200/70 text-slate-600 group-hover:bg-[#2A276C] group-hover:text-white"
                          )}>
                            <CheckCircle2 size={13} />
                          </div>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <p className={cn(
                                "text-xs font-bold leading-snug truncate",
                                !notif.isRead ? "text-[#2A276C]" : "text-slate-800 group-hover:text-[#2A276C]"
                              )}>
                                {notif.title}
                              </p>
                              {!notif.isRead && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#2A276C] shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-1 leading-tight mt-0.5">
                              {notif.message}
                            </p>
                            <p className="text-[10px] font-medium text-slate-400 mt-0.5">
                              {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Yesterday Section */}
                {groupedNotifications.yesterday.length > 0 && (
                  <div>
                    <p className="text-xs font-extrabold text-slate-900 mb-3">Yesterday</p>
                    <div className="relative space-y-3.5 pl-2">
                      <div className="absolute left-[14px] top-3 bottom-3 w-[1.5px] bg-slate-200/70 -z-0" />
                      {groupedNotifications.yesterday.map((notif: any) => (
                        <div 
                          key={notif.id}
                          onClick={() => handleMarkNotificationRead(notif.id, notif.candidateId)}
                          className={cn(
                            "relative z-10 flex items-start gap-3 group cursor-pointer p-1 rounded-xl transition-all",
                            !notif.isRead ? "bg-indigo-50/40" : "hover:bg-slate-50"
                          )}
                        >
                          <div className={cn(
                            "w-7 h-7 rounded-xl border flex items-center justify-center transition-colors shrink-0 shadow-2xs",
                            !notif.isRead 
                              ? "bg-[#2A276C] text-white border-[#2A276C]" 
                              : "bg-slate-100 border-slate-200/70 text-slate-600 group-hover:bg-[#2A276C] group-hover:text-white"
                          )}>
                            <CheckCircle2 size={13} />
                          </div>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <p className={cn(
                                "text-xs font-bold leading-snug truncate",
                                !notif.isRead ? "text-[#2A276C]" : "text-slate-800 group-hover:text-[#2A276C]"
                              )}>
                                {notif.title}
                              </p>
                              {!notif.isRead && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#2A276C] shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-1 leading-tight mt-0.5">
                              {notif.message}
                            </p>
                            <p className="text-[10px] font-medium text-slate-400 mt-0.5">
                              {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Earlier Section */}
                {groupedNotifications.earlier.length > 0 && groupedNotifications.today.length === 0 && groupedNotifications.yesterday.length === 0 && (
                  <div>
                    <p className="text-xs font-extrabold text-slate-900 mb-3">Earlier</p>
                    <div className="relative space-y-3.5 pl-2">
                      <div className="absolute left-[14px] top-3 bottom-3 w-[1.5px] bg-slate-200/70 -z-0" />
                      {groupedNotifications.earlier.slice(0, 5).map((notif: any) => (
                        <div 
                          key={notif.id}
                          onClick={() => handleMarkNotificationRead(notif.id, notif.candidateId)}
                          className={cn(
                            "relative z-10 flex items-start gap-3 group cursor-pointer p-1 rounded-xl transition-all",
                            !notif.isRead ? "bg-indigo-50/40" : "hover:bg-slate-50"
                          )}
                        >
                          <div className={cn(
                            "w-7 h-7 rounded-xl border flex items-center justify-center transition-colors shrink-0 shadow-2xs",
                            !notif.isRead 
                              ? "bg-[#2A276C] text-white border-[#2A276C]" 
                              : "bg-slate-100 border-slate-200/70 text-slate-600 group-hover:bg-[#2A276C] group-hover:text-white"
                          )}>
                            <CheckCircle2 size={13} />
                          </div>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <p className={cn(
                                "text-xs font-bold leading-snug truncate",
                                !notif.isRead ? "text-[#2A276C]" : "text-slate-800 group-hover:text-[#2A276C]"
                              )}>
                                {notif.title}
                              </p>
                              {!notif.isRead && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#2A276C] shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-1 leading-tight mt-0.5">
                              {notif.message}
                            </p>
                            <p className="text-[10px] font-medium text-slate-400 mt-0.5">
                              {new Date(notif.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="py-12 text-center text-slate-400">
                <Bell size={24} className="mx-auto opacity-20 mb-2 text-slate-500" />
                <p className="text-xs font-bold text-slate-700">All caught up!</p>
                <p className="text-[11px] text-slate-400 mt-0.5">No notifications in feed</p>
              </div>
            )}
          </div>

          <button 
            onClick={() => setShowNotificationsModal(true)}
            className="w-full py-2 text-xs font-bold text-center text-[#2A276C] bg-indigo-50/80 hover:bg-indigo-100 rounded-xl transition-colors cursor-pointer shrink-0 mt-1"
          >
            View All ({notifications.length})
          </button>
        </div>

      </div>

      {/* ════════════════════════════════════════════════════════════════════════
          5. BOTTOM SECTION: RECENT CANDIDATES & RECENT ACTIVITY
      ════════════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left: Recent Candidate Operations Table (2/3 width) */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Recent Candidates</h2>
              <p className="text-xs text-slate-400 font-medium">Active database entries and status actions</p>
            </div>
            <Link href="/candidates" className="text-xs font-bold text-primary hover:underline">
              View All Candidates →
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th className="px-5 py-3">Candidate</th>
                  <th className="px-5 py-3">Passport No.</th>
                  <th className="px-5 py-3">Job Sector</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center">
                      <Loader2 size={24} className="text-primary animate-spin mx-auto" />
                    </td>
                  </tr>
                ) : filteredCandidates.length > 0 ? (
                  filteredCandidates.slice(0, 6).map((c) => {
                    const isRequested = c.isRequested || c.visaSelected || c.status === 'visa selected';
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-5 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-700 overflow-hidden border border-slate-200 shrink-0">
                              {c.facePhotoUrl ? (
                                <img src={getFileUrl(c.facePhotoUrl)} alt="" className="w-full h-full object-cover" crossOrigin="anonymous" />
                              ) : (
                                <span>{c.passportData?.givenNames?.charAt(0)}</span>
                              )}
                            </div>
                            <div>
                              <p className="font-bold text-slate-900">{c.passportData?.givenNames} {c.passportData?.surname}</p>
                              <p className="text-[11px] text-slate-400">{c.passportData?.nationality || 'Ethiopian'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap font-mono font-bold text-slate-600">
                          {c.passportData?.passportNumber}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap font-semibold text-slate-700">
                          {c.personalInfo?.job || 'House Maid'}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          {isRequested ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Visa Selected
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                              Available
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap text-right">
                          <button
                            onClick={() => router.push(`/candidates/${c.id}`)}
                            className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                          >
                            Details
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-slate-400 font-medium">
                      No candidate records match the selected date interval.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Recent Activity Timeline (Matching Inspiration UI) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900">Recent Activity</h2>
            <button className="p-1 text-slate-400 hover:text-slate-700 rounded-lg">
              <MoreVertical size={16} />
            </button>
          </div>

          <div className="space-y-4 text-xs font-medium">
            <div>
              <p className="text-xs font-extrabold text-slate-900 mb-3">Today</p>
              <div className="relative space-y-3.5 pl-2">
                <div className="absolute left-[14px] top-3 bottom-3 w-[1.5px] bg-slate-200/70 -z-0" />
                <div className="relative z-10 flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-slate-100 border border-slate-200/70 flex items-center justify-center text-slate-600 shrink-0 shadow-2xs">
                    <CheckCircle2 size={13} />
                  </div>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="text-xs font-bold text-slate-800 leading-snug">Candidate visa status verified</p>
                    <p className="text-[11px] font-medium text-slate-400 mt-0.5">16:05</p>
                  </div>
                </div>
                <div className="relative z-10 flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-slate-100 border border-slate-200/70 flex items-center justify-center text-slate-600 shrink-0 shadow-2xs">
                    <CheckCircle2 size={13} />
                  </div>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="text-xs font-bold text-slate-800 leading-snug">Musaned entry file synced</p>
                    <p className="text-[11px] font-medium text-slate-400 mt-0.5">14:22</p>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <p className="text-xs font-extrabold text-slate-900 mb-3">Yesterday</p>
              <div className="relative space-y-3.5 pl-2">
                <div className="absolute left-[14px] top-3 bottom-3 w-[1.5px] bg-slate-200/70 -z-0" />
                <div className="relative z-10 flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-slate-100 border border-slate-200/70 flex items-center justify-center text-slate-600 shrink-0 shadow-2xs">
                    <CheckCircle2 size={13} />
                  </div>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="text-xs font-bold text-slate-800 leading-snug">New candidate file indexed</p>
                    <p className="text-[11px] font-medium text-slate-400 mt-0.5">12:40</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* ════════════════════════════════════════════════════════════════════════
          6. REAL NOTIFICATIONS MODAL (Updated Modern iOS Pop-up UI)
      ════════════════════════════════════════════════════════════════════════ */}
      {showNotificationsModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowNotificationsModal(false)}>
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full p-6 space-y-4 border border-slate-100 animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#2A276C]/10 text-[#2A276C] flex items-center justify-center font-bold">
                  <Bell size={18} />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-lg leading-none">Notifications</h3>
                  <p className="text-xs font-medium text-slate-400 mt-1">Real-time candidate activity feed</p>
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                {unreadNotificationCount > 0 && (
                  <button 
                    onClick={handleMarkAllNotificationsRead}
                    className="text-xs font-extrabold text-[#2A276C] hover:text-indigo-800 bg-indigo-50 px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCheck size={14} /> Mark all read
                  </button>
                )}
                <button onClick={() => setShowNotificationsModal(false)} className="text-slate-400 hover:text-slate-700 p-1.5 rounded-xl hover:bg-slate-100 transition-colors">
                  <X size={18} />
                </button>
              </div>
            </div>
            
            <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {notifications.length > 0 ? (
                notifications.map((notif: any) => (
                  <div 
                    key={notif.id} 
                    onClick={() => {
                      handleMarkNotificationRead(notif.id, notif.candidateId);
                      setShowNotificationsModal(false);
                    }}
                    className={cn(
                      "p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 group",
                      !notif.isRead 
                        ? "bg-indigo-50/50 border-indigo-200/80 hover:bg-indigo-50" 
                        : "bg-slate-50/80 border-slate-100 hover:bg-slate-100"
                    )}
                  >
                    <div className={cn(
                      "w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 transition-colors shadow-2xs",
                      !notif.isRead ? "bg-[#2A276C] text-white" : "bg-white border border-slate-200 text-slate-600 group-hover:bg-[#2A276C] group-hover:text-white"
                    )}>
                      <Bell size={14} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <p className={cn("text-xs font-bold truncate", !notif.isRead ? "text-[#2A276C]" : "text-slate-900")}>
                          {notif.title}
                        </p>
                        <span className="text-[10px] font-medium text-slate-400 shrink-0">
                          {new Date(notif.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {notif.message}
                      </p>
                    </div>
                    {!notif.isRead && (
                      <span className="w-2 h-2 rounded-full bg-[#2A276C] shrink-0 mt-1.5" />
                    )}
                  </div>
                ))
              ) : (
                <div className="py-12 text-center text-slate-400">
                  <Bell size={32} className="mx-auto opacity-20 mb-3 text-slate-500" />
                  <p className="text-sm font-extrabold text-slate-800">All caught up!</p>
                  <p className="text-xs text-slate-400 mt-1">No notifications found</p>
                </div>
              )}
            </div>

            <div className="pt-3 flex items-center justify-between border-t border-slate-100">
              <span className="text-xs font-bold text-slate-500">
                {unreadNotificationCount} unread notification{unreadNotificationCount !== 1 ? 's' : ''}
              </span>
              <button 
                onClick={() => setShowNotificationsModal(false)} 
                className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
