export type FileType = 'file' | 'directory' | 'symlink';

export interface FileItem {
  name: string;
  path: string;
  type: FileType;
  size: number;
  mtime: number;
  mode: string;
  owner: string;
  group: string;
  readable: boolean;
  writable: boolean;
  is_symlink?: boolean;
}

export interface DirectoryListing {
  path: string;
  items: FileItem[];
  total: number;
}

export interface ConnectionProfile {
  id?: string;
  name: string;
  host: string;
  port: number;
  username: string;
  password?: string;
  private_key_path?: string;
  passphrase?: string;
  initial_remote_path: string;
  initial_local_path?: string;
  browse_as?: string;
}

export interface ConnectionStatus {
  id: string;
  connected: boolean;
  host: string;
  username: string;
  browse_as?: string;
  error?: string;
}

export interface TransferJob {
  id: string;
  connection_id: string;
  type: 'upload' | 'download' | 'delete';
  source_path: string;
  destination_path: string;
  total_bytes: number;
  transferred_bytes: number;
  status: 'queued' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
  speed_bps: number;
  error?: string;
}

export interface TerminalSessionInfo {
  session_id: string;
  connection_id: string;
  rows: number;
  cols: number;
}

export interface PodInfo {
  name: string;
  ready: string;
  status: string;
  restarts: string;
  age: string;
}
