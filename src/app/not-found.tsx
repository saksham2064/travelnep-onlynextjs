import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="max-w-lg mx-auto px-4 py-24 text-center space-y-4">
      <p className="text-xs font-mono uppercase tracking-wider text-red-700 font-semibold">404</p>
      <h1 className="font-display text-3xl font-bold text-slate-900">Trail not found</h1>
      <p className="text-sm text-slate-600 leading-relaxed">
        The page or destination route you requested doesn&apos;t exist in the Nepal Companion
        catalog.
      </p>
      <div className="pt-2 flex items-center justify-center gap-3">
        <Link
          href="/"
          className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors"
        >
          Back to Home
        </Link>
        <Link
          href="/explore"
          className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
        >
          Explore destinations
        </Link>
      </div>
    </div>
  );
}
