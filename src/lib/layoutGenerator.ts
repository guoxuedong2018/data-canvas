/**
 * 布局生成器 - 兼容入口
 * 
 * 为保持向后兼容，从新的模块化目录重导出
 * 新代码建议直接使用 '@/lib/layout' 导入
 * 
 * @deprecated 请改用 '@/lib/layout' 导入
 */

export {
  // 主生成器
  generateCanvasLayoutExport,
  // 工具函数
  COLS,
  PRIMARY_CONTAINER_WIDTH,
  extractPrefixFromModelField,
  annotationMatchesPrefix,
  buildModelGroups,
  convertToLayoutSourceFields,
  getCategoryDisplayName,
  getCategoryColor,
  getAllCategories,
  // 策略相关
  getLayoutStrategy,
  getAllStrategies,
} from './layout';
