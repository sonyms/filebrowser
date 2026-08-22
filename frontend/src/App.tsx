import { useState, useEffect, useRef } from 'react';
import type { ConnectionProfile, ConnectionStatus, FileItem } from './types';
import { Header } from './components/Header';
import { LocalPane } from './components/LocalPane';
import { RemotePane } from './components/RemotePane';
import { TerminalDrawer } from './components/TerminalDrawer';
import { ShortcutsModal } from './components/ShortcutsModal';
import { ProgressModal } from './components/ProgressModal';
import { TransferQueue } from './components/TransferQueue';
import { ConnectionModal } from './components/ConnectionModal';
import { DiffModal } from './components/DiffModal';
import { FileBrowserModal } from './components/FileBrowserModal';
import { api } from './services/api';
import { GripVertical, GripHorizontal } from 'lucide-react';

const STORAGE_PROFILES_KEY = 'remote_workspace_profiles';
const STORAGE_LAST_PROFILE_KEY = 'remote_workspace_last_profile';
const STORAGE_LAST_PROFILE_OBJ_KEY = 'remote_workspace_last_profile_obj';
const STORAGE_ACTIVE_CONN_KEY = 'remote_workspace_active_conn';
const STORAGE_USER_DISCONNECTED_KEY = 'remote_workspace_user_disconnected';
const STORAGE_LOCAL_PATH_KEY = 'remote_workspace_local_path';
const STORAGE_REMOTE_PATH_KEY = 'remote_workspace_remote_path';
const STORAGE_TERMINAL_OPEN_KEY = 'remote_workspace_terminal_open';
const STORAGE_TERMINAL_PATH_KEY = 'remote_workspace_terminal_path';

export function App() {
  const [connection, setConnection] = useState<ConnectionStatus | null>(null);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState<boolean>(false);
  const [isTerminalOpen, setIsTerminalOpen] = useState<boolean>(() => {
    return localStorage.getItem(STORAGE_TERMINAL_OPEN_KEY) === 'true';
  });
  const [terminalPath, setTerminalPath] = useState<string>(() => {
    return localStorage.getItem(STORAGE_TERMINAL_PATH_KEY) || '';
  });
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const [resetTerminalTrigger, setResetTerminalTrigger] = useState<number>(0);
  const [isTerminalMaximized, setIsTerminalMaximized] = useState<boolean>(false);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState<boolean>(false);

  // Global Keyboard Shortcuts Listener
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing inside input / textarea
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      const isNKey = e.code === 'KeyN' || e.key.toLowerCase() === 'n' || e.key === '˜';
      const isJKey = e.code === 'KeyJ' || e.key.toLowerCase() === 'j';
      const isRKey = e.code === 'KeyR' || e.key.toLowerCase() === 'r';

      if (e.key === '?' || (isCmdOrCtrl && e.key === '/')) {
        e.preventDefault();
        setIsShortcutsModalOpen((prev) => !prev);
      } else if (isCmdOrCtrl && isJKey) {
        e.preventDefault();
        handleToggleTerminal();
      } else if (isCmdOrCtrl && isRKey) {
        e.preventDefault();
        setRefreshKey(Date.now());
      } else if (isCmdOrCtrl && e.shiftKey && isNKey) {
        e.preventDefault();
        setIsConnectModalOpen(true);
      } else if ((isCmdOrCtrl || e.altKey) && isNKey && !e.shiftKey) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('trigger-new-folder-local'));
        window.dispatchEvent(new CustomEvent('trigger-new-folder-remote'));
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isTerminalOpen]);

  // File Browser Modal State for Diff Selection
  const [browserModal, setBrowserModal] = useState<{
    isOpen: boolean;
    paneType: 'local' | 'remote';
    sourceFile: FileItem | null;
    initialPath: string;
    mode: 'in-app' | 'vscode';
  }>({
    isOpen: false,
    paneType: 'remote',
    sourceFile: null,
    initialPath: '.',
    mode: 'in-app',
  });

  // Diff Modal State
  const [diffState, setDiffState] = useState<{
    isOpen: boolean;
    localPath: string;
    remotePath: string;
  }>({
    isOpen: false,
    localPath: '',
    remotePath: '',
  });

  // Pane Resize States
  const [leftPaneWidth, setLeftPaneWidth] = useState<number>(50); // percentage
  const [terminalHeight, setTerminalHeight] = useState<number>(260); // pixels
  const [isDraggingH, setIsDraggingH] = useState<boolean>(false);
  const [isDraggingV, setIsDraggingV] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement>(null);

  // Persist terminal open/closed state & active path across page refreshes
  useEffect(() => {
    localStorage.setItem(STORAGE_TERMINAL_OPEN_KEY, String(isTerminalOpen));
  }, [isTerminalOpen]);

  useEffect(() => {
    if (terminalPath) {
      localStorage.setItem(STORAGE_TERMINAL_PATH_KEY, terminalPath);
    }
  }, [terminalPath]);

  // Auto-restore SSH connection on page refresh ONLY if user was connected (not manually disconnected)
  useEffect(() => {
    const restoreSession = async () => {
      // 1. Check if python backend ALREADY has an active SSH session alive!
      try {
        const activeConn = await api.getActiveConnection();
        if (activeConn && activeConn.connected) {
          setConnection(activeConn);
          localStorage.setItem(STORAGE_ACTIVE_CONN_KEY, JSON.stringify(activeConn));
          localStorage.removeItem(STORAGE_USER_DISCONNECTED_KEY);
          return;
        }
      } catch (e) {}

      // 2. If user manually clicked Disconnect, do NOT auto-reconnect on fresh start
      const wasUserDisconnected = localStorage.getItem(STORAGE_USER_DISCONNECTED_KEY) === 'true';
      if (wasUserDisconnected) {
        return;
      }

      try {
        let targetProfile: ConnectionProfile | null = null;

        // Try local storage obj first
        const lastObjStr = localStorage.getItem(STORAGE_LAST_PROFILE_OBJ_KEY);
        if (lastObjStr) {
          try {
            targetProfile = JSON.parse(lastObjStr);
          } catch {}
        }

        // Try server-saved profiles (cross-browser config)
        if (!targetProfile) {
          const serverProfiles = await api.getSavedProfiles();
          if (serverProfiles.profiles.length > 0) {
            targetProfile = serverProfiles.profiles.find((p) => p.id === serverProfiles.last_profile_id) || serverProfiles.profiles[0];
          }
        }

        // Fallback to local storage profile id
        if (!targetProfile) {
          const lastProfileId = localStorage.getItem(STORAGE_LAST_PROFILE_KEY);
          const profilesStr = localStorage.getItem(STORAGE_PROFILES_KEY);

          if (lastProfileId && profilesStr) {
            const profiles: ConnectionProfile[] = JSON.parse(profilesStr);
            targetProfile = profiles.find((p) => p.id === lastProfileId) || null;
          }
        }

        if (targetProfile) {
          const status = await api.connect(targetProfile);
          setConnection(status);
          localStorage.setItem(STORAGE_ACTIVE_CONN_KEY, JSON.stringify(status));
          localStorage.setItem(STORAGE_LAST_PROFILE_OBJ_KEY, JSON.stringify(targetProfile));
          localStorage.removeItem(STORAGE_USER_DISCONNECTED_KEY);
        }
      } catch (err) {
        console.error('Auto-connect on refresh failed:', err);
      }
    };

    restoreSession();
  }, []);

  const workspaceRef = useRef<HTMLDivElement>(null);

  // Handle Horizontal (Left/Right) & Vertical (Terminal) Resizing
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDraggingH && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const newWidth = (offsetX / rect.width) * 100;
        setLeftPaneWidth(Math.min(80, Math.max(20, newWidth)));
      }
      if (isDraggingV && workspaceRef.current) {
        const bounds = workspaceRef.current.getBoundingClientRect();
        const newHeight = bounds.bottom - e.clientY;
        setTerminalHeight(Math.min(bounds.height * 0.75, Math.max(120, newHeight)));
      }
    };

    const handleMouseUp = () => {
      setIsDraggingH(false);
      setIsDraggingV(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    if (isDraggingH || isDraggingV) {
      document.body.style.cursor = isDraggingH ? 'col-resize' : 'row-resize';
      document.body.style.userSelect = 'none';
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingH, isDraggingV]);

  const handleDisconnect = async () => {
    if (connection) {
      try {
        await api.disconnect(connection.id);
      } catch (err) {
        console.error(err);
      }
      setConnection(null);
      setIsTerminalOpen(false);
      localStorage.removeItem(STORAGE_ACTIVE_CONN_KEY);
      // Explicitly flag user disconnect so page refresh will stay disconnected
      localStorage.setItem(STORAGE_USER_DISCONNECTED_KEY, 'true');
    }
  };

  const [transferProgress, setTransferProgress] = useState<{
    isOpen: boolean;
    title: string;
    currentItemName: string;
    completedCount: number;
    totalCount: number;
  }>({
    isOpen: false,
    title: '',
    currentItemName: '',
    completedCount: 0,
    totalCount: 0,
  });

  const handleDropLocalToRemote = async (localInput: FileItem | FileItem[], remoteDestDir: string) => {
    if (!connection) return;
    const items = Array.isArray(localInput) ? localInput : [localInput];
    if (items.length === 0) return;

    setTransferProgress({
      isOpen: true,
      title: `Uploading ${items.length} item${items.length > 1 ? 's' : ''} to Remote Host...`,
      currentItemName: items[0].name,
      completedCount: 0,
      totalCount: items.length,
    });

    try {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        setTransferProgress({
          isOpen: true,
          title: `Uploading ${items.length} item${items.length > 1 ? 's' : ''} to Remote Host...`,
          currentItemName: item.name,
          completedCount: i,
          totalCount: items.length,
        });
        const destPath = `${remoteDestDir}/${item.name}`;
        await api.uploadFile(connection.id, item.path, destPath);
        setTransferProgress({
          isOpen: true,
          title: `Uploading ${items.length} item${items.length > 1 ? 's' : ''} to Remote Host...`,
          currentItemName: item.name,
          completedCount: i + 1,
          totalCount: items.length,
        });
      }
    } catch (err: any) {
      alert(`Upload error: ${err.message}`);
    } finally {
      setTransferProgress((prev) => ({ ...prev, isOpen: false }));
      setRefreshKey(Date.now());
    }
  };

  const handleDropRemoteToLocal = async (remoteInput: FileItem | FileItem[], localDestDir: string) => {
    if (!connection) return;
    const items = Array.isArray(remoteInput) ? remoteInput : [remoteInput];
    if (items.length === 0) return;

    setTransferProgress({
      isOpen: true,
      title: `Downloading ${items.length} item${items.length > 1 ? 's' : ''} to Local System...`,
      currentItemName: items[0].name,
      completedCount: 0,
      totalCount: items.length,
    });

    try {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        setTransferProgress({
          isOpen: true,
          title: `Downloading ${items.length} item${items.length > 1 ? 's' : ''} to Local System...`,
          currentItemName: item.name,
          completedCount: i,
          totalCount: items.length,
        });
        const destPath = `${localDestDir}/${item.name}`;
        await api.downloadFile(connection.id, item.path, destPath);
        setTransferProgress({
          isOpen: true,
          title: `Downloading ${items.length} item${items.length > 1 ? 's' : ''} to Local System...`,
          currentItemName: item.name,
          completedCount: i + 1,
          totalCount: items.length,
        });
      }
    } catch (err: any) {
      alert(`Download error: ${err.message}`);
    } finally {
      setTransferProgress((prev) => ({ ...prev, isOpen: false }));
      setRefreshKey(Date.now());
    }
  };

  const handleCompareLocalFile = (localItem: FileItem) => {
    if (!connection) {
      alert('Please connect to a remote server to compare files');
      return;
    }
    const currentRemoteDir = localStorage.getItem(STORAGE_REMOTE_PATH_KEY) || '.';
    setBrowserModal({
      isOpen: true,
      paneType: 'remote',
      sourceFile: localItem,
      initialPath: currentRemoteDir,
      mode: 'in-app',
    });
  };

  const handleCompareRemoteFile = (remoteItem: FileItem) => {
    if (!connection) return;
    const currentLocalDir = localStorage.getItem(STORAGE_LOCAL_PATH_KEY) || '~';
    setBrowserModal({
      isOpen: true,
      paneType: 'local',
      sourceFile: remoteItem,
      initialPath: currentLocalDir,
      mode: 'in-app',
    });
  };

  const handleCompareVSCodeLocalFile = (localItem: FileItem) => {
    if (!connection) {
      alert('Please connect to a remote server to compare files');
      return;
    }
    const currentRemoteDir = localStorage.getItem(STORAGE_REMOTE_PATH_KEY) || '.';
    setBrowserModal({
      isOpen: true,
      paneType: 'remote',
      sourceFile: localItem,
      initialPath: currentRemoteDir,
      mode: 'vscode',
    });
  };

  const handleCompareVSCodeRemoteFile = (remoteItem: FileItem) => {
    if (!connection) return;
    const currentLocalDir = localStorage.getItem(STORAGE_LOCAL_PATH_KEY) || '~';
    setBrowserModal({
      isOpen: true,
      paneType: 'local',
      sourceFile: remoteItem,
      initialPath: currentLocalDir,
      mode: 'vscode',
    });
  };

  const handleFileSelectedForDiff = async (selectedPath: string) => {
    if (!browserModal.sourceFile || !connection) return;

    const localPath = browserModal.paneType === 'remote' ? browserModal.sourceFile.path : selectedPath;
    const remotePath = browserModal.paneType === 'remote' ? selectedPath : browserModal.sourceFile.path;

    if (browserModal.mode === 'vscode') {
      try {
        await api.openVSCodeDiff(localPath, remotePath, connection.id);
      } catch (err: any) {
        alert(`VS Code Diff Error: ${err.message}`);
      }
    } else {
      setDiffState({
        isOpen: true,
        localPath,
        remotePath,
      });
    }
  };

  const handleToggleTerminal = () => {
    if (!isTerminalOpen) {
      setResetTerminalTrigger(Date.now());
      setIsTerminalOpen(true);
    } else {
      setIsTerminalOpen(false);
    }
  };

  const handleOpenTerminalHere = (path: string) => {
    setTerminalPath(path);
    setResetTerminalTrigger(Date.now());
    setIsTerminalOpen(true);
  };

  const handleTransferComplete = () => {
    setRefreshKey(Date.now());
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-950 text-slate-100 overflow-hidden font-sans select-none antialiased">
      {/* Header */}
      <Header
        connection={connection}
        onOpenConnectModal={() => setIsConnectModalOpen(true)}
        onDisconnect={handleDisconnect}
        onToggleTerminal={handleToggleTerminal}
        isTerminalOpen={isTerminalOpen}
        onOpenShortcuts={() => setIsShortcutsModalOpen(true)}
      />

      {/* Global Drag Overlay to lock cursor & prevent pointer loss over XTerm canvas */}
      {(isDraggingH || isDraggingV) && (
        <div
          className={`fixed inset-0 z-50 select-none ${
            isDraggingH ? 'cursor-col-resize' : 'cursor-row-resize'
          }`}
        />
      )}

      {/* Workspace Area */}
      <div ref={workspaceRef} className="flex-1 min-h-0 flex flex-col overflow-hidden relative p-3">
        {/* File Panes Container */}
        <main
          ref={containerRef}
          className="flex-1 min-h-0 flex gap-0 overflow-hidden relative"
        >
          {/* Left Pane: Local Filesystem */}
          <div style={{ width: `${leftPaneWidth}%` }} className="h-full min-w-0 pr-1.5">
            <LocalPane
              onDropRemoteItem={handleDropRemoteToLocal}
              onCompareWithRemote={handleCompareLocalFile}
              onCompareVSCodeWithRemote={handleCompareVSCodeLocalFile}
              refreshKey={refreshKey}
            />
          </div>

          {/* Resizable Splitter Handle (Left/Right) */}
          <div
            onMouseDown={() => setIsDraggingH(true)}
            className="w-3 flex items-center justify-center cursor-col-resize group hover:bg-indigo-500/20 rounded-md transition-colors shrink-0"
            title="Drag to resize left/right file panes"
          >
            <div className="w-1 h-8 rounded bg-slate-700 group-hover:bg-indigo-400 transition-colors flex items-center justify-center">
              <GripVertical className="w-2.5 h-2.5 text-slate-400 group-hover:text-slate-950 opacity-0 group-hover:opacity-100" />
            </div>
          </div>

          {/* Right Pane: Remote Linux SFTP Filesystem */}
          <div style={{ width: `${100 - leftPaneWidth}%` }} className="h-full min-w-0 pl-1.5">
            <RemotePane
              connection={connection}
              onDropLocalItem={handleDropLocalToRemote}
              onOpenTerminalHere={handleOpenTerminalHere}
              onCompareWithLocal={handleCompareRemoteFile}
              onCompareVSCodeWithLocal={handleCompareVSCodeRemoteFile}
              refreshKey={refreshKey}
            />
          </div>
        </main>

        {/* Resizable Terminal Splitter Handle (Vertical) */}
        {isTerminalOpen && !isTerminalMaximized && (
          <div
            onMouseDown={() => setIsDraggingV(true)}
            className="h-3 w-full flex items-center justify-center cursor-row-resize group hover:bg-indigo-500/20 transition-colors shrink-0 my-1 z-30"
            title="Drag to resize terminal height"
          >
            <div className="h-1 w-12 rounded bg-slate-700 group-hover:bg-indigo-400 transition-colors flex items-center justify-center">
              <GripHorizontal className="w-3 h-3 text-slate-950 opacity-0 group-hover:opacity-100" />
            </div>
          </div>
        )}

        {/* Bottom Resizable Terminal 3rd Pane (with Maximized Support) */}
        {isTerminalOpen && (
          <div
            style={isTerminalMaximized ? { height: 'calc(100vh - 50px)' } : { height: `${terminalHeight}px` }}
            className={`w-full ${
              isTerminalMaximized
                ? 'absolute bottom-0 left-0 right-0 z-40 bg-slate-950 flex flex-col shadow-2xl border-t border-slate-800'
                : 'shrink-0'
            }`}
          >
            <TerminalDrawer
              connectionId={connection?.id || null}
              connection={connection}
              initialPath={terminalPath}
              isOpen={isTerminalOpen}
              onClose={() => {
                setIsTerminalOpen(false);
                setIsTerminalMaximized(false);
              }}
              resetTrigger={resetTerminalTrigger}
              isMaximized={isTerminalMaximized}
              onToggleMaximize={() => setIsTerminalMaximized((prev) => !prev)}
            />
          </div>
        )}
      </div>

      {/* Transfer Queue */}
      <TransferQueue onTransferComplete={handleTransferComplete} />

      {/* Connection Profile Modal */}
      <ConnectionModal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        onConnected={(status, profile) => {
          setConnection(status);
          localStorage.setItem(STORAGE_ACTIVE_CONN_KEY, JSON.stringify(status));
          localStorage.removeItem(STORAGE_USER_DISCONNECTED_KEY);
          if (profile) {
            localStorage.setItem(STORAGE_LAST_PROFILE_OBJ_KEY, JSON.stringify(profile));
            if (profile.id) {
              localStorage.setItem(STORAGE_LAST_PROFILE_KEY, profile.id);
            }
          }
          setIsConnectModalOpen(false);
        }}
      />

      {/* Interactive File Browser Selector Modal for Diff Comparison */}
      <FileBrowserModal
        isOpen={browserModal.isOpen}
        onClose={() => setBrowserModal({ ...browserModal, isOpen: false })}
        onSelectFile={handleFileSelectedForDiff}
        paneType={browserModal.paneType}
        connectionId={connection?.id}
        initialPath={browserModal.initialPath}
        sourceFileName={browserModal.sourceFile?.name}
      />

      {/* Diff Modal */}
      {connection && (
        <DiffModal
          isOpen={diffState.isOpen}
          onClose={() => setDiffState({ ...diffState, isOpen: false })}
          localPath={diffState.localPath}
          remotePath={diffState.remotePath}
          connectionId={connection.id}
        />
      )}

      {/* Keyboard Shortcuts Guide Modal */}
      <ShortcutsModal
        isOpen={isShortcutsModalOpen}
        onClose={() => setIsShortcutsModalOpen(false)}
      />

      {/* Multi-file Drag & Drop Progress Modal */}
      <ProgressModal
        isOpen={transferProgress.isOpen}
        title={transferProgress.title}
        currentItemName={transferProgress.currentItemName}
        completedCount={transferProgress.completedCount}
        totalCount={transferProgress.totalCount}
      />
    </div>
  );
}

export default App;
