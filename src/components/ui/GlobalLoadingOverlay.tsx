"use client";
import { useAppStore } from '@/lib/store';

export function GlobalLoadingOverlay() {
  const isGlobalLoading = useAppStore((s) => s.isGlobalLoading);
  if (!isGlobalLoading) return null;
  return (
    <div className="fixed inset-0 z-[60] bg-black/30 backdrop-blur-sm flex items-center justify-center">
      <div className="rounded-md bg-white px-4 py-3 shadow-md text-sm text-slate-700 flex items-center gap-2">
        <svg className="animate-spin h-4 w-4 text-slate-500" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
        </svg>
        正在处理，请稍候...
      </div>
    </div>
  );
}
