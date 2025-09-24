"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';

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
}

export default function JobsPage() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/jobs');
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || res.statusText);
      setRuns(json.runs || []);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Jobs</h1>
        <Button onClick={load} disabled={loading}>Refresh</Button>
      </div>
      <Card>
        <CardHeader><CardTitle>Recent Runs</CardTitle></CardHeader>
        <CardContent>
          {error && <p className="text-sm text-red-400">{error}</p>}
          {!error && runs.length === 0 && <p className="text-sm text-neutral-400">No runs yet.</p>}
          {!error && runs.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-neutral-400">
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Started</th>
                    <th className="py-2 pr-3">Ended</th>
                    <th className="py-2 pr-3">Details</th>
                    <th className="py-2 pr-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r.id} className="border-t border-neutral-800">
                      <td className="py-2 pr-3 capitalize">{r.type}</td>
                      <td className="py-2 pr-3">
                        <Badge className={r.status === 'completed' ? 'bg-emerald-700/40' : r.status === 'failed' ? 'bg-red-700/40' : r.status === 'canceled' ? 'bg-yellow-700/40' : ''}>{r.status}</Badge>
                      </td>
                      <td className="py-2 pr-3">{new Date(r.startedAt).toLocaleString()}</td>
                      <td className="py-2 pr-3">{r.endedAt ? new Date(r.endedAt).toLocaleString() : '-'}</td>
                      <td className="py-2 pr-3">
                        {r.type === 'extract' && (
                          <span>page={r.pageNumber ?? 1} new={r.newPagesInserted ?? 0} extracted={r.extractedCount ?? 0}</span>
                        )}
                        {r.type === 'download' && (
                          <span>total={r.total ?? 0} done={r.downloadedCount ?? 0} (b{r.batchSize ?? '-'} c{r.concurrency ?? '-'})</span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        <Link className="text-blue-400 hover:underline" href={`/jobs/${r.id}`}>View</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
