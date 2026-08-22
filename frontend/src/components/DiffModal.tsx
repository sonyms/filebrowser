import React, { useEffect, useState, useRef } from 'react';
import { api, type DiffChunk } from '../services/api';
import { X, GitCompare, Plus, Minus, RefreshCw, Save, Check, FastForward, Rewind, ChevronsRight, ChevronsLeft, Code } from 'lucide-react';

interface DiffModalProps {
  isOpen: boolean;
  onClose: () => void;
  localPath: string;
  remotePath: string;
  connectionId: string;
}

export const DiffModal: React.FC<DiffModalProps> = ({
  isOpen,
  onClose,
  localPath,
  remotePath,
  connectionId,
}) => {
  const [chunks, setChunks] = useState<DiffChunk[]>([]);
  const [additions, setAdditions] = useState<number>(0);
  const [deletions, setDeletions] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [savingLocal, setSavingLocal] = useState<boolean>(false);
  const [savingRemote, setSavingRemote] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Store active input element key for focus management
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const fetchDiff = async () => {
    if (!localPath || !remotePath || !connectionId) return;
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.compareFiles(localPath, remotePath, connectionId);
      setChunks(res.chunks);
      setAdditions(res.additions);
      setDeletions(res.deletions);
    } catch (err: any) {
      setError(err.message || 'Failed to compare files');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchDiff();
    } else {
      setChunks([]);
    }
  }, [isOpen, localPath, remotePath, connectionId]);

  // Restore focus after state update
  useEffect(() => {
    if (focusedKey && inputRefs.current.has(focusedKey)) {
      const el = inputRefs.current.get(focusedKey);
      if (el) el.focus();
    }
  }, [chunks, focusedKey]);

  if (!isOpen) return null;

  // Merge entire Chunk Left -> Right (Local -> Remote)
  const handleMergeChunkLeftToRight = (chunkIdx: number) => {
    setChunks((prev) => {
      const next = [...prev];
      const chunk = { ...next[chunkIdx] };
      chunk.right_lines = [...chunk.left_lines];
      chunk.type = 'equal';
      next[chunkIdx] = chunk;
      return next;
    });
  };

  // Merge entire Chunk Right -> Left (Remote -> Local)
  const handleMergeChunkRightToLeft = (chunkIdx: number) => {
    setChunks((prev) => {
      const next = [...prev];
      const chunk = { ...next[chunkIdx] };
      chunk.left_lines = [...chunk.right_lines];
      chunk.type = 'equal';
      next[chunkIdx] = chunk;
      return next;
    });
  };

  // Line Text Change
  const handleLeftLineChange = (chunkIdx: number, lineIdx: number, val: string) => {
    setChunks((prev) => {
      const next = [...prev];
      const chunk = { ...next[chunkIdx] };
      const newLeft = [...chunk.left_lines];
      while (newLeft.length <= lineIdx) newLeft.push('');
      newLeft[lineIdx] = val;
      chunk.left_lines = newLeft;
      chunk.type = 'modified';
      next[chunkIdx] = chunk;
      return next;
    });
  };

  const handleRightLineChange = (chunkIdx: number, lineIdx: number, val: string) => {
    setChunks((prev) => {
      const next = [...prev];
      const chunk = { ...next[chunkIdx] };
      const newRight = [...chunk.right_lines];
      while (newRight.length <= lineIdx) newRight.push('');
      newRight[lineIdx] = val;
      chunk.right_lines = newRight;
      chunk.type = 'modified';
      next[chunkIdx] = chunk;
      return next;
    });
  };

  // Enter Key -> Insert New Line ONLY into Left Side
  const handleLeftKeyDown = (chunkIdx: number, lineIdx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      setChunks((prev) => {
        const next = [...prev];
        const chunk = { ...next[chunkIdx] };
        const newLeft = [...chunk.left_lines];
        newLeft.splice(lineIdx + 1, 0, '');
        chunk.left_lines = newLeft;
        chunk.type = 'modified';
        next[chunkIdx] = chunk;
        return next;
      });
      setFocusedKey(`left_${chunkIdx}_${lineIdx + 1}`);
    } else if (e.key === 'Backspace' && chunks[chunkIdx].left_lines[lineIdx] === '') {
      if (chunks[chunkIdx].left_lines.length > 0) {
        e.preventDefault();
        setChunks((prev) => {
          const next = [...prev];
          const chunk = { ...next[chunkIdx] };
          const newLeft = [...chunk.left_lines];
          newLeft.splice(lineIdx, 1);
          chunk.left_lines = newLeft;
          chunk.type = newLeft.length === 0 ? 'add' : 'modified';
          next[chunkIdx] = chunk;
          return next;
        });
        const prevIdx = Math.max(0, lineIdx - 1);
        setFocusedKey(`left_${chunkIdx}_${prevIdx}`);
      }
    }
  };

  // Enter Key -> Insert New Line ONLY into Right Side
  const handleRightKeyDown = (chunkIdx: number, lineIdx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      setChunks((prev) => {
        const next = [...prev];
        const chunk = { ...next[chunkIdx] };
        const newRight = [...chunk.right_lines];
        newRight.splice(lineIdx + 1, 0, '');
        chunk.right_lines = newRight;
        chunk.type = 'modified';
        next[chunkIdx] = chunk;
        return next;
      });
      setFocusedKey(`right_${chunkIdx}_${lineIdx + 1}`);
    } else if (e.key === 'Backspace' && chunks[chunkIdx].right_lines[lineIdx] === '') {
      if (chunks[chunkIdx].right_lines.length > 0) {
        e.preventDefault();
        setChunks((prev) => {
          const next = [...prev];
          const chunk = { ...next[chunkIdx] };
          const newRight = [...chunk.right_lines];
          newRight.splice(lineIdx, 1);
          chunk.right_lines = newRight;
          chunk.type = newRight.length === 0 ? 'delete' : 'modified';
          next[chunkIdx] = chunk;
          return next;
        });
        const prevIdx = Math.max(0, lineIdx - 1);
        setFocusedKey(`right_${chunkIdx}_${prevIdx}`);
      }
    }
  };

  // Copy All Left -> Right
  const handleCopyAllLeftToRight = () => {
    setChunks((prev) =>
      prev.map((chunk) => ({
        ...chunk,
        right_lines: [...chunk.left_lines],
        type: 'equal',
      }))
    );
  };

  // Copy All Right -> Left
  const handleCopyAllRightToLeft = () => {
    setChunks((prev) =>
      prev.map((chunk) => ({
        ...chunk,
        left_lines: [...chunk.right_lines],
        type: 'equal',
      }))
    );
  };

  // Save Local File
  const handleSaveLocal = async () => {
    setSavingLocal(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const allLeftLines: string[] = [];
      chunks.forEach((c) => allLeftLines.push(...c.left_lines));
      const textContent = allLeftLines.join('\n') + '\n';

      await api.saveLocalDiffFile(localPath, textContent);
      setSuccessMsg('Local file saved successfully!');
      setTimeout(() => setSuccessMsg(null), 3000);
      fetchDiff();
    } catch (err: any) {
      setError(`Failed to save local file: ${err.message}`);
    } finally {
      setSavingLocal(false);
    }
  };

  // Save Remote File
  const handleSaveRemote = async () => {
    setSavingRemote(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const allRightLines: string[] = [];
      chunks.forEach((c) => allRightLines.push(...c.right_lines));
      const textContent = allRightLines.join('\n') + '\n';

      await api.saveRemoteDiffFile(connectionId, remotePath, textContent);
      setSuccessMsg('Remote file saved successfully!');
      setTimeout(() => setSuccessMsg(null), 3000);
      fetchDiff();
    } catch (err: any) {
      setError(`Failed to save remote file: ${err.message}`);
    } finally {
      setSavingRemote(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4 font-sans">
      <div className="w-full max-w-6xl h-[90vh] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 bg-slate-900 border-b border-slate-800 select-none shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <GitCompare className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                IntelliJ Style Chunk Diff & Independent Line Editor
                {loading && <RefreshCw className="w-3.5 h-3.5 text-indigo-400 animate-spin" />}
              </h2>
              <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono">
                <span className="truncate max-w-xs text-sky-400">Local: {localPath.split('/').pop()}</span>
                <span>vs</span>
                <span className="truncate max-w-xs text-emerald-400">Remote: {remotePath.split('/').pop()}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 text-xs font-mono px-3 py-1 bg-slate-950 rounded-lg border border-slate-800 mr-1">
              <span className="flex items-center text-emerald-400 font-medium">
                <Plus className="w-3 h-3 mr-0.5" />
                {additions}
              </span>
              <span className="flex items-center text-rose-400 font-medium ml-1">
                <Minus className="w-3 h-3 mr-0.5" />
                {deletions}
              </span>
            </div>

            {/* Open in VS Code Diff Button */}
            <button
              onClick={async () => {
                try {
                  await api.openVSCodeDiff(localPath, remotePath, connectionId);
                } catch (err: any) {
                  alert(`VS Code Diff Error: ${err.message}`);
                }
              }}
              className="px-2.5 py-1.5 rounded-xl bg-indigo-950/80 hover:bg-indigo-900 border border-indigo-700/80 text-indigo-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              title="Open diff natively in VS Code side-by-side viewer"
            >
              <Code className="w-3.5 h-3.5" />
              <span>VS Code Diff</span>
            </button>

            {/* Copy All Actions */}
            <button
              onClick={handleCopyAllLeftToRight}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-mono flex items-center gap-1 transition-colors"
              title="Copy ALL Local chunks → Remote"
            >
              <FastForward className="w-3.5 h-3.5 text-sky-400" />
              <span>All L→R</span>
            </button>

            <button
              onClick={handleCopyAllRightToLeft}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-mono flex items-center gap-1 transition-colors"
              title="Copy ALL Remote chunks → Local"
            >
              <Rewind className="w-3.5 h-3.5 text-emerald-400" />
              <span>All R→L</span>
            </button>

            {/* Save Buttons */}
            <button
              onClick={handleSaveLocal}
              disabled={savingLocal}
              className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-sky-600/30 transition-all disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Local</span>
            </button>

            <button
              onClick={handleSaveRemote}
              disabled={savingRemote}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-emerald-600/30 transition-all disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Remote</span>
            </button>

            <button
              onClick={fetchDiff}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
              title="Refresh Diff"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-header labels with Gutter Header */}
        <div className="grid grid-cols-[1fr_72px_1fr] gap-0 bg-slate-950/90 border-b border-slate-800 px-4 py-1.5 text-[11px] font-mono select-none shrink-0">
          <div className="flex items-center justify-between text-sky-400 font-semibold pr-4">
            <span>Local File: {localPath}</span>
            <span className="text-[10px] text-slate-500">Press Enter for new line, Backspace to delete</span>
          </div>
          <div className="flex items-center justify-between text-slate-400 font-semibold px-2 border-x border-slate-800/80">
            <span>L#</span>
            <span>R#</span>
          </div>
          <div className="flex items-center justify-between text-emerald-400 font-semibold pl-4">
            <span>Remote File: {remotePath}</span>
            <span className="text-[10px] text-slate-500">Press Enter for new line, Backspace to delete</span>
          </div>
        </div>

        {successMsg && (
          <div className="px-4 py-1.5 bg-emerald-950/80 border-b border-emerald-800/80 text-emerald-300 text-xs font-mono flex items-center gap-2 shrink-0">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        {error && (
          <div className="px-4 py-1.5 bg-rose-950/80 border-b border-rose-800/80 text-rose-300 text-xs font-mono shrink-0">
            ⚠️ {error}
          </div>
        )}

        {/* Chunk Diff Canvas */}
        <div className="flex-1 min-h-0 bg-[#080b12] overflow-y-auto font-mono text-xs select-text">
          {chunks.length === 0 && !loading && (
            <div className="flex flex-col items-center justify-center h-full text-slate-500 py-12">
              <GitCompare className="w-10 h-10 mb-2 opacity-50 text-indigo-400" />
              <p className="font-semibold text-slate-300">Files are identical!</p>
            </div>
          )}

          {chunks.map((chunk, cIdx) => {
            const isDiffChunk = chunk.type !== 'equal';
            const maxLines = Math.max(chunk.left_lines.length, chunk.right_lines.length, 1);

            let chunkBg = 'bg-transparent';
            let leftBg = 'hover:bg-slate-900/40';
            let rightBg = 'hover:bg-slate-900/40';

            if (chunk.type === 'modified') {
              chunkBg = 'bg-indigo-950/20 border-y border-indigo-500/20';
              leftBg = 'bg-rose-950/40 border-l-2 border-rose-500 text-rose-200';
              rightBg = 'bg-emerald-950/40 border-l-2 border-emerald-500 text-emerald-200';
            } else if (chunk.type === 'delete') {
              chunkBg = 'bg-rose-950/20 border-y border-rose-500/20';
              leftBg = 'bg-rose-950/40 border-l-2 border-rose-500 text-rose-200';
              rightBg = 'bg-slate-950/80 text-slate-600 font-mono italic';
            } else if (chunk.type === 'add') {
              chunkBg = 'bg-emerald-950/20 border-y border-emerald-500/20';
              leftBg = 'bg-slate-950/80 text-slate-600 font-mono italic';
              rightBg = 'bg-emerald-950/40 border-l-2 border-emerald-500 text-emerald-200';
            }

            return (
              <div key={cIdx} className={`relative my-0.5 ${chunkBg}`}>
                {/* Chunk Single Action Header Button in Center Gutter */}
                {isDiffChunk && (
                  <div className="absolute top-1.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 bg-slate-900/90 border border-slate-700/80 rounded-full px-2 py-0.5 shadow-lg backdrop-blur-sm">
                    {(chunk.type === 'modified' || chunk.type === 'delete') && (
                      <button
                        onClick={() => handleMergeChunkLeftToRight(cIdx)}
                        className="p-1 rounded-full bg-sky-600/30 hover:bg-sky-500 text-sky-300 hover:text-white transition-colors"
                        title="Accept Left Chunk → Copy to Remote"
                      >
                        <ChevronsRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {(chunk.type === 'modified' || chunk.type === 'add') && (
                      <button
                        onClick={() => handleMergeChunkRightToLeft(cIdx)}
                        className="p-1 rounded-full bg-emerald-600/30 hover:bg-emerald-500 text-emerald-300 hover:text-white transition-colors"
                        title="Accept Right Chunk → Copy to Local"
                      >
                        <ChevronsLeft className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {/* Render chunk lines */}
                {Array.from({ length: maxLines }).map((_, lIdx) => {
                  const hasLeft = lIdx < chunk.left_lines.length;
                  const hasRight = lIdx < chunk.right_lines.length;

                  const leftContent = chunk.left_lines[lIdx] ?? '';
                  const rightContent = chunk.right_lines[lIdx] ?? '';

                  const leftNo = hasLeft && chunk.left_start_line ? chunk.left_start_line + lIdx : '—';
                  const rightNo = hasRight && chunk.right_start_line ? chunk.right_start_line + lIdx : '—';

                  const leftKey = `left_${cIdx}_${lIdx}`;
                  const rightKey = `right_${cIdx}_${lIdx}`;

                  return (
                    <div
                      key={lIdx}
                      className="grid grid-cols-[1fr_72px_1fr] gap-0 items-center py-0.5"
                    >
                      {/* Left Pane Line */}
                      <div className={`flex items-center px-3 py-0.5 min-h-[24px] ${hasLeft ? leftBg : 'bg-slate-950/60 border-r border-slate-900'}`}>
                        {hasLeft ? (
                          <input
                            ref={(el) => { if (el) inputRefs.current.set(leftKey, el); }}
                            type="text"
                            value={leftContent}
                            onChange={(e) => handleLeftLineChange(cIdx, lIdx, e.target.value)}
                            onKeyDown={(e) => handleLeftKeyDown(cIdx, lIdx, e)}
                            onFocus={() => setFocusedKey(leftKey)}
                            className="w-full bg-transparent text-slate-200 border-b border-transparent focus:border-indigo-500 focus:outline-none font-mono text-xs"
                          />
                        ) : (
                          <div className="w-full text-[10px] text-slate-700 italic select-none">
                            // (no line on local)
                          </div>
                        )}
                      </div>

                      {/* Center Gutter: Dual Line Numbers Side-by-Side */}
                      <div className="flex items-center justify-between px-2 text-[10px] select-none font-mono border-x border-slate-800/80 bg-slate-950/60 min-h-[24px]">
                        <span className={`w-6 text-right font-semibold ${hasLeft ? 'text-slate-400' : 'text-slate-700'}`}>
                          {leftNo}
                        </span>
                        <span className={`w-6 text-right font-semibold ${hasRight ? 'text-slate-400' : 'text-slate-700'}`}>
                          {rightNo}
                        </span>
                      </div>

                      {/* Right Pane Line */}
                      <div className={`flex items-center px-3 py-0.5 min-h-[24px] ${hasRight ? rightBg : 'bg-slate-950/60 border-l border-slate-900'}`}>
                        {hasRight ? (
                          <input
                            ref={(el) => { if (el) inputRefs.current.set(rightKey, el); }}
                            type="text"
                            value={rightContent}
                            onChange={(e) => handleRightLineChange(cIdx, lIdx, e.target.value)}
                            onKeyDown={(e) => handleRightKeyDown(cIdx, lIdx, e)}
                            onFocus={() => setFocusedKey(rightKey)}
                            className="w-full bg-transparent text-slate-200 border-b border-transparent focus:border-indigo-500 focus:outline-none font-mono text-xs"
                          />
                        ) : (
                          <div className="w-full text-[10px] text-slate-700 italic select-none">
                            // (no line on remote)
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
