import React, { useEffect, useRef } from 'react';
import type { FileItem } from '../types';
import { FolderOpen, Edit, Trash2, FolderPlus, Copy, Terminal, ExternalLink, GitCompare, Code, FileText } from 'lucide-react';

interface ContextMenuProps {
  x: number;
  y: number;
  item: FileItem | null;
  selectedCount?: number;
  paneType: 'local' | 'remote';
  onClose: () => void;
  onOpen: () => void;
  onEditFile?: () => void;
  onRename: () => void;
  onDelete: () => void;
  onMkdir: () => void;
  onCopyPath: () => void;
  onOpenTerminalHere?: () => void;
  onCompareWithRemote?: () => void;
  onCompareWithLocal?: () => void;
  onCompareVSCode?: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  item,
  selectedCount = 1,
  paneType,
  onClose,
  onOpen,
  onEditFile,
  onRename,
  onDelete,
  onMkdir,
  onCopyPath,
  onOpenTerminalHere,
  onCompareWithRemote,
  onCompareWithLocal,
  onCompareVSCode,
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

  if (x === 0 && y === 0) return null;

  return (
    <div
      ref={menuRef}
      className="fixed z-50 min-w-[220px] bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl text-slate-200 text-xs py-1.5 backdrop-blur-md font-sans select-none"
      style={{ top: `${y}px`, left: `${x}px` }}
    >
      {item && (
        <>
          <button
            onClick={() => { onOpen(); onClose(); }}
            className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-indigo-600/30 hover:text-white transition-colors whitespace-nowrap"
          >
            {item.type === 'directory' ? (
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <ExternalLink className="w-4 h-4 text-sky-400 shrink-0" />
            )}
            <span>
              {item.type === 'directory'
                ? 'Open Directory'
                : paneType === 'local'
                ? 'Open in System Default App'
                : 'Open in System Editor (VS Code)'}
            </span>
          </button>

          {item.type === 'file' && onEditFile && (
            <button
              onClick={() => { onEditFile(); onClose(); }}
              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-indigo-600/30 hover:text-white transition-colors text-indigo-300 font-medium whitespace-nowrap"
            >
              <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Quick Edit in App Modal (⌘S)</span>
            </button>
          )}
          
          {item.type === 'file' && (
            <>
              <button
                onClick={() => {
                  if (paneType === 'local' && onCompareWithRemote) onCompareWithRemote();
                  if (paneType === 'remote' && onCompareWithLocal) onCompareWithLocal();
                  onClose();
                }}
                className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-indigo-600/30 hover:text-white transition-colors whitespace-nowrap"
              >
                <GitCompare className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>Compare (Web UI)</span>
              </button>

              {onCompareVSCode && (
                <button
                  onClick={() => {
                    onCompareVSCode();
                    onClose();
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-indigo-600/30 hover:text-white transition-colors text-indigo-300 font-medium whitespace-nowrap"
                >
                  <Code className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Compare (VS Code)</span>
                </button>
              )}
            </>
          )}

          <button
            onClick={() => { onRename(); onClose(); }}
            className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-indigo-600/30 hover:text-white transition-colors whitespace-nowrap"
          >
            <Edit className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Rename</span>
          </button>

          <button
            onClick={() => { onDelete(); onClose(); }}
            className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-rose-600/30 text-rose-300 hover:text-white transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{selectedCount > 1 ? `Delete (${selectedCount} items)` : 'Delete'}</span>
          </button>

          <div className="my-1 border-t border-slate-800" />
        </>
      )}

      <button
        onClick={() => { onMkdir(); onClose(); }}
        className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-indigo-600/30 hover:text-white transition-colors whitespace-nowrap"
      >
        <FolderPlus className="w-4 h-4 text-blue-400 shrink-0" />
        <span>New Directory</span>
      </button>

      {item && (
        <button
          onClick={() => { onCopyPath(); onClose(); }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-indigo-600/30 hover:text-white transition-colors whitespace-nowrap"
        >
          <Copy className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Copy Path</span>
        </button>
      )}

      {paneType === 'remote' && onOpenTerminalHere && (
        <button
          onClick={() => { onOpenTerminalHere(); onClose(); }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-indigo-600/30 hover:text-white transition-colors whitespace-nowrap"
        >
          <Terminal className="w-4 h-4 text-purple-400 shrink-0" />
          <span>Open Terminal Here</span>
        </button>
      )}
    </div>
  );
};
