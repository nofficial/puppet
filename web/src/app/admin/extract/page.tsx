"use client";
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { LogPanel } from '../../../components/ui/log-panel';

type ExtractProgress = { phase?: 'listing' | 'extracting'; newPagesInserted?: number; pagesToExtract?: number; extractedCount?: number };
type DownloadProgress = { total?: number; downloadedCount?: number };

export default function ExtractAdminPage() {
  const [page, setPage] = useState<number>(1);
  const [secret, setSecret] = useState("");
  const [status, setStatus] = useState<string>("");
  const [batchSize, setBatchSize] = useState<number | ''>('');
  const [concurrency, setConcurrency] = useState<number | ''>('');

  // Live progress states
  const [extract, setExtract] = useState<ExtractProgress>({});
  const [extractRunning, setExtractRunning] = useState(false);
  const extractEsRef = useRef<EventSource | null>(null);
  const [extractJobId, setExtractJobId] = useState<string | null>(null);
  const [extractLogs, setExtractLogs] = useState<string[]>([]);
  const [extractDbLines, setExtractDbLines] = useState<string[]>([]);
  const [extractLastLogId, setExtractLastLogId] = useState<number | null>(null);

  const [download, setDownload] = useState<DownloadProgress>({});
  const [downloadRunning, setDownloadRunning] = useState(false);
  const downloadEsRef = useRef<EventSource | null>(null);
  const [downloadJobId, setDownloadJobId] = useState<string | null>(null);
  const [downloadLogs, setDownloadLogs] = useState<string[]>([]);

  useEffect(() => {
    return () => {
      extractEsRef.current?.close();
      downloadEsRef.current?.close();
    };
  }, []);

  // On mount, try to reattach to a running extract job (persisted in localStorage)
  useEffect(() => {
    try {
      const saved = localStorage.getItem('extractJobId');
      if (saved) {
        setExtractJobId(saved);
        setExtractRunning(true);
        setStatus('Reattached to running extract job.');
      }
    } catch {}
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("Starting…");
    try {
      const res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(secret ? { 'x-jobs-secret': secret } : {}) },
        body: JSON.stringify({ page }),
      });
      const data = await res.json();
      setStatus(res.ok ? "Started extraction." : `Error: ${data.error || res.status}`);
    } catch (e: any) {
      setStatus(`Request failed: ${e?.message || e}`);
    }
  };

  const submitLive = () => {
    setExtract({});
    setExtractRunning(true);
    setStatus('Streaming extract logs…');
    extractEsRef.current?.close();
    setExtractLogs([]);
    const params = new URLSearchParams({ page: String(page) });
    if (secret) params.set('secret', secret);
    const es = new EventSource(`/api/extract/stream?${params.toString()}`);
    extractEsRef.current = es;
    const onProgress = (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data);
        if (e.type === 'message') {
          // handled via addEventListener names below
        }
      } catch {}
    };
    es.addEventListener('extract/job', (ev: any) => {
      try { const data = JSON.parse((ev as MessageEvent).data); setExtractJobId(data.jobId || null); } catch {}
      try { const data = JSON.parse((ev as MessageEvent).data); if (data?.jobId) localStorage.setItem('extractJobId', data.jobId); } catch {}
    });
    es.addEventListener('extract/progress', (ev: any) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data);
        setExtract((prev) => ({ ...prev, phase: data.phase, newPagesInserted: data.newPagesInserted, pagesToExtract: data.pagesToExtract, extractedCount: data.extractedCount }));
      } catch {}
    });
    es.addEventListener('extract/done', (ev: any) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data);
        setExtract({ phase: 'extracting', newPagesInserted: data.newPagesInserted, pagesToExtract: data.pagesToExtract, extractedCount: data.extractedCount });
      } catch {}
    });
    es.addEventListener('log', (ev: any) => {
      try { const data = JSON.parse((ev as MessageEvent).data); if (data?.message) setExtractLogs((prev) => [...prev, data.message]); } catch {}
    });
    es.addEventListener('extract/exit', (ev: any) => {
      setExtractRunning(false);
      setStatus('Extraction finished.');
      setExtractJobId(null);
      try { localStorage.removeItem('extractJobId'); } catch {}
      es.close();
    });
    es.addEventListener('extract/error', () => {
      setExtractRunning(false);
      setStatus('Extraction error.');
      setExtractJobId(null);
      try { localStorage.removeItem('extractJobId'); } catch {}
      es.close();
    });
    es.onmessage = onProgress;
  };

  const stopExtract = async () => {
    try {
      extractEsRef.current?.close();
      const jobId = extractJobId;
      setExtractRunning(false);
      if (jobId) {
        const res = await fetch('/api/jobs/kill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(secret ? { 'x-jobs-secret': secret } : {}) },
          body: JSON.stringify({ jobId }),
        });
        if (!res.ok) throw new Error('Failed to stop job');
        setStatus('Extraction stopped.');
      }
    } catch (e: any) {
      setStatus(`Stop failed: ${e?.message || e}`);
    } finally {
      setExtractJobId(null);
      try { localStorage.removeItem('extractJobId'); } catch {}
    }
  };

  // If we have an extractJobId, poll DB logs incrementally
  useEffect(() => {
    if (!extractJobId) return;
    let mounted = true;
    const tick = async () => {
      try {
        const url = new URL(`/api/jobs/${extractJobId}/logs`, window.location.origin);
        if (extractLastLogId) url.searchParams.set('afterId', String(extractLastLogId));
        url.searchParams.set('limit', '200');
        const res = await fetch(url.toString());
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || res.statusText);
        const rows: Array<{ id: number; level: string; message: string; createdAt: string }> = json.logs || [];
        if (!mounted || rows.length === 0) return;
        const newLines = rows.map((r) => {
          const ts = new Date(r.createdAt).toLocaleTimeString();
          return `[${ts}] [${r.level}] ${r.message}`;
        });
        setExtractDbLines((prev) => {
          const merged = prev.concat(newLines);
          return merged.length > 500 ? merged.slice(merged.length - 500) : merged;
        });
        setExtractLastLogId(rows[rows.length - 1].id);
      } catch {}
    };
    const t = setInterval(tick, 2000);
    tick();
    return () => { mounted = false; clearInterval(t); };
  }, [extractJobId, extractLastLogId]);

  // If we have an extractJobId, poll job progress snapshot
  useEffect(() => {
    if (!extractJobId) return;
    let mounted = true;
    const tick = async () => {
      try {
        const res = await fetch(`/api/jobs/${extractJobId}`);
        const json = await res.json();
        if (!mounted) return;
        if (!res.ok) {
          if (res.status === 404) {
            setStatus('Previous extract job not found. It may have finished or been cleared.');
            setExtractRunning(false);
            setExtractJobId(null);
            try { localStorage.removeItem('extractJobId'); } catch {}
          }
          return;
        }
        const run = json.run;
        if (run) {
          setExtract((prev) => ({
            ...prev,
            phase: prev.phase,
            newPagesInserted: run.newPagesInserted ?? prev.newPagesInserted,
            pagesToExtract: run.pagesToExtract ?? prev.pagesToExtract,
            extractedCount: run.extractedCount ?? prev.extractedCount,
          }));
          if (run.status !== 'running') {
            setStatus('Extraction finished.');
            setExtractRunning(false);
            try { localStorage.removeItem('extractJobId'); } catch {}
          }
        }
      } catch {}
    };
    const t = setInterval(tick, 2000);
    tick();
    return () => { mounted = false; clearInterval(t); };
  }, [extractJobId]);

  const runDownload = async () => {
    setStatus('Starting download…');
    try {
      const body: any = {};
      if (batchSize) body.batchSize = batchSize;
      if (concurrency) body.concurrency = concurrency;
      const res = await fetch('/api/jobs/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(secret ? { 'x-jobs-secret': secret } : {}) },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      setStatus(res.ok ? 'Download job started.' : `Error: ${data.error || res.status}`);
    } catch (e: any) {
      setStatus(`Request failed: ${e?.message || e}`);
    }
  };

  const runDownloadLive = () => {
    setDownload({});
    setDownloadRunning(true);
    setStatus('Streaming download logs…');
    downloadEsRef.current?.close();
    setDownloadLogs([]);
    const params = new URLSearchParams({});
    if (batchSize) params.set('batchSize', String(batchSize));
    if (concurrency) params.set('concurrency', String(concurrency));
    if (secret) params.set('secret', secret);
    const es = new EventSource(`/api/jobs/download/stream?${params.toString()}`);
    downloadEsRef.current = es;
    es.addEventListener('download/job', (ev: any) => {
      try { const data = JSON.parse((ev as MessageEvent).data); setDownloadJobId(data.jobId || null); } catch {}
    });
    es.addEventListener('download/start', (ev: any) => {
      try { const data = JSON.parse((ev as MessageEvent).data); setDownload({ total: data.total, downloadedCount: 0 }); } catch {}
    });
    es.addEventListener('download/progress', (ev: any) => {
      try { const data = JSON.parse((ev as MessageEvent).data); setDownload((prev) => ({ total: data.total ?? prev.total, downloadedCount: data.downloadedCount })); } catch {}
    });
    es.addEventListener('download/done', (ev: any) => {
      try { const data = JSON.parse((ev as MessageEvent).data); setDownload({ total: data.total, downloadedCount: data.downloadedCount }); } catch {}
    });
    es.addEventListener('log', (ev: any) => {
      try { const data = JSON.parse((ev as MessageEvent).data); if (data?.message) setDownloadLogs((prev) => [...prev, data.message]); } catch {}
    });
    es.addEventListener('download/exit', () => {
      setDownloadRunning(false);
      setStatus('Download finished.');
      setDownloadJobId(null);
      es.close();
    });
    es.addEventListener('download/error', () => {
      setDownloadRunning(false);
      setStatus('Download error.');
      setDownloadJobId(null);
      es.close();
    });
  };

  const stopDownload = async () => {
    try {
      downloadEsRef.current?.close();
      const jobId = downloadJobId;
      setDownloadRunning(false);
      if (jobId) {
        const res = await fetch('/api/jobs/kill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(secret ? { 'x-jobs-secret': secret } : {}) },
          body: JSON.stringify({ jobId }),
        });
        if (!res.ok) throw new Error('Failed to stop job');
        setStatus('Download stopped.');
      }
    } catch (e: any) {
      setStatus(`Stop failed: ${e?.message || e}`);
    } finally {
      setDownloadJobId(null);
    }
  };

  const runCleanup = async () => {
    setStatus('Starting cleanup…');
    try {
      const res = await fetch('/api/jobs/cleanup', {
        method: 'POST',
        headers: { ...(secret ? { 'x-jobs-secret': secret } : {}) },
      });
      const data = await res.json();
      setStatus(res.ok ? 'Cleanup job started.' : `Error: ${data.error || res.status}`);
    } catch (e: any) {
      setStatus(`Request failed: ${e?.message || e}`);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Extractor</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-neutral-300 mb-3">Iterates all categories and subcategories and opens the specified page number (defaults to 1) for each subcategory: /page/{'{page}'}.</p>
          <form onSubmit={submit} className="space-y-3">
            <div className="flex items-end gap-4 flex-wrap">
              <div>
                <label className="block text-sm mb-1">Page Number</label>
                <Input type="number" min={1} className="w-32" value={page} onChange={e => setPage(parseInt(e.target.value || '1', 10))} />
              </div>
              <div>
                <label className="block text-sm mb-1">Jobs Secret (optional)</label>
                <Input className="w-64" value={secret} onChange={e => setSecret(e.target.value)} />
              </div>
              <div className="flex gap-2">
                <Button type="submit">Start</Button>
                <Button type="button" onClick={submitLive} disabled={extractRunning}>Start (Live)</Button>
                <Button type="button" onClick={stopExtract} disabled={!extractRunning}>Stop</Button>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2 text-sm">
              <Badge>New pages: {extract.newPagesInserted ?? 0}</Badge>
              <Badge>To extract: {extract.pagesToExtract ?? 0}</Badge>
              <Badge>Extracted: {extract.extractedCount ?? 0}</Badge>
              {extractJobId && <Badge>Job: {extractJobId.slice(0, 8)}…</Badge>}
            </div>
          </form>
          <div className="mt-4">
            <LogPanel title="Extractor Logs" lines={[...extractDbLines, ...extractLogs]} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Download Worker</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-4 flex-wrap">
            <div>
              <label className="block text-sm mb-1">Batch Size (optional)</label>
              <Input type="number" min={1} className="w-32" value={batchSize} onChange={e => setBatchSize(e.target.value ? parseInt(e.target.value, 10) : '')} />
            </div>
            <div>
              <label className="block text-sm mb-1">Concurrency (optional)</label>
              <Input type="number" min={1} max={8} className="w-32" value={concurrency} onChange={e => setConcurrency(e.target.value ? parseInt(e.target.value, 10) : '')} />
            </div>
            <div className="flex gap-2">
              <Button type="button" onClick={runDownload}>Run Download</Button>
              <Button type="button" onClick={runDownloadLive} disabled={downloadRunning}>Run Download (Live)</Button>
              <Button type="button" onClick={stopDownload} disabled={!downloadRunning}>Stop</Button>
              <Button type="button" onClick={runCleanup}>Run Cleanup</Button>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 text-sm">
            <Badge>Downloaded: {download.downloadedCount ?? 0} / {download.total ?? 0}</Badge>
            {downloadJobId && <Badge>Job: {downloadJobId.slice(0, 8)}…</Badge>}
          </div>
          <div className="mt-4">
            <LogPanel title="Download Logs" lines={downloadLogs} />
          </div>
        </CardContent>
      </Card>

      {status && <p className="text-sm text-neutral-300">{status}</p>}
    </div>
  );
}
