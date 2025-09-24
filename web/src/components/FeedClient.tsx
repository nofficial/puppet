"use client";
import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useSwipeable } from 'react-swipeable';
import VideoPlayer from './VideoPlayer';
import { Button } from './ui/button';
import { ThumbsUp, ThumbsDown, Maximize } from 'lucide-react';

export type VideoPart = { id: number; downloadedPath: string };
export type VideoPage = { id: number; title: string; parts: VideoPart[] };

async function sendReaction(videoPartId: number, reaction: 'like'|'dislike') {
  await fetch('/api/reaction', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoPartId, reaction }),
  });
}

export default function FeedClient({ pages, initialPageIdx = 0, initialPartIdx = 0 }: { pages: VideoPage[]; initialPageIdx?: number; initialPartIdx?: number }) {
  const [pageIdx, setPageIdx] = useState(initialPageIdx);
  const [partIdx, setPartIdx] = useState(initialPartIdx);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewedSetRef = useRef<Set<number>>(new Set());

  const current = pages[pageIdx];
  const part = current?.parts?.[partIdx];
  const src = useMemo(() => part ? `/api/video/${part.id}` : '', [part?.id]);

  const handlers = useSwipeable({
    onSwipedUp: () => {
      setPageIdx((i) => {
        const next = Math.min(pages.length - 1, i + 1);
        if (next !== i) setPartIdx(0);
        return next;
      });
    },
    onSwipedDown: () => {
      setPageIdx((i) => {
        const next = Math.max(0, i - 1);
        if (next !== i) setPartIdx(0);
        return next;
      });
    },
    onSwipedLeft: () => setPartIdx((i) => Math.min((current?.parts?.length || 1) - 1, i + 1)),
    onSwipedRight: () => setPartIdx((i) => Math.max(0, i - 1)),
    trackMouse: true,
    preventScrollOnSwipe: true,
  });

  const onLike = useCallback(() => { if (part) sendReaction(part.id, 'like'); }, [part?.id]);
  const onDislike = useCallback(() => { if (part) sendReaction(part.id, 'dislike'); }, [part?.id]);

  const onPartPlay = useCallback(() => {
    if (!current?.id) return;
    if (viewedSetRef.current.has(current.id)) return;
    viewedSetRef.current.add(current.id);
    // fire and forget
    fetch('/api/viewed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId: current.id }),
    }).catch(() => {});
  }, [current?.id]);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key;
      if (key === 'ArrowUp') {
        e.preventDefault();
        setPageIdx((i) => {
          const next = Math.max(0, i - 1);
          if (next !== i) setPartIdx(0);
          return next;
        });
      } else if (key === 'ArrowDown') {
        e.preventDefault();
        setPageIdx((i) => {
          const next = Math.min(pages.length - 1, i + 1);
          if (next !== i) setPartIdx(0);
          return next;
        });
      } else if (key === 'ArrowLeft') {
        e.preventDefault();
        setPartIdx((i) => Math.max(0, i - 1));
      } else if (key === 'ArrowRight') {
        e.preventDefault();
        setPartIdx((i) => Math.min((current?.parts?.length || 1) - 1, i + 1));
      } else if (key === 'f' || key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pages.length, current?.parts?.length, toggleFullscreen]);

  return (
    <div className="container" {...handlers}>
      {src ? (
        <div className="videoContainer" ref={containerRef}>
          <VideoPlayer key={part?.id} src={src} onPlay={onPartPlay} />
          <div className="overlay">
            <div />
            <div className="controls flex flex-col gap-2">
              <Button className="button flex items-center gap-2" onClick={onLike} title="Like (👍)">
                <ThumbsUp size={18} />
              </Button>
              <Button className="button flex items-center gap-2" onClick={onDislike} title="Dislike (👎)">
                <ThumbsDown size={18} />
              </Button>
              <Button className="button flex items-center gap-2" onClick={toggleFullscreen} title="Fullscreen (F)">
                <Maximize size={18} />
              </Button>
            </div>
            <div className="title">{`${(partIdx + 1)} / ${current?.parts?.length ?? 0} • ${current?.title}`}</div>
          </div>
        </div>
      ) : (
        <div>Loading…</div>
      )}
    </div>
  );
}
