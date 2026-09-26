'use client';

import { AuthDialog } from '@/components/AuthDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { type PublicShareView, publicShareApi } from '@/lib/api';
import { useAppStore } from '@/lib/store';
import { AlertCircle, ArrowRight, Clock, Eye, FileText, Link2, LogIn, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GridLayout, { type Layout } from 'react-grid-layout';

import { AssigneeWidget } from '@/components/widgets/AssigneeWidget';
import { AudioWidget } from '@/components/widgets/AudioWidget';
import { IframeWidget } from '@/components/widgets/IframeWidget';
import { ImageGalleryWidget } from '@/components/widgets/ImageGalleryWidget';
import { ImageWidget } from '@/components/widgets/ImageWidget';
import { JsonWidget } from '@/components/widgets/JsonWidget';
// 复用现有 Widget 组件
import { MarkdownWidget } from '@/components/widgets/MarkdownWidget';
import { MultiSelectWidget } from '@/components/widgets/MultiSelectWidget';
import { NumberWidget } from '@/components/widgets/NumberWidget';
import { SelectWidget } from '@/components/widgets/SelectWidget';
import { TextWidget } from '@/components/widgets/TextWidget';
import { UrlWidget } from '@/components/widgets/UrlWidget';
import { VideoWidget } from '@/components/widgets/VideoWidget';

import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';

// 容器类型定义（从 enforcedLayout 提取）
type EnforcedContainer = NonNullable<PublicShareView['enforcedLayout']>['containers'][number];
type FieldType = NonNullable<PublicShareView['fields']>[number];

// 空操作函数（用于只读模式）
const noop = () => {};

// 只读字段卡片组件 - 直接复用现有 Widget
function ReadonlyFieldCard({
  field,
  value,
  highlightsJson,
}: {
  field: FieldType;
  value: unknown;
  highlightsJson?: string;
}) {
  const displayValue = value === null || value === undefined ? '' : String(value);

  // 根据字段类型渲染不同的 Widget 组件（只读模式）
  const renderWidget = () => {
    const config = (field.config as Record<string, unknown>) || {};
    // 转换 options 为纯字符串数组（Widget 组件期望 string[]）
    const rawOptions = (config.options as Array<{ value: string; label: string; color?: string } | string>) || [];
    const options = rawOptions.map((o) => (typeof o === 'string' ? o : o.value));

    switch (field.componentType) {
      case 'image-viewer':
        return <ImageWidget fieldName={field.name} value={displayValue} onChange={noop} />;

      case 'image-gallery':
        return <ImageGalleryWidget fieldName={field.name} value={displayValue} onChange={noop} />;

      case 'video-player':
        return <VideoWidget fieldName={field.name} value={displayValue} onChange={noop} />;

      case 'audio-player':
        return <AudioWidget fieldName={field.name} value={displayValue} onChange={noop} />;

      case 'select':
        return <SelectWidget fieldName={field.name} value={displayValue} onChange={noop} options={options} disabled />;

      case 'multi-select':
        return (
          <MultiSelectWidget fieldName={field.name} value={displayValue} onChange={noop} options={options} disabled />
        );

      case 'assignee-select':
        return <AssigneeWidget fieldName={field.name} value={displayValue} onChange={noop} disabled />;

      case 'markdown-editor':
        return (
          <MarkdownWidget
            fieldName={field.name}
            value={displayValue}
            onChange={noop}
            highlightsJson={highlightsJson}
            disabled
          />
        );

      case 'json-editor':
        return <JsonWidget fieldName={field.name} value={displayValue} onChange={noop} disabled />;

      case 'number-input':
        return <NumberWidget fieldName={field.name} value={displayValue} onChange={noop} disabled />;

      case 'iframe-embed':
        return <IframeWidget fieldName={field.name} value={displayValue} onChange={noop} />;

      case 'input':
        if (field.type === 'url') {
          return <UrlWidget fieldName={field.name} value={displayValue} onChange={noop} disabled />;
        }
        return <TextWidget fieldName={field.name} value={displayValue} onChange={noop} isTextarea={false} disabled />;

      case 'textarea':
        if (field.type === 'url') {
          return <UrlWidget fieldName={field.name} value={displayValue} onChange={noop} disabled />;
        }
        return <TextWidget fieldName={field.name} value={displayValue} onChange={noop} isTextarea disabled />;

      default:
        // 默认：只读文本展示
        return <TextWidget fieldName={field.name} value={displayValue} onChange={noop} isTextarea disabled />;
    }
  };

  return renderWidget();
}

// 只读容器组件（支持嵌套）
function ReadonlyContainer({
  container,
  allContainers,
  fields,
  values,
  metadata,
  width,
  rowHeight,
  onSyncScroll,
  registerScrollRef,
}: {
  container: EnforcedContainer;
  allContainers: EnforcedContainer[];
  fields: FieldType[];
  values: Record<string, unknown>;
  metadata: Record<string, { highlights?: unknown[] } | unknown>;
  width: number;
  rowHeight: number;
  onSyncScroll?: (scrollTop: number, sourceId: string) => void;
  registerScrollRef?: (el: HTMLDivElement | null) => void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const childRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const isSyncing = useRef(false);

  // 获取容器内的字段
  const containerFields = useMemo(() => {
    return container.fieldIds.map((fid) => fields.find((f) => f.id === fid)).filter((f): f is FieldType => !!f);
  }, [container.fieldIds, fields]);

  // 获取子容器
  const childContainers = useMemo(() => {
    if (!container.childContainerIds?.length) return [];
    return container.childContainerIds
      .map((id) => allContainers.find((c) => c.id === id))
      .filter((c): c is EnforcedContainer => !!c);
  }, [container.childContainerIds, allContainers]);

  // 子容器布局
  const childContainerLayout = useMemo((): Layout[] => {
    return childContainers.map((child, idx) => {
      const savedLayout = container.childContainerLayouts?.find((l) => l.containerId === child.id);
      if (savedLayout) {
        return {
          i: `child-${child.id}`,
          x: savedLayout.x,
          y: savedLayout.y,
          w: savedLayout.w,
          h: savedLayout.h,
          static: true,
        };
      }
      // 默认横向排列
      return {
        i: `child-${child.id}`,
        x: idx * 12,
        y: 0,
        w: 12,
        h: 14,
        static: true,
      };
    });
  }, [childContainers, container.childContainerLayouts]);

  // 字段布局
  const fieldLayout = useMemo((): Layout[] => {
    if (container.fieldLayouts?.length) {
      return container.fieldLayouts.map((fl) => ({
        i: fl.fieldId,
        x: fl.x,
        y: fl.y,
        w: fl.w,
        h: fl.h,
        static: true,
      }));
    }
    // 默认布局
    return containerFields.map((f, idx) => ({
      i: f.id,
      x: 0,
      y: idx * 3,
      w: 24,
      h: 3,
      static: true,
    }));
  }, [container.fieldLayouts, containerFields]);

  // 同步滚动
  const handleSyncScroll = useCallback(
    (scrollTop: number, sourceId: string) => {
      if (!container.syncChildScroll || isSyncing.current) return;
      isSyncing.current = true;
      childRefs.current.forEach((ref, id) => {
        if (id !== sourceId && ref) {
          ref.scrollTop = scrollTop;
        }
      });
      requestAnimationFrame(() => {
        isSyncing.current = false;
      });
    },
    [container.syncChildScroll],
  );

  const registerChildRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) childRefs.current.set(id, el);
    else childRefs.current.delete(id);
  }, []);

  // 样式
  const padding = (container.style?.padding as number) ?? 12;
  const gap = (container.style?.gap as number) ?? 12;
  const hasChildren = childContainers.length > 0;
  const hasFields = containerFields.length > 0;

  // 计算内容区域宽度（减去 padding）
  const contentWidth = Math.max(width - padding * 2, 200);

  // 内部网格列数（与 CanvasContainer 逻辑一致）
  const innerGridCols = useMemo(() => {
    if (container.scrollDirection === 'horizontal' || container.scrollDirection === 'both') {
      // 横向滚动：根据内容动态扩展列数
      const allLayouts = hasChildren ? childContainerLayout : fieldLayout;
      if (allLayouts.length === 0) return 24;
      const maxX = Math.max(...allLayouts.map((item) => item.x + item.w));
      return Math.max(24, maxX + 12);
    }
    // 纵向滚动/无滚动：固定24列
    return 24;
  }, [container.scrollDirection, hasChildren, childContainerLayout, fieldLayout]);

  // 单位列宽（与 CanvasContainer GRID_UNIT_WIDTH 一致）
  const GRID_UNIT_WIDTH = 50;

  // 根据列数计算内部网格宽度
  const innerGridWidth = useMemo(() => {
    if (
      container.scrollDirection === 'vertical' ||
      container.scrollDirection === 'none' ||
      !container.scrollDirection
    ) {
      // 纵向滚动：填满容器宽度
      return contentWidth;
    }
    // 横向滚动：固定列宽
    return innerGridCols * GRID_UNIT_WIDTH;
  }, [container.scrollDirection, innerGridCols, contentWidth]);

  // 滚动方向
  const scrollClass =
    container.scrollDirection === 'vertical'
      ? 'overflow-y-auto overflow-x-hidden'
      : container.scrollDirection === 'horizontal'
        ? 'overflow-x-auto overflow-y-hidden'
        : container.scrollDirection === 'both'
          ? 'overflow-auto'
          : 'overflow-hidden';

  // 注册滚动引用（用于父容器同步）
  useEffect(() => {
    if (registerScrollRef && contentRef.current) {
      registerScrollRef(contentRef.current);
    }
  }, [registerScrollRef]);

  return (
    <div
      className="h-full flex flex-col bg-white rounded-lg border shadow-sm"
      style={{
        borderRadius: (container.style?.borderRadius as number) ?? 8,
        backgroundColor: (container.style?.backgroundColor as string) || 'white',
        borderColor: (container.style?.borderColor as string) || '#e5e7eb',
      }}
    >
      {/* 容器标题 */}
      {container.name && (
        <div
          className="text-sm font-medium text-gray-600 flex-shrink-0 border-b"
          style={{ padding: `${padding * 0.5}px ${padding}px` }}
        >
          {container.name}
        </div>
      )}

      {/* 内容区域 */}
      <div
        ref={contentRef}
        className={`flex-1 min-h-0 ${scrollClass}`}
        style={{ padding }}
        onScroll={
          onSyncScroll
            ? (e) => {
                onSyncScroll((e.target as HTMLDivElement).scrollTop, container.id);
              }
            : undefined
        }
      >
        {/* 渲染子容器 */}
        {hasChildren && (
          <GridLayout
            className="layout"
            layout={childContainerLayout}
            cols={innerGridCols}
            rowHeight={rowHeight}
            width={innerGridWidth}
            margin={[gap, gap]}
            containerPadding={[8, 8]}
            isDraggable={false}
            isResizable={false}
            compactType={null}
          >
            {childContainers.map((child) => (
              <div key={`child-${child.id}`}>
                <ReadonlyContainer
                  container={child}
                  allContainers={allContainers}
                  fields={fields}
                  values={values}
                  metadata={metadata}
                  width={(() => {
                    const layout = childContainerLayout.find((l) => l.i === `child-${child.id}`);
                    return layout ? (layout.w / innerGridCols) * innerGridWidth : contentWidth;
                  })()}
                  rowHeight={rowHeight}
                  onSyncScroll={container.syncChildScroll ? handleSyncScroll : undefined}
                  registerScrollRef={container.syncChildScroll ? (el) => registerChildRef(child.id, el) : undefined}
                />
              </div>
            ))}
          </GridLayout>
        )}

        {/* 渲染字段 */}
        {hasFields && (
          <GridLayout
            className="layout"
            layout={fieldLayout}
            cols={innerGridCols}
            rowHeight={rowHeight}
            width={innerGridWidth}
            margin={[gap, gap]}
            containerPadding={[8, 8]}
            isDraggable={false}
            isResizable={false}
            compactType={null}
          >
            {containerFields.map((field) => {
              // 获取字段的 highlights JSON
              const fieldMeta = metadata[field.id];
              const highlightsJson =
                fieldMeta && typeof fieldMeta === 'object' && 'highlights' in fieldMeta
                  ? JSON.stringify((fieldMeta as { highlights?: unknown[] }).highlights || [])
                  : undefined;
              return (
                <div key={field.id}>
                  <ReadonlyFieldCard field={field} value={values[field.id]} highlightsJson={highlightsJson} />
                </div>
              );
            })}
          </GridLayout>
        )}
      </div>
    </div>
  );
}

export default function PublicSharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const { currentUser, restoreSession } = useAppStore();

  const [shareData, setShareData] = useState<PublicShareView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [containerWidth, setContainerWidth] = useState(1200);
  const [sessionRestored, setSessionRestored] = useState(false);
  const rowHeight = 60;
  const margin = 16;

  // 恢复登录态
  useEffect(() => {
    restoreSession().then(() => {
      setSessionRestored(true);
    });
  }, [restoreSession]);

  // 跳转到项目（仅限有权限的成员）
  const goToProject = useCallback(() => {
    if (shareData?.projectId) {
      const targetUrl = shareData.rowId
        ? `/${shareData.projectId}?view=canvas&rowId=${shareData.rowId}`
        : `/${shareData.projectId}`;
      router.push(targetUrl);
    }
  }, [shareData, router]);

  // 登录/注册成功后刷新页面状态（重新获取权限信息）
  const handleAuthSuccess = useCallback(() => {
    // 刷新页面以重新获取分享数据（会带上新的登录态检测权限）
    // 不直接跳转项目，因为新注册用户没有项目权限
    window.location.reload();
  }, []);

  // 打开登录对话框
  const openLoginDialog = useCallback(() => {
    setAuthMode('login');
    setShowAuthDialog(true);
  }, []);

  // 打开注册对话框
  const openRegisterDialog = useCallback(() => {
    setAuthMode('register');
    setShowAuthDialog(true);
  }, []);

  // 获取分享数据（登录态恢复后获取，以便检测用户权限）
  useEffect(() => {
    if (!sessionRestored) return;

    const fetchShareData = async () => {
      try {
        const result = await publicShareApi.get(token);
        setShareData(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : '获取分享数据失败');
      } finally {
        setLoading(false);
      }
    };

    fetchShareData();
  }, [token, sessionRestored]);

  // 监听容器宽度 - 使用 ResizeObserver 更可靠
  useEffect(() => {
    const container = document.getElementById('share-content');
    if (!container) return;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });

    resizeObserver.observe(container);
    // 立即获取初始宽度
    setContainerWidth(container.offsetWidth);

    return () => resizeObserver.disconnect();
  }, [loading, shareData]); // 在数据加载完成后监听

  // 格式化过期时间
  const formatExpiresAt = (expiresAt: string | null | undefined) => {
    if (!expiresAt) return '永不过期';
    const date = new Date(expiresAt);
    return date.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  // 获取失效原因文本
  const getInvalidReasonText = (reason: string | undefined | null) => {
    switch (reason) {
      case 'expired':
        return '分享链接已过期';
      case 'disabled':
        return '分享链接已被禁用';
      case 'not_found':
        return '分享链接不存在';
      case 'project_deleted':
        return '关联项目已被删除';
      case 'row_deleted':
        return '关联数据已被删除';
      default:
        return '分享链接无效';
    }
  };

  // 计算布局 - 正确处理嵌套容器和独立字段
  const { layout, topLevelContainers, allContainers, standaloneFields } = useMemo(() => {
    if (!shareData?.fields) {
      return { layout: [], topLevelContainers: [], allContainers: [], standaloneFields: [] };
    }

    const enforced = shareData.enforcedLayout;
    const fields = shareData.fields;

    // 有强制布局（无论是否有容器）
    if (enforced) {
      const containers = enforced.containers || [];

      // 找出所有子容器的 ID
      const childContainerIds = new Set<string>();
      containers.forEach((c) => {
        c.childContainerIds?.forEach((id: string) => childContainerIds.add(id));
      });

      // 顶层容器 = 没有被任何容器包含的容器 + 没有 parentContainerId 的容器
      const topLevel = containers.filter((c) => !childContainerIds.has(c.id) && !c.parentContainerId);

      // 找出所有在容器中的字段
      const containerFieldIds = new Set(containers.flatMap((c) => c.fieldIds));
      const standalone = fields.filter((f) => !containerFieldIds.has(f.id));

      // 顶层容器的布局
      const containerLayout: Layout[] = topLevel.map((c) => ({
        i: `container-${c.id}`,
        x: c.layout.x,
        y: c.layout.y,
        w: c.layout.w,
        h: c.layout.h,
        static: true,
      }));

      // 独立字段的布局 - 使用 enforced.layout 中的位置信息
      const fieldLayout: Layout[] = standalone.map((f) => {
        const layoutData = enforced.layout?.[f.id];
        return {
          i: f.id,
          x: layoutData?.x ?? 0,
          y: layoutData?.y ?? 0,
          w: layoutData?.w ?? 4,
          h: layoutData?.h ?? 4,
          static: true,
        };
      });

      return {
        layout: [...containerLayout, ...fieldLayout],
        topLevelContainers: topLevel,
        allContainers: containers,
        standaloneFields: standalone,
      };
    } else {
      // 无强制布局，简单纵向排列
      const fieldLayout: Layout[] = fields.map((f, idx) => ({
        i: f.id,
        x: f.layoutX ?? (idx % 3) * 8,
        y: f.layoutY ?? Math.floor(idx / 3) * 4,
        w: f.layoutW ?? 8,
        h: f.layoutH ?? 4,
        static: true,
      }));

      return {
        layout: fieldLayout,
        topLevelContainers: [],
        allContainers: [],
        standaloneFields: fields,
      };
    }
  }, [shareData]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-gray-500">加载中...</p>
        </div>
      </div>
    );
  }

  if (error || !shareData || !shareData.isValid) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="mx-auto w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mb-4">
              <AlertCircle className="w-8 h-8 text-yellow-500" />
            </div>
            <CardTitle className="text-xl">{error || getInvalidReasonText(shareData?.invalidReason)}</CardTitle>
            <CardDescription>请联系分享者获取新的链接</CardDescription>
          </CardHeader>
          <CardFooter className="flex justify-center gap-3">
            <Button variant="outline" onClick={() => router.push('/')}>
              返回首页
            </Button>
            <Button onClick={openLoginDialog}>登录</Button>
          </CardFooter>
        </Card>
        <AuthDialog
          open={showAuthDialog}
          onOpenChange={setShowAuthDialog}
          defaultMode={authMode}
          onSuccess={handleAuthSuccess}
        />
      </div>
    );
  }

  const {
    projectName,
    rowOrder,
    values = {},
    metadata = {},
    fields = [],
    sharedBy,
    expiresAt,
    viewCount,
    enforcedLayout,
    currentUserMembership,
  } = shareData;

  // 用户状态：已登录且是项目成员
  const isLoggedInMember = currentUser && currentUserMembership?.isMember;
  // 用户状态：已登录但不是项目成员
  const isLoggedInNonMember = currentUser && !currentUserMembership?.isMember;

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">
      {/* 智能提示条：已登录用户 */}
      {isLoggedInMember && (
        <div className="bg-green-50 border-b border-green-200 px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 text-green-800">
            <div className="w-2 h-2 rounded-full bg-green-500" />
            <span className="text-sm font-medium">
              您是「{projectName}」的成员（
              {currentUserMembership?.role === 'owner'
                ? '所有者'
                : currentUserMembership?.role === 'admin'
                  ? '管理员'
                  : '编辑者'}
              ）
            </span>
          </div>
          <Button size="sm" onClick={goToProject} className="bg-green-600 hover:bg-green-700">
            <ArrowRight className="w-4 h-4 mr-1" />
            进入项目
          </Button>
        </div>
      )}

      {isLoggedInNonMember && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-3">
          <div className="flex items-center gap-2 text-amber-800 justify-center">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span className="text-sm">
              您还没有当前项目权限，请联系项目 Owner
              {currentUserMembership?.ownerName && (
                <span className="font-medium">「{currentUserMembership.ownerName}」</span>
              )}
              加入
            </span>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="bg-white border-b sticky top-0 z-10">
        <div className="w-full px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link2 className="w-5 h-5 text-primary" />
            <div>
              <h1 className="font-semibold text-lg">{projectName}</h1>
              <p className="text-sm text-gray-500">第 {(rowOrder || 0) + 1} 行数据</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-4 text-sm text-gray-500">
              <span className="flex items-center gap-1">
                <FileText className="w-4 h-4" />
                {sharedBy} 分享
              </span>
              <span className="flex items-center gap-1">
                <Eye className="w-4 h-4" />
                {viewCount} 次查看
              </span>
              {expiresAt && (
                <span className="flex items-center gap-1">
                  <Clock className="w-4 h-4" />
                  {formatExpiresAt(expiresAt)}
                </span>
              )}
            </div>
            {/* 根据登录状态显示不同按钮 */}
            {currentUser ? (
              <Badge variant="secondary" className="bg-blue-50 text-blue-700">
                {currentUser.name}
              </Badge>
            ) : (
              <>
                <Badge variant="secondary">只读预览</Badge>
                <Button size="sm" variant="ghost" onClick={openLoginDialog}>
                  <LogIn className="w-4 h-4 mr-1" />
                  登录
                </Button>
                <Button size="sm" onClick={openRegisterDialog}>
                  <UserPlus className="w-4 h-4 mr-1" />
                  免费注册
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Content - GridLayout */}
      <main id="share-content" className="flex-1 w-full p-4">
        <GridLayout
          className="layout"
          layout={layout}
          cols={24}
          rowHeight={rowHeight}
          width={containerWidth}
          margin={[margin, margin]}
          containerPadding={[0, 0]}
          isDraggable={false}
          isResizable={false}
          compactType={enforcedLayout ? null : 'vertical'}
        >
          {/* 渲染顶层容器 */}
          {topLevelContainers.map((container) => (
            <div key={`container-${container.id}`}>
              <ReadonlyContainer
                container={container}
                allContainers={allContainers}
                fields={fields}
                values={values}
                metadata={metadata}
                width={(container.layout.w / 24) * containerWidth}
                rowHeight={rowHeight}
              />
            </div>
          ))}
          {/* 渲染独立字段 */}
          {standaloneFields.map((field) => {
            // 获取字段的 highlights JSON
            const fieldMeta = metadata[field.id];
            const highlightsJson =
              fieldMeta && typeof fieldMeta === 'object' && 'highlights' in fieldMeta
                ? JSON.stringify((fieldMeta as { highlights?: unknown[] }).highlights || [])
                : undefined;
            return (
              <div key={field.id}>
                <ReadonlyFieldCard field={field} value={values[field.id]} highlightsJson={highlightsJson} />
              </div>
            );
          })}
        </GridLayout>
      </main>

      {/* CTA Footer - 仅对未登录/无权限用户显示 */}
      {!isLoggedInMember &&
        (isLoggedInNonMember ? (
          // 已登录但非成员：提示联系 Owner
          <footer className="border-t bg-gradient-to-r from-amber-50 to-orange-50 py-6">
            <div className="w-full px-4 text-center max-w-2xl mx-auto">
              <h3 className="font-semibold text-lg mb-2">想要参与这个项目？</h3>
              <p className="text-gray-600">
                请联系项目 Owner
                {currentUserMembership?.ownerName && (
                  <span className="font-medium">「{currentUserMembership.ownerName}」</span>
                )}
                ，获取项目访问权限
              </p>
            </div>
          </footer>
        ) : (
          // 未登录：引导注册
          <footer className="border-t bg-gradient-to-r from-blue-50 to-indigo-50 py-8">
            <div className="w-full px-4 text-center max-w-2xl mx-auto">
              <h3 className="font-semibold text-xl mb-3">🚀 查看完整项目数据</h3>
              <p className="text-gray-600 mb-6">
                登录后可查看「<span className="font-medium text-gray-900">{projectName}</span>」的全部数据
              </p>
              <div className="flex justify-center gap-4">
                <Button size="lg" onClick={openRegisterDialog}>
                  <UserPlus className="w-4 h-4 mr-2" />
                  免费注册
                </Button>
                <Button size="lg" variant="outline" onClick={openLoginDialog}>
                  已有账号？登录
                </Button>
              </div>
            </div>
          </footer>
        ))}

      {/* Auth Dialog */}
      <AuthDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        defaultMode={authMode}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
