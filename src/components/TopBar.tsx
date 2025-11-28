'use client';

import { ChevronRight, Square, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/lib/store';
import { ImportDataDialog } from '@/components/ImportDataDialog';
import { UserMenu } from '@/components/UserMenu';
import { CollaboratorsPanel } from '@/components/CollaboratorsPanel';
import type { ViewMode } from '@/types';

export function TopBar() {
  const { viewMode, setViewMode, currentProject, importData } = useAppStore();

  const viewModes: { id: ViewMode; label: string }[] = [
    { id: 'build', label: 'Build' },
    { id: 'review', label: 'Review' },
    { id: 'visualize', label: 'Visualize' }
  ];

  return (
    <div className="h-14 border-b border-gray-200 bg-white flex items-center justify-between px-4">
      {/* Left: Breadcrumb */}
      <div className="flex items-center gap-2 text-sm">
        <Square className="w-4 h-4" />
        <span className="text-gray-500">Home</span>
        <ChevronRight className="w-4 h-4 text-gray-400" />
        <span className="font-medium">{currentProject?.name || 'V7demoTest'}</span>
        <MoreHorizontal className="w-4 h-4 text-gray-400" />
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
        <ImportDataDialog
          onImport={importData}
          disabled={!currentProject}
          currentProjectName={currentProject?.name}
        />
        <Button variant="outline" size="sm">
          Export
        </Button>
        <Button size="sm" className="bg-gray-900 hover:bg-gray-800">
          Share
        </Button>
        <div className="h-6 w-px bg-gray-300 mx-2" />
        <CollaboratorsPanel />
        <UserMenu />
      </div>
    </div>
  );
}
