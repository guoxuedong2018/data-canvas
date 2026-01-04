/**
 * 布局生成器
 * 
 * 职责：根据字段分类和布局策略自动生成 Canvas 布局配置
 * 
 * 架构：策略模式
 * - 主生成器负责通用逻辑（业务主要/次要容器、未分类字段）
 * - 具体布局策略负责子容器内部布局
 */

import type {
  FieldCategory,
  LayoutMode,
  LayoutSourceField,
  ContainerFieldLayout,
  ExportContainer,
  ExportField,
  CanvasLayoutExport,
} from '@/types/layout';
import {
  COLS,
  INNER_GRID_COLS,
  PRIMARY_CONTAINER_WIDTH,
  SECONDARY_Y,
  buildModelGroups,
} from './utils';
import { getLayoutStrategy } from './strategies';

/**
 * 生成 Canvas 布局配置
 * 
 * @param fields 带分类的字段列表
 * @param layoutMode 布局模式
 * @returns 兼容 CanvasView.importLayoutData 的布局配置
 */
export function generateCanvasLayoutExport(
  fields: LayoutSourceField[],
  layoutMode: LayoutMode = 'three-column'
): CanvasLayoutExport {
  // 获取布局策略
  const strategy = getLayoutStrategy(layoutMode);
  
  // 分类字段
  const primaryFields = fields.filter(f => f.category === 'business-primary');
  const secondaryFields = fields.filter(f => f.category === 'business-secondary');
  const { modelGroups, matchedAnnotationIds, matchedMetaIds } = buildModelGroups(fields);
  const uncategorizedFields = fields.filter(f => 
    !f.category || f.category === 'uncategorized' || 
    (f.category === 'annotation' && !matchedAnnotationIds.has(f.id)) ||
    (f.category === 'model-meta' && !matchedMetaIds.has(f.id))
  );
  
  // 生成 fields 数组
  const exportFields: ExportField[] = fields.map(f => ({
    id: f.id,
    name: f.name,
    type: f.type,
    componentType: f.type === 'longText' ? 'textarea' : undefined,
    config: {},
  }));
  
  // 生成 layout（未归入容器的独立字段布局）
  const layout: Record<string, { x: number; y: number; w: number; h: number }> = {};
  
  // 生成 containers
  const containers: ExportContainer[] = [];
  
  // ========== 通用布局规则 ==========
  
  // 1. 业务主要容器（左侧，纵向滚动）
  if (primaryFields.length > 0) {
    const primaryFieldLayouts: ContainerFieldLayout[] = primaryFields.map((f, idx) => ({
      fieldId: f.id,
      x: 0,
      y: idx * 2,
      w: INNER_GRID_COLS, // 填满容器宽度
      h: 2,
    }));
    
    containers.push({
      id: 'container-primary',
      name: '业务主要',
      layout: { x: 0, y: 0, w: PRIMARY_CONTAINER_WIDTH, h: 14 },
      fieldIds: primaryFields.map(f => f.id),
      fieldLayouts: primaryFieldLayouts,
      scrollDirection: 'vertical',
      innerLayout: 'column',
      style: { padding: 12, gap: 12, borderRadius: 8 },
    });
  }
  
  // 2. 标注容器（右侧，包含模型分组子容器）- 使用策略生成
  const ANNOTATION_CONTAINER_START_X = primaryFields.length > 0 ? PRIMARY_CONTAINER_WIDTH : 0;
  const ANNOTATION_CONTAINER_WIDTH = primaryFields.length > 0 ? COLS - PRIMARY_CONTAINER_WIDTH : COLS;
  
  if (modelGroups.length > 0) {
    const annotationContainerId = 'container-annotation';
    
    // 使用策略生成子容器布局
    const { containers: childContainers, childContainerIds, childContainerLayouts } = 
      strategy.generateChildContainers(modelGroups, annotationContainerId);
    
    // 添加子容器
    containers.push(...childContainers);
    
    // 创建"标注"父容器
    containers.push({
      id: annotationContainerId,
      name: '标注',
      layout: { x: ANNOTATION_CONTAINER_START_X, y: 0, w: ANNOTATION_CONTAINER_WIDTH, h: 14 },
      fieldIds: [],
      scrollDirection: 'both',
      innerLayout: 'row',
      style: { gap: 12, padding: 12, borderRadius: 8 },
      childContainerIds,
      childContainerLayouts,
    });
  }
  
  // 3. 业务次要容器（底部，横向滚动）
  if (secondaryFields.length > 0) {
    const secondaryFieldLayouts: ContainerFieldLayout[] = secondaryFields.map((f, idx) => ({
      fieldId: f.id,
      x: idx * 6,
      y: 0,
      w: 6,
      h: 2,
    }));
    
    containers.push({
      id: 'container-secondary',
      name: '业务次要',
      layout: { x: 0, y: SECONDARY_Y, w: COLS, h: 3 },
      fieldIds: secondaryFields.map(f => f.id),
      fieldLayouts: secondaryFieldLayouts,
      scrollDirection: 'horizontal',
      innerLayout: 'row',
      style: { padding: 12, gap: 12, borderRadius: 8 },
    });
  }
  
  // 4. 未分类字段（独立布局，放在容器下方）
  if (uncategorizedFields.length > 0) {
    const startY = SECONDARY_Y + (secondaryFields.length > 0 ? 3 : 0);
    uncategorizedFields.forEach((f, idx) => {
      layout[f.id] = {
        x: (idx % 4) * 6,
        y: startY + Math.floor(idx / 4) * 4,
        w: 6,
        h: 4,
      };
    });
  }
  
  // 构建字段分类映射
  const fieldCategoryMap: Record<string, FieldCategory> = {};
  fields.forEach(f => {
    fieldCategoryMap[f.id] = f.category || 'uncategorized';
  });
  
  return {
    fields: exportFields,
    layout,
    containers,
    exportedAt: new Date().toISOString(),
    meta: {
      version: '1.0.0',
      layoutMode,
      fieldCategoryMap,
    },
  };
}
