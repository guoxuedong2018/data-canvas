'use client';

import { InviteUserDialog } from '@/components/InviteUserDialog';
import { ShareLinkButton } from '@/components/ShareLinkButton';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { requestConfirm } from '@/lib/confirmDialog';
import { notify } from '@/lib/notify';
import { realtimeClient } from '@/lib/realtimeClient';
import { useAppStore } from '@/lib/store';
import type { ActiveUser } from '@/types';
import { ChevronDown, Crown, Edit3, Eye, UserMinus, Users } from 'lucide-react';
import { useEffect, useState } from 'react';

export function CollaboratorsPanel() {
  const { currentProject, currentUser, updateMemberRole, removeProjectMember, loadProjects } = useAppStore();
  const [activeUsers, setActiveUsers] = useState<ActiveUser[]>([]);

  useEffect(() => {
    // 订阅活跃用户变化
    const unsubscribe = realtimeClient.subscribeUsers((users) => {
      setActiveUsers(users);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  if (!currentProject || !currentUser) {
    return null;
  }

  // 检查当前用户是否是 owner
  const currentUserMember = currentProject.members?.find((m) => m.userId === currentUser.id);
  const isOwner = currentUserMember?.role === 'owner';

  // 对活跃用户按 userId 去重（同一用户可能在多个标签页打开）
  const onlineUserIds = new Set(activeUsers.map((u) => u.userId));

  // 从项目成员获取协作者列表
  const collaborators = (currentProject.members || []).map((member) => ({
    id: member.userId,
    name: member.userName || member.userEmail || 'Unknown',
    email: member.userEmail || '',
    avatar: member.avatar,
    role: member.role,
    isOnline: onlineUserIds.has(member.userId),
  }));

  const getRoleIcon = (role: 'owner' | 'editor' | 'viewer') => {
    switch (role) {
      case 'owner':
        return <Crown className="w-3 h-3" />;
      case 'editor':
        return <Edit3 className="w-3 h-3" />;
      case 'viewer':
        return <Eye className="w-3 h-3" />;
    }
  };

  const getRoleColor = (role: 'owner' | 'editor' | 'viewer') => {
    switch (role) {
      case 'owner':
        return 'bg-yellow-100 text-yellow-800';
      case 'editor':
        return 'bg-blue-100 text-blue-800';
      case 'viewer':
        return 'bg-gray-100 text-gray-800';
    }
  };

  const handleRoleChange = async (memberId: string, newRole: 'owner' | 'editor' | 'viewer') => {
    const success = await updateMemberRole(memberId, newRole);
    if (!success) {
      notify.error('更新角色失败');
    }
  };

  const handleRemoveMember = async (memberId: string, memberName: string) => {
    const confirmed = await requestConfirm({
      title: '移除协作者',
      description: `确定要将 ${memberName} 移出项目吗？`,
      confirmText: '移出',
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    const success = await removeProjectMember(memberId);
    if (success) {
      // 重新加载项目列表以更新成员信息
      loadProjects();
    } else {
      notify.error('移除成员失败');
    }
  };

  const onlineCount = collaborators.filter((c) => c.isOnline).length;

  // 按在线状态排序：在线用户排在前面
  const sortedCollaborators = [...collaborators].sort((a, b) => {
    // 在线状态优先
    if (a.isOnline !== b.isOnline) {
      return a.isOnline ? -1 : 1;
    }
    // 其次按角色排序：owner > editor > viewer
    const roleOrder = { owner: 0, editor: 1, viewer: 2 };
    return roleOrder[a.role] - roleOrder[b.role];
  });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Users className="w-4 h-4" />
          <span className="text-xs">{collaborators.length}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80" align="end">
        <div className="flex flex-col">
          <div className="flex items-center justify-between pb-3">
            <h4 className="font-semibold text-sm flex items-center gap-2">
              <Users className="w-4 h-4" />
              Collaborators
            </h4>
            <div className="flex items-center gap-1">
              <ShareLinkButton />
              <InviteUserDialog />
            </div>
          </div>

          {/* 用户列表区域 - 限制高度，超出滚动 */}
          <div className="max-h-[280px] overflow-y-auto space-y-2 pr-1">
            {sortedCollaborators.map((collab) => (
              <div
                key={collab.id}
                className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 transition-colors"
              >
                <div className="relative">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={collab.avatar} alt={collab.name} />
                    <AvatarFallback className="text-xs">
                      {collab.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  {collab.isOnline && (
                    <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-green-500 border-2 border-white rounded-full" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    {collab.name}
                    {collab.id === currentUser.id && <span className="text-xs text-gray-500 ml-1">(You)</span>}
                  </p>
                  <p className="text-xs text-gray-500 truncate">{collab.email}</p>
                </div>

                {/* 角色显示/编辑 */}
                {isOwner && collab.id !== currentUser.id ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md ${getRoleColor(collab.role)} hover:opacity-80 transition-opacity`}
                      >
                        {getRoleIcon(collab.role)}
                        <span>{collab.role}</span>
                        <ChevronDown className="w-3 h-3" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => handleRoleChange(collab.id, 'owner')}>
                        <Crown className="w-3 h-3 mr-2 text-yellow-600" />
                        owner
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleRoleChange(collab.id, 'editor')}>
                        <Edit3 className="w-3 h-3 mr-2" />
                        editor
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleRoleChange(collab.id, 'viewer')}>
                        <Eye className="w-3 h-3 mr-2" />
                        viewer
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => handleRemoveMember(collab.id, collab.name)}
                        className="text-red-600 focus:text-red-600 focus:bg-red-50"
                      >
                        <UserMinus className="w-3 h-3 mr-2" />
                        移除
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                  <Badge variant="secondary" className={`text-xs px-2 py-0.5 ${getRoleColor(collab.role)}`}>
                    <span className="mr-1">{getRoleIcon(collab.role)}</span>
                    {collab.role}
                  </Badge>
                )}
              </div>
            ))}
          </div>

          {/* 底部固定区域 - 不受滚动影响 */}
          <div className="pt-3 mt-3 border-t space-y-3">
            <p className="text-xs text-gray-500">
              <span className="inline-block w-2 h-2 bg-green-500 rounded-full mr-1" />
              {onlineCount} online
            </p>

            <div className="p-3 bg-green-50 rounded-lg border border-green-200">
              <p className="text-xs text-green-800">
                <strong>实时协作：</strong>{' '}
                当前显示的是真实的在线用户。在不同浏览器标签页或窗口中登录不同账号，可以看到实时的协作状态更新。
              </p>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
