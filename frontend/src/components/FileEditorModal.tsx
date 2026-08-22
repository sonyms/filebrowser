import React, { useState, useEffect, useRef } from 'react';
import { api } from '../services/api';
import { Save, X, RefreshCw, Check, Code } from 'lucide-react';

interface FileEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  paneType: 'local' | 'remote';
  filePath: string;
  fileName: string;
  connectionId?: string | null;
  onSaveSuccess?: () => void;
}

export const FileEditorModal: React.FC<FileEditorModalProps> = ({
  isOpen,
  onClose,
  paneType,
  filePath,
  fileName,
  connectionId,
  onSaveSuccess,
}) => {
  const [content, setContent] = useState<string>('');
  const [initialContent, setInitialContent] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);

  const isModified = content !== initialContent;

  const getLanguageLabel = (name: string): string => {
    const ext = name.split('.').pop()?.toLowerCase() || '';
    switch (ext) {
      case 'yaml':
      case 'yml':
        return 'YAML';
      case 'json':
        return 'JSON';
      case 'sh':
      case 'bash':
      case 'zsh':
        return 'SHELL';
      case 'py':
        return 'PYTHON';
      case 'js':
      case 'jsx':
        return 'JAVASCRIPT';
      case 'ts':
      case 'tsx':
        return 'TYPESCRIPT';
      case 'sql':
        return 'SQL';
      case 'html':
        return 'HTML';
      case 'css':
        return 'CSS';
      case 'md':
        return 'MARKDOWN';
      case 'env':
        return 'ENV';
      case 'log':
        return 'LOG FILE';
      case 'conf':
      case 'ini':
        return 'CONFIG';
      default:
        return 'TEXT';
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const loadFileContent = async () => {
    if (!filePath) return;
    setLoading(true);
    setError(null);
    try {
      if (paneType === 'remote') {
        if (!connectionId) throw new Error('No active SSH connection');
        const res = await api.readRemoteFile(connectionId, filePath);
        setContent(res.content);
        setInitialContent(res.content);
      } else {
        const res = await api.readLocalFile(filePath);
        setContent(res.content);
        setInitialContent(res.content);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to read file content');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadFileContent();
    }
  }, [isOpen, filePath, paneType, connectionId]);

  const handleSave = async () => {
    if (!filePath || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (paneType === 'remote') {
        if (!connectionId) throw new Error('No active SSH connection');
        await api.writeRemoteFile(connectionId, filePath, content);
      } else {
        await api.writeLocalFile(filePath, content);
      }
      setInitialContent(content);
      showToast(`✓ Saved ${fileName} successfully`);
      if (onSaveSuccess) onSaveSuccess();
    } catch (err: any) {
      setError(err.message || 'Failed to save file');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      if (isCmdOrCtrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      } else if (e.key === 'Escape') {
        if (isModified) {
          if (window.confirm('Discard unsaved changes?')) {
            onClose();
          }
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, content, initialContent, filePath, paneType, connectionId]);

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const newValue = content.substring(0, start) + '  ' + content.substring(end);
      setContent(newValue);
      setTimeout(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      }, 0);
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    if (lineNumbersRef.current) {
      lineNumbersRef.current.scrollTop = e.currentTarget.scrollTop;
    }
  };

  if (!isOpen) return null;

  const linesCount = Math.max(1, content.split('\n').length);
  const lineNumbers = Array.from({ length: linesCount }, (_, i) => i + 1);
  const langLabel = getLanguageLabel(fileName);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 font-sans select-none animate-in fade-in duration-150">
      <div className="w-full max-w-5xl h-[88vh] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col relative">
        {/* Header Bar */}
        <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400">
              <Code className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-100 truncate">{fileName}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-indigo-300 border border-slate-700 font-mono">
                  {langLabel}
                </span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-medium ${
                  paneType === 'remote' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                }`}>
                  {paneType === 'remote' ? 'Remote Host' : 'Local System'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                {filePath}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isModified && (
              <span className="text-xs text-amber-400 font-mono flex items-center gap-1 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/30">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                <span>Unsaved changes</span>
              </span>
            )}

            <button
              onClick={handleSave}
              disabled={saving || !isModified}
              className={`px-3 py-1.5 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-all shadow-md ${
                isModified
                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-600/30 cursor-pointer'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/50'
              }`}
              title="Save Changes (⌘ + S)"
            >
              {saving ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{saving ? 'Saving...' : 'Save (⌘S)'}</span>
            </button>

            <button
              onClick={() => {
                if (isModified) {
                  if (window.confirm('Discard unsaved changes?')) onClose();
                } else {
                  onClose();
                }
              }}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Close Editor (ESC)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Editor Body */}
        <div className="flex-1 min-h-0 bg-[#090d16] flex relative overflow-hidden">
          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 font-mono text-xs">
              <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin mb-2" />
              <span>Loading {fileName}...</span>
            </div>
          ) : error ? (
            <div className="flex-1 p-6 flex flex-col items-center justify-center text-rose-400 font-mono text-xs text-center">
              <div className="p-3 rounded-full bg-rose-500/10 border border-rose-500/30 mb-2">
                <X className="w-6 h-6 text-rose-400" />
              </div>
              <span className="font-bold text-sm text-slate-200 mb-1">Failed to Open File</span>
              <span className="max-w-md text-rose-300 bg-slate-950 p-3 rounded-xl border border-slate-800">{error}</span>
              <button
                onClick={loadFileContent}
                className="mt-4 px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs transition-colors"
              >
                Retry Loading
              </button>
            </div>
          ) : (
            <div className="flex-1 flex w-full h-full min-h-0 relative overflow-hidden font-mono text-xs leading-relaxed">
              <div
                ref={lineNumbersRef}
                className="w-12 py-3 bg-slate-950 text-slate-600 text-right pr-3 select-none overflow-hidden shrink-0 border-r border-slate-800/80 font-mono text-[11px]"
              >
                {lineNumbers.map((num) => (
                  <div key={num} className="h-5">
                    {num}
                  </div>
                ))}
              </div>

              <textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                onScroll={handleScroll}
                spellCheck={false}
                className="flex-1 h-full w-full bg-[#090d16] text-slate-200 p-3 focus:outline-none resize-none font-mono text-xs leading-5 tracking-wide overflow-auto selection:bg-indigo-500/40"
              />
            </div>
          )}

          {toastMessage && (
            <div className="absolute bottom-4 right-4 z-50 bg-emerald-950/95 border border-emerald-500/80 text-emerald-200 px-4 py-2 rounded-xl text-xs font-mono font-semibold shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
              <Check className="w-4 h-4 text-emerald-400" />
              <span>{toastMessage}</span>
            </div>
          )}
        </div>

        {/* Footer Bar */}
        <div className="px-4 py-2 bg-slate-950 border-t border-slate-800 text-[11px] text-slate-500 font-mono flex items-center justify-between shrink-0 select-none">
          <div className="flex items-center gap-4">
            <span>Lines: {linesCount}</span>
            <span>Characters: {content.length}</span>
            <span>Encoding: UTF-8</span>
          </div>
          <div className="flex items-center gap-3">
            <kbd className="px-1.5 py-0.5 bg-slate-900 rounded border border-slate-800 text-slate-400">
              ⌘ + S to Save
            </kbd>
            <kbd className="px-1.5 py-0.5 bg-slate-900 rounded border border-slate-800 text-slate-400">
              ESC to Close
            </kbd>
          </div>
        </div>
      </div>
    </div>
  );
};
