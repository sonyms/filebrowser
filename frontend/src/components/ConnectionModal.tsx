import React, { useState, useEffect } from 'react';
import type { ConnectionProfile, ConnectionStatus } from '../types';
import { api } from '../services/api';
import { X, Server, Key, Lock, User, Bookmark, Save, Trash2, Check } from 'lucide-react';

const STORAGE_PROFILES_KEY = 'remote_workspace_profiles';
const STORAGE_LAST_PROFILE_KEY = 'remote_workspace_last_profile';

interface ConnectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConnected: (status: ConnectionStatus, profile?: ConnectionProfile) => void;
}

export const ConnectionModal: React.FC<ConnectionModalProps> = ({
  isOpen,
  onClose,
  onConnected,
}) => {
  const [profiles, setProfiles] = useState<ConnectionProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>('new');
  
  const [profile, setProfile] = useState<ConnectionProfile>({
    name: 'Remote Server',
    host: '10.0.0.1',
    port: 22,
    username: 'user',
    password: '',
    private_key_path: '~/.ssh/id_rsa',
    initial_remote_path: '/home/user',
    browse_as: '',
  });

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);

  // Load profiles from localStorage on mount
  useEffect(() => {
    try {
      const savedStr = localStorage.getItem(STORAGE_PROFILES_KEY);
      const lastId = localStorage.getItem(STORAGE_LAST_PROFILE_KEY);

      if (savedStr) {
        const parsedProfiles: ConnectionProfile[] = JSON.parse(savedStr);
        setProfiles(parsedProfiles);

        if (lastId) {
          const lastProf = parsedProfiles.find((p) => p.id === lastId);
          if (lastProf) {
            setProfile(lastProf);
            setSelectedProfileId(lastProf.id || 'new');
          }
        } else if (parsedProfiles.length > 0) {
          setProfile(parsedProfiles[0]);
          setSelectedProfileId(parsedProfiles[0].id || 'new');
        }
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  if (!isOpen) return null;

  const handleSelectProfile = (id: string) => {
    setSelectedProfileId(id);
    if (id === 'new') {
      setProfile({
        name: 'New Profile',
        host: '',
        port: 22,
        username: '',
        password: '',
        private_key_path: '~/.ssh/id_rsa',
        initial_remote_path: '/home',
        browse_as: '',
      });
    } else {
      const found = profiles.find((p) => p.id === id);
      if (found) {
        setProfile(found);
        localStorage.setItem(STORAGE_LAST_PROFILE_KEY, id);
      }
    }
  };

  const handleSaveProfile = () => {
    let profId = profile.id;
    if (!profId || selectedProfileId === 'new') {
      profId = 'prof_' + Date.now();
    }

    const updatedProfile = { ...profile, id: profId };
    const existingIndex = profiles.findIndex((p) => p.id === profId);
    
    let updatedProfiles: ConnectionProfile[];
    if (existingIndex >= 0) {
      updatedProfiles = [...profiles];
      updatedProfiles[existingIndex] = updatedProfile;
    } else {
      updatedProfiles = [...profiles, updatedProfile];
    }

    setProfiles(updatedProfiles);
    setProfile(updatedProfile);
    setSelectedProfileId(profId);
    localStorage.setItem(STORAGE_PROFILES_KEY, JSON.stringify(updatedProfiles));
    localStorage.setItem(STORAGE_LAST_PROFILE_KEY, profId);

    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
  };

  const handleDeleteProfile = () => {
    if (!selectedProfileId || selectedProfileId === 'new') return;
    if (!confirm('Are you sure you want to delete this saved profile?')) return;

    const updated = profiles.filter((p) => p.id !== selectedProfileId);
    setProfiles(updated);
    localStorage.setItem(STORAGE_PROFILES_KEY, JSON.stringify(updated));
    handleSelectProfile('new');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      // Automatically save/update profile on connect if it has a name
      if (profile.name && profile.host) {
        handleSaveProfile();
      }
      const status = await api.connect(profile);
      onConnected(status, profile);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Connection failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden font-sans">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 select-none">
          <div className="flex items-center gap-2 text-slate-100 font-semibold">
            <Server className="w-5 h-5 text-indigo-400" />
            <span>SSH Connection Profiles</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Profile Dropdown Selector Bar */}
        <div className="bg-slate-950 px-5 py-3 border-b border-slate-800 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 flex-1">
            <Bookmark className="w-4 h-4 text-indigo-400 shrink-0" />
            <select
              value={selectedProfileId}
              onChange={(e) => handleSelectProfile(e.target.value)}
              className="flex-1 bg-slate-900 border border-slate-700/80 text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 font-medium"
            >
              <option value="new">+ Create New Connection Profile</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.username}@{p.host})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveProfile}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg flex items-center gap-1.5 font-medium transition-colors"
              title="Save connection settings"
            >
              {savedSuccess ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Saved</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Save</span>
                </>
              )}
            </button>

            {selectedProfileId !== 'new' && (
              <button
                type="button"
                onClick={handleDeleteProfile}
                className="p-1.5 bg-slate-800 hover:bg-rose-900/40 text-slate-400 hover:text-rose-300 rounded-lg transition-colors"
                title="Delete Profile"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          {error && (
            <div className="p-3 bg-rose-950/80 border border-rose-800/80 rounded-xl text-rose-300 font-mono">
              {error}
            </div>
          )}

          <div>
            <label className="block text-slate-400 mb-1 font-medium">Profile Name</label>
            <input
              type="text"
              required
              placeholder="e.g. MPortal Production Server"
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors font-medium"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-slate-400 mb-1 font-medium">Host IP / Hostname</label>
              <div className="relative">
                <Server className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" />
                <input
                  type="text"
                  required
                  placeholder="e.g. 192.168.1.100"
                  value={profile.host}
                  onChange={(e) => setProfile({ ...profile, host: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Port</label>
              <input
                type="number"
                required
                value={profile.port}
                onChange={(e) => setProfile({ ...profile, port: parseInt(e.target.value) || 22 })}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">SSH Username</label>
            <div className="relative">
              <User className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" />
              <input
                type="text"
                required
                placeholder="e.g. dev, ubuntu, root"
                value={profile.username}
                onChange={(e) => setProfile({ ...profile, username: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">Password (Session fallback)</label>
            <div className="relative">
              <Lock className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" />
              <input
                type="password"
                placeholder="Optional password"
                value={profile.password || ''}
                onChange={(e) => setProfile({ ...profile, password: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">Private Key Path</label>
            <div className="relative">
              <Key className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" />
              <input
                type="text"
                placeholder="e.g. ~/.ssh/id_rsa"
                value={profile.private_key_path || ''}
                onChange={(e) => setProfile({ ...profile, private_key_path: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-800/80">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Initial Remote Path</label>
              <input
                type="text"
                value={profile.initial_remote_path}
                onChange={(e) => setProfile({ ...profile, initial_remote_path: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Browse as User (Optional)</label>
              <input
                type="text"
                placeholder="e.g. appuser, www-data"
                value={profile.browse_as || ''}
                onChange={(e) => setProfile({ ...profile, browse_as: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
            >
              {loading ? 'Connecting...' : 'Save & Connect'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
