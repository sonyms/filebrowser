import React, { useEffect, useRef } from 'react';
import { ExternalLink, FileText } from 'lucide-react';

interface OpenChoiceMenuProps {
  x: number;
  y: number;
  fileName: string;
  paneType: 'local' | 'remote';
  onClose: () => void;
  onOpenSystem: () => void;
  onOpenInApp: () => void;
}

export const OpenChoiceMenu: React.FC<OpenChoiceMenuProps> = ({
  x,
  y,
  fileName,
  paneType,
  onClose,
  onOpenSystem,
  onOpenInApp,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      className="fixed z-50 min-w-[230px] bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl text-slate-200 text-xs py-1.5 backdrop-blur-md font-sans select-none"
      style={{ top: `${y}px`, left: `${x}px` }}
    >
      <div className="px-3.5 py-1.5 text-[10px] text-slate-500 truncate border-b border-slate-800 mb-1">
        Open "{fileName}" with
      </div>

      <button
        onClick={() => { onOpenSystem(); onClose(); }}
        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-indigo-600/30 hover:text-white transition-colors whitespace-nowrap"
      >
        <ExternalLink className="w-4 h-4 text-sky-400 shrink-0" />
        <span>{paneType === 'local' ? 'System Default App' : 'System Editor (VS Code)'}</span>
      </button>

      <button
        onClick={() => { onOpenInApp(); onClose(); }}
        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-indigo-600/30 hover:text-white transition-colors text-indigo-300 font-medium whitespace-nowrap"
      >
        <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
        <span>Quick Edit in App Modal</span>
      </button>
    </div>
  );
};
