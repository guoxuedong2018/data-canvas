'use client';

import { ChevronRight, Circle } from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { ImportDataDialog } from '@/components/ImportDataDialog';
import { ExportDataDialog } from '@/components/ExportDataDialog';
import { UserMenu } from '@/components/UserMenu';
import { CollaboratorsPanel } from '@/components/CollaboratorsPanel';
import type { ViewMode } from '@/types';

export function TopBar() {
  const { viewMode, setViewMode, currentProject, importData, isViewer } = useAppStore();
  const readOnly = isViewer();
  const _ = viewMode; // suppress unused warning, viewMode used for potential future features

  const viewModes: { id: ViewMode; label: string }[] = [
    { id: 'build', label: '构建' },
    { id: 'review', label: '审阅' },
    { id: 'visualize', label: '分析' }
  ];

  return (
    <div className="h-14 border-b border-gray-200 bg-white flex items-center justify-between px-4">
      {/* Left: Breadcrumb */}
      <div className="flex items-center gap-2 text-sm">
        <Circle className="w-2.5 h-2.5 fill-current text-gray-400" />
        <span className="text-gray-500">Home</span>
        <ChevronRight className="w-4 h-4 text-gray-400" />
        <span className="font-medium">{currentProject?.name || ''}</span>
        {/* 显示行数 */}
        {currentProject && (
          <span className="text-xs text-gray-400 ml-2">
            ({currentProject.data?.length || 0} 行)
          </span>
        )}
        {/* 只读标识 */}
        {readOnly && (
          <span className="ml-2 px-1.5 py-0.5 text-xs bg-gray-100 text-gray-500 rounded">
            只读
          </span>
        )}
      </div>

      {/* Center: View Mode Tabs */}
      <div className="flex gap-6">
        {viewModes.map(mode => (
          <button
            key={mode.id}
            onClick={() => setViewMode(mode.id)}
            className={`px-3 py-1.5 text-sm font-medium transition-colors ${
              viewMode === mode.id
                ? 'text-gray-900 border-b-2 border-gray-900'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {mode.label}
          </button>
        ))}
      </div>

      {/* Right: Actions */}
      <div className="flex gap-2 items-center">
        {/* Viewer 不显示导入按钮 */}
        {!readOnly && (
          <ImportDataDialog
            onImport={importData}
            disabled={!currentProject}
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
