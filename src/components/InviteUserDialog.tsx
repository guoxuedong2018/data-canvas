'use client';

import { useState } from 'react';
import { UserPlus, Mail, Search, Edit3, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { useAppStore } from '@/lib/store';
import { userApi } from '@/lib/api';
import type { User } from '@/types';

interface InviteUserDialogProps {
  trigger?: React.ReactNode;
}

export function InviteUserDialog({ trigger }: InviteUserDialogProps) {
  const [open, setOpen] = useState(false);
  const [searchEmail, setSearchEmail] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [selectedRole, setSelectedRole] = useState<'editor' | 'viewer'>('editor');
  const { currentProject, currentUser, addProjectMember } = useAppStore();

  const handleSearch = async () => {
    if (!searchEmail.trim()) {
      setSearchResults([]);
      return;
    }

    try {
      // 从数据库搜索用户
      const users = await userApi.getAll();
      const user = users.find(u => u.email === searchEmail.trim());
      
      if (user && user.id !== currentUser?.id) {
        setSearchResults([user]);
      } else if (user && user.id === currentUser?.id) {
        alert('不能邀请自己');
        setSearchResults([]);
      } else {
        alert('未找到该邮箱的用户，请确认对方已注册');
        setSearchResults([]);
      }
    } catch (error) {
      console.error('Failed to search user:', error);
      alert('搜索失败，请重试');
    }
  };

  const handleInvite = async () => {
    if (!selectedUser || !currentProject) {
      return;
    }

    // 检查用户是否已经在项目中
    const isMember = currentProject.members?.some(m => m.userId === selectedUser.id);
    if (isMember) {
      alert(`${selectedUser.name} 已经是项目成员`);
      return;
    }

    // 添加用户到项目成员（使用选定的角色）
    const success = await addProjectMember(selectedUser.email, selectedRole);
    
    if (success) {
      const roleLabel = selectedRole === 'editor' ? '编辑者' : '查看者';
      alert(
        `✅ 邀请成功！\n\n` +
        `用户 "${selectedUser.name}" (${selectedUser.email}) 已被添加为 ${roleLabel}。\n\n` +
        `💡 提示：\n` +
        `1. 该用户需要在其他浏览器标签页或窗口中登录\n` +
        `2. 登录后即可在项目列表中看到此项目\n` +
        `3. 开始协作编辑！`
      );
    } else {
      alert('邀请失败，请重试');
    }

    setOpen(false);
    setSearchEmail('');
    setSearchResults([]);
    setSelectedUser(null);
    setSelectedRole('editor');
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="ghost" size="sm" className="gap-2">
            <UserPlus className="w-4 h-4" />
            Invite
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="w-5 h-5" />
            邀请用户到项目
          </DialogTitle>
          <DialogDescription>
            搜索并邀请已注册的用户加入 "{currentProject?.name || '当前项目'}"
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* 搜索框 */}
          <div className="space-y-2">
            <label className="text-sm font-medium">用户邮箱</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  type="email"
                  placeholder="输入用户邮箱..."
                  value={searchEmail}
                  onChange={(e) => setSearchEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleSearch();
                    }
                  }}
                  className="pl-10"
                />
              </div>
              <Button onClick={handleSearch} className="gap-2">
                <Search className="w-4 h-4" />
                搜索
              </Button>
            </div>
          </div>

          {/* 搜索结果 */}
          {searchResults.length > 0 && (
            <div className="space-y-2">
              <label className="text-sm font-medium">搜索结果</label>
              {searchResults.map((user) => (
                <div
                  key={user.id}
                  className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    selectedUser?.id === user.id
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                  }`}
                  onClick={() => setSelectedUser(user)}
                >
                  <Avatar className="h-10 w-10">
                    <AvatarImage src={user.avatar} alt={user.name} />
                    <AvatarFallback className="bg-blue-500 text-white">
                      {user.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .toUpperCase()
                        .slice(0, 2)}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm">{user.name}</p>
                    <p className="text-xs text-gray-500 truncate">{user.email}</p>
                  </div>

                  {selectedUser?.id === user.id && (
                    <Badge className="bg-blue-500">已选择</Badge>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* 角色选择 */}
          {selectedUser && (
            <div className="space-y-2">
              <label className="text-sm font-medium">分配角色</label>
              <Select value={selectedRole} onValueChange={(v) => setSelectedRole(v as 'editor' | 'viewer')}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="editor">
                    <div className="flex items-center gap-2">
                      <Edit3 className="w-4 h-4 text-blue-500" />
                      <div>
                        <p className="font-medium">编辑者 (editor)</p>
                        <p className="text-xs text-gray-500">可以查看和编辑数据</p>
                      </div>
                    </div>
                  </SelectItem>
                  <SelectItem value="viewer">
                    <div className="flex items-center gap-2">
                      <Eye className="w-4 h-4 text-gray-500" />
                      <div>
                        <p className="font-medium">查看者 (viewer)</p>
                        <p className="text-xs text-gray-500">只能查看数据</p>
                      </div>
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* 提示信息 */}
          <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
            <p className="text-xs text-blue-800">
              <strong>💡 使用提示：</strong>
            </p>
            <ul className="text-xs text-blue-700 mt-1 space-y-1 ml-4 list-disc">
              <li>被邀请用户必须已经注册账号</li>
              <li>搜索时输入完整的邮箱地址</li>
              <li>被邀请用户需要在新标签页/窗口登录后才能协作</li>
              <li>当前为演示模式，真实环境需要后端API支持</li>
            </ul>
          </div>
        </div>

        <DialogFooter className="flex-col gap-2">
          <Button
            onClick={handleInvite}
            disabled={!selectedUser}
            className="w-full"
          >
            <UserPlus className="w-4 h-4 mr-2" />
            邀请到项目
          </Button>
          <Button variant="outline" onClick={() => setOpen(false)} className="w-full">
            取消
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
