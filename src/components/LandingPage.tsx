'use client';

import { AuthDialog } from '@/components/AuthDialog';
import { LandingSurface } from '@/components/landing/LandingSurface';
import { useCallback, useState } from 'react';

export function LandingPage() {
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [authDialogTab, setAuthDialogTab] = useState<'login' | 'register'>('login');

  const handleOpenAuth = useCallback((tab: 'login' | 'register') => {
    setAuthDialogTab(tab);
    setAuthDialogOpen(true);
  }, []);

  return (
    <>
      <LandingSurface mode="app" isAuthDialogOpen={authDialogOpen} onOpenAuth={handleOpenAuth} />
      <AuthDialog open={authDialogOpen} onOpenChange={setAuthDialogOpen} defaultMode={authDialogTab} />
    </>
  );
}
