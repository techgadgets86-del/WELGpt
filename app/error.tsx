"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[WelGPT Error Boundary]", error);
  }, [error]);

  return (
    <div className="min-h-[100dvh] bg-[#070714] text-white flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mb-4">
        <AlertTriangle className="w-8 h-8 text-rose-400" />
      </div>
      <h2 className="text-2xl font-bold mb-2 tracking-tight">Something went wrong</h2>
      <p className="text-sm text-gray-400 max-w-md mb-6 leading-relaxed">
        WelGPT hit an unexpected issue rendering this view. Your saved routines and metrics are safe.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Try Again</span>
        </button>
        <Link
          href="/"
          className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-gray-200 font-semibold text-sm inline-flex items-center gap-2 border border-white/10 transition-colors"
        >
          <Home className="w-4 h-4" />
          <span>Go Home</span>
        </Link>
      </div>
    </div>
  );
}
