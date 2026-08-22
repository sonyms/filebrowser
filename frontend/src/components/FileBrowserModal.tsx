import React, { useState, useEffect } from 'react';
import type { DirectoryListing, FileItem } from '../types';
import { api } from '../services/api';
import { Folder, FileText, ArrowUp, RefreshCw, X, Check } from 'lucide-react';

interface FileBrowserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectFile: (selectedPath: string) => void;
  paneType: 'local' | 'remote';
  connectionId?: string;
  initialPath?: string;
  sourceFileName?: string;
}

export const FileBrowserModal: React.FC<FileBrowserModalProps> = ({
  isOpen,
  onClose,
  onSelectFile,
  paneType,
  connectionId,
  initialPath = '.',
  sourceFileName = '',
}) => {
  const [currentPath, setCurrentPath] = useState<string>(initialPath);
  const [listing, setListing] = useState<DirectoryListing | null>(null);
  const [selectedItem, setSelectedItem] = useState<FileItem | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadDirectory = async (path: string) => {
    setLoading(true);
    setError(null);
    try {
      if (paneType === 'local') {
        const data = await api.getLocalFiles(path);
        setListing(data);
        setCurrentPath(data.path);
      } else if (paneType === 'remote' && connectionId) {
        const data = await api.getRemoteFiles(connectionId, path);
        setListing(data);
        setCurrentPath(data.path);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load directory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadDirectory(initialPath || (paneType === 'local' ? '~' : '.'));
      setSelectedItem(null);
    }
  }, [isOpen, initialPath, paneType, connectionId]);

  if (!isOpen) return null;

  const handleDoubleClick = (item: FileItem) => {
    if (item.type === 'directory' || item.name === '..') {
      loadDirectory(item.path);
    } else if (item.type === 'file') {
      setSelectedItem(item);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-6 font-sans">
      <div className="w-full max-w-2xl h-[70vh] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 border-b border-slate-800 select-none shrink-0">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              Select {paneType === 'remote' ? 'Remote' : 'Local'} File to Compare
              {loading && <RefreshCw className="w-3.5 h-3.5 text-indigo-400 animate-spin" />}
            </h3>
            {sourceFileName && (
              <p className="text-[11px] text-slate-400 font-mono">
                Comparing against: <strong className="text-sky-400">{sourceFileName}</strong>
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Path Breadcrumb Input */}
        <div className="flex items-center gap-2 px-4 py-2 bg-slate-950/60 border-b border-slate-800 shrink-0">
          <button
            onClick={() => {
              const parent = currentPath.substring(0, currentPath.lastIndexOf('/')) || '/';
              loadDirectory(parent);
            }}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors shrink-0"
            title="Parent Directory"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <span className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1 text-xs text-slate-200 font-mono truncate">
            {currentPath}
          </span>
          <button
            onClick={() => loadDirectory(currentPath)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors shrink-0"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {error && (
          <div className="p-3 m-3 bg-rose-950/80 border border-rose-800/80 rounded-xl text-rose-300 text-xs font-mono shrink-0">
            {error}
          </div>
        )}

        {/* File Directory List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2 font-mono text-xs divide-y divide-slate-800/50">
          {listing?.items.map((item, idx) => {
            const isSelected = selectedItem?.path === item.path;
            const isDir = item.type === 'directory' || item.name === '..';

            return (
              <div
                key={idx}
                onClick={() => setSelectedItem(item)}
                onDoubleClick={() => handleDoubleClick(item)}
                className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-indigo-600/30 text-white border border-indigo-500/40'
                    : 'hover:bg-slate-800/60 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5 truncate">
                  {isDir ? (
                    <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                  )}
                  <span className={`truncate ${isDir ? 'font-semibold text-slate-200' : ''}`}>
                    {item.name}
                  </span>
                </div>

                <div className="text-[10px] text-slate-500 shrink-0">
                  {isDir ? 'Folder' : `${(item.size / 1024).toFixed(1)} KB`}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between px-5 py-3 bg-slate-900 border-t border-slate-800 shrink-0">
          <div className="text-xs text-slate-400 truncate max-w-xs font-mono">
            {selectedItem && selectedItem.type === 'file' ? (
              <span>Selected: <strong className="text-white">{selectedItem.name}</strong></span>
            ) : (
              <span>Double-click to navigate, click a file to select.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              disabled={!selectedItem || selectedItem.type !== 'file'}
              onClick={() => {
                if (selectedItem && selectedItem.type === 'file') {
                  onSelectFile(selectedItem.path);
                  onClose();
                }
              }}
              className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-indigo-600/30 transition-all"
            >
              <Check className="w-4 h-4" />
              <span>Select File</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
