import Link from 'next/link';

export default function Header() {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-neutral-800 bg-black/60 backdrop-blur">
      <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-white font-semibold text-lg">Video Feed</Link>
        </div>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/" className="text-neutral-300 hover:text-white">Home</Link>
          <Link href="/liked" className="text-neutral-300 hover:text-white">Liked</Link>
          <Link href="/disliked" className="text-neutral-300 hover:text-white">Disliked</Link>
          <Link href="/admin/dashboard" className="text-neutral-300 hover:text-white">Dashboard</Link>
          <Link href="/jobs" className="text-neutral-300 hover:text-white">Jobs</Link>
          <Link href="/admin/extract" className="text-white font-medium">Admin</Link>
        </nav>
      </div>
    </header>
  );
}
