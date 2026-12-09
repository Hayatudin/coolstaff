'use client';

import React, { useEffect } from 'react';

/**
 * Root-level Next.js Global Error Boundary.
 * Replaces the default blank "Application error: a client-side exception has occurred"
 * screen with actionable recovery options and inline styles that work even if CSS fails to load.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[GlobalError]', error);
  }, [error]);

  const msg = String(error?.message || '');
  const isNetwork = /failed to fetch|networkerror|timed out|timeout|502|503|504|html/i.test(msg);
  const isChunk = /loading chunk|dynamically imported module|ChunkLoadError/i.test(
    `${error?.name || ''} ${msg}`
  );

  const handleClearAndLogin = () => {
    try {
      localStorage.removeItem('coolstaff_user_session');
      localStorage.removeItem('coolstaff_token');
    } catch {}
    window.location.href = '/login';
  };

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          backgroundColor: '#FAFAFF',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          color: '#1E293B',
        }}
      >
        <div
          style={{
            maxWidth: '480px',
            width: '100%',
            backgroundColor: '#FFFFFF',
            borderRadius: '24px',
            border: '1px solid #E2E8F0',
            boxShadow: '0 20px 50px rgba(15, 23, 42, 0.08)',
            padding: '32px',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              margin: '0 auto 16px',
              borderRadius: '16px',
              backgroundColor: isNetwork ? '#FEF3C7' : '#FEE2E2',
              color: isNetwork ? '#D97706' : '#DC2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '26px',
              fontWeight: 800,
            }}
          >
            !
          </div>

          <h1 style={{ fontSize: '22px', fontWeight: 800, margin: '0 0 8px', color: '#0F172A' }}>
            {isChunk
              ? 'Page Update Required'
              : isNetwork
              ? 'Server Unavailable or Slow Network'
              : 'Unable to Load Page'}
          </h1>

          <p style={{ fontSize: '14px', lineHeight: 1.6, color: '#475569', margin: '0 0 18px' }}>
            {isChunk
              ? 'A required file failed to load (often due to a recent update or slow network). Click Reload Page to load the latest version.'
              : isNetwork
              ? 'We could not connect to the Coolstaff server cleanly. Your internet may be slow or the server may be restarting.'
              : 'An unexpected error occurred in your browser while loading this page.'}
          </p>

          {msg && (
            <div
              style={{
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '12px',
                padding: '10px 12px',
                marginBottom: '20px',
                textAlign: 'left',
                fontSize: '12px',
                fontFamily: 'monospace',
                color: '#334155',
                wordBreak: 'break-word',
              }}
            >
              {msg}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                padding: '10px 18px',
                borderRadius: '12px',
                border: 'none',
                backgroundColor: '#2A276C',
                color: '#FFFFFF',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Try Again
            </button>

            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: '10px 18px',
                borderRadius: '12px',
                border: 'none',
                backgroundColor: '#0F172A',
                color: '#FFFFFF',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Reload Page
            </button>

            <button
              type="button"
              onClick={handleClearAndLogin}
              style={{
                padding: '10px 18px',
                borderRadius: '12px',
                border: '1px solid #CBD5E1',
                backgroundColor: '#FFFFFF',
                color: '#334155',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Reset Cache & Sign In
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
