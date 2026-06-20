'use client';

import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';

/**
 * Widget 标题区域样式常量
 * 所有 widget 的图标与字段名均应使用这两个常量，确保视觉一致性。
 */
export const widgetIconCls = 'w-3 h-3 text-gray-500 flex-shrink-0';
export const widgetFieldNameCls = 'text-xs font-medium text-gray-600 truncate';

// ─── WidgetCard ───────────────────────────────────────────────────────────────

interface WidgetCardProps {
  className?: string;
  children: ReactNode;
}

/**
 * Widget 外层卡片容器
 *
 * 统一 `h-full flex flex-col overflow-hidden` 布局，所有审阅模式 widget 均使用此容器。
 * 通过 `className` 可追加或覆盖额外样式（例如去掉 overflow-hidden）。
 *
 * @example
 * ```tsx
 * <WidgetCard>
 *   <WidgetHeader fieldName={fieldName} />
 *   <WidgetContent>...</WidgetContent>
 * </WidgetCard>
 * ```
 */
export function WidgetCard({ className, children }: WidgetCardProps) {
  return (
    <Card className={cn('h-full flex flex-col overflow-hidden', className)}>
      {children}
    </Card>
  );
}

// ─── WidgetContent ────────────────────────────────────────────────────────────

interface WidgetContentProps {
  className?: string;
  children: ReactNode;
}

/**
 * Widget 内容区容器
 *
 * 基础类：`flex-1 min-h-0 p-2`，保证内容区在 flex 列布局中正确撑满剩余空间，
 * 并提供与 WidgetHeader 水平对齐的 8px 内边距（四边一致）。
 * 通过 `className` 追加布局类，例如：
 * - `"flex flex-col gap-2"` — 纵向排列多个子元素
 * - `"flex items-center"` — 单行垂直居中
 * - `"overflow-hidden"` — 裁剪溢出（内部再套 ScrollArea）
 *
 * @example
 * ```tsx
 * <WidgetContent className="flex flex-col gap-2 overflow-hidden">
 *   ...
 * </WidgetContent>
 * ```
 */
export function WidgetContent({ className, children }: WidgetContentProps) {
  return (
    <div className={cn('flex-1 min-h-0 p-2', className)}>
      {children}
    </div>
  );
}

// ─── WidgetHeader ─────────────────────────────────────────────────────────────

interface WidgetHeaderProps {
  /** 字段名（必填） */
  fieldName: string;
  /** 字段名前的图标（可选） */
  icon?: ReactNode;
  /**
   * 字段名后的徽章 / 状态提示（可选）
   * 渲染在左侧 flex 行内，紧跟字段名之后
   */
  extra?: ReactNode;
  /**
   * 标题行右侧的小图标 / 状态指示器（可选）
   * 与字段名同行显示，适合警告图标等轻量状态元素。
   * 若需要功能性操作按钮，请使用 `toolbar`。
   */
  actions?: ReactNode;
  /**
   * 功能工具栏（可选）
   * 当存在时，在标题行下方单独渲染一行，内容右对齐，
   * `border-b` 随之下移到工具栏行底部，保持视觉分隔一致。
   * 适合编辑/保存/取消按钮、刷新/外链等功能性操作按钮。
   *
   * @example
   * ```tsx
   * <WidgetHeader
   *   fieldName={fieldName}
   *   toolbar={<><Button onClick={handleEdit}><Edit2 /></Button></>}
   * />
   * ```
   */
  toolbar?: ReactNode;
  /**
   * 不渲染底部分割线（默认 false）
   * 当 WidgetHeader 被包裹在已带 border-b 的外层容器时使用，
   * 例如 AudioWidget 的可折叠设置面板场景。
   */
  noBorder?: boolean;
}

/**
 * Widget 标题栏组件
 *
 * 统一管理审阅模式下所有 widget 卡片的字段名标题区域样式。
 * 新增 widget 时直接使用此组件，无需手动拼写 className 字符串。
 *
 * **两行布局规范（参考 MarkdownWidget）：**
 * - 第一行：图标 + 字段名 + 状态徽章（`extra`）+ 轻量状态指示器（`actions`）
 * - 第二行（可选）：功能操作按钮（`toolbar`），**右对齐**，`border-b` 下移到此行
 *
 * @example 最简用法
 * ```tsx
 * <WidgetHeader fieldName={fieldName} />
 * ```
 *
 * @example 带工具栏（编辑按钮等功能性操作）
 * ```tsx
 * <WidgetHeader
 *   fieldName={fieldName}
 *   toolbar={
 *     !isEditing
 *       ? <Button size="sm"><Edit2 /></Button>
 *       : <><Button>Check</Button><Button>X</Button></>
 *   }
 * />
 * ```
 *
 * @example 状态指示器（警告图标）+ 工具栏
 * ```tsx
 * <WidgetHeader
 *   fieldName={fieldName}
 *   actions={<AlertTriangle className="text-yellow-500" />}
 *   toolbar={<Button onClick={handleRefresh}><RefreshCw /></Button>}
 * />
 * ```
 *
 * @example 外层已有 border-b（AudioWidget 可折叠设置面板场景）
 * ```tsx
 * <div className="flex-shrink-0 border-b">
 *   <WidgetHeader noBorder fieldName={fieldName} toolbar={<SettingsButton />} />
 *   {showSettings && <SettingsPanel />}
 * </div>
 * ```
 */
export function WidgetHeader({ fieldName, icon, extra, actions, toolbar, noBorder = false }: WidgetHeaderProps) {
  const hasToolbar = toolbar !== undefined && toolbar !== null && toolbar !== false;
  return (
    <div className="flex-shrink-0">
      {/* 标题行 */}
      <div className="px-3 pt-2 pb-1 flex items-center justify-between">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {icon}
          <span className={widgetFieldNameCls}>{fieldName}</span>
          {extra}
        </div>
        {actions !== undefined && actions !== null && actions !== false && (
          <div className="flex items-center gap-1 flex-shrink-0">{actions}</div>
        )}
      </div>
      {/* 工具栏行（可选）：内容右对齐，border-b 下移至此 */}
      {hasToolbar && (
        <div className="px-3 pb-1.5 flex items-center justify-end gap-1">
          {toolbar}
        </div>
      )}
    </div>
  );
}
