import { randomUUID } from 'crypto';
import { getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import prisma from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';

// ============= visualizeConfig 字段 ID 重映射 =============

function mapId(id: string | undefined | null, fieldIdMap: Record<string, string>): string | undefined {
  if (!id) return undefined;
  return fieldIdMap[id] ?? id;
}

function remapVisualizeConfig(config: unknown, fieldIdMap: Record<string, string>): unknown {
  if (!config || typeof config !== 'object') return config;

  const cfg = config as Record<string, unknown>;

  // 多 Tab 结构 tabs[]，或兼容历史顶层结构 { widgets, layout, globalFilters? }
  const tabs = cfg.tabs as Array<Record<string, unknown>> | undefined;
  const isLegacyTopLevel = !Array.isArray(tabs) && Array.isArray(cfg.widgets);
  // 历史顶层结构包装成单个「合成 tab」，复用同一套字段 ID 重映射逻辑，避免漏映射导致副本图表引用源项目字段
  const effectiveTabs: Array<Record<string, unknown>> | null = Array.isArray(tabs)
    ? tabs
    : isLegacyTopLevel
      ? [{ widgets: cfg.widgets, globalFilters: cfg.globalFilters }]
      : null;
  if (!effectiveTabs) return config;

  const newTabs = effectiveTabs.map((tab) => {
    const widgets = tab.widgets as Array<Record<string, unknown>> | undefined;
    const newWidgets = Array.isArray(widgets)
      ? widgets.map((widget) => {
          const wc = widget.config as Record<string, unknown> | undefined;
          if (!wc) return widget;

          const newConfig: Record<string, unknown> = { ...wc };

          // 直接 fieldId 引用（7 处）
          if (wc.fieldId) newConfig.fieldId = mapId(wc.fieldId as string, fieldIdMap);
          if (wc.groupByFieldId) newConfig.groupByFieldId = mapId(wc.groupByFieldId as string, fieldIdMap);
          if (wc.compareFieldId) newConfig.compareFieldId = mapId(wc.compareFieldId as string, fieldIdMap);
          if (wc.aggregationSourceFieldId)
            newConfig.aggregationSourceFieldId = mapId(wc.aggregationSourceFieldId as string, fieldIdMap);
          if (wc.comparisonReferenceColumnId)
            newConfig.comparisonReferenceColumnId = mapId(wc.comparisonReferenceColumnId as string, fieldIdMap);
          if (wc.aggregationReferenceColumnId)
            newConfig.aggregationReferenceColumnId = mapId(wc.aggregationReferenceColumnId as string, fieldIdMap);

          // autoAggregation.sourceFieldId
          if (wc.autoAggregation && typeof wc.autoAggregation === 'object') {
            const aa = wc.autoAggregation as Record<string, unknown>;
            newConfig.autoAggregation = {
              ...aa,
              sourceFieldId: aa.sourceFieldId ? mapId(aa.sourceFieldId as string, fieldIdMap) : undefined,
            };
          }

          // tableColumns[] — fieldId 数组
          if (Array.isArray(wc.tableColumns)) {
            newConfig.tableColumns = (wc.tableColumns as string[]).map((id) => fieldIdMap[id] ?? id);
          }

          // comparisonColumns[].fieldId
          if (Array.isArray(wc.comparisonColumns)) {
            newConfig.comparisonColumns = (wc.comparisonColumns as Array<Record<string, unknown>>).map((col) => ({
              ...col,
              fieldId: mapId(col.fieldId as string, fieldIdMap),
            }));
          }

          // aggregationColumns[].fieldId
          if (Array.isArray(wc.aggregationColumns)) {
            newConfig.aggregationColumns = (wc.aggregationColumns as Array<Record<string, unknown>>).map((col) => ({
              ...col,
              fieldId: mapId(col.fieldId as string, fieldIdMap),
            }));
          }

          // filters[].fieldId
          if (Array.isArray(wc.filters)) {
            newConfig.filters = (wc.filters as Array<Record<string, unknown>>).map((f) => ({
              ...f,
              fieldId: mapId(f.fieldId as string, fieldIdMap),
            }));
          }

          // containerFilters[].fieldId
          if (Array.isArray(wc.containerFilters)) {
            newConfig.containerFilters = (wc.containerFilters as Array<Record<string, unknown>>).map((f) => ({
              ...f,
              fieldId: mapId(f.fieldId as string, fieldIdMap),
            }));
          }

          return { ...widget, config: newConfig };
        })
      : widgets;

    // globalFilters[].fieldId（Tab 级）
    const globalFilters = tab.globalFilters as Array<Record<string, unknown>> | undefined;
    const newGlobalFilters = Array.isArray(globalFilters)
      ? globalFilters.map((f) => ({ ...f, fieldId: mapId(f.fieldId as string, fieldIdMap) }))
      : globalFilters;

    return { ...tab, widgets: newWidgets, globalFilters: newGlobalFilters };
  });

  // 历史顶层结构：解包回 { widgets, globalFilters }，不引入 tabs 字段
  if (isLegacyTopLevel) {
    const remapped = newTabs[0];
    return { ...cfg, widgets: remapped.widgets, globalFilters: remapped.globalFilters };
  }
  return { ...cfg, tabs: newTabs };
}

// ============= enforcedLayout 字段 ID + 容器 ID 重映射 =============

function remapEnforcedLayout(
  enforcedLayout: unknown,
  fieldIdMap: Record<string, string>,
): { layout: unknown; containerIdMap: Record<string, string> } {
  const el = enforcedLayout as Record<string, unknown>;
  const containerIdMap: Record<string, string> = {};

  // 先建 containerIdMap
  const containers = el.containers as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(containers)) {
    for (const c of containers) {
      if (c.id) containerIdMap[c.id as string] = randomUUID();
    }
  }

  // 重映射 layout keys（fieldId → newFieldId）
  const oldLayout = el.layout as Record<string, unknown> | undefined;
  const newLayout: Record<string, unknown> = {};
  if (oldLayout) {
    for (const [oldFieldId, pos] of Object.entries(oldLayout)) {
      const newFieldId = fieldIdMap[oldFieldId] ?? oldFieldId;
      newLayout[newFieldId] = pos;
    }
  }

  // 重映射 containers
  const newContainers = Array.isArray(containers)
    ? containers.map((c) => {
        const newContainer: Record<string, unknown> = {
          ...c,
          id: containerIdMap[c.id as string] ?? c.id,
          fieldIds: Array.isArray(c.fieldIds) ? (c.fieldIds as string[]).map((id) => fieldIdMap[id] ?? id) : c.fieldIds,
          fieldLayouts: Array.isArray(c.fieldLayouts)
            ? (c.fieldLayouts as Array<Record<string, unknown>>).map((fl) => ({
                ...fl,
                fieldId: mapId(fl.fieldId as string, fieldIdMap),
              }))
            : c.fieldLayouts,
          parentContainerId: c.parentContainerId
            ? (containerIdMap[c.parentContainerId as string] ?? c.parentContainerId)
            : undefined,
          childContainerIds: Array.isArray(c.childContainerIds)
            ? (c.childContainerIds as string[]).map((id) => containerIdMap[id] ?? id)
            : c.childContainerIds,
          childContainerLayouts: Array.isArray(c.childContainerLayouts)
            ? (c.childContainerLayouts as Array<Record<string, unknown>>).map((cl) => ({
                ...cl,
                containerId: cl.containerId
                  ? (containerIdMap[cl.containerId as string] ?? cl.containerId)
                  : cl.containerId,
              }))
            : c.childContainerLayouts,
        };
        return newContainer;
      })
    : containers;

  // 重映射 fields[].id
  const fields = el.fields as Array<Record<string, unknown>> | undefined;
  const newFields = Array.isArray(fields)
    ? fields.map((f) => ({ ...f, id: fieldIdMap[f.id as string] ?? f.id }))
    : fields;

  return {
    layout: {
      ...el,
      layout: newLayout,
      containers: newContainers,
      fields: newFields,
    },
    containerIdMap,
  };
}

// ============= POST /api/projects/[id]/duplicate =============

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: sourceProjectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { name, includeData } = body as { name?: string; includeData?: boolean };

    if (!name?.trim()) {
      return NextResponse.json({ error: '项目名称不能为空' }, { status: 400 });
    }

    // 加载源项目（不含 Workflow、EvaChatConfig）
    const [sourceProject, currentUser] = await Promise.all([
      prisma.project.findUnique({
        where: { id: sourceProjectId },
        include: {
          fields: { orderBy: { order: 'asc' } },
          views: true,
          members: { select: { userId: true, role: true } },
        },
      }),
      prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true } }),
    ]);

    if (!sourceProject) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // 权限检查：仅项目 owner 和 admin 可创建副本（防止作业成员窃取数据）
    const isOwner = sourceProject.ownerId === userId;
    if (!isOwner && !currentUser?.isAdmin) {
      return NextResponse.json({ error: '仅项目 Owner 可创建副本' }, { status: 403 });
    }

    // 构建 fieldIdMap
    const fieldIdMap: Record<string, string> = {};
    for (const field of sourceProject.fields) {
      fieldIdMap[field.id] = randomUUID();
    }

    // 重映射 visualizeConfig
    const newVisualizeConfig = sourceProject.visualizeConfig
      ? remapVisualizeConfig(sourceProject.visualizeConfig, fieldIdMap)
      : null;

    // 重映射 enforcedLayout（有布局配置就复制 JSON，但不开启发布）
    let newEnforcedLayout: unknown = null;
    if (sourceProject.enforcedLayout) {
      const { layout } = remapEnforcedLayout(sourceProject.enforcedLayout, fieldIdMap);
      newEnforcedLayout = layout;
    }

    // 单一 Prisma 事务（120s 超时）
    const { newProjectId } = await prisma.$transaction(
      async (tx) => {
        // 1. 创建新 Project
        const newProject = await tx.project.create({
          data: {
            name: name.trim(),
            ownerId: userId,
            status: 'active',
            isCollaborative: false,
            visualizeConfig: newVisualizeConfig ?? undefined,
            enforcedLayout: newEnforcedLayout ?? undefined,
            enforcedLayoutEnabled: false, // 副本默认不开启"发布布局到项目"
          },
          select: { id: true },
        });
        const newProjectId = newProject.id;

        // 2. 批量创建 Field
        if (sourceProject.fields.length > 0) {
          await tx.field.createMany({
            data: sourceProject.fields.map((f) => ({
              id: fieldIdMap[f.id],
              name: f.name,
              type: f.type,
              componentType: f.componentType,
              width: f.width,
              isPinned: f.isPinned,
              config: f.config ?? undefined,
              layoutX: f.layoutX,
              layoutY: f.layoutY,
              layoutW: f.layoutW,
              layoutH: f.layoutH,
              order: f.order,
              projectId: newProjectId,
            })),
          });
        }

        // 3. 创建 View（visibleFields 重映射，sortBy 重映射，filterBy 清空）
        const viewIdMap: Record<string, string> = {};
        let newCurrentViewId: string | null = null;
        for (const view of sourceProject.views) {
          const oldVisibleFields = (view.visibleFields as string[]) || [];
          const newVisibleFields = oldVisibleFields.map((id) => fieldIdMap[id] ?? id);
          const newSortBy = view.sortBy && fieldIdMap[view.sortBy] ? fieldIdMap[view.sortBy] : null;

          const createdView = await tx.view.create({
            data: {
              name: view.name,
              icon: view.icon ?? undefined,
              visibleFields: newVisibleFields,
              sortBy: newSortBy,
              filterBy: undefined, // 清空
              projectId: newProjectId,
            },
            select: { id: true },
          });
          viewIdMap[view.id] = createdView.id;
          if (view.id === sourceProject.currentView) {
            newCurrentViewId = createdView.id;
          }
        }

        if (sourceProject.views.length === 0) {
          const fallbackView = await tx.view.create({
            data: {
              name: 'Main',
              visibleFields: sourceProject.fields.map((field) => fieldIdMap[field.id]),
              projectId: newProjectId,
            },
            select: { id: true },
          });
          newCurrentViewId = fallbackView.id;
        } else {
          newCurrentViewId = newCurrentViewId ?? Object.values(viewIdMap)[0] ?? null;
        }

        if (newCurrentViewId) {
          await tx.project.update({
            where: { id: newProjectId },
            data: { currentView: newCurrentViewId },
          });
        }

        // 4. 复制数据行（可选）
        if (includeData) {
          const rows = await tx.row.findMany({
            where: { projectId: sourceProjectId },
            include: { cells: true },
            orderBy: { order: 'asc' },
          });

          if (rows.length > 0) {
            const rowIdMap: Record<string, string> = {};
            for (const row of rows) {
              rowIdMap[row.id] = randomUUID();
            }

            // 分批创建 Row（batchSize=500）
            const BATCH_ROW = 500;
            for (let i = 0; i < rows.length; i += BATCH_ROW) {
              const batch = rows.slice(i, i + BATCH_ROW);
              await tx.row.createMany({
                data: batch.map((r) => ({
                  id: rowIdMap[r.id],
                  order: r.order,
                  projectId: newProjectId,
                })),
              });
            }

            // 从已加载的 rows[].cells 提取 CellData，分批创建（batchSize=1000）
            const allCells = rows.flatMap((r) => r.cells);
            const BATCH_CELL = 1000;
            for (let i = 0; i < allCells.length; i += BATCH_CELL) {
              const batch = allCells.slice(i, i + BATCH_CELL);
              await tx.cellData.createMany({
                data: batch
                  .filter((c) => rowIdMap[c.rowId] && fieldIdMap[c.fieldId])
                  .map((c) => ({
                    id: randomUUID(),
                    value: c.value,
                    metadata: c.metadata ?? undefined,
                    version: 1,
                    rowId: rowIdMap[c.rowId],
                    fieldId: fieldIdMap[c.fieldId],
                  })),
              });
            }
          }
        }

        // 5. 创建 ProjectMember（当前用户成为 owner）
        await tx.projectMember.create({
          data: {
            userId,
            projectId: newProjectId,
            role: 'owner',
          },
        });

        return { newProjectId };
      },
      { maxWait: 15000, timeout: 120000 },
    );

    return NextResponse.json({ newProjectId, fieldIdMap, newEnforcedLayout });
  } catch (error) {
    getLogger().error('[duplicate] Error:', error);
    const message = error instanceof Error ? error.message : '创建副本失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
