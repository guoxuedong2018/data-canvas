import { randomUUID } from 'node:crypto';
import prisma from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import type { OperationContext } from './context';
import { forbidden, invalid, notFound } from './errors';

function mapId(id: string | undefined | null, fieldIdMap: Record<string, string>): string | undefined {
  if (!id) return undefined;
  return fieldIdMap[id] ?? id;
}

function remapVisualizeConfig(config: unknown, fieldIdMap: Record<string, string>): unknown {
  if (!config || typeof config !== 'object') return config;

  const cfg = config as Record<string, unknown>;
  const tabs = cfg.tabs as Array<Record<string, unknown>> | undefined;
  const isLegacyTopLevel = !Array.isArray(tabs) && Array.isArray(cfg.widgets);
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
          if (wc.fieldId) newConfig.fieldId = mapId(wc.fieldId as string, fieldIdMap);
          if (wc.groupByFieldId) newConfig.groupByFieldId = mapId(wc.groupByFieldId as string, fieldIdMap);
          if (wc.compareFieldId) newConfig.compareFieldId = mapId(wc.compareFieldId as string, fieldIdMap);
          if (wc.aggregationSourceFieldId) {
            newConfig.aggregationSourceFieldId = mapId(wc.aggregationSourceFieldId as string, fieldIdMap);
          }
          if (wc.comparisonReferenceColumnId) {
            newConfig.comparisonReferenceColumnId = mapId(wc.comparisonReferenceColumnId as string, fieldIdMap);
          }
          if (wc.aggregationReferenceColumnId) {
            newConfig.aggregationReferenceColumnId = mapId(wc.aggregationReferenceColumnId as string, fieldIdMap);
          }

          if (wc.autoAggregation && typeof wc.autoAggregation === 'object') {
            const aa = wc.autoAggregation as Record<string, unknown>;
            newConfig.autoAggregation = {
              ...aa,
              sourceFieldId: aa.sourceFieldId ? mapId(aa.sourceFieldId as string, fieldIdMap) : undefined,
            };
          }

          if (Array.isArray(wc.tableColumns)) {
            newConfig.tableColumns = (wc.tableColumns as string[]).map((id) => fieldIdMap[id] ?? id);
          }
          if (Array.isArray(wc.comparisonColumns)) {
            newConfig.comparisonColumns = (wc.comparisonColumns as Array<Record<string, unknown>>).map((col) => ({
              ...col,
              fieldId: mapId(col.fieldId as string, fieldIdMap),
            }));
          }
          if (Array.isArray(wc.aggregationColumns)) {
            newConfig.aggregationColumns = (wc.aggregationColumns as Array<Record<string, unknown>>).map((col) => ({
              ...col,
              fieldId: mapId(col.fieldId as string, fieldIdMap),
            }));
          }
          if (Array.isArray(wc.filters)) {
            newConfig.filters = (wc.filters as Array<Record<string, unknown>>).map((f) => ({
              ...f,
              fieldId: mapId(f.fieldId as string, fieldIdMap),
            }));
          }
          if (Array.isArray(wc.containerFilters)) {
            newConfig.containerFilters = (wc.containerFilters as Array<Record<string, unknown>>).map((f) => ({
              ...f,
              fieldId: mapId(f.fieldId as string, fieldIdMap),
            }));
          }

          return { ...widget, config: newConfig };
        })
      : widgets;

    const globalFilters = tab.globalFilters as Array<Record<string, unknown>> | undefined;
    const newGlobalFilters = Array.isArray(globalFilters)
      ? globalFilters.map((f) => ({ ...f, fieldId: mapId(f.fieldId as string, fieldIdMap) }))
      : globalFilters;

    return { ...tab, widgets: newWidgets, globalFilters: newGlobalFilters };
  });

  if (isLegacyTopLevel) {
    const remapped = newTabs[0];
    return { ...cfg, widgets: remapped.widgets, globalFilters: remapped.globalFilters };
  }
  return { ...cfg, tabs: newTabs };
}

function remapEnforcedLayout(enforcedLayout: unknown, fieldIdMap: Record<string, string>): { layout: unknown } {
  const el = enforcedLayout as Record<string, unknown>;
  const containerIdMap: Record<string, string> = {};

  const containers = el.containers as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(containers)) {
    for (const c of containers) {
      if (c.id) containerIdMap[c.id as string] = randomUUID();
    }
  }

  const oldLayout = el.layout as Record<string, unknown> | undefined;
  const newLayout: Record<string, unknown> = {};
  if (oldLayout) {
    for (const [oldFieldId, pos] of Object.entries(oldLayout)) {
      const newFieldId = fieldIdMap[oldFieldId] ?? oldFieldId;
      newLayout[newFieldId] = pos;
    }
  }

  const newContainers = Array.isArray(containers)
    ? containers.map((c) => ({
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
              containerId: cl.containerId ? (containerIdMap[cl.containerId as string] ?? cl.containerId) : undefined,
            }))
          : c.childContainerLayouts,
      }))
    : containers;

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
  };
}

export interface DuplicateProjectInput {
  name?: string;
  includeData?: boolean;
}

export interface DuplicateProjectResult {
  newProjectId: string;
  fieldIdMap: Record<string, string>;
  newEnforcedLayout: unknown;
}

/**
 * Clones a project's schema, views, layout/visualize config, and optionally its rows and
 * initial cell values (seeded at version 1). Restricted to the project owner or an admin.
 */
export async function duplicateProject(
  ctx: OperationContext,
  input: DuplicateProjectInput,
): Promise<DuplicateProjectResult> {
  const trimmedName = input.name?.trim();
  if (!trimmedName) {
    throw invalid('项目名称不能为空');
  }

  const userId = ctx.actor.id;
  const sourceProjectId = ctx.projectId;
  const [sourceProject, currentUser] = await Promise.all([
    prisma.project.findUnique({
      where: { id: sourceProjectId },
      include: {
        fields: { orderBy: { order: 'asc' } },
        views: true,
      },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true } }),
  ]);

  if (!sourceProject) {
    throw notFound('Project not found');
  }
  if (sourceProject.ownerId !== userId && !currentUser?.isAdmin) {
    throw forbidden('仅项目 Owner 可创建副本');
  }

  const fieldIdMap: Record<string, string> = {};
  for (const field of sourceProject.fields) {
    fieldIdMap[field.id] = randomUUID();
  }

  const newVisualizeConfig = sourceProject.visualizeConfig
    ? remapVisualizeConfig(sourceProject.visualizeConfig, fieldIdMap)
    : null;

  let newEnforcedLayout: unknown = null;
  if (sourceProject.enforcedLayout) {
    newEnforcedLayout = remapEnforcedLayout(sourceProject.enforcedLayout, fieldIdMap).layout;
  }

  const { newProjectId } = await prisma.$transaction(
    async (tx) => {
      const newProject = await tx.project.create({
        data: {
          name: trimmedName,
          ownerId: userId,
          status: 'active',
          isCollaborative: false,
          visualizeConfig: (newVisualizeConfig as Prisma.InputJsonValue) ?? undefined,
          enforcedLayout: (newEnforcedLayout as Prisma.InputJsonValue) ?? undefined,
          enforcedLayoutEnabled: false,
        },
        select: { id: true },
      });
      const createdProjectId = newProject.id;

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
            projectId: createdProjectId,
          })),
        });
      }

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
            filterBy: undefined,
            projectId: createdProjectId,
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
            projectId: createdProjectId,
          },
          select: { id: true },
        });
        newCurrentViewId = fallbackView.id;
      } else {
        newCurrentViewId = newCurrentViewId ?? Object.values(viewIdMap)[0] ?? null;
      }

      if (newCurrentViewId) {
        await tx.project.update({
          where: { id: createdProjectId },
          data: { currentView: newCurrentViewId },
        });
      }

      if (input.includeData) {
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

          const BATCH_ROW = 500;
          for (let i = 0; i < rows.length; i += BATCH_ROW) {
            const batch = rows.slice(i, i + BATCH_ROW);
            await tx.row.createMany({
              data: batch.map((r) => ({
                id: rowIdMap[r.id],
                order: r.order,
                projectId: createdProjectId,
              })),
            });
          }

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

      await tx.projectMember.create({
        data: {
          userId,
          projectId: createdProjectId,
          role: 'owner',
        },
      });

      return { newProjectId: createdProjectId };
    },
    { maxWait: 15000, timeout: 120000 },
  );

  return { newProjectId, fieldIdMap, newEnforcedLayout };
}
