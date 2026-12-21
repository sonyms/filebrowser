import React, { useState, useEffect, useMemo } from 'react';
import type { DirectoryListing, FileItem, ConnectionStatus } from '../types';
import { api } from '../services/api';
import { FileTable } from './FileTable';
import { ContextMenu } from './ContextMenu';
import { ConfirmModal } from './ConfirmModal';
import { ProgressModal } from './ProgressModal';
import { FileEditorModal } from './FileEditorModal';
import { OpenChoiceMenu } from './OpenChoiceMenu';
import { Server, RefreshCw, ArrowUp, FolderPlus, UserCheck, Search, Filter, Trash2, CheckSquare, Bookmark, Plus, X, Folder } from 'lucide-react';

const STORAGE_REMOTE_PATH_KEY = 'remote_workspace_remote_path';
const STORAGE_REMOTE_BOOKMARKS_KEY = 'remote_workspace_remote_bookmarks';
const DEFAULT_REMOTE_BOOKMARKS = ['.', '/home', '/var/log', '/opt', '/etc'];

function matchWildcard(filename: string, pattern: string): boolean {
  if (!pattern.trim()) return true;
  const p = pattern.trim();
  let patterns = [p];
  if (p.toLowerCase().endsWith('.yaml')) {
    patterns.push(p.slice(0, -5) + '.yml');
  } else if (p.toLowerCase().endsWith('.yml')) {
    patterns.push(p.slice(0, -4) + '.yaml');
  }

  for (const pat of patterns) {
    if (pat.includes('*') || pat.includes('?')) {
      const regexPattern = '^' + pat
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\?/g, '.') + '$';
      try {
        const regex = new RegExp(regexPattern, 'i');
        if (regex.test(filename)) return true;
      } catch {
        if (filename.toLowerCase().includes(pat.toLowerCase())) return true;
      }
    } else {
      if (filename.toLowerCase().includes(pat.toLowerCase())) return true;
    }
  }
  return false;
}

interface RemotePaneProps {
  connection: ConnectionStatus | null;
  onDropLocalItem?: (items: FileItem | FileItem[], remoteDestDir: string) => void;
  onOpenTerminalHere?: (remotePath: string) => void;
  onCompareWithLocal?: (remoteItem: FileItem) => void;
  onCompareVSCodeWithLocal?: (remoteItem: FileItem) => void;
  refreshKey?: number;
}

export const RemotePane: React.FC<RemotePaneProps> = ({
  connection,
  onDropLocalItem,
  onOpenTerminalHere,
  onCompareWithLocal,
  onCompareVSCodeWithLocal,
  refreshKey,
}) => {
  const [currentPath, setCurrentPath] = useState<string>(() => {
    return localStorage.getItem(STORAGE_REMOTE_PATH_KEY) || '.';
  });
  const [pathInput, setPathInput] = useState<string>(currentPath);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isRecursive, setIsRecursive] = useState<boolean>(false);
  const [listing, setListing] = useState<DirectoryListing | null>(null);
  const [searchResults, setSearchResults] = useState<DirectoryListing | null>(null);

  const getBookmarkKey = (conn: ConnectionStatus | null) => {
    if (!conn) return STORAGE_REMOTE_BOOKMARKS_KEY;
    const targetUser = conn.browse_as || conn.username || 'user';
    return `${STORAGE_REMOTE_BOOKMARKS_KEY}_${conn.host}_${targetUser}`;
  };

  const getDefaultBookmarks = (conn: ConnectionStatus | null) => {
    if (!conn) return DEFAULT_REMOTE_BOOKMARKS;
    const targetUser = conn.browse_as || conn.username || '';
    const userHome = targetUser ? `/home/${targetUser}` : '.';
    return Array.from(new Set(['.', userHome, '/var/log', '/opt', '/etc'])).filter(Boolean);
  };

  // Directory Bookmarks State (isolated per SSH connection)
  const [bookmarks, setBookmarks] = useState<string[]>(() => {
    const storageKey = getBookmarkKey(connection);
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : getDefaultBookmarks(connection);
    } catch {
      return getDefaultBookmarks(connection);
    }
  });

  useEffect(() => {
    const storageKey = getBookmarkKey(connection);
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        setBookmarks(JSON.parse(saved));
      } else {
        const defaults = getDefaultBookmarks(connection);
        setBookmarks(defaults);
        localStorage.setItem(storageKey, JSON.stringify(defaults));
      }
    } catch {
      setBookmarks(getDefaultBookmarks(connection));
    }
  }, [connection?.id, connection?.host, connection?.browse_as, connection?.username]);

  const handleAddBookmark = () => {
    if (!currentPath || bookmarks.includes(currentPath)) return;
    const next = [...bookmarks, currentPath];
    setBookmarks(next);
    const storageKey = getBookmarkKey(connection);
    localStorage.setItem(storageKey, JSON.stringify(next));
  };

  const handleRemoveBookmark = (pathToRemove: string) => {
    const next = bookmarks.filter((b) => b !== pathToRemove);
    setBookmarks(next);
    const storageKey = getBookmarkKey(connection);
    localStorage.setItem(storageKey, JSON.stringify(next));
  };

  // Multi-selection state
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [lastClickedIndex, setLastClickedIndex] = useState<number | null>(null);

  // Inline rename state
  const [editingItemPath, setEditingItemPath] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string>('');

  // Inline new directory creation state
  const [isCreatingDir, setIsCreatingDir] = useState<boolean>(false);
  const [newDirName, setNewDirName] = useState<string>('New Folder');

  // Stylish Confirm Modal state
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    items: string[];
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    items: [],
    onConfirm: () => {},
  });

  // Deletion Progress Modal state
  const [progressModal, setProgressModal] = useState<{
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

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; item: FileItem | null } | null>(null);

  // Global event listener for New Folder shortcut
  useEffect(() => {
    const handleNewFolder = () => {
      if (connection) {
        setIsCreatingDir(true);
        setNewDirName('New Folder');
      }
    };
    window.addEventListener('trigger-new-folder-remote', handleNewFolder);
    return () => window.removeEventListener('trigger-new-folder-remote', handleNewFolder);
  }, [connection]);

  const loadDirectory = async (path: string) => {
    if (!connection || !connection.connected) return;
    setLoading(true);
    setError(null);
    setSearchResults(null);
    try {
      const data = await api.getRemoteFiles(connection.id, path);
      setListing(data);
      setCurrentPath(data.path);
      setPathInput(data.path);
      setSelectedPaths(new Set());
      setEditingItemPath(null);
      setIsCreatingDir(false);
      localStorage.setItem(STORAGE_REMOTE_PATH_KEY, data.path);
    } catch (err: any) {
      setError(err.message || 'Failed to load remote directory');
    } finally {
      setLoading(false);
    }
  };

  const handleRecursiveSearch = async (query: string) => {
    if (!connection || !query.trim()) {
      setSearchResults(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await api.searchRemoteFiles(connection.id, currentPath, query);
      setSearchResults(data);
    } catch (err: any) {
      setError(err.message || 'Recursive remote search failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (connection && connection.connected) {
      const savedPath = localStorage.getItem(STORAGE_REMOTE_PATH_KEY) || '.';
      loadDirectory(savedPath);
    } else {
      setListing(null);
    }
  }, [connection]);

  useEffect(() => {
    if (refreshKey && refreshKey > 0 && connection && connection.connected) {
      loadDirectory(currentPath);
    }
  }, [refreshKey]);

  useEffect(() => {
    if (isRecursive && searchQuery.trim() && connection && connection.connected) {
      const timer = setTimeout(() => {
        handleRecursiveSearch(searchQuery);
      }, 250);
      return () => clearTimeout(timer);
    } else {
      setSearchResults(null);
    }
  }, [isRecursive, searchQuery, currentPath, connection]);

  // Display either recursive search results or current directory filter
  const displayedItems = useMemo(() => {
    if (isRecursive && searchQuery.trim()) {
      return searchResults ? searchResults.items : [];
    }
    if (!listing?.items) return [];
    if (!searchQuery.trim()) return listing.items;
    return listing.items.filter((item) =>
      item.name === '..' || matchWildcard(item.name, searchQuery)
    );
  }, [listing, searchResults, isRecursive, searchQuery]);

  const handleSelect = (item: FileItem, e: React.MouseEvent) => {
    if (item.name === '..') return;

    const itemIndex = displayedItems.findIndex((i) => i.path === item.path);

    if (e.shiftKey && lastClickedIndex !== null) {
      const start = Math.min(lastClickedIndex, itemIndex);
      const end = Math.max(lastClickedIndex, itemIndex);
      const rangePaths = new Set(selectedPaths);
      for (let i = start; i <= end; i++) {
        if (displayedItems[i].name !== '..') {
          rangePaths.add(displayedItems[i].path);
        }
      }
      setSelectedPaths(rangePaths);
    } else if (e.metaKey || e.ctrlKey) {
      const next = new Set(selectedPaths);
      if (next.has(item.path)) {
        next.delete(item.path);
      } else {
        next.add(item.path);
      }
      setSelectedPaths(next);
      setLastClickedIndex(itemIndex);
    } else {
      setSelectedPaths(new Set([item.path]));
      setLastClickedIndex(itemIndex);
    }
  };

  const handleNavigate = (path: string) => {
    setSearchQuery('');
    setSearchResults(null);
    loadDirectory(path);
  };

  const [editorModal, setEditorModal] = useState<{
    isOpen: boolean;
    filePath: string;
    fileName: string;
  }>({
    isOpen: false,
    filePath: '',
    fileName: '',
  });

  const [openChoice, setOpenChoice] = useState<{ x: number; y: number; item: FileItem } | null>(null);

  const openWithSystem = async (item: FileItem) => {
    if (!connection) return;
    try {
      await api.openRemoteEdit(connection.id, item.path);
    } catch (err: any) {
      alert(`Failed to open remote file: ${err.message}`);
    }
  };

  const openInAppEditor = (item: FileItem) => {
    setEditorModal({ isOpen: true, filePath: item.path, fileName: item.name });
  };

  const handleDoubleClick = (item: FileItem, e: React.MouseEvent) => {
    if (item.type === 'directory' || item.name === '..') {
      setSelectedPaths(new Set());
      setLastClickedIndex(null);
      handleNavigate(item.path);
    } else if (item.type === 'file' && connection) {
      setOpenChoice({ x: e.clientX, y: e.clientY, item });
    }
  };

  const handleContextMenu = (e: React.MouseEvent, item: FileItem) => {
    e.preventDefault();
    if (!selectedPaths.has(item.path)) {
      setSelectedPaths(new Set([item.path]));
    }
    setContextMenu({ x: e.clientX, y: e.clientY, item });
  };

  const handleEmptyContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setSelectedPaths(new Set());
    setContextMenu({ x: e.clientX, y: e.clientY, item: null });
  };

  const handleDragStart = (e: React.DragEvent, item: FileItem) => {
    const itemsToTransfer = selectedPaths.has(item.path) && selectedPaths.size > 1
      ? displayedItems.filter((i) => selectedPaths.has(i.path) && i.name !== '..')
      : [item];
    const payload = { type: 'remote', items: itemsToTransfer };
    (window as any).__activeDragPayload = payload;
    try {
      e.dataTransfer.setData('text/plain', JSON.stringify(payload));
    } catch {}
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent, targetFolderPath?: string) => {
    e.preventDefault();
    let data: any = null;
    try {
      const dataStr = e.dataTransfer.getData('text/plain');
      if (dataStr) {
        data = JSON.parse(dataStr);
      }
    } catch {}
    if (!data && (window as any).__activeDragPayload) {
      data = (window as any).__activeDragPayload;
    }
    if (!data) return;
    (window as any).__activeDragPayload = null;

    try {
      if (data.type === 'local' && onDropLocalItem && listing) {
        const dest = targetFolderPath || listing.path;
        const itemsToTransfer = data.items || (data.item ? [data.item] : []);
        onDropLocalItem(itemsToTransfer, dest);
      } else if (data.type === 'remote' && connection && listing) {
        const destDir = targetFolderPath || listing.path;
        const itemsToMove: FileItem[] = data.items || (data.item ? [data.item] : []);

        let movedCount = 0;
        for (const item of itemsToMove) {
          if (item.path === destDir || destDir.startsWith(item.path + '/')) {
            continue; // Cannot move directory into itself
          }
          const newPath = `${destDir}/${item.name}`;
          if (item.path !== newPath) {
            try {
              await api.renameRemote(connection.id, item.path, newPath);
              movedCount++;
            } catch (err: any) {
              alert(`Move error for '${item.name}': ${err.message}`);
            }
          }
        }
        if (movedCount > 0) {
          loadDirectory(currentPath);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleStartMkdir = () => {
    setIsCreatingDir(true);
    setNewDirName('New Folder');
  };

  const handleSubmitMkdir = async () => {
    if (!connection || !isCreatingDir) return;
    const nameToCreate = newDirName.trim();
    setIsCreatingDir(false);

    if (!nameToCreate || !listing) return;
    const newPath = `${listing.path}/${nameToCreate}`;
    try {
      await api.mkdirRemote(connection.id, newPath);
      loadDirectory(listing.path);
    } catch (err: any) {
      alert(`Create directory failed: ${err.message}`);
    }
  };

  const handleCancelMkdir = () => {
    setIsCreatingDir(false);
    setNewDirName('New Folder');
  };

  const handleStartRename = (itemToRename?: FileItem | null) => {
    const selectedItem = selectedPaths.size === 1 ? displayedItems.find((i) => selectedPaths.has(i.path)) : null;
    const target = itemToRename || selectedItem;
    if (!target || target.name === '..') return;
    setEditingItemPath(target.path);
    setEditingName(target.name);
  };

  const handleSubmitRename = async () => {
    if (!connection || !editingItemPath || !editingName) {
      setEditingItemPath(null);
      return;
    }
    const originalName = editingItemPath.split('/').pop();
    if (editingName === originalName) {
      setEditingItemPath(null);
      return;
    }

    const parentDir = editingItemPath.substring(0, editingItemPath.lastIndexOf('/')) || '/';
    const newPath = `${parentDir}/${editingName}`;
    const targetPath = editingItemPath;
    setEditingItemPath(null);

    try {
      await api.renameRemote(connection.id, targetPath, newPath);
      loadDirectory(currentPath);
    } catch (err: any) {
      alert(`Rename failed: ${err.message}`);
    }
  };

  const handleCancelRename = () => {
    setEditingItemPath(null);
    setEditingName('');
  };

  const handleDelete = (itemToDelete?: FileItem | null) => {
    if (!connection) return;
    let targets: FileItem[] = [];
    if (itemToDelete) {
      if (selectedPaths.has(itemToDelete.path) && selectedPaths.size > 1) {
        targets = displayedItems.filter((i) => selectedPaths.has(i.path));
      } else {
        targets = [itemToDelete];
      }
    } else {
      targets = displayedItems.filter((i) => selectedPaths.has(i.path));
    }

    if (targets.length === 0) return;

    const names = targets.map((t) => t.name);

    setConfirmModal({
      isOpen: true,
      title: targets.length === 1 ? `Delete ${targets[0].name}?` : `Delete ${targets.length} Selected Items?`,
      message: `Are you sure you want to permanently delete ${targets.length === 1 ? `'${targets[0].name}'` : `these ${targets.length} items`} from the remote Linux host?`,
      items: names,
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));

        setProgressModal({
          isOpen: true,
          title: `Deleting ${targets.length} item${targets.length > 1 ? 's' : ''}...`,
          currentItemName: targets[0].name,
          completedCount: 0,
          totalCount: targets.length,
        });

        try {
          for (let i = 0; i < targets.length; i++) {
            const item = targets[i];
            setProgressModal({
              isOpen: true,
              title: `Deleting ${targets.length} item${targets.length > 1 ? 's' : ''}...`,
              currentItemName: item.name,
              completedCount: i,
              totalCount: targets.length,
            });
            await api.deleteRemote(connection.id, item.path);
            setProgressModal({
              isOpen: true,
              title: `Deleting ${targets.length} item${targets.length > 1 ? 's' : ''}...`,
              currentItemName: item.name,
              completedCount: i + 1,
              totalCount: targets.length,
            });
          }
        } catch (err: any) {
          alert(`Delete error: ${err.message}`);
        } finally {
          setProgressModal((prev) => ({ ...prev, isOpen: false }));
          setSelectedPaths(new Set());
          loadDirectory(currentPath);
        }
      },
    });
  };
  useEffect(() => {
    const handlePaneKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing inside an input/textarea
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      const isRKey = e.code === 'KeyR' || e.key.toLowerCase() === 'r' || e.key === '®';
      const isRenameKey = e.key === 'F2' || (e.altKey && isRKey);

      // Rename (F2 or Option + R)
      if (isRenameKey) {
        e.preventDefault();
        if (selectedPaths.size === 1) {
          const selectedPath = Array.from(selectedPaths)[0];
          const item = displayedItems.find((i) => i.path === selectedPath);
          if (item && item.name !== '..') {
            setEditingItemPath(item.path);
            setEditingName(item.name);
          }
        }
      }
      // Delete (Delete / Backspace)
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (selectedPaths.size > 0) {
          handleDelete();
        }
      }
      // Select All (Cmd + A)
      else if (isCmdOrCtrl && (e.code === 'KeyA' || e.key.toLowerCase() === 'a')) {
        e.preventDefault();
        const allPaths = new Set(displayedItems.filter((i) => i.name !== '..').map((i) => i.path));
        setSelectedPaths(allPaths);
      }
    };

    window.addEventListener('keydown', handlePaneKeyDown);
    return () => window.removeEventListener('keydown', handlePaneKeyDown);
  }, [selectedPaths, displayedItems]);

  if (!connection || !connection.connected) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-0 bg-slate-900/60 rounded-xl border border-slate-800 p-6 text-center text-slate-500">
        <Server className="w-12 h-12 mb-3 text-slate-700 animate-pulse" />
        <h3 className="text-sm font-semibold text-slate-400 mb-1">No Remote SSH Connection</h3>
        <p className="text-xs text-slate-600 max-w-xs">
          Click "New Connection" at the top to connect to any remote Linux host.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-slate-900/60 rounded-xl border border-slate-800 p-3 shadow-inner">
      {/* Header bar - Fixed height, zero layout displacement */}
      <div className="flex items-center justify-between gap-2 mb-2 select-none shrink-0 h-7">
        <div className="flex items-center gap-2 text-slate-200 font-semibold text-sm">
          <Server className="w-4 h-4 text-emerald-400" />
          <span>Remote: {connection.username}@{connection.host}</span>
          {connection.browse_as && (
            <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
              <UserCheck className="w-3 h-3 text-indigo-400" />
              Browse as: {connection.browse_as}
            </span>
          )}
          {selectedPaths.size > 0 && (
            <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-mono ml-1">
              <CheckSquare className="w-3 h-3 text-indigo-400" />
              {selectedPaths.size} selected
              <button
                onClick={() => setSelectedPaths(new Set())}
                className="ml-1 text-slate-400 hover:text-white underline text-[9px]"
              >
                Clear
              </button>
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {selectedPaths.size > 0 && (
            <button
              onClick={() => handleDelete()}
              className="px-2.5 py-1 rounded-lg bg-rose-600/20 border border-rose-500/30 text-rose-300 hover:bg-rose-600 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md shadow-rose-600/20"
              title={`Delete ${selectedPaths.size} selected items`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete ({selectedPaths.size})</span>
            </button>
          )}
          <button
            onClick={() => handleStartMkdir()}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="Create Remote Directory"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => loadDirectory(currentPath)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="Refresh Remote"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Path Breadcrumb Input & Wildcard Search Filter Bar - Fixed height, zero layout displacement */}
      <div className="flex items-center gap-2 mb-2 shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadDirectory(pathInput);
          }}
          className="flex items-center gap-1.5 flex-1"
        >
          <button
            type="button"
            onClick={() => {
              const parent = currentPath.substring(0, currentPath.lastIndexOf('/')) || '/';
              loadDirectory(parent);
            }}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors shrink-0"
            title="Parent Directory"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <input
            type="text"
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
            className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-200 font-mono focus:outline-none focus:border-indigo-500 transition-colors"
          />
        </form>

        {/* Search Input & Recursive Toggle */}
        <div className="relative flex items-center gap-1 shrink-0">
          <div className="relative w-44">
            <Search className="w-3 h-3 absolute left-2.5 top-2 text-slate-500" />
            <input
              type="text"
              placeholder={isRecursive ? "Search subdirs..." : "Filter (e.g. *.yml)"}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-7 pr-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
            />
          </div>

          <button
            onClick={() => setIsRecursive(!isRecursive)}
            className={`p-1.5 rounded-lg border text-[11px] font-mono flex items-center gap-1 transition-all ${
              isRecursive
                ? 'bg-indigo-600 border-indigo-500 text-white shadow-md shadow-indigo-600/30'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
            title={isRecursive ? "Recursive Search ON (searches subdirectories when typing search query)" : "Recursive Search OFF (filters current directory)"}
          >
            <Filter className="w-3 h-3" />
            <span>Recursive</span>
          </button>
        </div>
      </div>

      {/* Saved Directory Bookmarks Quick-Access Bar */}
      <div className="flex items-center gap-1.5 mb-2 overflow-x-auto py-1 scrollbar-none shrink-0 font-mono text-[11px] border-b border-slate-800/60 pb-1.5">
        <span className="text-amber-400 font-bold flex items-center gap-1 shrink-0 text-[10px] uppercase tracking-wider pl-0.5 select-none">
          <Bookmark className="w-3 h-3 text-amber-400 fill-amber-400/20" />
          <span>Favorites:</span>
        </span>

        {bookmarks.map((bmPath) => {
          const isCurrent = currentPath === bmPath;
          const label = bmPath === '.' ? 'Current (.)' : bmPath.split('/').filter(Boolean).pop() || bmPath;

          return (
            <div
              key={bmPath}
              className={`group flex items-center gap-1 px-2 py-0.5 rounded-lg border transition-all cursor-pointer shrink-0 ${
                isCurrent
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 font-bold shadow-sm shadow-amber-500/20'
                  : 'bg-slate-950/80 border-slate-800/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
              onClick={() => handleNavigate(bmPath)}
              title={`Navigate to ${bmPath}`}
            >
              <Folder className="w-3 h-3 text-amber-400/80 group-hover:text-amber-400" />
              <span>{label}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleRemoveBookmark(bmPath);
                }}
                className="ml-1 opacity-0 group-hover:opacity-100 hover:text-rose-400 transition-opacity"
                title="Remove from favorites"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          );
        })}

        <button
          onClick={handleAddBookmark}
          disabled={bookmarks.includes(currentPath)}
          className="px-2 py-0.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/40 text-indigo-300 border border-indigo-500/30 transition-colors text-[10px] font-semibold flex items-center gap-1 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
          title={`Bookmark current directory (${currentPath})`}
        >
          <Plus className="w-3 h-3" />
          <span>Pin Current</span>
        </button>
      </div>

      {searchQuery && (
        <div className="mb-1 text-[10px] text-indigo-300 font-mono flex items-center gap-1 shrink-0 px-1">
          <Filter className="w-2.5 h-2.5 text-indigo-400" />
          {isRecursive ? (
            <span>Found {displayedItems.length} matching files recursively in subdirectories</span>
          ) : (
            <span>Filtered {displayedItems.filter((i) => i.name !== '..').length} of {listing?.items.filter((i) => i.name !== '..').length || 0} items</span>
          )}
        </div>
      )}

      {error && (
        <div className="mb-2 p-2 bg-rose-950/80 border border-rose-800/80 rounded-lg text-rose-300 text-xs font-mono shrink-0">
          {error}
        </div>
      )}

      {/* File Table - Zero layout displacement */}
      <FileTable
        items={displayedItems}
        selectedPaths={selectedPaths}
        paneType="remote"
        currentPath={currentPath}
        editingPath={editingItemPath}
        editingName={editingName}
        onEditingNameChange={(val) => setEditingName(val)}
        onSubmitRename={handleSubmitRename}
        onCancelRename={handleCancelRename}
        isCreatingDir={isCreatingDir}
        newDirName={newDirName}
        onNewDirNameChange={(val) => setNewDirName(val)}
        onSubmitMkdir={handleSubmitMkdir}
        onCancelMkdir={handleCancelMkdir}
        onSelect={handleSelect}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
        onEmptyContextMenu={handleEmptyContextMenu}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      />

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          item={contextMenu.item}
          selectedCount={selectedPaths.size}
          paneType="remote"
          onClose={() => setContextMenu(null)}
          onOpen={() => contextMenu.item && openWithSystem(contextMenu.item)}
          onEditFile={() => contextMenu?.item && openInAppEditor(contextMenu.item)}
          onRename={() => handleStartRename(contextMenu.item)}
          onDelete={() => handleDelete(contextMenu.item)}
          onMkdir={handleStartMkdir}
          onCopyPath={() => navigator.clipboard.writeText(contextMenu.item ? contextMenu.item.path : currentPath)}
          onOpenTerminalHere={() => onOpenTerminalHere && onOpenTerminalHere(currentPath)}
          onCompareWithLocal={() => contextMenu.item && onCompareWithLocal && onCompareWithLocal(contextMenu.item)}
          onCompareVSCode={() => contextMenu.item && onCompareVSCodeWithLocal && onCompareVSCodeWithLocal(contextMenu.item)}
        />
      )}

      {openChoice && (
        <OpenChoiceMenu
          x={openChoice.x}
          y={openChoice.y}
          fileName={openChoice.item.name}
          paneType="remote"
          onClose={() => setOpenChoice(null)}
          onOpenSystem={() => openWithSystem(openChoice.item)}
          onOpenInApp={() => openInAppEditor(openChoice.item)}
        />
      )}

      {/* Stylish Confirmation Modal */}
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        items={confirmModal.items}
        confirmText="Delete"
        cancelText="Cancel"
        type="danger"
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Live Progress Bar Modal */}
      <ProgressModal
        isOpen={progressModal.isOpen}
        title={progressModal.title}
        currentItemName={progressModal.currentItemName}
        completedCount={progressModal.completedCount}
        totalCount={progressModal.totalCount}
      />

      {/* Built-in Text/Code File Editor Modal */}
      <FileEditorModal
        isOpen={editorModal.isOpen}
        onClose={() => setEditorModal((prev) => ({ ...prev, isOpen: false }))}
        paneType="remote"
        connectionId={connection?.id}
        filePath={editorModal.filePath}
        fileName={editorModal.fileName}
        onSaveSuccess={() => loadDirectory(currentPath)}
      />
    </div>
  );
};
