"use client";
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { LogPanel } from '../../../components/ui/log-panel';

interface Run {
  id: string;
  type: 'extract' | 'download' | 'cleanup';
  status: 'running' | 'completed' | 'failed' | 'canceled';
  startedAt: string;
  endedAt?: string;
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

export default function JobDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id as string;
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await fetch(`/api/jobs/${id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || res.statusText);
      setRun(json.run);
    } catch (e: any) {
      setError(e?.message || String(e));
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [id]);

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!run) return <p className="text-sm text-neutral-400">Loading…</p>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Job {run.id.slice(0, 8)}…</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge>Type: {run.type}</Badge>
            <Badge>Status: {run.status}</Badge>
            <Badge>Started: {new Date(run.startedAt).toLocaleString()}</Badge>
            <Badge>Ended: {run.endedAt ? new Date(run.endedAt).toLocaleString() : '-'}</Badge>
            {run.exitCode !== undefined && <Badge>Exit: {run.exitCode}</Badge>}
            {run.type === 'extract' && (
              <>
                <Badge>page={run.pageNumber ?? 1}</Badge>
                <Badge>new={run.newPagesInserted ?? 0}</Badge>
                <Badge>toExtract={run.pagesToExtract ?? 0}</Badge>
                <Badge>extracted={run.extractedCount ?? 0}</Badge>
              </>
            )}
            {run.type === 'download' && (
              <>
                <Badge>total={run.total ?? 0}</Badge>
                <Badge>done={run.downloadedCount ?? 0}</Badge>
                <Badge>b{run.batchSize ?? '-'}</Badge>
                <Badge>c{run.concurrency ?? '-'}</Badge>
              </>
            )}
            {run.errorMessage && <Badge className="bg-red-900/50">{run.errorMessage}</Badge>}
          </div>
          <div className="mt-4">
            <LogPanel title="Logs" lines={run.logs || []} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
