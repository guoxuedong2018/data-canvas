'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAppStore } from '@/lib/store';
import { Check, CheckCircle2, ChevronDown, Circle } from 'lucide-react';
import { useState } from 'react';

export function ProjectStatusControl() {
  const { currentProject, currentUser, setProjectStatus } = useAppStore();
  const [switching, setSwitching] = useState(false);

  if (!currentProject) return null;

  const status = currentProject.status || 'active';
  const isOwnerOrAdmin = (() => {
    if (!currentUser) return false;
    if (currentUser.isAdmin) return true;
    const member = currentProject.members?.find((m) => m.userId === currentUser.id);
    return member?.role === 'owner';
  })();

  const handleSwitch = async (newStatus: 'active' | 'completed') => {
    if (newStatus === status || switching) return;
    setSwitching(true);
    try {
      await setProjectStatus(newStatus);
    } catch (_e) {
      try {
        const { notify } = await import('@/lib/notify');
        notify.error('状态切换失败');
      } catch {}
    } finally {
      setSwitching(false);
    }
  };

  if (!isOwnerOrAdmin) {
    return (
      <Badge
        variant="outline"
        className={`h-8 px-2.5 text-xs ${
          status === 'completed'
            ? 'bg-green-50 text-green-700 border-green-200 gap-1'
            : 'bg-gray-100 text-gray-600 border-gray-200 gap-1'
        }`}
      >
        {status === 'completed' ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
        {status === 'completed' ? '已完成' : '进行中'}
      </Badge>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={`h-8 gap-1.5 whitespace-nowrap ${status === 'completed' ? 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100' : ''}`}
          disabled={switching}
        >
          {status === 'completed' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
          {status === 'completed' ? '已完成' : '进行中'}
          <ChevronDown className="w-3 h-3 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onClick={() => handleSwitch('active')} className="flex items-start gap-2.5 py-2">
          <Circle className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
          <div className="flex-1">
            <div className="text-sm font-medium">进行中</div>
            <div className="text-xs text-gray-500 mt-0.5">可正常编辑与导入数据</div>
          </div>
          {status === 'active' && <Check className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleSwitch('completed')} className="flex items-start gap-2.5 py-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 text-green-600 flex-shrink-0" />
          <div className="flex-1">
            <div className="text-sm font-medium">已完成</div>
            <div className="text-xs text-gray-500 mt-0.5">标记作业完成，数据导入不可用，编辑不受影响</div>
          </div>
          {status === 'completed' && <Check className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <div className="px-2 py-1.5 text-xs text-gray-500 leading-relaxed">双向可切换，已完成状态下数据导入不可用</div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
