'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, Lock, Mail, User, Loader2, AlertCircle, Home, LogIn, UserPlus } from 'lucide-react';
import { signIn, signUp, getSession, saveSessionToCache } from '@/lib/auth-client';
import { DASHBOARD_ROLES, getFirstAllowedRoute, type Role } from '@/lib/role-config';
import { getDirectApiBaseUrl } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const getPostLoginRoute = (role?: string): string => {
  if (role === 'agency') return '/agency/available-candidates';
  if (role === 'super_admin') return '/dashboard';
  if (role) {
    return getFirstAllowedRoute(role);
  }
  return '/dashboard';
};

const withTimeout = <T,>(promise: Promise<T>, timeoutMs = 65000): Promise<T> => {
  let timer: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Connection timed out. Please try again.'));
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
};

const extractAuthPayload = (raw: any): any | null => {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.user && typeof raw.user === 'object') return raw;
  if (raw.data && typeof raw.data === 'object' && raw.data.user && typeof raw.data.user === 'object') {
    return raw.data;
  }
  return null;
};

const isCredentialRejectionError = (err: any): boolean => {
  if (!err) return false;
  const status = Number(err?.status || 0);
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '').toUpperCase();
  if (status === 401 || status === 403 || status === 404 || status === 409 || status === 422) {
    return true;
  }
  if (
    code.includes('INVALID') ||
    code.includes('USER_ALREADY_EXISTS') ||
    msg.includes('invalid email') ||
    msg.includes('invalid password') ||
    msg.includes('credential') ||
    msg.includes('already exists') ||
    msg.includes('user not found')
  ) {
    return true;
  }
  return false;
};

const postAuthEndpoint = async (baseUrl: string, endpoint: string, body: Record<string, any>, timeoutMs = 35000) => {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(new Error('Request timed out')), timeoutMs) : null;
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
      ...(controller ? { signal: controller.signal } : {}),
    });

    const text = await response.text();
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith('<')) {
      return { data: null, error: { status: response.status >= 400 ? response.status : 502, message: 'Gateway returned non-JSON response.' } };
    }

    const parsed = JSON.parse(trimmed);
    if (!response.ok) {
      return {
        data: null,
        error: {
          status: response.status,
          code: parsed?.code,
          message: parsed?.message || parsed?.error || 'Authentication failed.',
        },
      };
    }

    return { data: parsed, error: null };
  } catch (err: any) {
    const isTimeout =
      err?.name === 'AbortError' ||
      String(err?.message || '').toLowerCase().includes('timed out');
    return {
      data: null,
      error: {
        status: isTimeout ? 408 : 0,
        message: isTimeout
          ? 'Connection timed out. Please try again.'
          : 'Unable to reach server cleanly. Please check your connection and try again.',
      },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const directAuthRequest = async (endpoint: string, body: Record<string, any>) => {
  const bases = Array.from(
    new Set(
      [
        getDirectApiBaseUrl(),
        typeof window !== 'undefined' ? window.location.origin : '',
      ].filter(Boolean)
    )
  );

  let lastResult: any = { data: null, error: { status: 0, message: 'Unable to connect. Please try again.' } };
  for (const base of bases) {
    const res = await postAuthEndpoint(base, endpoint, body, 35000);
    if (!res.error && extractAuthPayload(res.data)) {
      return res;
    }
    if (res.error && isCredentialRejectionError(res.error)) {
      return res;
    }
    lastResult = res;
  }
  return lastResult;
};

const mapAuthErrorMessage = (err: any, mode: 'signin' | 'signup'): string => {
  const msg = String(err?.message || '').toLowerCase();
  const status = Number(err?.status || 0);
  const code = String(err?.code || '').toUpperCase();

  if (mode === 'signup' && (msg.includes('already exists') || code === 'USER_ALREADY_EXISTS')) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (status === 401 || msg.includes('invalid') || msg.includes('credential') || msg.includes('password')) {
    return 'Invalid email or password. Please verify your credentials.';
  }
  if (status === 404 || msg.includes('user not found') || msg.includes('not found')) {
    return 'No account found with this email address.';
  }
  if (status === 408 || msg.includes('timed out')) {
    return 'Connection timed out. Your network may be slow—please try again.';
  }
  if (status === 500 || code === 'AUTH_SERVER_ERROR') {
    return 'The authentication service is temporarily unavailable. Please try again in a moment.';
  }
  if (status === 0 || status > 500 || msg.includes('reach') || msg.includes('internet') || msg.includes('connection')) {
    return 'Unable to reach the authentication server cleanly. Please check your internet connection and try again.';
  }
  if (status >= 400 && status < 500 && err?.message && !String(err.message).includes('<')) {
    return String(err.message);
  }
  return 'Unable to complete sign in. Please try again.';
};

function LoginForm() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const trimmedEmail = email.trim();
      const displayName = name.trim() || trimmedEmail.split('@')[0];
      const endpoint = mode === 'signin' ? '/api/auth/sign-in/email' : '/api/auth/sign-up/email';
      const payload =
        mode === 'signin'
          ? { email: trimmedEmail, password }
          : { email: trimmedEmail, password, name: displayName };

      const executeAuth = async () =>
        await withTimeout(
          mode === 'signin'
            ? signIn.email({ email: trimmedEmail, password })
            : signUp.email({ email: trimmedEmail, password, name: displayName }),
          65000
        );

      let res: any;
      try {
        res = await executeAuth();
      } catch (firstErr: any) {
        console.warn(`[${mode}] Initial attempt stalled or failed, retrying directly...`, firstErr);
        await new Promise((r) => setTimeout(r, 400));
        res = await directAuthRequest(endpoint, payload);
      }

      let authPayload = extractAuthPayload(res?.data);

      // Even if signIn.email returned a non-credential transport/gateway error, always attempt
      // direct endpoint fallback across direct backend & same-origin before failing.
      if (!authPayload && (!res?.error || !isCredentialRejectionError(res.error))) {
        const fallbackRes = await directAuthRequest(endpoint, payload);
        const fallbackPayload = extractAuthPayload(fallbackRes.data);
        if (fallbackPayload) {
          res = fallbackRes;
          authPayload = fallbackPayload;
        } else if (fallbackRes.error) {
          res = fallbackRes;
        }
      }

      if (res?.error && !authPayload) {
        setError(mapAuthErrorMessage(res.error, mode));
        return;
      }

      if (authPayload) {
        saveSessionToCache(authPayload);
        let role = (authPayload.user as any)?.role as string | undefined;

        if (mode === 'signin' && !role) {
          try {
            const sessionRes = await withTimeout(getSession(), 4000);
            if (sessionRes?.data?.user) {
              saveSessionToCache(sessionRes.data);
              role = (sessionRes.data.user as any)?.role;
            }
          } catch {
            // Fallback to default route if session fetch times out on slow network
          }
        }

        window.location.href = getPostLoginRoute(role);
        return;
      }

      setError('Unable to complete sign in. Please check your connection and try again.');
      return;
    } catch (err: any) {
      console.error('Authentication Error:', err);
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('timed out')) {
        setError('Connection timed out. Please try again.');
      } else {
        setError('Unable to connect cleanly. Please check your internet connection and try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center relative overflow-hidden bg-[#bce3fa] p-4">
      {/* Concentric circle rings in background */}
      {mounted && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden flex items-center justify-center">
          <div className="w-[1200px] h-[1200px] rounded-full border border-white/20 absolute" />
          <div className="w-[950px] h-[950px] rounded-full border border-white/30 absolute" />
          <div className="w-[700px] h-[700px] rounded-full border border-white/40 absolute" />
          <div className="w-[450px] h-[450px] rounded-full border border-white/50 absolute" />
        </div>
      )}

      <div className="relative z-10 flex flex-col items-center w-full max-w-md">
        {/* Back to Home Button */}
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/70 hover:bg-white border border-white/60 text-sky-800 text-xs font-semibold shadow-sm transition-all mb-6 cursor-pointer hover:scale-105"
        >
          <div className="w-5 h-5 rounded-full bg-sky-100 flex items-center justify-center text-sky-600">
            <Home size={12} />
          </div>
          <span>Back to Home</span>
        </Link>

        {/* Main Card */}
        <div className="w-full bg-white rounded-[2rem] shadow-xl border border-white/70 p-8 sm:p-10">
          {/* Card Icon */}
          <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-100 text-sky-600 flex items-center justify-center mx-auto mb-4 shadow-sm">
            {mode === 'signin' ? <LogIn size={20} /> : <UserPlus size={20} />}
          </div>

          {/* Mode Switch Tabs */}
          <div className="flex bg-slate-100 p-1 rounded-2xl mb-6">
            <button
              type="button"
              onClick={() => { setMode('signin'); setError(''); }}
              className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('signup'); setError(''); }}
              className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sign Up
            </button>
          </div>

          {/* Title & Subtitle */}
          <div className="text-center mb-6">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {mode === 'signin' ? 'Sign in with email' : 'Create an account'}
            </h1>
            <p className="text-slate-400 text-xs font-medium mt-1.5">
              {mode === 'signin'
                ? 'Welcome back to the Coolstaff agency portal.'
                : 'Join the Coolstaff agency platform.'}
            </p>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-red-50 border border-red-200 text-red-600 text-xs mb-5">
              <AlertCircle size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name for Sign Up */}
            {mode === 'signup' && (
              <div className="relative">
                <User
                  size={16}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name"
                  required
                  disabled={isLoading}
                  className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/10 transition-all disabled:opacity-50 font-medium"
                />
              </div>
            )}

            {/* Email Field */}
            <div className="relative">
              <Mail
                size={16}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                required
                disabled={isLoading}
                className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/10 transition-all disabled:opacity-50 font-medium"
              />
            </div>

            {/* Password Field */}
            <div>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  required
                  disabled={isLoading}
                  className="w-full pl-11 pr-11 py-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/10 transition-all disabled:opacity-50 font-medium"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((p) => !p)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                >
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              {mode === 'signin' && (
                <div className="text-right mt-2">
                  <button
                    type="button"
                    onClick={() => alert('Please contact administrator to reset your password.')}
                    className="text-xs text-slate-400 hover:text-slate-600 font-medium transition-colors cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading || !email || !password}
              className="w-full py-3.5 mt-2 rounded-2xl bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 text-white font-bold text-sm transition-all shadow-md hover:shadow-lg disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  {mode === 'signin' ? 'Signing in…' : 'Creating account…'}
                </>
              ) : mode === 'signin' ? (
                'Sign In'
              ) : (
                'Create Account'
              )}
            </button>
          </form>

          {/* Toggle Footer inside Card */}
          <div className="text-center text-xs text-slate-500 mt-6 font-medium">
            {mode === 'signin' ? (
              <>
                <span>Don't have an account? </span>
                <button
                  type="button"
                  onClick={() => { setMode('signup'); setError(''); }}
                  className="text-sky-600 hover:underline font-semibold cursor-pointer"
                >
                  Sign up
                </button>
              </>
            ) : (
              <>
                <span>Already have an account? </span>
                <button
                  type="button"
                  onClick={() => { setMode('signin'); setError(''); }}
                  className="text-sky-600 hover:underline font-semibold cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>

        {/* System Footer Text */}
        <p className="text-center text-sky-700/60 text-xs font-semibold mt-6 tracking-wide">
          Coolstaff Foreign Employment Agency System
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#bce3fa] flex items-center justify-center"><Loader2 className="animate-spin text-sky-600" /></div>}>
      <LoginForm />
    </Suspense>
  );
}
