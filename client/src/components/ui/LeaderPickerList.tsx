'use client';

import React from 'react';
import { Folder, Loader2, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface LeaderPickerOption {
  id: string;
  name: string;
  brokers?: any[];
  _count?: { brokers?: number };
  totalCandidates?: number;
}

interface LeaderPickerListProps {
  leaders: LeaderPickerOption[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  currentLeaderId?: string | null;
  currentLeaderName?: string | null;
  movingToLeaderId?: string | null;
  isBusy?: boolean;
  onSelectLeader: (leader: { id: string; name: string }) => void;
  placeholder?: string;
  maxHeightClassName?: string;
}

/**
 * Searchable list of Recruitment Leaders where clicking any leader immediately
 * moves the selected candidate(s) into that leader.
 */
export default function LeaderPickerList({
  leaders,
  searchQuery,
  onSearchChange,
  currentLeaderId,
  currentLeaderName,
  movingToLeaderId,
  isBusy = false,
  onSelectLeader,
  placeholder = 'Search leaders...',
  maxHeightClassName = 'max-h-72',
}: LeaderPickerListProps) {
  const query = searchQuery.trim().toLowerCase();
  const filtered = leaders.filter(l => (l.name || '').toLowerCase().includes(query));
  const disabledAll = Boolean(isBusy || movingToLeaderId);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
        <input
          type="text"
          placeholder={placeholder}
          value={searchQuery}
          onChange={e => onSearchChange(e.target.value)}
          className="w-full pl-9 pr-3 h-10 bg-surface border border-border rounded-xl text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm"
        />
      </div>

      <div className={cn('space-y-2 overflow-y-auto pr-1', maxHeightClassName)}>
        {filtered.map(leader => {
          const isCurrent =
            Boolean(currentLeaderId && leader.id === currentLeaderId) ||
            Boolean(
              currentLeaderName &&
                (leader.name || '').trim().toUpperCase() === currentLeaderName.trim().toUpperCase()
            );
          const isMovingThis = movingToLeaderId === leader.id;

          return (
            <button
              key={leader.id}
              type="button"
              disabled={disabledAll || isCurrent}
              onClick={() => onSelectLeader({ id: leader.id, name: leader.name })}
              className={cn(
                'w-full flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all',
                isCurrent
                  ? 'bg-gray-50 border-border/70 opacity-65 cursor-not-allowed'
                  : 'bg-white border-border hover:border-blue-500 hover:bg-blue-50/40 cursor-pointer shadow-sm'
              )}
            >
              <div className="w-9 h-9 rounded-xl bg-lime-500/10 flex items-center justify-center text-lime-600 shrink-0">
                {isMovingThis ? (
                  <Loader2 size={16} className="animate-spin text-blue-600" />
                ) : (
                  <Folder size={16} />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-text-primary truncate">{leader.name}</p>
                  {isCurrent && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-200 text-gray-700 shrink-0">
                      Current
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-text-tertiary">
                  {leader._count?.brokers ?? leader.brokers?.length ?? 0} broker(s) · {leader.totalCandidates ?? 0} candidate(s)
                </p>
              </div>
            </button>
          );
        })}

        {filtered.length === 0 && (
          <p className="text-xs text-text-tertiary text-center py-6">No matching leaders found.</p>
        )}
      </div>
    </div>
  );
}
