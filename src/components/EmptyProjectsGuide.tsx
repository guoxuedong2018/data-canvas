'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAppStore } from '@/lib/store';
import { FolderPlus, Users, LogOut, Copy, Check } from 'lucide-react';

/**
 * 空项目引导页面
 * 当用户登录后但没有任何项目时显示此页面
 */
export function EmptyProjectsGuide() {
  const { currentUser, createProject, logout } = useAppStore();
  const [newProjectName, setNewProjectName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) return;
    
    setIsCreating(true);
    try {
      await createProject(newProjectName.trim());
      setNewProjectName('');
    } catch (error) {
      console.error('Failed to create project:', error);
    } finally {
      setIsCreating(false);
    }
  };

  const handleLogout = async () => {
    await logout();
  };

  const handleCopyEmail = async () => {
    if (!currentUser?.email) return;
    try {
      await navigator.clipboard.writeText(currentUser.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  };

  return (
    <div className="h-screen bg-gradient-to-br from-gray-50 to-gray-100 flex items-center justify-center">
      <div className="max-w-lg w-full mx-4">
        {/* 用户信息 */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-blue-500 rounded-full flex items-center justify-center mx-auto mb-4 text-white text-2xl font-bold">
            {currentUser?.name?.charAt(0).toUpperCase() || 'U'}
          </div>
          <h1 className="text-2xl font-semibold text-gray-900">
            欢迎，{currentUser?.name || '用户'}
          </h1>
          <p className="text-gray-500 mt-2">
            您还没有任何项目，请选择以下方式开始
          </p>
        </div>

        {/* 选项卡片 */}
        <div className="space-y-4">
          {/* 创建新项目 */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                <FolderPlus className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <h3 className="font-medium text-gray-900">创建新项目</h3>
                <p className="text-sm text-gray-500">开始一个全新的数据项目</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="输入项目名称..."
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreateProject()}
                disabled={isCreating}
                className="flex-1"
              />
              <Button 
                onClick={handleCreateProject}
                disabled={!newProjectName.trim() || isCreating}
              >
                {isCreating ? '创建中...' : '创建'}
              </Button>
            </div>
          </div>

          {/* 加入协作 */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                <Users className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <h3 className="font-medium text-gray-900">加入现有项目</h3>
                <p className="text-sm text-gray-500">请联系项目 Owner 将您添加为协作者</p>
              </div>
            </div>
            <div className="bg-gray-50 rounded-lg p-4 text-sm text-gray-600">
              <p>项目 Owner 可以在项目中点击右上角的协作者图标，通过您的<strong>邮箱地址</strong>将您添加为协作者。</p>
              <div className="mt-3 flex items-center gap-2">
                <span className="text-gray-500">您的邮箱：</span>
                <code className="font-mono bg-gray-200 px-2 py-1 rounded text-gray-800">
                  {currentUser?.email}
                </code>
                <button
                  onClick={handleCopyEmail}
                  className="p-1.5 hover:bg-gray-200 rounded-md transition-colors"
                  title="复制邮箱"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-green-600" />
                  ) : (
                    <Copy className="w-4 h-4 text-gray-500" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 退出登录 */}
        <div className="mt-6 text-center">
          <Button 
            variant="ghost" 
            onClick={handleLogout}
            className="text-gray-500 hover:text-gray-700"
          >
            <LogOut className="w-4 h-4 mr-2" />
            退出登录
          </Button>
        </div>
      </div>
    </div>
  );
}
