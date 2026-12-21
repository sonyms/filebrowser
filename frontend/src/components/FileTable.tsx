import React, { useState, useRef } from 'react';
import type { FileItem } from '../types';
import { Folder, FileText, Link, CornerLeftUp, FolderInput } from 'lucide-react';

interface FileTableProps {
  items: FileItem[];
  selectedPaths: Set<string>;
  paneType: 'local' | 'remote';
  currentPath?: string;
  editingPath?: string | null;
  editingName?: string;
  onEditingNameChange?: (val: string) => void;
  onSubmitRename?: () => void;
  onCancelRename?: () => void;
  isCreatingDir?: boolean;
  newDirName?: string;
  onNewDirNameChange?: (val: string) => void;
  onSubmitMkdir?: () => void;
  onCancelMkdir?: () => void;
  onSelect: (item: FileItem, e: React.MouseEvent) => void;
  onDoubleClick: (item: FileItem, e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent, item: FileItem) => void;
  onEmptyContextMenu?: (e: React.MouseEvent) => void;
  onDragStart: (e: React.DragEvent, item: FileItem) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent, targetFolderPath?: string) => void;
}

export const FileTable: React.FC<FileTableProps> = ({
  items,
  selectedPaths,
  paneType,
  currentPath = '',
  editingPath,
  editingName,
  onEditingNameChange,
  onSubmitRename,
  onCancelRename,
  isCreatingDir,
  newDirName,
  onNewDirNameChange,
  onSubmitMkdir,
  onCancelMkdir,
  onSelect,
  onDoubleClick,
  onContextMenu,
  onEmptyContextMenu,
  onDragStart,
  onDragOver,
  onDrop,
}) => {
  const [isDraggingOverContainer, setIsDraggingOverContainer] = useState(false);
  const [hoveredFolderItem, setHoveredFolderItem] = useState<FileItem | null>(null);
  const dragCounterRef = useRef(0);

  const formatSize = (bytes: number): string => {
    if (bytes === 0) return '--';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const formatDate = (timestamp: number): string => {
    if (!timestamp) return '--';
    const date = new Date(timestamp * 1000);
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const renderIcon = (item: FileItem) => {
    if (item.name === '..') {
      return <CornerLeftUp className="w-4 h-4 text-sky-400 shrink-0" />;
    }
    // A symlink keeps the chain icon (and its usual color) regardless of
    // whether it points at a folder or a file; item.type already reflects
    // the target, so navigating/opening it works the same as a real one.
    if (item.is_symlink) {
      return <Link className="w-4 h-4 text-cyan-400 shrink-0" />;
    }
    switch (item.type) {
      case 'directory':
        return <Folder className="w-4 h-4 text-amber-400 fill-amber-400/20 shrink-0" />;
      default:
        return <FileText className="w-4 h-4 text-slate-400 shrink-0" />;
    }
  };

  const handleContainerContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (onEmptyContextMenu) {
      onEmptyContextMenu(e);
    }
  };

  const handleDragEnterContainer = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (dragCounterRef.current === 1) {
      setIsDraggingOverContainer(true);
    }
  };

  const handleDragLeaveContainer = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDraggingOverContainer(false);
      setHoveredFolderItem(null);
    }
  };

  const [dropEffectCoords, setDropEffectCoords] = useState<{ x: number; y: number; text: string } | null>(null);

  const handleContainerDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingOverContainer(false);
    const targetFolder = hoveredFolderItem ? hoveredFolderItem.path : undefined;
    
    // Trigger drop particle ripple animation at cursor position
    setDropEffectCoords({
      x: e.clientX,
      y: e.clientY,
      text: hoveredFolderItem ? `Into ${hoveredFolderItem.name}` : `Transferred!`,
    });

    setTimeout(() => setDropEffectCoords(null), 800);

    setHoveredFolderItem(null);
    onDrop(e, targetFolder);
  };

  const handleCustomDragStart = (e: React.DragEvent, item: FileItem) => {
    // Generate custom dark glowing floating drag badge
    const count = selectedPaths.size > 1 ? selectedPaths.size : 1;
    const ghost = document.createElement('div');
    ghost.style.position = 'absolute';
    ghost.style.top = '-9999px';
    ghost.style.left = '-9999px';
    ghost.style.padding = '6px 12px';
    ghost.style.background = '#090d16';
    ghost.style.border = '1px solid #6366f1';
    ghost.style.borderRadius = '8px';
    ghost.style.boxShadow = '0 10px 25px -5px rgba(0, 0, 0, 0.7), 0 0 12px rgba(99, 102, 241, 0.5)';
    ghost.style.color = '#ffffff';
    ghost.style.fontFamily = 'sans-serif';
    ghost.style.fontSize = '11px';
    ghost.style.fontWeight = '600';
    ghost.style.display = 'flex';
    ghost.style.alignItems = 'center';
    ghost.style.gap = '6px';
    ghost.style.pointerEvents = 'none';

    const paneLabel = paneType === 'local' ? 'Local' : 'Remote';
    const folderHint = currentPath ? ` (${currentPath.split('/').pop() || currentPath})` : '';

    ghost.innerHTML = `
      <span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:#10b981; box-shadow:0 0 6px #10b981;"></span>
      <span>${count > 1 ? `📦 ${count} Items [${paneLabel}]` : `📄 ${item.name}${folderHint}`}</span>
    `;

    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, 12, 12);
    setTimeout(() => {
      if (document.body.contains(ghost)) {
        document.body.removeChild(ghost);
      }
    }, 0);

    onDragStart(e, item);
  };

  return (
    <div
      className={`flex-1 min-h-0 overflow-y-auto rounded-b-lg border transition-all duration-200 font-sans text-xs select-none relative ${
        isDraggingOverContainer
          ? 'border-indigo-500/60 shadow-lg shadow-indigo-500/10'
          : 'bg-slate-950/60 border-slate-800/60'
      }`}
      onDragEnter={handleDragEnterContainer}
      onDragOver={(e) => {
        onDragOver(e);
      }}
      onDragLeave={handleDragLeaveContainer}
      onDrop={handleContainerDrop}
      onContextMenu={handleContainerContextMenu}
    >
      {/* Shimmer Border Animation on Active Drag */}
      {isDraggingOverContainer && (
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-indigo-500 via-emerald-400 to-cyan-500 animate-pulse z-30 pointer-events-none" />
      )}

      <table className="w-full text-left border-collapse">
        <thead className="sticky top-0 bg-slate-900/90 backdrop-blur border-b border-slate-800 text-slate-400 select-none font-medium z-10">
          <tr>
            <th className="py-2 px-3">Name</th>
            <th className="py-2 px-3 w-28">Owner</th>
            <th className="py-2 px-3 w-28">Group</th>
            <th className="py-2 px-3 w-24 text-right">Size</th>
            <th className="py-2 px-3 w-36">Modified</th>
            <th className="py-2 px-3 w-20">Mode</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/40 text-slate-300 font-mono">
          {/* Inline New Directory Creation Row */}
          {isCreatingDir && (
            <tr className="bg-indigo-600/20 text-white font-medium border-l-2 border-indigo-500">
              <td className="py-1.5 px-3 flex items-center gap-2.5 truncate font-sans">
                <Folder className="w-4 h-4 text-amber-400 fill-amber-400/20 shrink-0" />
                <input
                  autoFocus
                  type="text"
                  value={newDirName}
                  onChange={(e) => onNewDirNameChange && onNewDirNameChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onSubmitMkdir && onSubmitMkdir();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      onCancelMkdir && onCancelMkdir();
                    }
                  }}
                  onBlur={() => onSubmitMkdir && onSubmitMkdir()}
                  className="bg-slate-900 border border-indigo-500 rounded px-2 py-0.5 text-xs text-white focus:outline-none w-full font-mono shadow-lg"
                  onClick={(e) => e.stopPropagation()}
                />
              </td>
              <td className="py-2 px-3 text-slate-500 truncate">--</td>
              <td className="py-2 px-3 text-slate-500 truncate">--</td>
              <td className="py-2 px-3 text-right text-slate-500">--</td>
              <td className="py-2 px-3 text-slate-500">Just now</td>
              <td className="py-2 px-3 text-slate-500">0755</td>
            </tr>
          )}

          {items.map((item) => {
            const isSelected = selectedPaths.has(item.path);
            const isEditing = editingPath === item.path;
            const isParent = item.name === '..';
            const isFolderDropTarget = hoveredFolderItem?.path === item.path;

            return (
              <tr
                key={item.path + item.name}
                draggable={!isParent && !isEditing}
                onDragStart={(e) => handleCustomDragStart(e, item)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (item.type === 'directory' && !isParent) {
                    setHoveredFolderItem(item);
                  }
                  onDragOver(e);
                }}
                onDragLeave={() => {
                  if (hoveredFolderItem?.path === item.path) {
                    setHoveredFolderItem(null);
                  }
                }}
                onClick={(e) => onSelect(item, e)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!isEditing) onDoubleClick(item, e);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onContextMenu(e, item);
                }}
                className={`group cursor-pointer select-none transition-all duration-150 ${
                  isFolderDropTarget
                    ? 'bg-indigo-600/40 text-white font-semibold border-l-4 border-emerald-400 shadow-md shadow-indigo-500/20'
                    : isSelected
                    ? 'bg-indigo-600/30 text-white font-medium border-l-2 border-indigo-500'
                    : 'hover:bg-slate-800/50 hover:text-slate-100'
                }`}
              >
                <td className="py-1.5 px-3 flex items-center gap-2.5 truncate font-sans">
                  {renderIcon(item)}
                  {isEditing ? (
                    <input
                      autoFocus
                      type="text"
                      value={editingName}
                      onChange={(e) => onEditingNameChange && onEditingNameChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onSubmitRename && onSubmitRename();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          onCancelRename && onCancelRename();
                        }
                      }}
                      onBlur={() => onSubmitRename && onSubmitRename()}
                      className="bg-slate-900 border border-indigo-500 rounded px-2 py-0.5 text-xs text-white focus:outline-none w-full font-mono shadow-lg"
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <span className={`truncate flex items-center gap-2 ${isParent ? 'text-sky-300 font-medium' : ''}`}>
                      <span>{item.name}</span>
                      {isFolderDropTarget && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono border border-emerald-500/40 flex items-center gap-1 animate-pulse">
                          <FolderInput className="w-3 h-3 text-emerald-400" />
                          <span>Drop Inside</span>
                        </span>
                      )}
                    </span>
                  )}
                </td>
                <td className="py-2 px-3 text-slate-400 group-hover:text-slate-300 truncate">
                  {isParent ? '--' : item.owner || 'unknown'}
                </td>
                <td className="py-2 px-3 text-slate-400 group-hover:text-slate-300 truncate">
                  {isParent ? '--' : item.group || 'unknown'}
                </td>
                <td className="py-2 px-3 text-right text-slate-400 group-hover:text-slate-300">
                  {item.type === 'directory' ? '--' : formatSize(item.size)}
                </td>
                <td className="py-2 px-3 text-slate-400 group-hover:text-slate-300 truncate">
                  {isParent ? '--' : formatDate(item.mtime)}
                </td>
                <td className="py-2 px-3 text-slate-500 group-hover:text-slate-400">
                  {isParent ? '--' : item.mode}
                </td>
              </tr>
            );
          })}
          {items.length === 0 && !isCreatingDir && (
            <tr>
              <td colSpan={6} className="py-8 text-center text-slate-500 italic">
                Empty directory
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Floating Particle Sparkle Ripple on Drop */}
      {dropEffectCoords && (
        <div
          className="fixed pointer-events-none z-50 transform -translate-x-1/2 -translate-y-1/2 flex flex-col items-center animate-in fade-in zoom-in-75 duration-300"
          style={{ left: dropEffectCoords.x, top: dropEffectCoords.y }}
        >
          <div className="w-10 h-10 rounded-full bg-emerald-500/30 border border-emerald-400 animate-ping absolute" />
          <div className="px-3 py-1.5 rounded-full bg-slate-900/95 border border-emerald-400/80 text-emerald-300 text-xs font-mono font-bold shadow-2xl shadow-emerald-500/40 flex items-center gap-1.5 z-10">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>✨ {dropEffectCoords.text}</span>
          </div>
        </div>
      )}
    </div>
  );
};
