/**
 * 布局生成器模块导出入口
 * 
 * 目录结构：
 * - types.ts: 策略接口定义
 * - utils.ts: 通用工具函数
 * - generator.ts: 主生成器
 * - strategies/: 布局策略实现
 */

// 主生成器
export { generateCanvasLayoutExport } from './generator';

// 工具函数
export {
  COLS,
  INNER_GRID_COLS,
  PRIMARY_CONTAINER_WIDTH,
  SECONDARY_Y,
  extractPrefixFromModelField,
  annotationMatchesPrefix,
  buildModelGroups,
  convertToLayoutSourceFields,
  getCategoryDisplayName,
  getCategoryColor,
  getAllCategories,
} from './utils';

// 策略相关
export {
  getLayoutStrategy,
  getAllStrategies,
  hasStrategy,
  ThreeColumnStrategy,
  ThreeColumnVerticalStrategy,
} from './strategies';

// 类型
export type { LayoutStrategy, LayoutContext, StrategyRegistry } from './types';
