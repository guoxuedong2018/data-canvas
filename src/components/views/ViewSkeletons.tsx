'use client';

// Placeholders shown while a view's code loads. Each one reproduces the outer frame of
// the view it stands in for (same flex sizing, background and toolbar height), so the
// content replaces it without moving anything around it.

const bar = 'rounded-md bg-gray-200 dark:bg-gray-800';

function Block({ className }: { className: string }) {
  return <div className={`${bar} animate-pulse ${className}`} />;
}

/** Review: toolbar (h-14) above a grid of field cards. */
export function CanvasSkeleton() {
  return (
    <div className="flex-1 flex flex-col bg-gray-50 overflow-hidden" aria-busy="true">
      <span className="sr-only">正在加载审阅视图</span>
      <div className="relative h-14 bg-white border-b border-gray-200 flex items-center gap-3 px-4">
        <Block className="h-8 w-40" />
        <Block className="h-8 w-20" />
        <Block className="h-8 w-24" />
      </div>
      <div className="flex-1 overflow-hidden p-4 grid grid-cols-12 auto-rows-[120px] gap-4">
        <Block className="col-span-6 row-span-2" />
        <Block className="col-span-6 row-span-2" />
        <Block className="col-span-4" />
        <Block className="col-span-4" />
        <Block className="col-span-4" />
      </div>
    </div>
  );
}

/** Visualize: toolbar (py-3 around h-8 controls) above a grid of chart cards. */
export function DashboardSkeleton() {
  return (
    <div className="flex-1 flex flex-col bg-gray-50 dark:bg-gray-950 overflow-hidden" aria-busy="true">
      <span className="sr-only">正在加载分析视图</span>
      <div className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-4 py-3">
        <div className="flex items-center gap-3">
          <Block className="h-8 w-48" />
          <Block className="h-8 w-24" />
          <Block className="h-8 w-20" />
        </div>
      </div>
      <div className="flex-1 overflow-hidden p-4 grid grid-cols-12 auto-rows-[140px] gap-4">
        <Block className="col-span-3" />
        <Block className="col-span-3" />
        <Block className="col-span-3" />
        <Block className="col-span-3" />
        <Block className="col-span-6 row-span-2" />
        <Block className="col-span-6 row-span-2" />
      </div>
    </div>
  );
}
