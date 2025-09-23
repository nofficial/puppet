import './globals.css';
import 'video.js/dist/video-js.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Video Feed',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
