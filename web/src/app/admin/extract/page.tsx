"use client";
import { useState } from 'react';
import { Button } from '../../../components/ui/button';

export default function ExtractAdminPage() {
  const [page, setPage] = useState<number>(1);
  const [secret, setSecret] = useState("");
  const [status, setStatus] = useState<string>("");
  const [batchSize, setBatchSize] = useState<number | ''>('');
  const [concurrency, setConcurrency] = useState<number | ''>('');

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
    <div className="list">
      <h1>Trigger Extract (All subcategories)</h1>
      <p className="text-sm text-neutral-300 mb-3">This will iterate all categories and subcategories and open the specified page number (defaults to 1) for each subcategory: /page/{'{page}'}./</p>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="block text-sm mb-1">Page Number</label>
          <input type="number" min={1} className="w-32 bg-black border border-neutral-700 rounded px-3 py-2" value={page} onChange={e => setPage(parseInt(e.target.value || '1', 10))} />
        </div>
        <div>
          <label className="block text-sm mb-1">Jobs Secret (optional)</label>
          <input className="w-64 bg-black border border-neutral-700 rounded px-3 py-2" value={secret} onChange={e => setSecret(e.target.value)} />
        </div>
        <Button type="submit">Start</Button>
      </form>

      <div className="mt-8 space-y-3">
        <h2 className="text-lg font-semibold">Jobs</h2>
        <div className="flex items-end gap-4 flex-wrap">
          <div>
            <label className="block text-sm mb-1">Batch Size (optional)</label>
            <input type="number" min={1} className="w-32 bg-black border border-neutral-700 rounded px-3 py-2" value={batchSize} onChange={e => setBatchSize(e.target.value ? parseInt(e.target.value, 10) : '')} />
          </div>
          <div>
            <label className="block text-sm mb-1">Concurrency (optional)</label>
            <input type="number" min={1} max={8} className="w-32 bg-black border border-neutral-700 rounded px-3 py-2" value={concurrency} onChange={e => setConcurrency(e.target.value ? parseInt(e.target.value, 10) : '')} />
          </div>
          <Button type="button" onClick={runDownload}>Run Download</Button>
          <Button type="button" onClick={runCleanup}>Run Cleanup</Button>
        </div>
      </div>
      {status && <p className="mt-3 text-sm text-neutral-300">{status}</p>}
    </div>
  );
}
