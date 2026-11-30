'use client';

import { CollaboratorsPanel } from '@/components/CollaboratorsPanel';
import { ExportDataDialog } from '@/components/ExportDataDialog';
import { ImportDataDialog } from '@/components/ImportDataDialog';
import { KeyboardShortcutsHelp } from '@/components/KeyboardShortcutsHelp';
import { ProjectStatusControl } from '@/components/ProjectStatusControl';
import { UserMenu } from '@/components/UserMenu';
import { Button } from '@/components/ui/button';
import { preloadView } from '@/components/views/LazyViews';
import { BRAND_DISCUSSIONS_URL, BRAND_ISSUES_URL } from '@/lib/brand';
import { useAppStore } from '@/lib/store';
import type { ViewMode } from '@/types';
import { ChevronRight, Circle, FileText, Headphones, MessageCircle } from 'lucide-react';

export function TopBar() {
  const { viewMode, setViewMode, currentProject, importData, isViewer } = useAppStore();
  const readOnly = isViewer();
  const _ = viewMode; // suppress unused warning, viewMode used for potential future features

  const viewModes: { id: ViewMode; label: string }[] = [
    { id: 'build', label: '构建' },
    { id: 'review', label: '审阅' },
    { id: 'visualize', label: '分析' },
  ];

  return (
    <div className="h-14 border-b border-gray-200 bg-white flex items-center px-4">
      {/* Left: Breadcrumb - 固定宽度，防止Tab栏位置跳动 */}
      <div className="w-72 flex items-center gap-2 text-sm min-w-0 shrink">
        <Circle className="w-2.5 h-2.5 fill-current text-gray-400 flex-shrink-0" />
        <span className="text-gray-500 flex-shrink-0">Home</span>
        <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
        <span className="font-medium truncate max-w-[160px]" title={currentProject?.name}>
          {currentProject?.name || ''}
        </span>
        {/* 只读标识 */}
        {readOnly && (
          <span className="px-1.5 py-0.5 text-xs bg-gray-100 text-gray-500 rounded flex-shrink-0">只读</span>
        )}
      </div>

      {/* Center: View Mode Tabs - 居中显示 */}
      <div className="flex-1 flex justify-center min-w-max">
        <div className="flex gap-6 shrink-0">
          {viewModes.map((mode) => (
            <button
              key={mode.id}
              onClick={() => setViewMode(mode.id)}
              onMouseEnter={() => preloadView(mode.id)}
              onFocus={() => preloadView(mode.id)}
              className={`px-3 py-1.5 text-sm font-medium transition-colors ${
                viewMode === mode.id ? 'text-gray-900 border-b-2 border-gray-900' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Actions - 按内容占宽，避免按钮溢出并遮挡视图标签 */}
      <div className="flex gap-2 items-center justify-end shrink-0">
        {/* 快捷键提示 */}
        <KeyboardShortcutsHelp />

        {/* 帮助按钮 - hover 展开 */}
        <div className="relative group">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2 hover:bg-gray-100 transition-colors flex items-center gap-1"
            title="支持"
          >
            <Headphones className="w-4 h-4 text-gray-600" />
            <span className="text-sm text-gray-600">客服</span>
          </Button>
          {/* Hover 浮窗 */}
          <div className="absolute right-0 top-full mt-1 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-[opacity,visibility] duration-200 z-[9999]">
            <div className="bg-white border rounded-lg shadow-lg p-1 w-36">
              <button
                type="button"
                onClick={() =>
                  window.open(
                    process.env.NEXT_PUBLIC_SUPPORT_URL || BRAND_DISCUSSIONS_URL,
                    '_blank',
                    'noopener,noreferrer',
                  )
                }
                className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-md transition-colors text-left w-full"
              >
                <MessageCircle className="w-4 h-4" />
                联系客服
              </button>
              <button
                type="button"
                onClick={() =>
                  window.open(process.env.NEXT_PUBLIC_FEEDBACK_URL || BRAND_ISSUES_URL, '_blank', 'noopener,noreferrer')
                }
                className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-md transition-colors text-left w-full"
              >
                <FileText className="w-4 h-4" />
                问题反馈
              </button>
            </div>
          </div>
        </div>

        {/* 分隔符 */}
        <div className="h-6 w-px bg-gray-300 mx-1" />

        {/* 项目状态：进行中 / 已完成 */}
        <ProjectStatusControl />

        {/* Viewer 不显示导入按钮；已完成的项目禁止导入 */}
        {!readOnly && (
          <ImportDataDialog
            onImport={importData}
            disabled={!currentProject || currentProject.status === 'completed'}
            currentProjectName={currentProject?.name}
          />
        )}
        <ExportDataDialog disabled={!currentProject} />
        <div className="h-6 w-px bg-gray-300 mx-2" />
        <CollaboratorsPanel />
        <UserMenu />
      </div>
    </div>
  );
}
