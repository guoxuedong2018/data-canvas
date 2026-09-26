'use client';

import type { ViewMode } from '@/types';
import dynamic from 'next/dynamic';
import { CanvasSkeleton, DashboardSkeleton } from './ViewSkeletons';

// The Review canvas (layout library, widgets, Markdown stack) and the Visualize board
// (charts) load only when their view is opened, so the default Build view ships just
// the table. Hovering a view tab starts the download early (preloadView).
const loadCanvasView = () => import('@/components/CanvasView');
const loadVisualizeView = () => import('@/components/VisualizeView');

export const CanvasView = dynamic(() => loadCanvasView().then((m) => m.CanvasView), {
  ssr: false,
  loading: () => <CanvasSkeleton />,
});

export const VisualizeView = dynamic(() => loadVisualizeView().then((m) => m.VisualizeView), {
  ssr: false,
  loading: () => <DashboardSkeleton />,
});

export function preloadView(mode: ViewMode): void {
  if (mode === 'review') void loadCanvasView();
  else if (mode === 'visualize') void loadVisualizeView();
}
