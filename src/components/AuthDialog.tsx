'use client';

import { AuthForm, type AuthMode } from '@/components/auth/AuthForm';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { User } from '@/types';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { useState } from 'react';

interface AuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMode?: 'login' | 'register';
  /** 登录/注册成功后的回调 */
  onSuccess?: (user: User) => void;
}

export function AuthDialog({ open, onOpenChange, defaultMode = 'login', onSuccess }: AuthDialogProps) {
  const [activeMode, setActiveMode] = useState<AuthMode>(defaultMode);

  const handleSuccess = (user: User) => {
    onOpenChange(false);
    onSuccess?.(user);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px] p-0 gap-0 overflow-hidden rounded-xl border border-white/[0.1] bg-[#0B0B0E] text-[#F5F5F7] shadow-[0_32px_96px_rgba(0,0,0,0.85)]">
        <VisuallyHidden>
          <DialogTitle>{activeMode === 'login' ? '登录' : activeMode === 'register' ? '注册' : '重置密码'}</DialogTitle>
        </VisuallyHidden>
        <AuthForm defaultMode={defaultMode} onModeChange={setActiveMode} onSuccess={handleSuccess} />
      </DialogContent>
    </Dialog>
  );
}
