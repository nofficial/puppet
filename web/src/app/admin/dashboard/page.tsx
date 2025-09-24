"use client";
import { useEffect, useState } from 'react';
import Chart from '../../../components/charts/Chart';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';

type Summary = {
  ok: boolean;
  totals: { categories: number; subcategories: number; pages: number; extractedPages: number; pendingPages: number };
  partsByStatus: { status: string; count: number }[];
  downloadsToday: number;
  reactions: { reaction: string; count: number }[];
};

export default function DashboardPage() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch('/api/stats/summary');
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || res.statusText);
        if (mounted) setData(json);
      } catch (e: any) {
        if (mounted) setError(e?.message || String(e));
      }
    })();
    return () => { mounted = false; };
  }, []);

  const partsPieOption = data ? {
    tooltip: { trigger: 'item' },
    legend: { top: 'bottom', textStyle: { color: '#ddd' } },
    series: [
      {
        name: 'Video Parts',
        type: 'pie',
        radius: ['40%', '70%'],
        avoidLabelOverlap: false,
        label: { show: false },
        emphasis: { label: { show: true, fontSize: 14, fontWeight: 'bold' } },
        data: data.partsByStatus.map((s) => ({ value: s.count, name: s.status })),
      },
    ],
  } : undefined;

  const reactionsBarOption = data ? {
    tooltip: {},
    xAxis: {
      type: 'category',
      data: data.reactions.map((r) => r.reaction),
      axisLabel: { color: '#aaa' },
    },
    yAxis: { type: 'value', axisLabel: { color: '#aaa' }, splitLine: { lineStyle: { color: '#222' } } },
    series: [
      {
        data: data.reactions.map((r) => r.count),
        type: 'bar',
        itemStyle: { color: '#4ade80' },
      },
    ],
  } : undefined;

  const extractedVsPending = data ? {
    tooltip: { trigger: 'item' },
    legend: { top: 'bottom', textStyle: { color: '#ddd' } },
    series: [
      {
        type: 'pie',
        radius: ['40%', '70%'],
        data: [
          { name: 'Extracted', value: data.totals.extractedPages },
          { name: 'Pending', value: data.totals.pendingPages },
        ],
      },
    ],
  } : undefined;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader><CardTitle>Totals</CardTitle></CardHeader>
          <CardContent>
            {data ? (
              <div className="grid grid-cols-2 gap-2 text-sm">
                <Badge>Categories: {data.totals.categories}</Badge>
                <Badge>Subcategories: {data.totals.subcategories}</Badge>
                <Badge>Pages: {data.totals.pages}</Badge>
                <Badge>Extracted: {data.totals.extractedPages}</Badge>
                <Badge>Pending: {data.totals.pendingPages}</Badge>
                <Badge>Downloads today: {data.downloadsToday}</Badge>
              </div>
            ) : error ? (
              <p className="text-sm text-red-400">{error}</p>
            ) : (
              <p className="text-sm text-neutral-400">Loading…</p>
            )}
          </CardContent>
        </Card>
        <Card className="md:col-span-2">
          <CardHeader><CardTitle>Extracted vs Pending</CardTitle></CardHeader>
          <CardContent>
            {extractedVsPending ? (
              <Chart option={extractedVsPending} style={{ height: 260 }} />
            ) : (
              <div className="text-sm text-neutral-400">Loading…</div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle>Video Parts by Status</CardTitle></CardHeader>
          <CardContent>
            {partsPieOption ? (
              <Chart option={partsPieOption} style={{ height: 300 }} />
            ) : (
              <div className="text-sm text-neutral-400">Loading…</div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Reactions</CardTitle></CardHeader>
          <CardContent>
            {reactionsBarOption ? (
              <Chart option={reactionsBarOption} style={{ height: 300 }} />
            ) : (
              <div className="text-sm text-neutral-400">Loading…</div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
