'use client';

import { useState } from 'react';
import { Eye, EyeOff, Lock, KeyRound, User as UserIcon, CheckCircle, Key } from 'lucide-react';
import { ApiKeysPanel } from '@/components/ApiKeysPanel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { userApi } from '@/lib/api';
import { useAppStore } from '@/lib/store';
import { collaborationManager } from '@/lib/collaborationManager';

interface UserSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function UserSettingsDialog({ open, onOpenChange }: UserSettingsDialogProps) {
  const { logout, currentUser, updateUserProfile } = useAppStore();

  // 昵称
  const [nickName, setNickName] = useState('');
  const [nameLoading, setNameLoading] = useState(false);
  const [nameError, setNameError] = useState('');
  const [nameSuccess, setNameSuccess] = useState(false);

  // 密码
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState(false);

  const resetForm = () => {
    setNickName(currentUser?.name ?? '');
    setNameError('');
    setNameSuccess(false);
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowOldPassword(false);
    setShowNewPassword(false);
    setPwError('');
    setPwSuccess(false);
  };

  const handleClose = (open: boolean) => {
    if (!open) resetForm();
    onOpenChange(open);
  };

  // Dialog 打开时用当前用户名初始化昵称输入框
  const handleOpenAutoFocus = () => {
    setNickName(currentUser?.name ?? '');
  };

  const handleNameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError('');
    const trimmed = nickName.trim();
    if (!trimmed) {
      setNameError('昵称不能为空');
      return;
    }
    if (trimmed === currentUser?.name) {
      setNameError('昵称与当前相同，无需修改');
      return;
    }
    setNameLoading(true);
    try {
      await updateUserProfile(trimmed);
      setNameSuccess(true);
      setTimeout(() => setNameSuccess(false), 3000);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : '修改失败');
    } finally {
      setNameLoading(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (!oldPassword || !newPassword || !confirmPassword) {
      setPwError('请填写所有字段');
      return;
    }
    if (newPassword.length < 8) {
      setPwError('新密码长度至少 8 位');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('两次输入的新密码不一致');
      return;
    }
    if (oldPassword === newPassword) {
      setPwError('新密码不能与当前密码相同');
      return;
    }
    setPwLoading(true);
    try {
      await userApi.changePassword(oldPassword, newPassword);
      setPwSuccess(true);
      setTimeout(() => {
        handleClose(false);
        collaborationManager.endSession();
        logout();
        window.location.href = '/';
      }, 2000);
    } catch (err) {
      setPwError(err instanceof Error ? err.message : '修改失败');
    } finally {
      setPwLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[480px] p-0 gap-0 overflow-hidden" onOpenAutoFocus={handleOpenAutoFocus}>
        <DialogHeader className="px-6 pt-6 pb-0">
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="w-5 h-5" />
            账号设置
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="profile" className="mt-4">
          <TabsList className="w-full rounded-none border-b border-slate-100 bg-transparent h-auto px-6 pb-0 justify-start gap-0">
            <TabsTrigger
              value="profile"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-cyan-500 data-[state=active]:text-cyan-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none pb-3 px-4 text-sm"
            >
              <UserIcon className="w-3.5 h-3.5 mr-1.5" />
              个人资料
            </TabsTrigger>
            <TabsTrigger
              value="security"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-cyan-500 data-[state=active]:text-cyan-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none pb-3 px-4 text-sm"
            >
              <Lock className="w-3.5 h-3.5 mr-1.5" />
              安全设置
            </TabsTrigger>
            <TabsTrigger
              value="apikeys"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-cyan-500 data-[state=active]:text-cyan-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none pb-3 px-4 text-sm"
            >
              <Key className="w-3.5 h-3.5 mr-1.5" />
              API 密钥
            </TabsTrigger>
          </TabsList>

          {/* 个人资料 Tab */}
          <TabsContent value="profile" className="px-6 py-5 mt-0 min-h-[300px]">
            <form onSubmit={handleNameSubmit} className="space-y-4">
              {/* 用户 email 展示（只读） */}
              <div className="space-y-1.5">
                <Label className="text-slate-500 text-xs">邮箱账号</Label>
                <p className="text-sm text-slate-700 bg-slate-50 rounded-md px-3 py-2 border border-slate-100">
                  {currentUser?.email ?? '—'}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="nick-name">昵称</Label>
                <Input
                  id="nick-name"
                  value={nickName}
                  onChange={e => {
                    setNickName(e.target.value);
                    setNameError('');
                    setNameSuccess(false);
                  }}
                  placeholder="输入显示名称"
                  maxLength={50}
                  autoComplete="off"
                />
                <p className="text-xs text-slate-400">协作时其他成员将看到此名称</p>
              </div>

              {nameError && <p className="text-sm text-red-500">{nameError}</p>}
              {nameSuccess && (
                <div className="flex items-center gap-1.5 text-sm text-emerald-600">
                  <CheckCircle className="w-4 h-4" />
                  昵称已更新
                </div>
              )}

              <Button type="submit" className="w-full" disabled={nameLoading}>
                {nameLoading ? '保存中...' : '保存'}
              </Button>
            </form>
          </TabsContent>

          {/* 安全设置 Tab */}
          <TabsContent value="security" className="px-6 py-5 mt-0 min-h-[300px]">
            {pwSuccess ? (
              <div className="py-8 text-center">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-green-100 mb-3">
                  <Lock className="w-6 h-6 text-green-600" />
                </div>
                <p className="text-sm font-medium text-green-700">密码修改成功</p>
                <p className="text-xs text-gray-500 mt-1">即将跳转到登录页...</p>
              </div>
            ) : (
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="old-password">当前密码</Label>
                  <div className="relative">
                    <Input
                      id="old-password"
                      type={showOldPassword ? 'text' : 'password'}
                      value={oldPassword}
                      onChange={e => setOldPassword(e.target.value)}
                      placeholder="输入当前密码"
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      onClick={() => setShowOldPassword(!showOldPassword)}
                      tabIndex={-1}
                    >
                      {showOldPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="new-password">新密码</Label>
                  <div className="relative">
                    <Input
                      id="new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      placeholder="至少 8 位"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      tabIndex={-1}
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirm-password">确认新密码</Label>
                  <Input
                    id="confirm-password"
                    type={showNewPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    placeholder="再次输入新密码"
                    autoComplete="new-password"
                  />
                </div>

                {pwError && <p className="text-sm text-red-500">{pwError}</p>}

                <Button type="submit" className="w-full" disabled={pwLoading}>
                  {pwLoading ? '提交中...' : '修改密码'}
                </Button>
              </form>
            )}
          </TabsContent>

          {/* API 密钥 Tab */}
          <TabsContent value="apikeys" className="px-6 py-5 mt-0 min-h-[300px]">
            <ApiKeysPanel />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
