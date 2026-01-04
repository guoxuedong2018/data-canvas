/**
 * 三栏横向布局策略
 * 
 * 布局规则：模型字段在左侧，标注字段在右侧纵向堆叠
 */

import type {
  ModelGroup,
  ContainerFieldLayout,
  ChildContainerLayout,
  ExportContainer,
} from '@/types/layout';
import type { LayoutStrategy } from '../types';

export class ThreeColumnStrategy implements LayoutStrategy {
  readonly id = 'three-column' as const;
  
  getChildContainerWidth(): number {
    return 21; // 子容器在父容器中的宽度（24列中占 21 列 ≈ 87.5%）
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
   * 横向布局字段排布：模型左侧，标注右侧纵向堆叠
   * 基于 24 列网格：左侧 14 列 (58%)  + 右侧 10 列 (42%)
   * 
   * 边界处理：使用 Set 确保 fieldIds 唯一性
   */
  private generateFieldLayouts(group: ModelGroup): {
    fieldIds: string[];
    fieldLayouts: ContainerFieldLayout[];
  } {
    const fieldIdSet = new Set<string>();
    const fieldLayouts: ContainerFieldLayout[] = [];
    const LEFT_WIDTH = 14;  // 左侧列数（模型 + 附属）
    const RIGHT_WIDTH = 10; // 右侧列数（标注）
    let leftColumnY = 0;
    
    // 1. 模型附属信息字段在顶部左侧
    group.metaFields.forEach((mf) => {
      if (!fieldIdSet.has(mf.id)) {
        fieldIdSet.add(mf.id);
        fieldLayouts.push({
          fieldId: mf.id,
          x: 0,
          y: leftColumnY,
          w: LEFT_WIDTH,
          h: 3,
        });
        leftColumnY += 3;
      }
    });
    
    // 2. 模型字段在左侧（确保唯一）
    const modelHeight = Math.max(18, group.annotationFields.length * 3);
    // 支持同一前缀下多个模型字段
    group.modelFields.forEach(modelField => {
      if (!fieldIdSet.has(modelField.id)) {
        fieldIdSet.add(modelField.id);
        fieldLayouts.push({
          fieldId: modelField.id,
          x: 0,
          y: leftColumnY,
          w: LEFT_WIDTH,
          h: modelHeight,
        });
        leftColumnY += modelHeight;
      }
    });
    
    // 3. 标注字段在右侧纵向堆叠
    let rightColumnY = 0;
    group.annotationFields.forEach((af) => {
      if (!fieldIdSet.has(af.id)) {
        fieldIdSet.add(af.id);
        fieldLayouts.push({
          fieldId: af.id,
          x: LEFT_WIDTH,
          y: rightColumnY,
          w: RIGHT_WIDTH,
          h: 3,
        });
        rightColumnY += 3;
      }
    });
    
    return { fieldIds: Array.from(fieldIdSet), fieldLayouts };
  }
}
