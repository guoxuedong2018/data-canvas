/**
 * 成员分配单元格渲染器
 * 
 * 适用于: assignee 类型
 * 使用 Popover 展示成员列表
 */

import { useState, useMemo, useEffect, useCallback } from 'react';
import type { RenderCellProps } from 'react-data-grid';
import type { DataRow, FieldDefinition, ProjectMember } from '@/types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChevronDown, Check } from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { optimisticUpdateManager } from '@/lib/optimisticUpdateManager';

interface AssigneeCellProps extends RenderCellProps<DataRow> {
  field: FieldDefinition;
  onCellUpdate?: (rowId: string, fieldId: string, value: unknown) => void;
}

interface AssigneeOption {
  userId: string;
  name: string;
  email?: string;
  avatar?: string;
  role?: ProjectMember['role'];
}

// 从名字生成首字母缩写
function getInitials(name: string): string {
  return name
    .split(' ')
    .map(part => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

// 根据名字生成一致的颜色
function getAvatarColor(name: string): string {
  const colors = [
    'bg-blue-500',
    'bg-green-500',
    'bg-purple-500',
    'bg-orange-500',
    'bg-pink-500',
    'bg-cyan-500',
    'bg-red-500',
    'bg-yellow-500',
  ];
  
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  
  return colors[Math.abs(hash) % colors.length];
}

export function AssigneeCell({ row, column, field, onCellUpdate }: AssigneeCellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const currentProject = useAppStore(state => state.currentProject);
  const value = row[column.key];
  
  // 检查锁定状态 - 被他人锁定时禁止编辑
  // 订阅 cellLocks 数组确保锁定状态变化时重新渲染
  const cellLocks = useAppStore(state => state.cellLocks);
  const canEditCell = useAppStore(state => state.canEditCell);
  const isCellLocked = useAppStore(state => state.isCellLocked);
  const rowId = row.id;
  const fieldId = field.id;
  
  // 使用 useMemo 依赖 cellLocks 确保锁定状态更新时重新计算
  const { isLocked, canEdit, isDisabled } = useMemo(() => {
    const locked = isCellLocked(rowId, fieldId);
    const edit = canEditCell(rowId, fieldId);
    return {
      isLocked: locked,
      canEdit: edit,
      // 不可编辑就禁用（包括 viewer 角色和被他人锁定的情况）
      isDisabled: !edit,
    };
  }, [cellLocks, rowId, fieldId, isCellLocked, canEditCell]);
  
  // 构建成员选项列表
  const assigneeOptions = useMemo<AssigneeOption[]>(() => {
    if (!currentProject?.members) return [];
    const unique = new Map<string, AssigneeOption>();
    for (const member of currentProject.members) {
      if (!unique.has(member.userId)) {
        unique.set(member.userId, {
          userId: member.userId,
          name: member.userName || member.userId,
          email: member.userEmail,
          avatar: member.avatar,
          role: member.role
        });
      }
    }
    return Array.from(unique.values());
  }, [currentProject?.members]);
  
  // 解析当前值（简化：只存储 name 字符串）
  let displayName = '';
  let avatar = '';
  
  if (typeof value === 'string' && value) {
    displayName = value;
    // 从选项中查找头像
    const option = assigneeOptions.find(opt => opt.name === value);
    if (option) {
      avatar = option.avatar || '';
    }
  } else if (typeof value === 'object' && value !== null) {
    // 兼容旧数据格式
    const obj = value as Record<string, unknown>;
    displayName = String(obj.name || obj.userName || '');
    avatar = String(obj.avatar || obj.userAvatar || '');
  }
  
  // 筛选选项
  const filteredOptions = useMemo(() => {
    if (!searchValue) return assigneeOptions;
    return assigneeOptions.filter(option => {
      const base = `${option.name || ''} ${option.email || ''}`.toLowerCase();
      return base.includes(searchValue.toLowerCase());
    });
  }, [assigneeOptions, searchValue]);
  
  // 选择成员（简化：只存储 name 字符串）
  const handleSelect = useCallback((name: string | null) => {
    const newValue = name || '';
    
    // 记录乐观更新
    optimisticUpdateManager.recordUpdate(row.id, field.id, newValue);
    
    if (onCellUpdate) {
      onCellUpdate(row.id, field.id, newValue);
    }
    setIsOpen(false);
    setSearchValue('');
  }, [row.id, field.id, onCellUpdate]);
  
  // 关闭时重置搜索
  useEffect(() => {
    if (!isOpen) {
      setSearchValue('');
    }
  }, [isOpen]);
  
  // 锁定时阻止打开 Popover
  const handleOpenChange = useCallback((open: boolean) => {
    if (isDisabled && open) return;
    setIsOpen(open);
  }, [isDisabled]);
  
  const initials = displayName ? getInitials(displayName) : '';
  const bgColor = displayName ? getAvatarColor(displayName) : 'bg-gray-300';
  
  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <div 
        className="flex items-center justify-between h-full w-full px-2"
      >
        {/* 内容区域 - 点击只选中单元格 */}
        <div className="flex-1 min-w-0 overflow-hidden">
          {displayName ? (
            <div className="flex items-center gap-2">
              <Avatar className="h-6 w-6 shrink-0">
                {avatar && <AvatarImage src={avatar} alt={displayName} />}
                <AvatarFallback className={`${bgColor} text-white text-xs`}>
                  {initials}
                </AvatarFallback>
              </Avatar>
              <span className="truncate text-sm">{displayName}</span>
            </div>
          ) : (
            <span className="text-gray-300">-</span>
          )}
        </div>
        {/* 下拉图标 - 点击触发下拉 */}
        <PopoverTrigger asChild>
          <button
            type="button"
            className={`ml-1 p-1 rounded flex-shrink-0 focus:outline-none ${isDisabled ? 'opacity-40 cursor-not-allowed' : 'hover:bg-gray-200'}`}
            onClick={(e) => {
              e.stopPropagation();
              if (isDisabled) {
                e.preventDefault();
              }
            }}
            disabled={isDisabled}
          >
            <ChevronDown className="w-3 h-3 text-gray-400" />
          </button>
        </PopoverTrigger>
      </div>
      <PopoverContent className="w-64 p-0" align="start" sideOffset={5}>
        <div className="py-1">
          {/* 搜索框 */}
          <div className="px-2 pb-2">
            <Input
              placeholder="搜索成员..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              className="h-8 text-sm"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
          
          {/* 选项列表 */}
          <div className="max-h-60 overflow-y-auto">
            {/* 未分配选项 */}
            <button
              type="button"
              className={`w-full px-3 py-2 flex items-center gap-2 hover:bg-accent text-sm ${!displayName ? 'text-primary' : 'text-gray-600'} justify-between`}
              onClick={(e) => {
                e.stopPropagation();
                handleSelect(null);
              }}
            >
              <div className="flex items-center gap-2">
                <Avatar className="h-7 w-7">
                  <AvatarFallback className="bg-gray-200 text-gray-500">—</AvatarFallback>
                </Avatar>
                <span className="text-left">未分配</span>
              </div>
              {!displayName && <Check className="w-4 h-4 text-primary" />}
            </button>
            
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-6 text-center text-sm text-gray-500">
                {assigneeOptions.length === 0 ? '项目暂无成员' : '没有匹配的成员'}
              </div>
            ) : (
              filteredOptions.map(option => {
                const isActive = option.name === displayName;
                const optInitials = getInitials(option.name);
                const optBgColor = getAvatarColor(option.name);
                return (
                  <button
                    key={option.userId}
                    type="button"
                    className={`w-full px-3 py-2 flex items-center gap-2 hover:bg-accent rounded-sm ${isActive ? 'bg-accent' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelect(option.name);
                    }}
                  >
                    <Avatar className="h-7 w-7 shrink-0">
                      {option.avatar ? (
                        <AvatarImage src={option.avatar} alt={option.name} />
                      ) : (
                        <AvatarFallback className={`${optBgColor} text-white text-xs`}>
                          {optInitials}
                        </AvatarFallback>
                      )}
                    </Avatar>
                    <div className="flex-1 min-w-0 text-left">
                      <p className="text-sm font-medium truncate">{option.name}</p>
                      {option.email && (
                        <p className="text-xs text-gray-500 truncate">{option.email}</p>
                      )}
                    </div>
                    {isActive && <Check className="w-4 h-4 text-primary shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
