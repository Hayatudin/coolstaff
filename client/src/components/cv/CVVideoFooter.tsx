import React from 'react';

interface CVVideoFooterProps {
  videoUrl?: string | null;
}

/**
 * Legacy CV video footer disabled so QR codes and "Watch Video" buttons
 * are omitted from all CV templates.
 */
export default function CVVideoFooter({ videoUrl: _videoUrl }: CVVideoFooterProps) {
  return null;
}
