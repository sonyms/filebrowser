import type { ConnectionProfile, ConnectionStatus, DirectoryListing, TransferJob, TerminalSessionInfo, PodInfo } from '../types';

const API_BASE = 'http://127.0.0.1:8765/api';

export interface DiffChunk {
  chunk_id: string;
  type: 'equal' | 'modified' | 'delete' | 'add';
  left_start_line?: number;
  left_end_line?: number;
  right_start_line?: number;
  right_end_line?: number;
  left_lines: string[];
  right_lines: string[];
}

export interface DiffResult {
  local_path: string;
  remote_path: string;
  additions: number;
  deletions: number;
  chunks: DiffChunk[];
}

export const api = {
  // Connections
  async getActiveConnection(): Promise<ConnectionStatus | null> {
    try {
      const res = await fetch(`${API_BASE}/connections/active`);
      if (res.ok) {
        return res.json();
      }
    } catch {}
    return null;
  },

  async getSavedProfiles(): Promise<{ profiles: ConnectionProfile[]; last_profile_id: string | null }> {
    try {
      const res = await fetch(`${API_BASE}/connections/profiles`);
      if (res.ok) {
        return res.json();
      }
    } catch {}
    return { profiles: [], last_profile_id: null };
  },

  async saveProfile(profile: ConnectionProfile): Promise<ConnectionProfile> {
    const res = await fetch(`${API_BASE}/connections/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to save profile');
    }
    return res.json();
  },

  async deleteProfile(profileId: string): Promise<void> {
    await fetch(`${API_BASE}/connections/profiles/${profileId}`, {
      method: 'DELETE',
    });
  },

  async connect(profile: ConnectionProfile): Promise<ConnectionStatus> {
    const res = await fetch(`${API_BASE}/connections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to connect');
    }
    return res.json();
  },

  async disconnect(connectionId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/connections/${connectionId}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to disconnect');
    }
  },

  // Local Files
  async getLocalFiles(path: string = '~'): Promise<DirectoryListing> {
    const res = await fetch(`${API_BASE}/local/list?path=${encodeURIComponent(path)}`);
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to fetch local files');
    }
    return res.json();
  },

  async searchLocalFiles(path: string, query: string): Promise<DirectoryListing> {
    const res = await fetch(
      `${API_BASE}/local/search?path=${encodeURIComponent(path)}&query=${encodeURIComponent(query)}`
    );
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to search local files');
    }
    return res.json();
  },

  async openLocalFile(path: string): Promise<void> {
    const res = await fetch(`${API_BASE}/local/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to open local file');
    }
  },

  async mkdirLocal(path: string): Promise<void> {
    const res = await fetch(`${API_BASE}/local/mkdir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to create directory');
    }
  },

  async renameLocal(path: string, newPath: string): Promise<void> {
    const res = await fetch(`${API_BASE}/local/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, new_path: newPath }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to rename item');
    }
  },

  async deleteLocal(path: string): Promise<void> {
    const res = await fetch(`${API_BASE}/local/delete?path=${encodeURIComponent(path)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to delete item');
    }
  },

  async deleteLocalBatch(paths: string[]): Promise<void> {
    const res = await fetch(`${API_BASE}/local/delete-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to delete local items');
    }
  },

  // Remote Files
  async getRemoteFiles(connectionId: string, path: string = '.'): Promise<DirectoryListing> {
    const res = await fetch(
      `${API_BASE}/remote/list?connection_id=${encodeURIComponent(connectionId)}&path=${encodeURIComponent(path)}`
    );
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to fetch remote files');
    }
    return res.json();
  },

  async searchRemoteFiles(connectionId: string, path: string, query: string): Promise<DirectoryListing> {
    const res = await fetch(
      `${API_BASE}/remote/search?connection_id=${encodeURIComponent(connectionId)}&path=${encodeURIComponent(path)}&query=${encodeURIComponent(query)}`
    );
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to search remote files');
    }
    return res.json();
  },

  async openRemoteEdit(connectionId: string, path: string): Promise<void> {
    const res = await fetch(`${API_BASE}/remote/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connection_id: connectionId, path }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to open remote file for editing');
    }
  },

  async mkdirRemote(connectionId: string, path: string): Promise<void> {
    const res = await fetch(`${API_BASE}/remote/mkdir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connection_id: connectionId, path }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to create remote directory');
    }
  },

  async renameRemote(connectionId: string, path: string, newPath: string): Promise<void> {
    const res = await fetch(`${API_BASE}/remote/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connection_id: connectionId, path, new_path: newPath }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to rename remote item');
    }
  },

  async deleteRemote(connectionId: string, path: string): Promise<void> {
    const res = await fetch(
      `${API_BASE}/remote/delete?connection_id=${encodeURIComponent(connectionId)}&path=${encodeURIComponent(path)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to delete remote item');
    }
  },

  async deleteRemoteBatch(connectionId: string, paths: string[]): Promise<void> {
    const res = await fetch(`${API_BASE}/remote/delete-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connection_id: connectionId, paths }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to delete remote items');
    }
  },

  // Read & Write File API
  async readLocalFile(path: string): Promise<{ path: string; content: string }> {
    const res = await fetch(`${API_BASE}/local/read-file?path=${encodeURIComponent(path)}`);
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to read local file');
    }
    return res.json();
  },

  async writeLocalFile(path: string, content: string): Promise<void> {
    const res = await fetch(`${API_BASE}/local/write-file`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, content }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to write local file');
    }
  },

  async readRemoteFile(connectionId: string, path: string): Promise<{ path: string; content: string }> {
    const res = await fetch(`${API_BASE}/remote/read-file?connection_id=${connectionId}&path=${encodeURIComponent(path)}`);
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to read remote file');
    }
    return res.json();
  },

  async writeRemoteFile(connectionId: string, path: string, content: string): Promise<void> {
    const res = await fetch(`${API_BASE}/remote/write-file`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connection_id: connectionId, path, content }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to write remote file');
    }
  },

  // Diff Comparison & Save
  async compareFiles(localPath: string, remotePath: string, connectionId: string): Promise<DiffResult> {
    const res = await fetch(`${API_BASE}/diff/compare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        local_path: localPath,
        remote_path: remotePath,
        connection_id: connectionId,
      }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to compute file diff');
    }
    return res.json();
  },

  async openVSCodeDiff(localPath: string, remotePath: string, connectionId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/diff/open-vscode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        local_path: localPath,
        remote_path: remotePath,
        connection_id: connectionId,
      }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to open diff in VS Code');
    }
  },

  async saveLocalDiffFile(path: string, content: string): Promise<void> {
    const res = await fetch(`${API_BASE}/diff/save-local`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, content }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to save local file');
    }
  },

  async saveRemoteDiffFile(connectionId: string, path: string, content: string): Promise<void> {
    const res = await fetch(`${API_BASE}/diff/save-remote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connection_id: connectionId, path, content }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to save remote file');
    }
  },

  // Transfers
  async uploadFile(connectionId: string, sourcePath: string, destinationPath: string): Promise<TransferJob> {
    const res = await fetch(`${API_BASE}/transfers/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        connection_id: connectionId,
        source_path: sourcePath,
        destination_path: destinationPath,
      }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to start upload');
    }
    return res.json();
  },

  async downloadFile(connectionId: string, sourcePath: string, destinationPath: string): Promise<TransferJob> {
    const res = await fetch(`${API_BASE}/transfers/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        connection_id: connectionId,
        source_path: sourcePath,
        destination_path: destinationPath,
      }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to start download');
    }
    return res.json();
  },

  async cancelTransfer(jobId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/transfers/cancel/${jobId}`, {
      method: 'POST',
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to cancel transfer');
    }
  },

  // Terminal
  async createTerminalSession(
    connectionId: string,
    initialPath?: string,
    cols = 80,
    rows = 24
  ): Promise<TerminalSessionInfo> {
    const res = await fetch(`${API_BASE}/terminal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        connection_id: connectionId,
        initial_path: initialPath,
        cols,
        rows,
      }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to create terminal session');
    }
    return res.json();
  },

  async listPods(connectionId: string, namespace = 'default', sudoUser = 'appuser'): Promise<PodInfo[]> {
    const res = await fetch(`${API_BASE}/terminal/list-pods`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        connection_id: connectionId,
        namespace,
        sudo_user: sudoUser,
      }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to list Kubernetes pods');
    }
    return res.json();
  },
};
