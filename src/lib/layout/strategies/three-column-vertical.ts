/**
 * 三栏纵向布局策略
 * 
 * 布局规则：模型字段顶部(1200px) → 标注字段纵向排列 → 附属底部
 */

import type {
  ModelGroup,
  ContainerFieldLayout,
  ChildContainerLayout,
  ExportContainer,
} from '@/types/layout';
import type { LayoutStrategy } from '../types';

export class ThreeColumnVerticalStrategy implements LayoutStrategy {
  readonly id = 'three-column-vertical' as const;
  
  getChildContainerWidth(): number {
    return 12; // 子容器在父容器中的宽度（24列中占 12 列 = 50%）
  }
  
  getInnerGridCols(): number {
    return 24; // 子容器内部统一使用 24 列网格
  }
  
  generateChildContainers(
    modelGroups: ModelGroup[],
    parentContainerId: string
  ): {
    containers: ExportContainer[];
    childContainerIds: string[];
    childContainerLayouts: ChildContainerLayout[];
  } {
    const containers: ExportContainer[] = [];
    const childContainerIds: string[] = [];
    const childContainerLayouts: ChildContainerLayout[] = [];
    
    const CHILD_WIDTH = this.getChildContainerWidth();
    
    modelGroups.forEach((group, groupIdx) => {
      const childId = `container-model-${group.prefix}`;
      childContainerIds.push(childId);
      
      // 子容器在父容器内的布局
      childContainerLayouts.push({
        containerId: childId,
        x: groupIdx * CHILD_WIDTH,
        y: 0,
        w: CHILD_WIDTH,
        h: 14,
      });
      
      // 生成子容器内字段布局
      const { fieldIds, fieldLayouts } = this.generateFieldLayouts(group);
      
      // 创建子容器
      containers.push({
        id: childId,
        name: group.prefix,
        layout: { x: 0, y: 0, w: 6, h: 3 }, // 被 childContainerLayouts 覆盖
        fieldIds,
        fieldLayouts,
        scrollDirection: 'vertical',
        innerLayout: 'column',
        style: { gap: 8, padding: 8, borderRadius: 6 },
        parentContainerId,
      });
    });
    
    return { containers, childContainerIds, childContainerLayouts };
  }
  
  /**
   * 纵向布局字段排布：模型顶部 → 标注中间 → 附属底部
   * 所有字段基于 24 列网格，w=24 表示满宽
   * 
   * 边界处理：使用 Set 确保 fieldIds 唯一性
   */
  private generateFieldLayouts(group: ModelGroup): {
    fieldIds: string[];
    fieldLayouts: ContainerFieldLayout[];
  } {
    const fieldIdSet = new Set<string>();
    const fieldLayouts: ContainerFieldLayout[] = [];
    const FULL_WIDTH = 24; // 满宽 = 24 列
    let currentY = 0;
    
    // 1. 模型字段在顶部（至少1200px ≈ 20个单位高度）
    const MODEL_MIN_HEIGHT = 20;
    // 支持同一前缀下多个模型字段
    group.modelFields.forEach(modelField => {
      if (!fieldIdSet.has(modelField.id)) {
        fieldIdSet.add(modelField.id);
        fieldLayouts.push({
          fieldId: modelField.id,
          x: 0,
          y: currentY,
          w: FULL_WIDTH,
          h: MODEL_MIN_HEIGHT,
        });
        currentY += MODEL_MIN_HEIGHT;
      }
    });
    
    // 2. 标注字段在中间纵向排列（满宽）
    const annotationFieldHeight = 3;
    group.annotationFields.forEach((af) => {
      if (!fieldIdSet.has(af.id)) {
        fieldIdSet.add(af.id);
        fieldLayouts.push({
          fieldId: af.id,
          x: 0,
          y: currentY,
          w: FULL_WIDTH,
          h: annotationFieldHeight,
        });
        currentY += annotationFieldHeight;
      }
    });
    
    // 3. 模型附属字段在底部纵向排列
    group.metaFields.forEach((mf) => {
      if (!fieldIdSet.has(mf.id)) {
        fieldIdSet.add(mf.id);
        fieldLayouts.push({
          fieldId: mf.id,
          x: 0,
          y: currentY,
          w: FULL_WIDTH,
          h: 3,
        });
        currentY += 3;
      }
    });
    
    return { fieldIds: Array.from(fieldIdSet), fieldLayouts };
  }
}
