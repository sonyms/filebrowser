import React, { useState, useEffect } from 'react';
import { Box, X, RefreshCw, Terminal, ScrollText, ShieldAlert, CheckCircle2, AlertCircle, Clock, Cpu, Search, CheckSquare, Square, Split } from 'lucide-react';
import { api } from '../services/api';
import type { PodInfo, ConnectionStatus } from '../types';

export interface K8sPreset {
  id: string;
  name: string;
  namespace: string;
  sudoUser: string;
}

interface PodPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  connectionId: string | null;
  connection?: ConnectionStatus | null;
  onExecuteCommand: (command: string) => void;
  onExecuteMultiPodSplit?: (podNames: string[], namespace: string, sudoUser: string) => void;
}

export const PodPickerModal: React.FC<PodPickerModalProps> = ({
  isOpen,
  onClose,
  connectionId,
  connection,
  onExecuteCommand,
  onExecuteMultiPodSplit,
}) => {
  const getPresetStorageKey = (conn?: ConnectionStatus | null) => {
    if (!conn) return 'remote_workspace_k8s_presets_default';
    const u = conn.browse_as || conn.username || 'user';
    return `remote_workspace_k8s_presets_${conn.host}_${u}`;
  };

  const getDefaultPresetsForConn = (conn?: ConnectionStatus | null): K8sPreset[] => {
    const user = conn?.browse_as || conn?.username || '';
    return [
      { id: 'p1', name: 'default (Direct)', namespace: 'default', sudoUser: '' },
      { id: 'p2', name: 'kube-system', namespace: 'kube-system', sudoUser: '' },
      { id: 'p3', name: `${user || 'appuser'} (Sudo User)`, namespace: 'default', sudoUser: user || 'appuser' },
      { id: 'p4', name: '* All Namespaces', namespace: '*', sudoUser: '' },
    ];
  };

  const [presets, setPresets] = useState<K8sPreset[]>(() => {
    const key = getPresetStorageKey(connection);
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      return getDefaultPresetsForConn(connection);
    } catch {
      return getDefaultPresetsForConn(connection);
    }
  });

  const [namespace, setNamespace] = useState<string>('default');
  const [sudoUser, setSudoUser] = useState<string>('appuser');
  const [pods, setPods] = useState<PodInfo[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedPods, setSelectedPods] = useState<Set<string>>(new Set());

  const [hasFetched, setHasFetched] = useState<boolean>(false);

  useEffect(() => {
    const key = getPresetStorageKey(connection);
    let loadedPresets = getDefaultPresetsForConn(connection);
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          loadedPresets = parsed;
        }
      }
    } catch {}

    setPresets(loadedPresets);

    if (Array.isArray(loadedPresets) && loadedPresets.length > 0) {
      setNamespace(loadedPresets[0].namespace || 'default');
      setSudoUser(loadedPresets[0].sudoUser || '');
    }
  }, [connection?.id, connection?.host, connection?.browse_as, connection?.username]);

  const handleAddPreset = () => {
    const name = prompt('Enter a label for this preset:', `${namespace} (${sudoUser || 'Direct'})`);
    if (!name || !name.trim()) return;

    const newPreset: K8sPreset = {
      id: `p_${Date.now()}`,
      name: name.trim(),
      namespace: namespace.trim(),
      sudoUser: sudoUser.trim(),
    };

    const next = [...presets, newPreset];
    setPresets(next);
    const key = getPresetStorageKey(connection);
    localStorage.setItem(key, JSON.stringify(next));
  };

  const handleRemovePreset = (idToRemove: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = presets.filter((p) => p.id !== idToRemove);
    setPresets(next);
    const key = getPresetStorageKey(connection);
    localStorage.setItem(key, JSON.stringify(next));
  };

  const fetchPods = async () => {
    if (!connectionId) {
      setError('No active SSH connection to query Kubernetes pods.');
      return;
    }
    setLoading(true);
    setError(null);
    setSelectedPods(new Set());
    setHasFetched(true);
    try {
      const data = await api.listPods(connectionId, namespace, sudoUser);
      setPods(data);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch pods from SSH connection');
    } finally {
      setLoading(false);
    }
  };

  const [execMode, setExecMode] = useState<'ask' | 'sudo' | 'direct'>('ask');
  const [confirmAction, setConfirmAction] = useState<{
    podNames: string[];
    actionType: 'logs' | 'shell' | 'describe' | 'combined' | 'split';
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setHasFetched(false);
      setPods([]);
      setSelectedPods(new Set());
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const safePods = Array.isArray(pods) ? pods : [];
  const safeQuery = (searchQuery || '').toLowerCase();
  const filteredPods = safePods.filter(
    (p) => p && typeof p.name === 'string' && p.name.toLowerCase().includes(safeQuery)
  );

  const toggleSelectPod = (podName: string) => {
    const next = new Set(selectedPods);
    if (next.has(podName)) {
      next.delete(podName);
    } else {
      next.add(podName);
    }
    setSelectedPods(next);
  };

  const toggleSelectAll = () => {
    if (selectedPods.size === filteredPods.length) {
      setSelectedPods(new Set());
    } else {
      setSelectedPods(new Set(filteredPods.map((p) => p.name)));
    }
  };

  const executeWithMode = (
    podNames: string[],
    actionType: 'logs' | 'shell' | 'describe' | 'combined' | 'split',
    useSudo: boolean
  ) => {
    const u = useSudo && sudoUser ? sudoUser.trim() : '';

    if (actionType === 'split') {
      if (onExecuteMultiPodSplit) {
        onExecuteMultiPodSplit(podNames, namespace, u);
      }
      setConfirmAction(null);
      onClose();
      return;
    }

    if (actionType === 'combined') {
      if (podNames.length === 1) {
        const cmd = u
          ? `sudo su - ${u} -c "kubectl logs -f ${podNames[0]} -n ${namespace}"`
          : `kubectl logs -f ${podNames[0]} -n ${namespace}`;
        onExecuteCommand(cmd);
      } else {
        const logCmds = podNames
          .map((p) => (u ? `sudo su - ${u} -c "kubectl logs -f ${p} -n ${namespace}"` : `kubectl logs -f ${p} -n ${namespace}`))
          .join(' & ');
        onExecuteCommand(`${logCmds} & wait`);
      }
      setConfirmAction(null);
      onClose();
      return;
    }

    const podName = podNames[0];
    let cmd = '';
    if (actionType === 'logs') {
      cmd = u ? `sudo su - ${u} -c "kubectl logs -f ${podName} -n ${namespace}"` : `kubectl logs -f ${podName} -n ${namespace}`;
    } else if (actionType === 'shell') {
      cmd = u ? `sudo su - ${u} -c "kubectl exec -it ${podName} -n ${namespace} -- bash"` : `kubectl exec -it ${podName} -n ${namespace} -- bash`;
    } else if (actionType === 'describe') {
      cmd = u ? `sudo su - ${u} -c "kubectl describe pod ${podName} -n ${namespace}"` : `kubectl describe pod ${podName} -n ${namespace}`;
    }

    if (cmd) {
      onExecuteCommand(cmd);
      setConfirmAction(null);
      onClose();
    }
  };

  const triggerAction = (
    podNames: string[],
    actionType: 'logs' | 'shell' | 'describe' | 'combined' | 'split'
  ) => {
    if (!sudoUser || !sudoUser.trim() || execMode === 'direct') {
      executeWithMode(podNames, actionType, false);
    } else if (execMode === 'sudo') {
      executeWithMode(podNames, actionType, true);
    } else {
      setConfirmAction({ podNames, actionType });
    }
  };

  const handleSingleAction = (podName: string, actionType: 'logs' | 'shell' | 'describe') => {
    triggerAction([podName], actionType);
  };

  const handleCombinedMultiLog = () => {
    if (selectedPods.size === 0) return;
    triggerAction(Array.from(selectedPods), 'combined');
  };

  const handleMultiSplitStream = () => {
    if (selectedPods.size === 0 || !onExecuteMultiPodSplit) return;
    triggerAction(Array.from(selectedPods), 'split');
  };

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 font-sans select-none animate-in fade-in duration-150"
    >
      <div className="w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/20 border border-cyan-500/30 text-cyan-400">
              <Box className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <span>Kubernetes Pod Picker</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-mono">
                  Multi-Pod Enabled
                </span>
              </h2>
              <p className="text-xs text-slate-400">Select one or multiple pods to stream logs in real-time</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Configuration Bar */}
        <div className="px-5 py-3 bg-slate-950/60 border-b border-slate-800 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <span className="text-xs font-semibold text-slate-400 font-mono shrink-0">Namespace:</span>
              <input
                type="text"
                value={namespace}
                onChange={(e) => setNamespace(e.target.value)}
                className="px-2.5 py-1 bg-slate-900 border border-slate-700/80 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-cyan-500 font-mono w-full"
                placeholder="e.g. default, kube-system, *"
              />
            </div>

            <div className="flex items-center gap-2 flex-1 min-w-[180px]">
              <span className="text-xs font-semibold text-slate-400 font-mono shrink-0">User:</span>
              <input
                type="text"
                value={sudoUser}
                onChange={(e) => setSudoUser(e.target.value)}
                className="px-2.5 py-1 bg-slate-900 border border-slate-700/80 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-cyan-500 font-mono w-full"
                placeholder="e.g. appuser or blank"
              />
            </div>

            {/* Execution Mode Selector */}
            <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[10px] font-mono shrink-0">
              <button
                type="button"
                onClick={() => setExecMode('ask')}
                className={`px-2 py-0.5 rounded transition-colors ${execMode === 'ask' ? 'bg-indigo-500/20 text-indigo-300 font-bold border border-indigo-500/40' : 'text-slate-400 hover:text-slate-200'}`}
                title="Always ask to confirm Sudo vs Direct execution on click"
              >
                ❓ Ask
              </button>
              <button
                type="button"
                onClick={() => setExecMode('sudo')}
                className={`px-2 py-0.5 rounded transition-colors ${execMode === 'sudo' ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40' : 'text-slate-400 hover:text-slate-200'}`}
                title="Always execute elevated with sudo su - <user>"
              >
                🛡️ Sudo
              </button>
              <button
                type="button"
                onClick={() => setExecMode('direct')}
                className={`px-2 py-0.5 rounded transition-colors ${execMode === 'direct' ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40' : 'text-slate-400 hover:text-slate-200'}`}
                title="Always execute direct kubectl without sudo"
              >
                ⚡ Direct
              </button>
            </div>

            <button
              onClick={fetchPods}
              disabled={loading}
              className="px-3.5 py-1 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 shadow-md shadow-cyan-600/30 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Fetch Pods</span>
            </button>
          </div>

          {/* Quick Presets Bar (Isolated per Connection) */}
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-400">
            <span className="text-slate-500 font-semibold uppercase">
              Presets ({connection?.host ? (connection.browse_as || connection.username ? `${connection.host} / ${connection.browse_as || connection.username}` : connection.host) : 'Default'}):
            </span>
            {(Array.isArray(presets) ? presets : []).map((p) => {
              const isActive = namespace === p.namespace && sudoUser === p.sudoUser;
              return (
                <div
                  key={p.id}
                  onClick={() => { setNamespace(p.namespace); setSudoUser(p.sudoUser); }}
                  className={`px-2 py-0.5 rounded border transition-colors flex items-center gap-1.5 cursor-pointer group ${
                    isActive
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                      : 'bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <span>{p.name}</span>
                  <button
                    onClick={(e) => handleRemovePreset(p.id, e)}
                    className="opacity-0 group-hover:opacity-100 hover:text-rose-400 text-slate-500 transition-opacity font-bold ml-0.5"
                    title="Delete preset"
                  >
                    ×
                  </button>
                </div>
              );
            })}
            <button
              onClick={handleAddPreset}
              className="px-2 py-0.5 rounded bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 transition-colors flex items-center gap-1 cursor-pointer font-sans text-[10px] font-semibold"
            >
              <span>+ Pin Current</span>
            </button>
          </div>
        </div>

        {/* Search & Selection Bar */}
        <div className="px-5 py-2.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter pods by name..."
              className="w-full bg-transparent text-xs text-slate-200 focus:outline-none placeholder-slate-500 font-mono"
            />
          </div>

          <button
            onClick={toggleSelectAll}
            className="text-xs text-slate-400 hover:text-cyan-300 font-mono flex items-center gap-1.5 transition-colors"
          >
            {selectedPods.size === filteredPods.length && filteredPods.length > 0 ? (
              <CheckSquare className="w-3.5 h-3.5 text-cyan-400" />
            ) : (
              <Square className="w-3.5 h-3.5 text-slate-600" />
            )}
            <span>Select All ({selectedPods.size}/{filteredPods.length})</span>
          </button>
        </div>

        {/* Multi-Pod Actions Ribbon */}
        {selectedPods.size > 0 && (
          <div className="px-5 py-2.5 bg-cyan-950/80 border-b border-cyan-800/80 flex items-center justify-between text-xs animate-in fade-in duration-150">
            <span className="text-cyan-200 font-medium flex items-center gap-1.5">
              <CheckSquare className="w-4 h-4 text-cyan-400" />
              <span><strong>{selectedPods.size}</strong> pods selected</span>
            </span>

            <div className="flex items-center gap-2">
              <button
                onClick={handleCombinedMultiLog}
                className="px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold flex items-center gap-1.5 shadow-md transition-all"
                title="Stream combined logs from selected pods in current pane"
              >
                <ScrollText className="w-3.5 h-3.5" />
                <span>Combined Logs ({selectedPods.size})</span>
              </button>

              {onExecuteMultiPodSplit && (
                <button
                  onClick={handleMultiSplitStream}
                  className="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold flex items-center gap-1.5 shadow-md transition-all"
                  title="Open side-by-side split terminal panes for each selected pod"
                >
                  <Split className="w-3.5 h-3.5" />
                  <span>Stream in Split Panes ({selectedPods.size})</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Pod Table Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-2">
          {error && (
            <div className="p-3 mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-mono flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
                <span className="flex-1">{error}</span>
              </div>
              <div className="flex items-center gap-2 pt-1 border-t border-rose-500/20">
                <span className="text-[10px] text-slate-400">Quick Fix:</span>
                <button
                  onClick={() => { setSudoUser(''); setTimeout(fetchPods, 50); }}
                  className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 text-[10px] transition-colors cursor-pointer"
                >
                  Try Without Sudo (Direct)
                </button>
                <button
                  onClick={() => { setNamespace('*'); setTimeout(fetchPods, 50); }}
                  className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 text-[10px] transition-colors cursor-pointer"
                >
                  Try All Namespaces (*)
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-3">
              <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
              <p className="text-xs font-mono">Querying pods in namespace '{namespace}'...</p>
            </div>
          ) : !hasFetched ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-3">
              <Box className="w-10 h-10 text-cyan-500/40" />
              <p className="text-xs text-slate-300 font-medium">Ready to query Kubernetes pods</p>
              <p className="text-[11px] text-slate-500 max-w-sm text-center">
                Configure your <span className="text-cyan-400 font-mono">Namespace</span> and <span className="text-amber-400 font-mono">User</span> options above, then click <span className="text-cyan-300 font-semibold">Fetch Pods</span>.
              </p>
              <button
                onClick={fetchPods}
                className="mt-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors flex items-center gap-2 shadow-lg shadow-cyan-500/20 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Fetch Pods Now</span>
              </button>
            </div>
          ) : filteredPods.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Box className="w-8 h-8 text-slate-700" />
              <p className="text-xs">No pods found matching filters.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredPods.map((pod, idx) => {
                const isRunning = pod.status === 'Running';
                const isChecked = selectedPods.has(pod.name);

                return (
                  <div
                    key={idx}
                    onClick={() => toggleSelectPod(pod.name)}
                    className={`p-3 rounded-xl border transition-colors flex items-center justify-between gap-4 cursor-pointer ${
                      isChecked
                        ? 'bg-cyan-950/40 border-cyan-500/60'
                        : 'bg-slate-950/60 border-slate-800/80 hover:border-cyan-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="text-slate-400 hover:text-cyan-400 transition-colors">
                        {isChecked ? (
                          <CheckSquare className="w-4 h-4 text-cyan-400" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-600" />
                        )}
                      </div>

                      <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 shrink-0">
                        {isRunning ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-amber-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-slate-200 font-mono truncate">
                          {pod.name}
                        </h4>
                        <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono mt-0.5">
                          <span
                            className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                              isRunning
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            {pod.status}
                          </span>
                          <span>Ready: {pod.ready}</span>
                          <span>Restarts: {pod.restarts}</span>
                          <span className="flex items-center gap-1 text-slate-500">
                            <Clock className="w-3 h-3" />
                            {pod.age}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Single Pod Actions */}
                    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => handleSingleAction(pod.name, 'logs')}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white border border-cyan-500/30 transition-all text-xs font-semibold flex items-center gap-1"
                        title="Tail Logs for this pod"
                      >
                        <ScrollText className="w-3.5 h-3.5" />
                        <span>Logs</span>
                      </button>

                      <button
                        onClick={() => handleSingleAction(pod.name, 'shell')}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all text-xs font-semibold flex items-center gap-1"
                        title="Exec Interactive Shell"
                      >
                        <Terminal className="w-3.5 h-3.5" />
                        <span>Exec</span>
                      </button>

                      <button
                        onClick={() => handleSingleAction(pod.name, 'describe')}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all text-xs font-semibold flex items-center gap-1"
                        title="Describe Pod"
                      >
                        <Cpu className="w-3.5 h-3.5" />
                        <span>Describe</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-950 border-t border-slate-800 text-xs text-slate-400 font-mono flex items-center justify-between">
          <span>Namespace: <strong className="text-cyan-400">{namespace}</strong></span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors font-semibold"
          >
            Close
          </button>
        </div>
      </div>

      {/* Execution Mode Confirmation Modal Overlay */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4 animate-in fade-in duration-100">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-5 flex flex-col gap-4 font-sans">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                <Terminal className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-100">Confirm Execution Mode</h3>
                <p className="text-xs text-slate-400">
                  Target: <span className="text-cyan-300 font-mono font-semibold">{confirmAction.podNames.length === 1 ? confirmAction.podNames[0] : `${confirmAction.podNames.length} Pods`}</span> ({namespace})
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed bg-slate-950/60 p-3 rounded-xl border border-slate-800">
              Select execution mode for <span className="font-semibold text-white uppercase">{confirmAction.actionType}</span> command:
            </p>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                onClick={() => executeWithMode(confirmAction.podNames, confirmAction.actionType, true)}
                className="w-full p-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-200 text-xs font-mono text-left transition-colors flex items-center justify-between group cursor-pointer"
              >
                <div>
                  <div className="font-bold flex items-center gap-1.5 text-amber-300">
                    <span>🛡️ Run Elevated as '{sudoUser}' (Sudo)</span>
                  </div>
                  <div className="text-[10px] text-amber-400/70 font-mono mt-0.5">
                    sudo su - {sudoUser} -c "kubectl ..."
                  </div>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 group-hover:bg-amber-500 group-hover:text-slate-950 font-sans font-semibold transition-colors">
                  Select 🛡️
                </span>
              </button>

              <button
                onClick={() => executeWithMode(confirmAction.podNames, confirmAction.actionType, false)}
                className="w-full p-3 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-200 text-xs font-mono text-left transition-colors flex items-center justify-between group cursor-pointer"
              >
                <div>
                  <div className="font-bold flex items-center gap-1.5 text-cyan-300">
                    <span>⚡ Run Direct (Current Shell User)</span>
                  </div>
                  <div className="text-[10px] text-cyan-400/70 font-mono mt-0.5">
                    kubectl ... (No Sudo)
                  </div>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 group-hover:bg-cyan-500 group-hover:text-slate-950 font-sans font-semibold transition-colors">
                  Select ⚡
                </span>
              </button>
            </div>

            <div className="flex justify-end pt-1">
              <button
                onClick={() => setConfirmAction(null)}
                className="px-3 py-1.5 rounded-lg text-slate-400 hover:text-white text-xs transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
