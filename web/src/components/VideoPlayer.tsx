"use client";
import videojs from 'video.js';
import { useEffect, useRef } from 'react';

type Props = {
  src: string;
  onHoldSpeed?: number; // playbackRate when holding
  onPlay?: () => void;
};

export default function VideoPlayer({ src, onHoldSpeed = 2, onPlay }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<any | null>(null);
  const holdRef = useRef(false);
  const playedOnceRef = useRef(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (!playerRef.current) {
      let canceled = false;
      const init = () => {
        if (canceled) return;
        // Ensure the element is actually in the DOM before initializing player
        if (!el.isConnected) {
          requestAnimationFrame(init);
          return;
        }
        playerRef.current = videojs(el, {
          autoplay: true,
          muted: true,
          controls: false,
          preload: 'auto',
          playsinline: true,
          fluid: true,
          sources: [{ src, type: 'video/mp4' }],
        });
        playerRef.current.on('error', () => {
          // eslint-disable-next-line no-console
          console.warn('[video] error', playerRef.current?.error());
        });
        playerRef.current.on('playing', () => {
          if (!playedOnceRef.current) playedOnceRef.current = true;
          onPlay?.();
        });
        playerRef.current.ready(() => {
          playerRef.current?.play().then(() => {
            // Fire onPlay on first ready->play for some browsers
            if (!playedOnceRef.current) onPlay?.();
          }).catch(() => {});
        });
      };
      requestAnimationFrame(init);

      const onDown = () => { holdRef.current = true; playerRef.current?.playbackRate(onHoldSpeed); };
      const onUp = () => { holdRef.current = false; playerRef.current?.playbackRate(1); };
      el.addEventListener('mousedown', onDown);
      el.addEventListener('mouseup', onUp);
      el.addEventListener('touchstart', onDown);
      el.addEventListener('touchend', onUp);

      return () => {
        canceled = true;
        el.removeEventListener('mousedown', onDown);
        el.removeEventListener('mouseup', onUp);
        el.removeEventListener('touchstart', onDown);
        el.removeEventListener('touchend', onUp);
        if (playerRef.current) {
          try { playerRef.current.dispose(); } catch { /* ignore */ }
          playerRef.current = null;
        }
      };
    } else {
      // update source
      playerRef.current.src({ src, type: 'video/mp4' });
      if (!holdRef.current) playerRef.current.playbackRate(1);
      playedOnceRef.current = false;
      playerRef.current.play().then(() => { if (!playedOnceRef.current) onPlay?.(); }).catch(() => {});
    }
  }, [src, onHoldSpeed]);

  return (
    <div className="videoContainer">
      <div data-vjs-player>
        <video
          ref={videoRef}
          className="video-js vjs-default-skin vjs-big-play-centered"
          playsInline
          muted
          autoPlay
          preload="auto"
        />
      </div>
    </div>
  );
}
