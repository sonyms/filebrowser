import React, { useEffect, useState } from 'react';
import type { TransferJob } from '../types';
import { api } from '../services/api';
import { ArrowUpRight, ArrowDownLeft, Trash2, XCircle, RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';

interface TransferQueueProps {
  onTransferComplete?: () => void;
}

export const TransferQueue: React.FC<TransferQueueProps> = ({ onTransferComplete }) => {
  const [jobs, setJobs] = useState<Record<string, TransferJob>>({});

  useEffect(() => {
    const ws = new WebSocket('ws://127.0.0.1:8765/ws/transfers');
    
    ws.onmessage = (event) => {
      try {
        const job: TransferJob = JSON.parse(event.data);
        setJobs((prev) => ({ ...prev, [job.id]: job }));
        
        if (job.status === 'completed' && onTransferComplete) {
          onTransferComplete();
        }
      } catch (err) {
        console.error(err);
      }
    };

    return () => {
      ws.close();
    };
  }, [onTransferComplete]);

  // Auto-dismiss completed jobs after 2.5 seconds
  useEffect(() => {
    const jobList = Object.values(jobs);
    if (jobList.length === 0) return;

    const hasCompleted = jobList.some((j) => j.status === 'completed');
    const allFinished = jobList.every(
      (j) => j.status === 'completed' || j.status === 'failed' || j.status === 'cancelled'
    );

    if (hasCompleted && allFinished) {
      const timer = setTimeout(() => {
        setJobs((prev) => {
          const remaining: Record<string, TransferJob> = {};
          Object.values(prev).forEach((j) => {
            if (j.status === 'failed') {
              remaining[j.id] = j;
            }
          });
          return remaining;
        });
      }, 2500);

      return () => clearTimeout(timer);
    }
  }, [jobs]);

  const jobList = Object.values(jobs);
  if (jobList.length === 0) return null;

  const formatSize = (bytes: number) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const formatSpeed = (bps: number) => {
    if (!bps) return '0 B/s';
    const mbps = bps / (1024 * 1024);
    return `${mbps.toFixed(2)} MB/s`;
  };

  return (
    <div className="fixed bottom-0 right-6 z-50 w-96 bg-slate-900 border border-slate-700/80 rounded-t-xl shadow-2xl overflow-hidden font-sans text-xs">
      <div className="flex items-center justify-between px-3 py-2 bg-slate-850 border-b border-slate-800 text-slate-200 font-semibold select-none">
        <span className="flex items-center gap-2">
          <RefreshCw className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
          Task Queue ({jobList.filter((j) => j.status === 'in_progress').length} active)
        </span>
        <button
          onClick={() => setJobs({})}
          className="text-[10px] text-slate-400 hover:text-slate-200 transition-colors"
        >
          Close
        </button>
      </div>

      <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/60 bg-slate-950/80">
        {jobList.map((job) => {
          const percent = job.total_bytes
            ? Math.min(100, Math.round((job.transferred_bytes / job.total_bytes) * 100))
            : (job.status === 'completed' ? 100 : 0);

          return (
            <div key={job.id} className="p-2.5">
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 truncate">
                  {job.type === 'upload' && (
                    <ArrowUpRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  )}
                  {job.type === 'download' && (
                    <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  {job.type === 'delete' && (
                    <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  )}
                  <span className="truncate text-slate-200 font-medium">
                    {job.type === 'delete' ? `Deleting: ${job.source_path.split('/').pop()}` : job.source_path.split('/').pop()}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] text-slate-400 font-mono">
                    {job.type === 'delete' 
                      ? `${percent}%`
                      : (job.status === 'in_progress' ? formatSpeed(job.speed_bps) : formatSize(job.total_bytes || job.transferred_bytes))}
                  </span>
                  {job.status === 'in_progress' && job.type !== 'delete' && (
                    <button
                      onClick={() => api.cancelTransfer(job.id)}
                      className="text-slate-500 hover:text-rose-400 transition-colors"
                      title="Cancel Task"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {job.status === 'completed' && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                </div>
              </div>

              {/* Progress bar */}
              <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden mb-1">
                <div
                  className={`h-full transition-all duration-300 ${
                    job.status === 'completed'
                      ? 'bg-emerald-500'
                      : job.status === 'failed' || job.status === 'cancelled'
                      ? 'bg-rose-500'
                      : job.type === 'delete'
                      ? 'bg-rose-500 animate-pulse'
                      : 'bg-indigo-500 animate-pulse'
                  }`}
                  style={{ width: `${percent}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                <span>
                  {job.type === 'delete'
                    ? `Deleting item... (${percent}%)`
                    : `${formatSize(job.transferred_bytes)} ${job.total_bytes ? `/ ${formatSize(job.total_bytes)}` : ''} (${percent}%)`}
                </span>
                <span className={`capitalize ${job.status === 'completed' ? 'text-emerald-400 font-semibold' : (job.status === 'failed' ? 'text-rose-400 font-bold' : '')}`}>
                  {job.status}
                </span>
              </div>

              {job.status === 'failed' && job.error && (
                <div className="mt-1.5 p-1.5 bg-rose-950/60 border border-rose-800/60 rounded text-[10px] text-rose-300 font-mono flex items-start gap-1">
                  <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0 mt-0.5" />
                  <span className="break-all">{job.error}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
