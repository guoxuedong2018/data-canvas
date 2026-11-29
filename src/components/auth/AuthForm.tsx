'use client';

import { BrandLogo } from '@/components/BrandLogo';
import { Input } from '@/components/ui/input';
import { userApi } from '@/lib/api';
import { BRAND_NAME } from '@/lib/brand';
import { realtimeClient } from '@/lib/realtimeClient';
import { useAppStore } from '@/lib/store';
import type { User } from '@/types';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, User as UserIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

export type AuthMode = 'login' | 'register' | 'reset';

interface AuthFormProps {
  defaultMode?: 'login' | 'register';
  onModeChange?: (mode: AuthMode) => void;
  onSuccess?: (user: User) => void;
}

export function AuthForm({ defaultMode = 'login', onModeChange, onSuccess }: AuthFormProps) {
  const uid = useId();
  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [nameManuallyEdited, setNameManuallyEdited] = useState(false);
  const [loading, setLoading] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [codeSending, setCodeSending] = useState(false);
  const [codeCooldown, setCodeCooldown] = useState(0);
  const [codeError, setCodeError] = useState('');
  const [resetSuccess, setResetSuccess] = useState(false);
  const sendCodeLockRef = useRef(false);
  const { registerUser, loginUser } = useAppStore();

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    onModeChange?.(mode);
  }, [mode, onModeChange]);

  useEffect(() => {
    if (codeCooldown <= 0) return;
    const timer = setTimeout(() => {
      setCodeCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [codeCooldown]);

  const resetForm = () => {
    setEmail('');
    setPassword('');
    setName('');
    setNameManuallyEdited(false);
    setPasswordError('');
    setShowPassword(false);
    setVerificationCode('');
    setCodeError('');
    setCodeCooldown(0);
    setResetSuccess(false);
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    resetForm();
  };

  const handleSendCode = async () => {
    if (!email || codeCooldown > 0 || codeSending || sendCodeLockRef.current) return;
    sendCodeLockRef.current = true;
    setCodeError('');
    setCodeSending(true);
    try {
      const purpose = mode === 'reset' ? 'reset' : 'register';
      const result = await userApi.sendCode(email, purpose);
      setCodeCooldown(result.cooldown || 60);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : '发送失败';
      setCodeError(msg);
    } finally {
      setCodeSending(false);
      sendCodeLockRef.current = false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');

    if ((mode === 'register' || mode === 'reset') && password.length < 8) {
      setPasswordError('密码长度至少 8 位');
      return;
    }

    setLoading(true);

    try {
      if (mode === 'reset') {
        await userApi.resetPassword(email, verificationCode, password);
        setResetSuccess(true);
        setTimeout(() => {
          switchMode('login');
        }, 1800);
      } else if (mode === 'register') {
        const user = await registerUser(
          email,
          name.trim() || email.split('@')[0],
          password,
          verificationCode || undefined,
        );

        if (user) {
          realtimeClient.startSession(user.id, user.name, user.avatar);
          resetForm();
          onSuccess?.(user);
        } else {
          setPasswordError('注册失败，请重试');
        }
      } else {
        const user = await loginUser(email, password);
        realtimeClient.startSession(user.id, user.name, user.avatar);
        resetForm();
        onSuccess?.(user);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : '操作失败，请重试';
      if ((mode === 'register' || mode === 'reset') && msg.includes('验证码')) {
        setCodeError(msg);
      } else {
        setPasswordError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const emailId = `${uid}-email`;
  const codeId = `${uid}-code`;
  const nameId = `${uid}-name`;
  const passwordId = `${uid}-password`;

  const inputBase =
    'h-10 rounded-md bg-[#111115] border-white/[0.1] text-sm text-[#F5F5F7] placeholder:text-zinc-500 focus-visible:border-white/35 focus-visible:ring-1 focus-visible:ring-white/15 focus-visible:ring-offset-0 transition-colors';

  return (
    <div className="w-full bg-[#0B0B0E] text-[#F5F5F7]">
      {/* Subtle monochrome top specular hairline */}
      <div className="h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />

      <div className="px-7 pt-7 pb-6">
        {/* Editorial Minimalist Header */}
        <div className="mb-6">
          <div className="flex items-center gap-2.5 mb-5">
            <BrandLogo width={24} height={24} className="text-[#F5F5F7]" />
            <span className="text-xs font-mono tracking-[0.14em] uppercase text-zinc-400">{BRAND_NAME}</span>
          </div>
          <h2 className="text-xl font-medium tracking-[-0.025em] text-[#F5F5F7]">
            {mode === 'login' ? '欢迎回来' : mode === 'register' ? '创建账号' : '重置密码'}
          </h2>
          <p className="text-xs text-zinc-400 mt-1.5">
            {mode === 'login'
              ? `登录以继续使用 ${BRAND_NAME}`
              : mode === 'register'
                ? '使用邮箱验证创建多人协作工作台账号'
                : '通过邮箱验证码重置登录密码'}
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor={emailId} className="block text-xs font-medium text-zinc-300">
              邮箱地址
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" />
              <Input
                id={emailId}
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (mode === 'register' && !nameManuallyEdited) {
                    setName(e.target.value.split('@')[0]);
                  }
                }}
                className={`pl-9 ${inputBase}`}
                required
              />
            </div>
          </div>

          {(mode === 'register' || mode === 'reset') && (
            <div className="space-y-1.5">
              <label htmlFor={codeId} className="block text-xs font-medium text-zinc-300">
                邮箱验证码
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <ShieldCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" />
                  <Input
                    id={codeId}
                    type="text"
                    inputMode="numeric"
                    placeholder="6 位验证码"
                    value={verificationCode}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setVerificationCode(v);
                      setCodeError('');
                    }}
                    className={`pl-9 font-mono tracking-widest ${inputBase}`}
                    maxLength={6}
                    required
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSendCode}
                  disabled={!email || codeCooldown > 0 || codeSending}
                  className="h-10 px-3.5 min-w-[104px] rounded-md text-xs font-medium border border-white/[0.12] bg-white/[0.03] text-zinc-200 hover:bg-white/[0.08] hover:border-white/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                >
                  {codeSending ? '发送中...' : codeCooldown > 0 ? `${codeCooldown}s 后重发` : '获取验证码'}
                </button>
              </div>
              {codeError && <p className="text-xs text-rose-400 mt-1">{codeError}</p>}
            </div>
          )}

          {mode === 'register' && (
            <div className="space-y-1.5">
              <label htmlFor={nameId} className="block text-xs font-medium text-zinc-300">
                昵称 <span className="text-zinc-500 font-normal">（协作时展示）</span>
              </label>
              <div className="relative">
                <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" />
                <Input
                  id={nameId}
                  type="text"
                  placeholder="输入你的昵称"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setNameManuallyEdited(true);
                  }}
                  className={`pl-9 ${inputBase}`}
                  maxLength={50}
                  autoComplete="nickname"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor={passwordId} className="block text-xs font-medium text-zinc-300">
                {mode === 'reset' ? '新密码' : '密码'}
              </label>
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="text-xs text-zinc-400 hover:text-[#F5F5F7] transition-colors cursor-pointer"
                >
                  忘记密码？
                </button>
              ) : (
                <span className="text-[11px] font-mono text-zinc-500">至少 8 位</span>
              )}
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" />
              <Input
                id={passwordId}
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'register' ? '设置登录密码' : mode === 'reset' ? '设置新密码' : '输入密码'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError && e.target.value.length >= 8) {
                    setPasswordError('');
                  }
                }}
                className={`pl-9 pr-9 ${inputBase} ${
                  passwordError ? 'border-rose-500/60 focus-visible:border-rose-400' : ''
                }`}
                required
                minLength={mode === 'login' ? 1 : 8}
              />
              <button
                type="button"
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {(mode === 'register' || mode === 'reset') && password.length > 0 && (
              <div className="flex items-center gap-2.5 pt-1">
                <div className="flex-1 h-0.5 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      password.length >= 8
                        ? 'w-full bg-emerald-400'
                        : password.length >= 4
                          ? 'w-1/2 bg-amber-400'
                          : 'w-1/4 bg-rose-400'
                    }`}
                  />
                </div>
                <span className="text-[11px] font-mono text-zinc-400">
                  {password.length >= 8 ? 'OK' : `还需 ${8 - password.length} 位`}
                </span>
              </div>
            )}
            {passwordError && <p className="text-xs text-rose-400 pt-0.5">{passwordError}</p>}
          </div>

          {resetSuccess && (
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
              <Lock className="w-3.5 h-3.5 flex-shrink-0" />
              <span>密码重置成功，正在返回登录...</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 mt-1 rounded-md bg-[#F5F5F7] text-[#060608] hover:bg-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-[#060608]/25 border-t-[#060608] rounded-full animate-spin" />
                处理中...
              </>
            ) : mode === 'login' ? (
              '登录'
            ) : mode === 'register' ? (
              '创建账号'
            ) : (
              '重置密码'
            )}
          </button>
        </form>
      </div>

      {/* Hairline Footer Mode Switcher */}
      <div className="px-7 py-4 border-t border-white/[0.07] bg-white/[0.015] text-center text-xs text-zinc-500">
        {mode === 'login' ? '还没有账号？' : mode === 'register' ? '已有账号？' : '想起密码了？'}
        <button
          type="button"
          onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
          className="ml-1.5 text-[#F5F5F7] hover:underline font-medium transition-colors cursor-pointer"
        >
          {mode === 'login' ? '立即注册' : '去登录'}
        </button>
      </div>
    </div>
  );
}
