/**
 * 布局策略类型定义
 */

import type {
  LayoutMode,
  LayoutSourceField,
  ModelGroup,
  ContainerFieldLayout,
  ChildContainerLayout,
  ExportContainer,
} from '@/types/layout';

// ============================================================================
// 布局上下文 - 传递给策略的数据
// ============================================================================

export interface LayoutContext {
  /** 所有字段 */
  fields: LayoutSourceField[];
  /** 业务主要字段 */
  primaryFields: LayoutSourceField[];
  /** 业务次要字段 */
  secondaryFields: LayoutSourceField[];
  /** 模型分组 */
  modelGroups: ModelGroup[];
  /** 未分类字段 */
  uncategorizedFields: LayoutSourceField[];
  /** 布局模式 */
  layoutMode: LayoutMode;
}

// ============================================================================
// 布局策略接口
// ============================================================================

export interface LayoutStrategy {
  /** 策略ID，对应 LayoutMode */
  readonly id: LayoutMode;
  
  /**
   * 生成子容器布局
   * 根据模型分组生成子容器配置
   */
  generateChildContainers(
    modelGroups: ModelGroup[],
    parentContainerId: string
  ): {
    containers: ExportContainer[];
    childContainerIds: string[];
    childContainerLayouts: ChildContainerLayout[];
  };
  
  /**
   * 获取子容器宽度
   */
  getChildContainerWidth(): number;
  
  /**
   * 获取子容器内部网格列数
   */
  getInnerGridCols(): number;
}

// ============================================================================
// 策略注册表类型
// ============================================================================

export type StrategyRegistry = Map<LayoutMode, LayoutStrategy>;
