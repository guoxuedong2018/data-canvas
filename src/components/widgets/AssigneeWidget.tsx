'use client';

import { useState, useMemo } from 'react';
import { User, Edit2, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useAppStore } from '@/lib/store';

interface AssigneeWidgetProps {
  fieldName: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

interface AssigneeOption {
  userId: string;
  name: string;
  email?: string;
  avatar?: string;
}

export function AssigneeWidget({ fieldName, value, onChange, disabled = false }: AssigneeWidgetProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const { currentProject } = useAppStore();

  // 从项目成员构建选项列表
  const assigneeOptions: AssigneeOption[] = useMemo(() => {
    if (!currentProject?.members) return [];
    return currentProject.members.map(member => ({
      userId: member.userId,
      name: member.userName || member.userId,
      email: member.userEmail,
      avatar: member.avatar,
    }));
  }, [currentProject?.members]);

  // 获取当前选中的用户信息
  const selectedUser = useMemo(() => {
    return assigneeOptions.find(opt => opt.userId === value);
  }, [assigneeOptions, value]);

  // 过滤选项
  const filteredOptions = useMemo(() => {
    if (!searchValue) return assigneeOptions;
    return assigneeOptions.filter(option => {
      const base = `${option.name || ''} ${option.email || ''}`.toLowerCase();
      return base.includes(searchValue.toLowerCase());
    });
  }, [assigneeOptions, searchValue]);

  const handleSelect = (userId: string | null) => {
    onChange(userId || '');
    setIsEditing(false);
    setSearchValue('');
  };

  return (
    <Card className="h-full flex flex-col overflow-hidden">
      <CardHeader className="pb-2 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium text-gray-700 flex items-center gap-2">
            <User className="w-4 h-4" />
            {fieldName}
          </CardTitle>
          <Popover open={isEditing} onOpenChange={(open) => !disabled && setIsEditing(open)}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 w-6 p-0"
                disabled={disabled}
              >
                <Edit2 className="w-3 h-3" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-0" align="end">
              <div className="py-1">
                <div className="px-2 pb-2 pt-1">
                  <Input
                    placeholder="搜索成员..."
                    value={searchValue}
                    onChange={(e) => setSearchValue(e.target.value)}
                    className="h-8 text-sm"
                  />
                </div>
                <div className="max-h-60 overflow-y-auto">
                  {/* 未分配选项 */}
                  <button
                    type="button"
                    className={`w-full px-3 py-2 flex items-center gap-2 hover:bg-accent text-sm ${!value ? 'text-primary' : 'text-gray-600'} justify-between`}
                    onClick={() => handleSelect(null)}
                  >
                    <div className="flex items-center gap-2">
                      <Avatar className="h-7 w-7">
                        <AvatarFallback>—</AvatarFallback>
                      </Avatar>
                      <span className="text-left">未分配</span>
                    </div>
                    {!value && <Check className="w-4 h-4 text-primary" />}
                  </button>
                  
                  {filteredOptions.length === 0 ? (
                    <div className="px-3 py-6 text-center text-sm text-gray-500">
                      {assigneeOptions.length === 0 ? '项目暂无成员' : '没有匹配的成员'}
                    </div>
                  ) : (
                    filteredOptions.map(option => {
                      const isActive = option.userId === value;
                      return (
                        <button
                          key={option.userId}
                          type="button"
                          className={`w-full px-3 py-2 flex items-center gap-2 hover:bg-accent rounded-sm ${isActive ? 'bg-accent' : ''}`}
                          onClick={() => handleSelect(option.userId)}
                        >
                          <Avatar className="h-7 w-7">
                            {option.avatar ? (
                              <AvatarImage src={option.avatar} alt={option.name} />
                            ) : (
                              <AvatarFallback>
                                {(option.name?.slice(0, 1) || '?').toUpperCase()}
                              </AvatarFallback>
                            )}
                          </Avatar>
                          <div className="flex-1 min-w-0 text-left">
                            <p className="text-sm font-medium truncate">{option.name}</p>
                            {option.email && (
                              <p className="text-xs text-gray-500 truncate">{option.email}</p>
                            )}
                          </div>
                          {isActive && <Check className="w-4 h-4 text-primary" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </CardHeader>
      <CardContent className="flex-1 min-h-0 flex items-center justify-center">
        {selectedUser ? (
          <div className="flex flex-col items-center gap-2">
            <Avatar className="h-12 w-12">
              {selectedUser.avatar ? (
                <AvatarImage src={selectedUser.avatar} alt={selectedUser.name} />
              ) : (
                <AvatarFallback className="text-lg">
                  {(selectedUser.name?.slice(0, 1) || '?').toUpperCase()}
                </AvatarFallback>
              )}
            </Avatar>
            <div className="text-center">
              <p className="font-medium text-gray-800">{selectedUser.name}</p>
              {selectedUser.email && (
                <p className="text-xs text-gray-500">{selectedUser.email}</p>
              )}
            </div>
          </div>
        ) : (
          <div className="text-center text-gray-400">
            <Avatar className="h-12 w-12 mx-auto mb-2">
              <AvatarFallback>—</AvatarFallback>
            </Avatar>
            <span className="text-sm italic">未分配</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
