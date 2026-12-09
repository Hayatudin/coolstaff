'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, RefreshCw, Home, LogIn, WifiOff, RotateCcw } from 'lucide-react';

export interface ErrorFallbackProps {
  error?: Error & { digest?: string };
  reset?: () => void;
  title?: string;
  context?: 'root' | 'dashboard';
}

function classifyError(error?: Error): {
  kind: 'chunk' | 'network' | 'generic';
  heading: string;
  description: string;
} {
  const msg = String(error?.message || '');
  const name = String(error?.name || '');

  const isChunk =
    name === 'ChunkLoadError' ||
    /loading chunk .* failed|failed to fetch dynamically imported module|importing a module script failed|loading css chunk/i.test(msg);

  if (isChunk) {
    return {
      kind: 'chunk',
      heading: 'Page Failed to Load',
      description:
        'A page script could not be loaded (this usually happens when the site was just updated or the network dropped mid-load). Reloading the page should fix it.',
    };
  }

  const isNetwork =
    /failed to fetch|networkerror|timed out|timeout|econnrefused|html response|unexpected token|502|503|504/i.test(msg);

  if (isNetwork) {
    return {
      kind: 'network',
      heading: 'Server Unreachable or Slow Network',
      description:
        'We could not connect to the Coolstaff backend server in time. The server may be restarting or your internet connection is slow.',
    };
  }

  return {
    kind: 'generic',
    heading: 'Something Went Wrong',
    description:
      'An unexpected error occurred while loading this page. You can retry, reload the page, or clear your session cache below.',
  };
}

export default function ErrorFallback({
  error,
  reset,
  title,
  context = 'root',
}: ErrorFallbackProps) {
  const info = classifyError(error);

  useEffect(() => {
    console.error('[ErrorFallback]', error);

    // Auto-recover once if a stale bundle chunk failed to load after deployment
    if (info.kind === 'chunk' && typeof window !== 'undefined') {
      try {
        const lastReload = Number(sessionStorage.getItem('coolstaff_chunk_reload_at') || '0');
        if (Date.now() - lastReload > 20000) {
          sessionStorage.setItem('coolstaff_chunk_reload_at', String(Date.now()));
          window.location.reload();
        }
      } catch {}
    }
  }, [error, info.kind]);

  const handleHardReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const handleClearCacheAndLogin = () => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('coolstaff_user_session');
        localStorage.removeItem('coolstaff_token');
      } catch {}
      window.location.href = '/login';
    }
  };

  return (
    <div className="min-h-[70vh] w-full flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-3xl shadow-xl p-6 sm:p-8 text-center space-y-5">
        <div
          className={
            info.kind === 'network'
              ? 'w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center'
              : 'w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center'
          }
        >
          {info.kind === 'network' ? <WifiOff size={28} /> : <AlertTriangle size={28} />}
        </div>

        <div className="space-y-2">
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            {title || info.heading}
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">{info.description}</p>
        </div>

        {error?.message && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-left">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Details
            </p>
            <p className="text-xs font-mono text-slate-700 break-words line-clamp-3">
              {error.message}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {reset && (
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2A276C] hover:bg-[#1E1B4B] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <RefreshCw size={14} />
              Try Again
            </button>
          )}

          <button
            type="button"
            onClick={handleHardReload}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <RotateCcw size={14} />
            Reload Page
          </button>

          <button
            type="button"
            onClick={handleClearCacheAndLogin}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
          >
            <LogIn size={14} />
            Reset Session & Sign In
          </button>

          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.location.href = context === 'dashboard' ? '/dashboard' : '/';
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
          >
            <Home size={14} />
            {context === 'dashboard' ? 'Admin Home' : 'Home'}
          </button>
        </div>
      </div>
    </div>
  );
}
