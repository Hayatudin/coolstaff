'use client';

import React from 'react';
import ErrorFallback from '@/components/ui/ErrorFallback';

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#FAFAFF] flex items-center justify-center">
      <ErrorFallback error={error} reset={reset} context="root" />
    </div>
  );
}
