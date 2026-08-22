import React from 'react';
import { Trash2, RefreshCw } from 'lucide-react';

export interface ProgressModalProps {
  isOpen: boolean;
  title: string;
  currentItemName: string;
  completedCount: number;
  totalCount: number;
}

export const ProgressModal: React.FC<ProgressModalProps> = ({
  isOpen,
  title,
  currentItemName,
  completedCount,
  totalCount,
}) => {
  if (!isOpen) return null;

  const percentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 font-sans select-none animate-in fade-in duration-150">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 flex flex-col items-center text-center space-y-4">
        {/* Animated Icon */}
        <div className="relative flex items-center justify-center w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400">
          <Trash2 className="w-7 h-7 animate-bounce" />
          <div className="absolute -bottom-1 -right-1 p-1 bg-slate-900 rounded-full border border-slate-800">
            <RefreshCw className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
          </div>
        </div>

        {/* Title & Item Name */}
        <div>
          <h3 className="text-sm font-bold text-slate-100">{title}</h3>
          <p className="text-xs text-indigo-300 font-mono mt-1 truncate max-w-[320px]">
            {currentItemName || 'Processing...'}
          </p>
        </div>

        {/* Progress Bar Container */}
        <div className="w-full space-y-2">
          <div className="w-full bg-slate-950 border border-slate-800 rounded-full h-3.5 p-0.5 overflow-hidden shadow-inner">
            <div
              className="bg-gradient-to-r from-indigo-500 to-rose-500 h-full rounded-full transition-all duration-200 shadow-md shadow-indigo-500/30"
              style={{ width: `${percentage}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
            <span>{completedCount} of {totalCount} items</span>
            <span className="font-bold text-slate-200">{percentage}%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
