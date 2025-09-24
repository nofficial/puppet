import type { ChildProcess } from 'child_process';

const registry = new Map<string, ChildProcess>();

export function registerJob(id: string, child: ChildProcess) {
  registry.set(id, child);
}

export function unregisterJob(id: string) {
  registry.delete(id);
}

export function getJob(id: string) {
  return registry.get(id);
}

export function killJob(id: string) {
  const child = registry.get(id);
  if (!child) return false;
  try {
    // Try graceful termination first
    child.kill('SIGTERM');
    return true;
  } catch {
    return false;
  }
}
