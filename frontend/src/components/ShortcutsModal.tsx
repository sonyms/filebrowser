import React from 'react';
import { Keyboard, X, Sparkles, Terminal, HardDrive, Command } from 'lucide-react';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const shortcutCategories = [
    {
      title: 'Global & Navigation',
      icon: Command,
      shortcuts: [
        { keys: ['⌘', 'J'], description: 'Toggle Terminal Drawer' },
        { keys: ['⌘', 'K'], description: 'Command Snippet Palette' },
        { keys: ['⌘', 'R'], description: 'Refresh File Listings' },
        { keys: ['⌥', 'N'], description: 'New Folder (Inline)' },
        { keys: ['⌘', 'Shift', 'N'], description: 'New SSH Connection' },
        { keys: ['?'], description: 'Show Keyboard Shortcuts' },
        { keys: ['ESC'], description: 'Close Modals / Palettes' },
      ],
    },
    {
      title: 'SSH Terminal Workstation',
      icon: Terminal,
      shortcuts: [
        { keys: ['⌘', 'D'], description: 'Split Terminal Pane Vertically' },
        { keys: ['⌥', 'W'], description: 'Close Focused Terminal Pane (or ⌘ Shift W)' },
        { keys: ['⌥', '← / →'], description: 'Switch Focus Between Split Panes' },
        { keys: ['⌘', 'K'], description: 'Run Saved Command Snippet' },
      ],
    },
    {
      title: 'File Explorer Operations',
      icon: HardDrive,
      shortcuts: [
        { keys: ['⌘', 'Click'], description: 'Multi-Select Files / Folders' },
        { keys: ['Shift', 'Click'], description: 'Range Selection' },
        { keys: ['F2'], description: 'Rename File / Folder (or ⌥ R)' },
        { keys: ['Delete / ⌫'], description: 'Delete Selected Items' },
        { keys: ['Double Click'], description: 'Open Folder / File' },
        { keys: ['Drag & Drop'], description: 'Transfer Files Local ↔ Remote' },
      ],
    },
  ];

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 font-sans select-none animate-in fade-in duration-150"
    >
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400">
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <span>Keyboard Shortcuts Guide</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-mono">
                  Pro Workstation
                </span>
              </h2>
              <p className="text-xs text-slate-400">Master the hotkeys to navigate & operate ultra-fast</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Shortcut Groups */}
        <div className="p-5 overflow-y-auto space-y-6 flex-1">
          {shortcutCategories.map((cat, idx) => {
            const Icon = cat.icon;
            return (
              <div key={idx} className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-400 uppercase tracking-wider font-mono">
                  <Icon className="w-4 h-4 text-indigo-400" />
                  <span>{cat.title}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {cat.shortcuts.map((sc, scIdx) => (
                    <div
                      key={scIdx}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-indigo-500/40 transition-colors"
                    >
                      <span className="text-xs text-slate-300 font-medium">{sc.description}</span>
                      <div className="flex items-center gap-1 font-mono">
                        {sc.keys.map((k, kIdx) => (
                          <kbd
                            key={kIdx}
                            className="px-2 py-0.5 bg-slate-800 border border-slate-700/80 rounded-md text-[11px] font-bold text-slate-200 shadow-sm"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-950 border-t border-slate-800 text-xs text-slate-400 font-mono flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-slate-400">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Press <kbd className="px-1.5 py-0.5 bg-slate-900 rounded border border-slate-800 text-slate-300">?</kbd> anywhere to open this guide</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition-all shadow-md shadow-indigo-600/30"
          >
            Got It!
          </button>
        </div>
      </div>
    </div>
  );
};
