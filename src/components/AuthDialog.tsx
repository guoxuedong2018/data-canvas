'use client';

import { useEffect, useState } from 'react';
import { LogIn, UserPlus, Mail, Lock, User as UserIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAppStore } from '@/lib/store';
import { collaborationManager } from '@/lib/collaborationManager';
import type { User } from '@/types';

interface AuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMode?: 'login' | 'register';
}

// 测试账号信息
const TEST_ACCOUNTS = [
  { email: 'a@test.com', password: '123456', name: 'Alice' },
  { email: 'b@test.com', password: '123456', name: 'Bob' },
  { email: 'c@test.com', password: '123456', name: 'Charlie' },
];

export function AuthDialog({ open, onOpenChange, defaultMode = 'login' }: AuthDialogProps) {
  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const { registerUser, loginUser } = useAppStore();

  // 当 defaultMode 变化时更新 mode
  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // 注册模式下验证密码
    if (mode === 'register') {
      if (password.length < 8) {
        setPasswordError('密码长度至少 8 位');
        return;
      }
      setPasswordError('');
    }
    
    setLoading(true);

    try {
      if (mode === 'register') {
        // 使用新的 API 注册
        const user = await registerUser(email, name || email.split('@')[0], password);
        
        if (user) {
          // 启动协作会话
          collaborationManager.startSession(
            user.id,
            user.name,
            user.avatar
          );
          onOpenChange(false);
          resetForm();
        } else {
          alert('注册失败，请重试');
        }
      } else {
        // 使用新的 API 登录
        const user = await loginUser(email, password);

        if (user) {
          // 启动协作会话
          collaborationManager.startSession(
            user.id,
            user.name,
            user.avatar
          );
          onOpenChange(false);
          resetForm();
        } else {
          alert('邮箱或密码错误');
        }
      }
    } catch (error) {
      console.error('Auth error:', error);
      alert('操作失败，请重试');
    }

    setLoading(false);
  };

  const resetForm = () => {
    setEmail('');
    setPassword('');
    setName('');
    setPasswordError('');
  };

  // 快速填充测试账号
  const fillTestAccount = (account: { email: string; password: string }) => {
    setEmail(account.email);
    setPassword(account.password);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {mode === 'login' ? (
              <>
                <LogIn className="w-5 h-5" />
                登录
              </>
            ) : (
              <>
                <UserPlus className="w-5 h-5" />
                注册账号
              </>
            )}
          </DialogTitle>
          <DialogDescription>
            {mode === 'login'
              ? '登录后可以使用多人协作功能'
              : '注册新账号开始协作'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-4">
          {mode === 'register' && (
            <div className="space-y-2">
              <label className="text-sm font-medium flex items-center gap-2">
                <UserIcon className="w-4 h-4" />
                用户名
              </label>
              <Input
                type="text"
                placeholder="你的名字"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <Mail className="w-4 h-4" />
              邮箱
            </label>
            <Input
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <Lock className="w-4 h-4" />
              密码
              {mode === 'register' && (
                <span className="text-xs text-gray-500 font-normal ml-auto">至少 8 位</span>
              )}
            </label>
            <Input
              type="password"
              placeholder={mode === 'register' ? '输入至少 8 位密码' : '••••••'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (passwordError && e.target.value.length >= 8) {
                  setPasswordError('');
                }
              }}
              required
              minLength={mode === 'register' ? 8 : 1}
              className={passwordError ? 'border-red-500 focus-visible:ring-red-500' : ''}
            />
            {passwordError && (
              <p className="text-xs text-red-600 flex items-center gap-1">
                <span>⚠️</span>
                {passwordError}
              </p>
            )}
            {mode === 'register' && !passwordError && password.length > 0 && password.length < 8 && (
              <p className="text-xs text-amber-600 flex items-center gap-1">
                <span>⚠️</span>
                还需要 {8 - password.length} 个字符
              </p>
            )}
            {mode === 'register' && password.length >= 8 && (
              <p className="text-xs text-green-600 flex items-center gap-1">
                <span>✓</span>
                密码强度符合要求
              </p>
            )}
          </div>

          {/* 测试账号快捷按钮 */}
          {mode === 'login' && (
            <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
              <p className="text-xs font-medium text-blue-800 mb-2">🧪 测试账号 (点击快速填充):</p>
              <div className="flex flex-wrap gap-2">
                {TEST_ACCOUNTS.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    onClick={() => fillTestAccount(account)}
                    className="px-2 py-1 bg-white border border-blue-200 rounded text-xs text-blue-700 hover:bg-blue-100 transition-colors"
                  >
                    {account.name}
                  </button>
                ))}
              </div>
              <p className="text-xs text-blue-600 mt-2">密码都是: 123456</p>
            </div>
          )}

          {mode === 'register' && (
            <div className="p-3 bg-green-50 rounded-lg text-sm text-green-800 border border-green-200">
              <p className="font-medium mb-1">✨ 多账号协作：</p>
              <p className="text-xs">
                在不同的浏览器标签页中使用不同账号登录，即可体验实时协作功能。
              </p>
            </div>
          )}

          <DialogFooter className="flex-col gap-3">
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (
                '请稍候...'
              ) : mode === 'login' ? (
                <>
                  <LogIn className="w-4 h-4 mr-2" />
                  登录
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4 mr-2" />
                  注册
                </>
              )}
            </Button>

            <div className="text-center w-full">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login');
                  resetForm();
                }}
                className="text-sm text-blue-600 hover:underline"
              >
                {mode === 'login'
                  ? '没有账号？立即注册'
                  : '已有账号？去登录'}
              </button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
