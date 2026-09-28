'use client';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { userApi } from '@/lib/api';
import { collaborationManager } from '@/lib/collaborationManager';
import { useAppStore } from '@/lib/store';
import type { User } from '@/types';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import {
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  UserPlus,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface AuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMode?: 'login' | 'register';
  /** 登录/注册成功后的回调 */
  onSuccess?: (user: User) => void;
}

export function AuthDialog({ open, onOpenChange, defaultMode = 'login', onSuccess }: AuthDialogProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(defaultMode);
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

  // 当 defaultMode 变化时更新 mode
  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  // 验证码倒计时
  useEffect(() => {
    if (codeCooldown <= 0) return;
    const timer = setInterval(() => {
      setCodeCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [codeCooldown]);

  // 发送验证码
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

    // 注册 / 重置模式下校验密码长度
    if (mode === 'register' || mode === 'reset') {
      if (password.length < 8) {
        setPasswordError('密码长度至少 8 位');
        return;
      }
      setPasswordError('');
    }

    setLoading(true);

    try {
      if (mode === 'reset') {
        // 忘记密码流程
        await userApi.resetPassword(email, verificationCode, password);
        setResetSuccess(true);
        setTimeout(() => {
          setMode('login');
          resetForm();
          setResetSuccess(false);
        }, 2000);
      } else if (mode === 'register') {
        const user = await registerUser(
          email,
          name.trim() || email.split('@')[0],
          password,
          verificationCode || undefined,
        );

        if (user) {
          collaborationManager.startSession(user.id, user.name, user.avatar);
          onOpenChange(false);
          resetForm();
          onSuccess?.(user);
        } else {
          setPasswordError('注册失败，请重试');
        }
      } else {
        const user = await loginUser(email, password);

        if (user) {
          collaborationManager.startSession(user.id, user.name, user.avatar);
          onOpenChange(false);
          resetForm();
          onSuccess?.(user);
        } else {
          setPasswordError('邮箱或密码错误');
        }
      }
    } catch (error) {
      console.error('Auth error:', error);
      const msg = error instanceof Error ? error.message : '操作失败，请重试';
      if (mode === 'register' || mode === 'reset') {
        // 验证码相关错误显示在验证码字段下方
        if (msg.includes('验证码')) {
          setCodeError(msg);
        } else {
          setPasswordError(msg);
        }
      } else {
        setPasswordError(msg);
      }
    }

    setLoading(false);
  };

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px] p-0 gap-0 overflow-hidden border-0 shadow-2xl">
        {/* 无障碍标题 - 对屏幕阅读器可见 */}
        <VisuallyHidden>
          <DialogTitle>{mode === 'login' ? '登录' : mode === 'register' ? '注册' : '重置密码'}</DialogTitle>
        </VisuallyHidden>

        {/* 顶部渐变装饰 - 与落地页配色统一 */}
        <div className="h-1.5 bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400" />

        <div className="p-6 pb-2">
          {/* 头部 */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 to-cyan-500 mb-4 shadow-lg shadow-cyan-500/25">
              {mode === 'login' ? (
                <LogIn className="w-6 h-6 text-white" />
              ) : mode === 'register' ? (
                <UserPlus className="w-6 h-6 text-white" />
              ) : (
                <KeyRound className="w-6 h-6 text-white" />
              )}
            </div>
            <h2 className="text-xl font-semibold text-gray-900">
              {mode === 'login' ? '欢迎回来' : mode === 'register' ? '创建账号' : '重置密码'}
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              {mode === 'login'
                ? '登录以继续使用 Data Canvas'
                : mode === 'register'
                  ? '注册新账号，开启协作之旅'
                  : '通过邮箱验证码重置登录密码'}
            </p>
          </div>

          {/* 表单 */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-slate-700">
                邮箱地址 <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <Input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    // 注册模式：用户未手动编辑昵称时，跟随邮箱前缀自动预填
                    if (mode === 'register' && !nameManuallyEdited) {
                      setName(e.target.value.split('@')[0]);
                    }
                  }}
                  className="pl-10 h-11 border-slate-200 focus:border-cyan-400 focus:ring-cyan-400/20 transition-colors"
                  required
                />
              </div>
            </div>

            {/* 注册或重置密码模式：邮箱验证码 */}
            {(mode === 'register' || mode === 'reset') && (
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-700">
                  邮箱验证码 <span className="text-red-500">*</span>
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <ShieldCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <Input
                      type="text"
                      inputMode="numeric"
                      placeholder="6 位验证码"
                      value={verificationCode}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                        setVerificationCode(v);
                        setCodeError('');
                      }}
                      className="pl-10 h-11 border-slate-200 focus:border-cyan-400 focus:ring-cyan-400/20 transition-colors"
                      maxLength={6}
                      required
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 px-4 min-w-[110px] border-slate-200 hover:border-cyan-300 hover:bg-cyan-50/50 text-sm"
                    onClick={handleSendCode}
                    disabled={!email || codeCooldown > 0 || codeSending}
                  >
                    {codeSending ? '发送中...' : codeCooldown > 0 ? `${codeCooldown}s 后重发` : '获取验证码'}
                  </Button>
                </div>
                {codeError && <p className="text-xs text-red-500 mt-1">{codeError}</p>}
              </div>
            )}

            {/* 注册模式：设置昵称 */}
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-slate-700">
                  昵称 <span className="text-slate-400 font-normal text-xs">（协作时展示给其他成员）</span>
                </label>
                <div className="relative">
                  <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    type="text"
                    placeholder="输入你的昵称"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setNameManuallyEdited(true);
                    }}
                    className="pl-10 h-11 border-slate-200 focus:border-cyan-400 focus:ring-cyan-400/20 transition-colors"
                    maxLength={50}
                    autoComplete="nickname"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-slate-700">
                  {mode === 'reset' ? '新密码' : '密码'} <span className="text-red-500">*</span>
                </label>
                {(mode === 'register' || mode === 'reset') && <span className="text-xs text-slate-400">至少 8 位</span>}
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  placeholder={mode === 'register' ? '设置登录密码' : mode === 'reset' ? '设置新密码' : '输入密码'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (passwordError && e.target.value.length >= 8) {
                      setPasswordError('');
                    }
                  }}
                  className={`pl-10 pr-10 h-11 border-slate-200 focus:border-cyan-400 focus:ring-cyan-400/20 transition-colors ${
                    passwordError ? 'border-red-400 focus:border-red-400 focus:ring-red-400/20' : ''
                  }`}
                  required
                  minLength={mode === 'login' ? 1 : 8}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* 密码强度提示 */}
              {(mode === 'register' || mode === 'reset') && password.length > 0 && (
                <div className="flex items-center gap-2 mt-2">
                  <div className="flex-1 h-1 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        password.length >= 8
                          ? 'w-full bg-emerald-500'
                          : password.length >= 4
                            ? 'w-1/2 bg-amber-500'
                            : 'w-1/4 bg-red-400'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-xs ${
                      password.length >= 8
                        ? 'text-emerald-600'
                        : password.length >= 4
                          ? 'text-amber-600'
                          : 'text-red-500'
                    }`}
                  >
                    {password.length >= 8 ? '强度良好' : `还需 ${8 - password.length} 位`}
                  </span>
                </div>
              )}
              {passwordError && <p className="text-xs text-red-500 mt-1">{passwordError}</p>}
            </div>

            {/* 登录模式：忘记密码 */}
            {mode === 'login' && (
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    resetForm();
                  }}
                  className="text-sm text-cyan-600 hover:text-cyan-700 hover:underline transition-colors"
                >
                  忘记密码？
                </button>
              </div>
            )}

            {/* 注册提示 */}
            {mode === 'register' && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-gradient-to-r from-cyan-50 to-emerald-50 border border-cyan-100">
                <Sparkles className="w-4 h-4 text-cyan-500 mt-0.5 flex-shrink-0" />
                <p className="text-xs text-slate-600 leading-relaxed">
                  注册后即可使用<span className="text-cyan-600 font-medium">多人实时协作</span>功能， 快速开展你的项目。
                </p>
              </div>
            )}

            {/* 重置成功提示 */}
            {resetSuccess && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-green-50 border border-green-200">
                <Lock className="w-4 h-4 text-green-600 mt-0.5 flex-shrink-0" />
                <p className="text-xs text-green-700 leading-relaxed">密码重置成功，正在跳转到登录页...</p>
              </div>
            )}

            {/* 提交按钮 */}
            <Button
              type="submit"
              className="w-full h-11 bg-gradient-to-r from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600 shadow-lg shadow-cyan-500/25 transition-all duration-200"
              disabled={loading}
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  处理中...
                </span>
              ) : mode === 'login' ? (
                '登录'
              ) : mode === 'register' ? (
                '创建账号'
              ) : (
                '重置密码'
              )}
            </Button>
          </form>
        </div>

        {/* 底部切换 */}
        <div className="px-6 py-4 bg-slate-50/80 border-t border-slate-100">
          <p className="text-center text-sm text-slate-500">
            {mode === 'login' ? '还没有账号？' : mode === 'register' ? '已有账号？' : '想起密码了？'}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'register' ? 'login' : mode === 'reset' ? 'login' : 'register');
                resetForm();
              }}
              className="ml-1 text-cyan-600 hover:text-cyan-700 font-medium hover:underline transition-colors"
            >
              {mode === 'login' ? '立即注册' : '去登录'}
            </button>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
