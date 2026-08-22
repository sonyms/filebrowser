import React, { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { api } from '../services/api';
import type { ConnectionStatus } from '../types';
import { PodPickerModal } from './PodPickerModal';
import {
  Terminal as TerminalIcon,
  X,
  RefreshCw,
  Command,
  Play,
  Search,
  Sparkles,
  Trash2,
  Split,
  GripVertical,
  Plus,
  Box,
  Square,
  Maximize2,
  Minimize2,
} from 'lucide-react';

const STORAGE_SNIPPETS_KEY = 'remote_workspace_terminal_snippets';
const STORAGE_TERMINAL_PANES_KEY = 'remote_workspace_terminal_panes';

export interface CommandSnippet {
  id: string;
  name: string;
  command: string;
  category: 'Kubernetes & Kubectl' | 'System' | 'Disk & Memory' | 'Logs & Processes' | 'Network & Docker' | 'Custom';
}

const DEFAULT_SNIPPETS: CommandSnippet[] = [
  {
    id: 'k1',
    name: '🚀 Switch User & Pick Pod Logs',
    command: `sudo -u appuser -i bash -c 'select POD in $(kubectl get pods -n default --no-headers -o custom-columns=":metadata.name"); do [ -n "$POD" ] && kubectl logs -f "$POD" -n default; break; done'`,
    category: 'Kubernetes & Kubectl',
  },
  {
    id: 'k2',
    name: '📦 List Pods in default namespace',
    command: 'sudo -u appuser kubectl get pods -n default',
    category: 'Kubernetes & Kubectl',
  },
  {
    id: 'k3',
    name: '🔍 Interactive Pod Log Selector (Bash)',
    command: `select POD in $(kubectl get pods -n default --no-headers -o custom-columns=":metadata.name"); do [ -n "$POD" ] && kubectl logs -f "$POD" -n default; break; done`,
    category: 'Kubernetes & Kubectl',
  },
  {
    id: 'k4',
    name: '📊 Describe Pods in default namespace',
    command: 'sudo -u appuser kubectl describe pods -n default',
    category: 'Kubernetes & Kubectl',
  },
  {
    id: 'k5',
    name: '🔄 Restart Pod Deployment',
    command: 'sudo -u appuser kubectl rollout restart deployment -n default',
    category: 'Kubernetes & Kubectl',
  },
  {
    id: 'k6',
    name: '⚡ Check Running Background Jobs',
    command: 'jobs -l',
    category: 'Logs & Processes',
  },
  {
    id: 'k7',
    name: '🔍 Find Running kubectl Processes',
    command: 'ps aux | grep kubectl',
    category: 'Logs & Processes',
  },
  { id: '1', name: 'List Detailed Files', command: 'ls -la --color=auto', category: 'System' },
  { id: '2', name: 'Disk Free Space', command: 'df -h', category: 'Disk & Memory' },
  { id: '3', name: 'RAM Memory Usage', command: 'free -h 2>/dev/null || vmstat', category: 'Disk & Memory' },
  { id: '4', name: 'Follow Syslog', command: 'tail -f /var/log/syslog 2>/dev/null || tail -f /var/log/messages', category: 'Logs & Processes' },
  { id: '5', name: 'Active Processes (top)', command: 'top', category: 'Logs & Processes' },
  { id: '6', name: 'Running Docker Containers', command: 'docker ps', category: 'Network & Docker' },
  { id: '7', name: 'Open Listening Ports', command: 'ss -tulpn 2>/dev/null || netstat -tulpn', category: 'Network & Docker' },
  { id: '8', name: 'Current User & Groups', command: 'id && whoami', category: 'System' },
  { id: '9', name: 'Git Status Summary', command: 'git status -s', category: 'System' },
];

interface PaneState {
  id: string;
  title: string;
  path: string;
  flex: number;
  term: XTerm | null;
  fitAddon: FitAddon | null;
  ws: WebSocket | null;
  connected: boolean;
}

interface TerminalDrawerProps {
  connectionId: string | null;
  connection?: ConnectionStatus | null;
  initialPath?: string;
  isOpen: boolean;
  onClose: () => void;
  resetTrigger?: number;
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
}

export const TerminalDrawer: React.FC<TerminalDrawerProps> = ({
  connectionId,
  connection,
  initialPath,
  isOpen,
  onClose,
  resetTrigger = 0,
  isMaximized = false,
  onToggleMaximize,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const paneContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTimeout(() => refitAllPanes(), 50);
  }, [isMaximized]);

  const [panes, setPanes] = useState<PaneState[]>([]);
  const [activePaneId, setActivePaneId] = useState<string | null>(null);

  // Synchronous ref flag to prevent double-initialization race conditions
  const isInitializingRef = useRef<boolean>(false);
  const lastResetTriggerRef = useRef<number>(0);

  // Map of DOM canvas div refs keyed by pane.id
  const paneDomRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Resizing drag state
  const isDraggingRef = useRef<boolean>(false);
  const dragIndexRef = useRef<number>(-1);
  const dragStartXRef = useRef<number>(0);
  const initialFlexesRef = useRef<number[]>([]);

  // Snippet Palette State
  const [snippets, setSnippets] = useState<CommandSnippet[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SNIPPETS_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_SNIPPETS;
  });

  const [isPaletteOpen, setIsPaletteOpen] = useState<boolean>(false);
  const [isPodPickerOpen, setIsPodPickerOpen] = useState<boolean>(false);
  const [snippetSearch, setSnippetSearch] = useState<string>('');
  const [isAddingSnippet, setIsAddingSnippet] = useState<boolean>(false);
  const [newSnippetName, setNewSnippetName] = useState<string>('');
  const [newSnippetCmd, setNewSnippetCmd] = useState<string>('');

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2000);
  };

  useEffect(() => {
    localStorage.setItem(STORAGE_SNIPPETS_KEY, JSON.stringify(snippets));
  }, [snippets]);

  // Save active terminal pane layout to localStorage for browser refresh persistence
  useEffect(() => {
    if (panes.length > 0 && connectionId) {
      const serializable = panes.map((p) => ({
        id: p.id,
        title: p.title,
        path: p.path,
        flex: p.flex,
      }));
      localStorage.setItem(STORAGE_TERMINAL_PANES_KEY, JSON.stringify(serializable));
    }
  }, [panes, connectionId]);

  // Keyboard shortcuts listener for Palette, Splitting, Closing & Navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;

      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      const isKKey = e.code === 'KeyK' || e.key.toLowerCase() === 'k';
      const isDKey = e.code === 'KeyD' || e.key.toLowerCase() === 'd';
      const isWKey = e.code === 'KeyW' || e.key.toLowerCase() === 'w' || e.key === '∑';

      if (e.key === 'Escape' && isPaletteOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsPaletteOpen(false);
      } else if (isCmdOrCtrl && isKKey) {
        e.preventDefault();
        setIsPaletteOpen((prev) => !prev);
      } else if (isCmdOrCtrl && isDKey) {
        e.preventDefault();
        const activeIndex = panes.findIndex((p) => p.id === activePaneId);
        addPane(activeIndex >= 0 ? activeIndex : panes.length - 1);
      } else if ((e.altKey && isWKey) || (isCmdOrCtrl && e.shiftKey && isWKey)) {
        e.preventDefault();
        if (activePaneId) {
          closePane(activePaneId);
        }
      } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        if (panes.length > 1) {
          const activeIndex = panes.findIndex((p) => p.id === activePaneId);
          let nextIdx = e.key === 'ArrowLeft' ? activeIndex - 1 : activeIndex + 1;
          if (nextIdx < 0) nextIdx = panes.length - 1;
          if (nextIdx >= panes.length) nextIdx = 0;
          setActivePaneId(panes[nextIdx].id);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isPaletteOpen, panes.length, activePaneId]);

  // Create 1 single fresh terminal pane
  const createSinglePane = (pathOverride?: string) => {
    if (!connectionId) return;

    const paneId = `pane_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    const panePath = pathOverride || initialPath || '~';
    const folderName = panePath === '~' || panePath === '.' ? panePath : panePath.split('/').pop() || panePath;
    const paneTitle = `Terminal 1 (${folderName})`;

    const newPane: PaneState = {
      id: paneId,
      title: paneTitle,
      path: panePath,
      flex: 1,
      term: null,
      fitAddon: null,
      ws: null,
      connected: false,
    };

    setPanes([newPane]);
    setActivePaneId(paneId);

    setTimeout(() => {
      initPaneTerminal(paneId, connectionId, panePath);
    }, 50);
  };

  // Add a split pane next to an existing pane
  const addPane = async (insertIndex?: number, pathOverride?: string, initialCommand?: string) => {
    if (!connectionId) return;

    const paneId = `pane_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    const panePath = pathOverride || initialPath || '~';
    const folderName = panePath === '~' || panePath === '.' ? panePath : panePath.split('/').pop() || panePath;
    const paneTitle = `Terminal ${panes.length + 1} (${folderName})`;

    const newPane: PaneState = {
      id: paneId,
      title: paneTitle,
      path: panePath,
      flex: 1,
      term: null,
      fitAddon: null,
      ws: null,
      connected: false,
    };

    setPanes((prev) => {
      if (prev.length === 0) return [newPane];
      if (insertIndex !== undefined && insertIndex >= 0 && insertIndex < prev.length) {
        const next = [...prev];
        next.splice(insertIndex + 1, 0, newPane);
        return next;
      }
      return [...prev, newPane];
    });

    setActivePaneId(paneId);

    setTimeout(() => {
      initPaneTerminal(paneId, connectionId, panePath, initialCommand);
    }, 50);
  };

  // Restore saved terminal panes upon browser refresh
  const restoreSavedPanes = (savedList: Array<{ id: string; title: string; path: string; flex: number }>) => {
    const restored: PaneState[] = savedList.map((sp) => ({
      id: sp.id,
      title: sp.title,
      path: sp.path,
      flex: sp.flex || 1,
      term: null,
      fitAddon: null,
      ws: null,
      connected: false,
    }));

    setPanes(restored);
    setActivePaneId(restored[0].id);

    setTimeout(() => {
      restored.forEach((sp) => {
        initPaneTerminal(sp.id, connectionId!, sp.path);
      });
    }, 100);
  };

  // Initialize XTerm & WebSocket for a given pane ID
  const initPaneTerminal = async (paneId: string, connId: string, path: string, initialCommand?: string) => {
    const domEl = paneDomRefs.current.get(paneId);
    if (!domEl) return;

    try {
      const sessionInfo = await api.createTerminalSession(connId, path, 80, 24);

      const term = new XTerm({
        cursorBlink: true,
        theme: {
          background: '#090d16',
          foreground: '#f8fafc',
          cursor: '#6366f1',
          selectionBackground: '#4338ca80',
          black: '#1e293b',
          red: '#f43f5e',
          green: '#10b981',
          yellow: '#f59e0b',
          blue: '#3b82f6',
          magenta: '#8b5cf6',
          cyan: '#06b6d4',
          white: '#f8fafc',
        },
        fontFamily: 'Menlo, Monaco, "Courier New", monospace',
        fontSize: 13,
        lineHeight: 1.2,
      });

      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);

      domEl.innerHTML = '';
      term.open(domEl);
      fitAddon.fit();

      const wsUrl = `ws://127.0.0.1:8765/ws/terminal/${sessionInfo.session_id}`;
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        setPanes((prev) =>
          prev.map((p) => (p.id === paneId ? { ...p, connected: true } : p))
        );
        term.focus();
        if (initialCommand) {
          setTimeout(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(initialCommand + '\r');
            }
          }, 300);
        }
      };

      ws.onmessage = (event) => {
        term.write(event.data);
      };

      ws.onclose = () => {
        term.write('\r\n\x1b[31m[Terminal Session Closed]\x1b[0m\r\n');
        setPanes((prev) =>
          prev.map((p) => (p.id === paneId ? { ...p, connected: false } : p))
        );
      };

      term.onData((data) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(data);
        }
      });

      setPanes((prev) =>
        prev.map((p) =>
          p.id === paneId ? { ...p, term, fitAddon, ws } : p
        )
      );
    } catch (err: any) {
      console.error('Terminal init error:', err);
    }
  };

  // Close a specific pane
  const closePane = (paneIdToClose: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();

    const target = panes.find((p) => p.id === paneIdToClose);
    if (target) {
      if (target.ws) target.ws.close();
      if (target.term) target.term.dispose();
    }

    const remaining = panes.filter((p) => p.id !== paneIdToClose);
    setPanes(remaining);

    if (remaining.length === 0) {
      setActivePaneId(null);
      localStorage.removeItem(STORAGE_TERMINAL_PANES_KEY);
    } else if (activePaneId === paneIdToClose) {
      setActivePaneId(remaining[remaining.length - 1].id);
    }

    setTimeout(() => refitAllPanes(), 50);
  };

  // Close all panes
  const closeAllPanes = () => {
    panes.forEach((p) => {
      if (p.ws) p.ws.close();
      if (p.term) p.term.dispose();
    });
    setPanes([]);
    setActivePaneId(null);
  };

  // Refit all active XTerm instances
  const refitAllPanes = () => {
    panes.forEach((p) => {
      if (p.fitAddon && p.term) {
        try {
          p.fitAddon.fit();
          if (p.ws && p.ws.readyState === WebSocket.OPEN) {
            p.ws.send(
              JSON.stringify({
                type: 'resize',
                cols: p.term.cols,
                rows: p.term.rows,
              })
            );
          }
        } catch (e) {}
      }
    });
  };

  // Drawer initialization effect:
  // 1. User Click (resetTrigger > 0 & changed): Open 1 single fresh terminal pane!
  // 2. Browser Refresh / Page Reload (resetTrigger unchanged): Restore all saved split panes!
  useEffect(() => {
    if (!isOpen || !connectionId) {
      isInitializingRef.current = false;
      if (!connectionId && panes.length > 0) {
        closeAllPanes();
        localStorage.removeItem(STORAGE_TERMINAL_PANES_KEY);
      }
      return;
    }

    if (isOpen && connectionId && !isInitializingRef.current) {
      isInitializingRef.current = true;

      const isUserButtonClick = resetTrigger > 0 && resetTrigger !== lastResetTriggerRef.current;
      lastResetTriggerRef.current = resetTrigger;

      if (isUserButtonClick) {
        // USER CLICKED TERMINAL BUTTON: Open exactly 1 single fresh terminal pane!
        closeAllPanes();
        localStorage.removeItem(STORAGE_TERMINAL_PANES_KEY);
        createSinglePane();
      } else {
        // BROWSER REFRESH / PAGE RELOAD: Restore all saved split panes!
        try {
          const saved = localStorage.getItem(STORAGE_TERMINAL_PANES_KEY);
          if (saved) {
            const savedPanes = JSON.parse(saved);
            if (Array.isArray(savedPanes) && savedPanes.length > 0) {
              restoreSavedPanes(savedPanes);
              return;
            }
          }
        } catch (err) {
          console.error('Error reading saved terminal panes:', err);
        }

        // Fallback: 1 single pane
        createSinglePane();
      }
    }
  }, [connectionId, isOpen, resetTrigger]);

  // Handle ResizeObserver when drawer width changes
  useEffect(() => {
    if (!containerRef.current) return;

    const resizeObserver = new ResizeObserver(() => {
      refitAllPanes();
    });

    resizeObserver.observe(containerRef.current);
    return () => resizeObserver.disconnect();
  }, [panes]);

  // Interactive Drag Resizing between adjacent Panes
  const handleMouseDownResizer = (index: number, e: React.MouseEvent) => {
    e.preventDefault();
    isDraggingRef.current = true;
    dragIndexRef.current = index;
    dragStartXRef.current = e.clientX;
    initialFlexesRef.current = panes.map((p) => p.flex);

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isDraggingRef.current || !paneContainerRef.current) return;

      const deltaX = moveEvent.clientX - dragStartXRef.current;
      const containerWidth = paneContainerRef.current.clientWidth;
      if (containerWidth <= 0) return;

      const idx = dragIndexRef.current;
      const initialFlexes = initialFlexesRef.current;
      const totalFlex = initialFlexes.reduce((a, b) => a + b, 0);
      const flexDelta = (deltaX / containerWidth) * totalFlex;

      const newLeftFlex = Math.max(0.2, initialFlexes[idx] + flexDelta);
      const newRightFlex = Math.max(0.2, initialFlexes[idx + 1] - flexDelta);

      setPanes((prev) => {
        const next = [...prev];
        next[idx] = { ...next[idx], flex: newLeftFlex };
        next[idx + 1] = { ...next[idx + 1], flex: newRightFlex };
        return next;
      });

      refitAllPanes();
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      refitAllPanes();
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Run Snippet / Command in Active Pane
  const executeRawCommandInActivePane = (commandStr: string) => {
    const activePane = panes.find((p) => p.id === activePaneId) || panes[0];
    if (!activePane || !activePane.ws || activePane.ws.readyState !== WebSocket.OPEN) {
      showToast('No active terminal pane connected');
      return;
    }

    activePane.ws.send(commandStr + '\r');
    showToast(`Executed in ${activePane.title}: "${commandStr}"`);
  };

  const runSnippetInTerminal = (snippet: CommandSnippet) => {
    executeRawCommandInActivePane(snippet.command);
    setIsPaletteOpen(false);
  };

  const handleExecuteMultiPodSplit = (podNames: string[], namespace: string, sudoUser: string) => {
    if (!podNames || podNames.length === 0) return;
    const u = sudoUser ? sudoUser.trim() : '';

    const firstPod = podNames[0];
    const firstCmd = u ? `sudo su - ${u} -c "kubectl logs -f ${firstPod} -n ${namespace}"` : `kubectl logs -f ${firstPod} -n ${namespace}`;
    executeRawCommandInActivePane(firstCmd);

    for (let i = 1; i < podNames.length; i++) {
      const pod = podNames[i];
      const cmd = u ? `sudo su - ${u} -c "kubectl logs -f ${pod} -n ${namespace}"` : `kubectl logs -f ${pod} -n ${namespace}`;
      addPane(panes.length - 1, undefined, cmd);
    }
  };

  const handleAddCustomSnippet = () => {
    if (!newSnippetName.trim() || !newSnippetCmd.trim()) return;
    const newSnip: CommandSnippet = {
      id: `snip_${Date.now()}`,
      name: newSnippetName.trim(),
      command: newSnippetCmd.trim(),
      category: 'Custom',
    };
    setSnippets((prev) => [...prev, newSnip]);
    setNewSnippetName('');
    setNewSnippetCmd('');
    setIsAddingSnippet(false);
    showToast('Custom snippet saved!');
  };

  const handleDeleteCustomSnippet = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSnippets((prev) => prev.filter((s) => s.id !== id));
    showToast('Snippet removed');
  };

  const filteredSnippets = snippets.filter(
    (s) =>
      s.name.toLowerCase().includes(snippetSearch.toLowerCase()) ||
      s.command.toLowerCase().includes(snippetSearch.toLowerCase()) ||
      s.category.toLowerCase().includes(snippetSearch.toLowerCase())
  );

  if (!isOpen) return null;

  return (
    <div
      ref={containerRef}
      className="h-full w-full flex flex-col bg-slate-950 border border-slate-800 rounded-xl shadow-2xl overflow-hidden font-sans relative"
    >
      {/* Toast Notification */}
      {toastMessage && (
        <div className="absolute top-10 right-4 z-50 bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-xs font-mono shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Terminal Drawer Header Bar */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-xs text-slate-300 font-mono select-none shrink-0">
        <div className="flex items-center gap-2">
          <TerminalIcon className="w-4 h-4 text-indigo-400" />
          <span className="font-semibold text-slate-200">
            SSH Workstation ({panes.length} Pane{panes.length > 1 ? 's' : ''})
          </span>
          {initialPath && <span className="text-slate-500 font-normal">({initialPath})</span>}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {/* Snippet Palette Button */}
          <button
            onClick={() => setIsPaletteOpen(true)}
            className="px-2.5 py-1 rounded-lg bg-indigo-600/20 border border-indigo-500/30 text-indigo-300 hover:bg-indigo-600 hover:text-white transition-all text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-indigo-600/10"
            title="Open Command Snippet Palette (Cmd+K)"
          >
            <Command className="w-3.5 h-3.5 text-indigo-400" />
            <span>Snippets</span>
            <kbd className="hidden sm:inline-block px-1 py-0.2 bg-slate-950/80 rounded border border-slate-700/80 text-[10px] text-indigo-300 font-mono">
              ⌘K
            </kbd>
          </button>

          <button
            onClick={() => {
              panes.forEach((p) => initPaneTerminal(p.id, connectionId!, p.path));
            }}
            className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-200 transition-colors"
            title="Reconnect All Terminals"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          {onToggleMaximize && (
            <button
              onClick={onToggleMaximize}
              className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
              title={isMaximized ? "Restore Normal Height" : "Maximize Terminal (Full Screen)"}
            >
              {isMaximized ? (
                <Minimize2 className="w-3.5 h-3.5 text-indigo-400" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          <button
            onClick={onClose}
            className="p-1.5 hover:bg-rose-500/20 rounded-lg text-slate-400 hover:text-rose-300 transition-colors"
            title="Close Drawer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Snippet Pill Toolbar */}
      <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-950/90 border-b border-slate-900 text-[11px] font-mono text-slate-400 select-none overflow-x-auto no-scrollbar shrink-0">
        <div className="flex items-center gap-1 text-slate-500 text-[10px] uppercase font-bold shrink-0 mr-1">
          <Sparkles className="w-3 h-3 text-amber-400" />
          <span>Quick Run:</span>
        </div>
        {snippets.slice(0, 6).map((snip) => (
          <button
            key={snip.id}
            onClick={() => runSnippetInTerminal(snip)}
            className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-indigo-600/30 border border-slate-800 hover:border-indigo-500/50 text-slate-300 hover:text-white transition-all whitespace-nowrap flex items-center gap-1 shrink-0 group"
          >
            <Play className="w-2.5 h-2.5 text-indigo-400 group-hover:text-white transition-colors" />
            <span>{snip.name}</span>
          </button>
        ))}
        <button
          onClick={() => setIsPaletteOpen(true)}
          className="text-indigo-400 hover:text-indigo-300 underline text-[10px] ml-auto shrink-0 whitespace-nowrap"
        >
          More ({snippets.length})...
        </button>
      </div>

      {/* Multi-Split Resizable Terminal Canvases */}
      <div
        ref={paneContainerRef}
        className="flex-1 min-h-0 w-full overflow-hidden bg-[#090d16] relative p-1 flex flex-row select-none"
      >
        {panes.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full w-full text-slate-500 text-xs font-mono">
            <TerminalIcon className="w-8 h-8 mb-2 text-slate-700 animate-pulse" />
            <span>No open terminal panes</span>
            <button
              onClick={() => addPane()}
              className="mt-3 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md shadow-indigo-600/30"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Open Terminal Pane</span>
            </button>
          </div>
        ) : (
          panes.map((pane, idx) => {
            const isActive = pane.id === activePaneId;
            return (
              <React.Fragment key={pane.id}>
                {/* Resizer handle bar between adjacent panes */}
                {idx > 0 && (
                  <div
                    onMouseDown={(e) => handleMouseDownResizer(idx - 1, e)}
                    className="w-1.5 h-full bg-slate-900 hover:bg-indigo-500/80 cursor-col-resize flex items-center justify-center group transition-colors shrink-0 z-10"
                    title="Drag to resize panes"
                  >
                    <GripVertical className="w-3 h-3 text-slate-600 group-hover:text-white" />
                  </div>
                )}

                {/* Individual Resizable Pane */}
                <div
                  onClick={() => setActivePaneId(pane.id)}
                  className={`h-full flex flex-col min-w-[150px] bg-[#090d16] border rounded-lg overflow-hidden transition-colors ${
                    isActive
                      ? 'border-indigo-500/60 shadow-lg shadow-indigo-500/10'
                      : 'border-slate-800/80 hover:border-slate-700'
                  }`}
                  style={{ flex: pane.flex }}
                >
                  {/* Individual Pane Header */}
                  <div
                    className={`px-2.5 py-1 border-b text-[11px] font-mono font-bold flex items-center justify-between shrink-0 select-none ${
                      isActive
                        ? 'bg-slate-900 border-indigo-500/40 text-indigo-300'
                        : 'bg-slate-950 border-slate-800 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className={`w-2 h-2 rounded-full ${pane.connected ? 'bg-emerald-400' : 'bg-rose-500'}`} />
                      <span className="truncate">{pane.title}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isActive && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-300 font-normal">
                          Focused
                        </span>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (pane.ws && pane.ws.readyState === WebSocket.OPEN) {
                            pane.ws.send('\x03');
                            showToast(`Sent Interrupt (Ctrl+C) to ${pane.title}`);
                          }
                        }}
                        className="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 border border-rose-500/30 transition-colors text-[10px] font-semibold flex items-center gap-1"
                        title="Stop Running Process / Logs (Ctrl + C)"
                      >
                        <Square className="w-2.5 h-2.5 fill-current text-rose-400" />
                        <span>Stop</span>
                      </button>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setActivePaneId(pane.id);
                          setIsPodPickerOpen(true);
                        }}
                        className="px-1.5 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/40 text-cyan-300 border border-cyan-500/30 transition-colors text-[10px] font-semibold flex items-center gap-1"
                        title="Interactive Kubernetes Pod Picker Modal"
                      >
                        <Box className="w-3 h-3 text-cyan-400" />
                        <span>Pods</span>
                      </button>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          addPane(idx);
                        }}
                        className="p-0.5 rounded hover:bg-purple-500/20 text-slate-400 hover:text-purple-300 transition-colors"
                        title="Split Next Pane"
                      >
                        <Split className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => closePane(pane.id, e)}
                        className="p-0.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 transition-colors"
                        title="Close Pane"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Terminal Canvas Element */}
                  <div
                    ref={(el) => {
                      if (el) paneDomRefs.current.set(pane.id, el);
                      else paneDomRefs.current.delete(pane.id);
                    }}
                    className="flex-1 min-h-0 w-full px-2.5 pt-2.5 pb-4 overflow-hidden relative"
                  />
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* Command Snippet Palette Modal */}
      {isPaletteOpen && (
        <div
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setIsPaletteOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 font-sans select-none animate-in fade-in duration-150"
        >
          <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
            {/* Header / Search */}
            <div className="p-4 border-b border-slate-800 flex items-center gap-3">
              <Command className="w-5 h-5 text-indigo-400 shrink-0" />
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text"
                  autoFocus
                  placeholder="Search command snippets (e.g. docker, syslog, memory)..."
                  value={snippetSearch}
                  onChange={(e) => setSnippetSearch(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
                />
              </div>
              <button
                onClick={() => setIsPaletteOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Snippet List */}
            <div className="p-4 overflow-y-auto space-y-3 flex-1">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider font-mono">
                  Command Library ({filteredSnippets.length})
                </span>
                <button
                  onClick={() => setIsAddingSnippet(!isAddingSnippet)}
                  className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Custom Snippet</span>
                </button>
              </div>

              {/* Add Custom Form */}
              {isAddingSnippet && (
                <div className="bg-slate-950 border border-indigo-500/40 rounded-xl p-3 space-y-2 animate-in fade-in duration-150">
                  <div className="text-xs font-semibold text-indigo-300 font-mono">New Custom Command</div>
                  <input
                    type="text"
                    placeholder="Snippet Name (e.g. Restart Nginx)"
                    value={newSnippetName}
                    onChange={(e) => setNewSnippetName(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
                  />
                  <textarea
                    placeholder="Command (e.g. sudo systemctl restart nginx)"
                    value={newSnippetCmd}
                    onChange={(e) => setNewSnippetCmd(e.target.value)}
                    rows={2}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
                  />
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      onClick={() => setIsAddingSnippet(false)}
                      className="px-3 py-1 rounded-lg bg-slate-800 text-slate-400 text-xs font-semibold hover:bg-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleAddCustomSnippet}
                      className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-500 shadow-md shadow-indigo-600/30"
                    >
                      Save Snippet
                    </button>
                  </div>
                </div>
              )}

              {filteredSnippets.length === 0 ? (
                <div className="text-center py-8 text-slate-500 text-xs font-mono">
                  No snippets found matching "{snippetSearch}"
                </div>
              ) : (
                filteredSnippets.map((snip) => (
                  <div
                    key={snip.id}
                    onClick={() => runSnippetInTerminal(snip)}
                    className="group border border-slate-800 hover:border-indigo-500/50 bg-slate-950/60 hover:bg-slate-950 rounded-xl p-3 transition-all cursor-pointer flex items-center justify-between gap-3 shadow-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-200 group-hover:text-indigo-300 transition-colors">
                          {snip.name}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 font-mono">
                          {snip.category}
                        </span>
                      </div>
                      <div className="text-xs text-emerald-400/90 font-mono mt-1 truncate bg-slate-900/80 px-2 py-1 rounded border border-slate-800/60">
                        $ {snip.command}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={(e) => handleDeleteCustomSnippet(snip.id, e)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors opacity-70 group-hover:opacity-100"
                        title="Delete Snippet"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 group-hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1 transition-all shadow-md shadow-indigo-600/20"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Run</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-2.5 bg-slate-950 border-t border-slate-800 text-[11px] text-slate-500 font-mono flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span>Click command to run in focused pane</span>
                <button
                  onClick={() => {
                    setSnippets(DEFAULT_SNIPPETS);
                    showToast('Reset to default snippets');
                  }}
                  className="text-slate-400 hover:text-indigo-300 underline text-[10px]"
                >
                  Reset Defaults
                </button>
              </div>
              <kbd className="px-1.5 py-0.5 bg-slate-900 rounded border border-slate-800 text-slate-400">
                ESC to close
              </kbd>
            </div>
          </div>
        </div>
      )}

      {/* Kubernetes Pod Picker Modal */}
      <PodPickerModal
        isOpen={isPodPickerOpen}
        onClose={() => setIsPodPickerOpen(false)}
        connectionId={connectionId}
        connection={connection}
        onExecuteCommand={(cmd) => executeRawCommandInActivePane(cmd)}
        onExecuteMultiPodSplit={(podNames, ns, user) => handleExecuteMultiPodSplit(podNames, ns, user)}
      />
    </div>
  );
};
