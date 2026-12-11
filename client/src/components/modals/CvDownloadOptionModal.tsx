'use client';

import React from 'react';
import { FileText, Video, X } from 'lucide-react';

export interface CvDownloadPromptState {
  format: 'pdf' | 'jpg' | 'doc';
  count?: number;
  candidateName?: string;
  onConfirm: (includeVideo: boolean) => void;
}

interface CvDownloadOptionModalProps {
  prompt: CvDownloadPromptState | null;
  onClose: () => void;
}

const FORMAT_LABELS: Record<'pdf' | 'jpg' | 'doc', string> = {
  pdf: 'PDF',
  jpg: 'JPG',
  doc: 'DOCX',
};

/**
 * Prompts the user to download either the CV file(s) alone or the CV file(s) together with videos.
 */
export default function CvDownloadOptionModal({ prompt, onClose }: CvDownloadOptionModalProps) {
  if (!prompt) return null;

  const formatLabel = FORMAT_LABELS[prompt.format] || prompt.format.toUpperCase();
  const isBulk = typeof prompt.count === 'number' && prompt.count > 1;
  const targetDescription = prompt.candidateName
    ? `${prompt.candidateName} (${formatLabel})`
    : isBulk
      ? `${prompt.count} selected candidate${prompt.count === 1 ? '' : 's'} (${formatLabel})`
      : `${formatLabel} Download`;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-border shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-surface/60">
          <div>
            <h3 className="text-base font-bold text-text-primary">Choose Download Option</h3>
            <p className="text-xs text-text-tertiary mt-0.5 truncate max-w-[320px]">
              {targetDescription}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-text-tertiary hover:text-text-primary hover:bg-gray-100 transition-colors cursor-pointer"
            aria-label="Close download options"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <button
            type="button"
            onClick={() => {
              const confirmFn = prompt.onConfirm;
              onClose();
              confirmFn(false);
            }}
            className="w-full flex items-start gap-3.5 p-4 rounded-xl border border-border bg-white hover:border-primary/60 hover:bg-primary/5 transition-all text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 group-hover:bg-blue-100 transition-colors">
              <FileText size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-text-primary">CV Only</div>
              <p className="text-xs text-text-secondary mt-0.5">
                Download only the {formatLabel} CV{isBulk ? ' files' : ''} for the selected candidate{isBulk ? 's' : ''}, without videos.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              const confirmFn = prompt.onConfirm;
              onClose();
              confirmFn(true);
            }}
            className="w-full flex items-start gap-3.5 p-4 rounded-xl border border-border bg-white hover:border-emerald-500/60 hover:bg-emerald-50/60 transition-all text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 group-hover:bg-emerald-100 transition-colors">
              <Video size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-text-primary">CV with Video</div>
              <p className="text-xs text-text-secondary mt-0.5">
                Download the {formatLabel} CV{isBulk ? ' files' : ''} together with the candidate video{isBulk ? 's' : ''}.
              </p>
            </div>
          </button>
        </div>

        <div className="px-5 py-3 border-t border-border bg-surface/40 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-text-secondary hover:text-text-primary rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
