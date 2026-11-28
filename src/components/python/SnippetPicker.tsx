// 千机 Python 代码片段选择器
// 设计：分类下拉，按 scene 过滤，宿主统一插入逻辑
// 设计文档：docs/features/CODE_EDITOR_UPGRADE_DESIGN.md §Phase 2.10
'use client';

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { requestConfirm } from '@/lib/confirmDialog';
import { Code2 } from 'lucide-react';
import { type CodeSnippet, type SnippetScene, getSnippetsByScene, groupSnippetsByCategory } from './qianjiCodeSnippets';

export interface SnippetPickerProps {
  scene: SnippetScene;
  /** 当前代码（用于判断是否需要二次确认） */
  currentCode: string;
  /** 默认占位代码（与之相等视为"未编辑"） */
  emptyCode?: string;
  /** 选中后的回调，宿主负责调编辑器 setValue */
  onPick: (snippet: CodeSnippet) => void;
  /** 触发器宽度 class */
  className?: string;
}

export function SnippetPicker({ scene, currentCode, emptyCode = '', onPick, className = 'w-32' }: SnippetPickerProps) {
  const snippets = getSnippetsByScene(scene);
  const grouped = groupSnippetsByCategory(snippets);
  const categories = Object.keys(grouped) as Array<keyof typeof grouped>;

  return (
    <Select
      value=""
      onValueChange={(id) => {
        if (!id) return;
        const snippet = snippets.find((s) => s.id === id);
        if (!snippet) return;
        const trimmed = currentCode.trim();
        if (trimmed && trimmed !== emptyCode.trim()) {
          requestConfirm({
            title: '替换当前代码',
            description: `将替换当前代码为「${snippet.label}」示例，确认吗？`,
            confirmText: '替换',
          }).then((ok) => {
            if (ok) onPick(snippet);
          });
          return;
        }
        onPick(snippet);
      }}
    >
      <SelectTrigger className={`h-6 text-[11px] border-dashed ${className}`}>
        <Code2 className="w-3 h-3 mr-1" />
        <SelectValue placeholder="插入示例" />
      </SelectTrigger>
      <SelectContent>
        {categories.map((cat) => (
          <SelectGroup key={cat as string}>
            <SelectLabel className="text-[10px] text-gray-400 px-2 py-1">{cat as string}</SelectLabel>
            {grouped[cat].map((s) => (
              <SelectItem key={s.id} value={s.id} className="text-xs">
                <span className="font-medium">{s.label}</span>
                <span className="text-gray-400 ml-1.5 text-[10px]">{s.description}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
