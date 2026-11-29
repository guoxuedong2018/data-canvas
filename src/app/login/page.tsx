'use client';

import { AuthForm } from '@/components/auth/AuthForm';
import { BRAND_NAME } from '@/lib/brand';
import { useAppStore } from '@/lib/store';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';

function resolveSafeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/';
  }
  return raw;
}

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentUser, restoreSession } = useAppStore();

  const defaultMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const nextPath = resolveSafeNextPath(searchParams.get('next'));

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    if (currentUser) {
      router.replace(nextPath);
    }
  }, [currentUser, nextPath, router]);

  return (
    <div className="relative min-h-screen bg-[#060608] text-[#F5F5F7] flex flex-col justify-between overflow-hidden selection:bg-white selection:text-[#060608]">
      {/* Whisper-quiet archival coordinate grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.032) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.032) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(circle at 50% 45%, black 18%, transparent 72%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 45%, black 18%, transparent 72%)',
        }}
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 h-14 px-6 flex items-center justify-between border-b border-white/[0.06]">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-[#F5F5F7] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          返回首页
        </Link>
        <span className="font-mono text-[11px] tracking-[0.16em] text-zinc-600">{`${BRAND_NAME.toUpperCase()} // AUTH`}</span>
      </header>

      {/* Centered Obsidian Auth Surface */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[400px] rounded-xl overflow-hidden border border-white/[0.1] shadow-[0_32px_96px_rgba(0,0,0,0.85)]">
          <AuthForm
            defaultMode={defaultMode}
            onSuccess={() => {
              router.replace(nextPath);
            }}
          />
        </div>
      </main>

      {/* Quiet Single-Line Footer */}
      <footer className="relative z-10 h-12 px-6 flex items-center justify-center border-t border-white/[0.06] text-[11px] font-mono text-zinc-600">
        © {new Date().getFullYear()} {BRAND_NAME}
      </footer>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#060608]" />}>
      <LoginPageContent />
    </Suspense>
  );
}
