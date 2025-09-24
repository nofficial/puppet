export type JobType = 'extract' | 'download' | 'cleanup';
export type JobStatus = 'running' | 'completed' | 'failed' | 'canceled';

export interface JobRun {
  id: string;
  type: JobType;
  status: JobStatus;
  startedAt: string; // ISO
  endedAt?: string; // ISO
  pageNumber?: number;
  batchSize?: number;
  concurrency?: number;
  newPagesInserted?: number;
  pagesToExtract?: number;
  extractedCount?: number;
  total?: number;
  downloadedCount?: number;
  exitCode?: number;
  errorMessage?: string;
  logs: string[];
}

const runs = new Map<string, JobRun>();

export function createRun(init: JobRun) {
  runs.set(init.id, { ...init, logs: init.logs || [] });
}

export function updateRun(id: string, patch: Partial<JobRun>) {
  const prev = runs.get(id);
  if (!prev) return;
  runs.set(id, { ...prev, ...patch });
}

export function appendLog(id: string, line: string) {
  const prev = runs.get(id);
  if (!prev) return;
  const next = prev.logs.concat(line);
  // keep last 500 lines
  const trimmed = next.length > 500 ? next.slice(next.length - 500) : next;
  runs.set(id, { ...prev, logs: trimmed });
}

export function listRuns(): JobRun[] {
  return Array.from(runs.values()).sort((a, b) => (b.startedAt.localeCompare(a.startedAt)));
}

export function getRun(id: string) {
  return runs.get(id) || null;
}
