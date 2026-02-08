'use client';

import { Keyboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

interface ShortcutItem {
  keys: string[];
  description: string;
  scope?: string; // 适用范围，如 "审阅模式"
}

// 快捷键配置 - 方便后续维护和扩展
const SHORTCUTS: ShortcutItem[] = [
  // 审阅模式
  { keys: ['←'], description: '上一条数据', scope: '审阅模式' },
  { keys: ['→'], description: '下一条数据', scope: '审阅模式' },
  { keys: ['⌘/Ctrl', 'Z'], description: '撤回', scope: '审阅模式' },
  { keys: ['⌘/Ctrl', 'Shift', 'Z'], description: '前进', scope: '审阅模式' },
  // 可以继续添加更多快捷键...
];

// 按适用范围分组
function groupByScope(shortcuts: ShortcutItem[]) {
  const groups: Record<string, ShortcutItem[]> = {};
  shortcuts.forEach(s => {
    const scope = s.scope || '通用';
    if (!groups[scope]) groups[scope] = [];
    groups[scope].push(s);
  });
  return groups;
}

// 渲染快捷键
function KeyBadge({ keyName }: { keyName: string }) {
  return (
    <kbd className="px-1.5 py-0.5 text-xs font-mono bg-gray-100 border border-gray-300 rounded shadow-sm min-w-[24px] text-center">
      {keyName}
    </kbd>
  );
}

export function KeyboardShortcutsHelp() {
  const groups = groupByScope(SHORTCUTS);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-2 hover:bg-gray-100 transition-colors"
          title="快捷键"
        >
          <Keyboard className="w-4 h-4 text-gray-600" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <div className="p-3 border-b">
          <h3 className="font-medium text-sm">快捷键</h3>
          <p className="text-xs text-gray-500 mt-0.5">提升操作效率</p>
        </div>
        <div className="p-2 max-h-80 overflow-y-auto">
          {Object.entries(groups).map(([scope, items]) => (
            <div key={scope} className="mb-3 last:mb-0">
              <div className="text-xs text-gray-500 font-medium px-2 py-1">{scope}</div>
              <div className="space-y-1">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between px-2 py-1.5 rounded hover:bg-gray-50"
                  >
                    <span className="text-sm text-gray-700">{item.description}</span>
                    <div className="flex items-center gap-1">
                      {item.keys.map((k, i) => (
                        <KeyBadge key={i} keyName={k} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
