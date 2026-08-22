import React from 'react';
import type { ConnectionStatus } from '../types';
import { Terminal, PlugZap, Unplug, UserCheck, Cpu, ShieldCheck } from 'lucide-react';

interface HeaderProps {
  connection: ConnectionStatus | null;
  onOpenConnectModal: () => void;
  onDisconnect: () => void;
  onToggleTerminal: () => void;
  isTerminalOpen: boolean;
  onOpenShortcuts?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  connection,
  onOpenConnectModal,
  onDisconnect,
  onToggleTerminal,
  isTerminalOpen,
  onOpenShortcuts,
}) => {
  return (
    <header className="h-14 bg-slate-900/90 border-b border-slate-800 backdrop-blur-md px-5 flex items-center justify-between select-none shrink-0">
      {/* Brand */}
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-sky-400 flex items-center justify-center shadow-lg shadow-indigo-500/25">
          <Cpu className="w-4 h-4 text-white" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-bold text-slate-100 tracking-tight">CyberDeck Workspace</h1>
            <span className="text-[10px] px-1.5 py-0.2 bg-indigo-500/20 text-indigo-300 rounded font-mono border border-indigo-500/30">
              v1.0
            </span>
          </div>
          <p className="text-[11px] text-slate-400">Local & Remote File Explorer</p>
        </div>
      </div>

      {/* Action Controls */}
      {connection ? (
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1 bg-emerald-950/60 border border-emerald-800/80 rounded-full text-xs text-emerald-300 font-mono shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              Connected: <strong className="text-white">{connection.username}</strong>@{connection.host}
            </span>
            {connection.browse_as && (
              <span className="ml-1 text-[10px] bg-indigo-500/30 text-indigo-300 px-2 py-0.5 rounded-full border border-indigo-400/30 flex items-center gap-1">
                <UserCheck className="w-3 h-3 text-indigo-400" />
                Browse as: {connection.browse_as}
              </span>
            )}
          </div>

          {onOpenShortcuts && (
            <button
              onClick={onOpenShortcuts}
              className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors border border-slate-700/60"
              title="Keyboard Shortcuts Guide (?)"
            >
              <kbd className="px-1.5 py-0.5 bg-slate-900 rounded border border-slate-700 text-xs font-mono font-bold text-indigo-300">
                ?
              </kbd>
            </button>
          )}

          <button
            onClick={onToggleTerminal}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              isTerminalOpen
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/60'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Terminal</span>
          </button>

          <button
            onClick={onDisconnect}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-900/40 hover:text-rose-300 text-slate-300 text-xs font-medium flex items-center gap-1.5 transition-colors border border-slate-700/60 hover:border-rose-800/60"
          >
            <Unplug className="w-3.5 h-3.5 text-rose-400" />
            <span>Disconnect</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-600" />
            <span>Status: Disconnected</span>
          </div>
          <button
            onClick={onOpenConnectModal}
            className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition-all"
          >
            <PlugZap className="w-4 h-4" />
            <span>New Connection</span>
          </button>
        </div>
      )}
    </header>
  );
};
