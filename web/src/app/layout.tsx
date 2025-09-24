import './globals.css';
import 'video.js/dist/video-js.css';
import type { Metadata, Viewport } from 'next';
import Header from '../components/Header';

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
      <body>
        <Header />
        <main className="mx-auto max-w-6xl px-4 py-6">
          {children}
        </main>
      </body>
    </html>
  );
}
