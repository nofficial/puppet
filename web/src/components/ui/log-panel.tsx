"use client";
import * as React from 'react';
import { twMerge } from 'tailwind-merge';

export function LogPanel({
  lines,
  className,
  title,
}: {
  lines: string[];
  title?: string;
  className?: string;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [lines]);

  return (
    <div className={twMerge('rounded-lg border border-neutral-800 bg-black/40', className)}>
      {title && (
        <div className="px-3 py-2 border-b border-neutral-800 text-xs uppercase tracking-wider text-neutral-400">
          {title}
        </div>
      )}
      <div ref={containerRef} className="max-h-64 overflow-auto p-3 text-xs font-mono text-neutral-200 whitespace-pre-wrap">
        {lines.length === 0 ? <div className="text-neutral-500">No logs yet…</div> : lines.map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>
    </div>
  );
}
