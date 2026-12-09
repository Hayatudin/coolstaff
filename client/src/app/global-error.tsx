'use client';

import React, { useEffect } from 'react';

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

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          padding: '24px 16px',
          backgroundColor: '#F5F6FA',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          color: '#1E293B',
        }}
      >
        <div
          role="alert"
          style={{
            maxWidth: '560px',
            margin: '24px auto 0',
            backgroundColor: '#FFF1F2',
            borderRadius: '16px',
            border: '1px solid #FECDD3',
            padding: '16px 20px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <p style={{ fontSize: '14px', fontWeight: 700, margin: 0, color: '#881337' }}>
              Something went wrong
            </p>
            <p style={{ fontSize: '12px', margin: '4px 0 0', color: '#BE123C' }}>
              Please try again or refresh the page.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                padding: '8px 14px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: '#E11D48',
                color: '#FFFFFF',
                fontSize: '12px',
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
                padding: '8px 14px',
                borderRadius: '10px',
                border: '1px solid #FECDD3',
                backgroundColor: '#FFFFFF',
                color: '#9F1239',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Refresh
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
