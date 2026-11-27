'use client';

import { Button } from '@/components/ui/button';
import { useAppStore } from '@/lib/store';
import { AlertCircle } from 'lucide-react';

/** Keep failed project loads visible and let the user retry after the service recovers. */
export function ProjectLoadError() {
  const { currentProjectId, projectLoadError, isLoading, switchProject } = useAppStore();

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center" role="alert">
      <AlertCircle className="h-8 w-8 text-amber-500" />
      <h2 className="text-lg font-medium text-slate-900">项目加载失败</h2>
      <p className="text-sm text-slate-500">{projectLoadError}</p>
      <Button
        variant="outline"
        disabled={isLoading || !currentProjectId}
        onClick={() => currentProjectId && void switchProject(currentProjectId)}
      >
        重新加载
      </Button>
    </div>
  );
}
