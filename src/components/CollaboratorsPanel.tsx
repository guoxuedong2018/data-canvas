'use client';

import { useState, useEffect } from 'react';
import { Users, UserPlus, Crown, Edit3, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { useAppStore } from '@/lib/store';
import { collaborationManager } from '@/lib/collaborationManager';
import { InviteUserDialog } from '@/components/InviteUserDialog';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import type { ActiveUser } from '@/types';

export function CollaboratorsPanel() {
  const { currentProject, currentUser } = useAppStore();
  const [activeUsers, setActiveUsers] = useState<ActiveUser[]>([]);

  useEffect(() => {
    // 订阅活跃用户变化
    const unsubscribe = collaborationManager.subscribe((users) => {
      setActiveUsers(users);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  if (!currentProject || !currentUser) {
    return null;
  }

  // 对活跃用户按 userId 去重（同一用户可能在多个标签页打开）
  const uniqueActiveUsers = activeUsers.reduce((acc, user) => {
    if (!acc.find(u => u.userId === user.userId)) {
      acc.push(user);
    }
    return acc;
  }, [] as ActiveUser[]);

  // 将活跃用户转换为协作者格式
  const collaborators = uniqueActiveUsers.map(user => {
    const role: 'owner' | 'editor' = user.userId === currentUser.id ? 'owner' : 'editor';
    return {
      id: user.userId,
      name: user.userName,
      email: '', // 暂时不显示邮箱
      avatar: user.userAvatar,
      role,
      isOnline: true,
    };
  });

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

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Users className="w-4 h-4" />
          <span className="text-xs">{collaborators.length}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80" align="end">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-sm flex items-center gap-2">
              <Users className="w-4 h-4" />
              Collaborators
            </h4>
            <InviteUserDialog />
          </div>

          <div className="space-y-2">
            {collaborators.map((collab) => (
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
                    {collab.id === currentUser.id && (
                      <span className="text-xs text-gray-500 ml-1">(You)</span>
                    )}
                  </p>
                  <p className="text-xs text-gray-500 truncate">{collab.email}</p>
                </div>

                <Badge
                  variant="secondary"
                  className={`text-xs px-2 py-0.5 ${getRoleColor(collab.role)}`}
                >
                  <span className="mr-1">{getRoleIcon(collab.role)}</span>
                  {collab.role}
                </Badge>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t">
            <p className="text-xs text-gray-500">
              <span className="inline-block w-2 h-2 bg-green-500 rounded-full mr-1" />
              {collaborators.length} online
            </p>
          </div>

          <div className="p-3 bg-green-50 rounded-lg border border-green-200">
            <p className="text-xs text-green-800">
              <strong>实时协作：</strong> 当前显示的是真实的在线用户。在不同浏览器标签页或窗口中登录不同账号，可以看到实时的协作状态更新。
            </p>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
