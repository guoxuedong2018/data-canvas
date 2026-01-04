/**
 * 布局生成器通用工具函数
 */

import type {
  FieldCategory,
  LayoutSourceField,
  ModelGroup,
} from '@/types/layout';

// ============================================================================
// 常量
// ============================================================================

/** 网格列数 */
export const COLS = 24;

/** 容器内部默认列数（与 CanvasContainer 中 innerGridCols 默认值保持一致） */
export const INNER_GRID_COLS = 24;

/** 主要字段容器宽度 */
export const PRIMARY_CONTAINER_WIDTH = 6;

/** 次要容器起始 Y 坐标 */
export const SECONDARY_Y = 14;

// ============================================================================
// 模型前缀提取与匹配
// ============================================================================

/**
 * 从模型字段名提取前缀
 * 规则：取下划线前的部分，或字段名的前 3-4 个字符
 * 
 * @example
 * extractPrefixFromModelField("True_Response") // "True"
 * extractPrefixFromModelField("GPT4_Answer") // "GPT4"
 * extractPrefixFromModelField("Model") // "Model"
 */
export function extractPrefixFromModelField(fieldName: string): string {
  // 优先按下划线分割
  const parts = fieldName.split('_');
  if (parts.length > 1 && parts[0].length >= 2) {
    return parts[0];
  }
  // 否则取前 4 个字符
  return fieldName.substring(0, Math.min(4, fieldName.length));
}

/**
 * 判断标注字段是否匹配模型前缀
 * 
 * @example
 * annotationMatchesPrefix("True_Score", "True") // true
 * annotationMatchesPrefix("GPT4_Rating", "True") // false
 */
export function annotationMatchesPrefix(annotationName: string, prefix: string): boolean {
  const lowerName = annotationName.toLowerCase();
  const lowerPrefix = prefix.toLowerCase();
  
  // 直接前缀匹配
  if (lowerName.startsWith(lowerPrefix)) {
    return true;
  }
  
  // 下划线分割后匹配
  const parts = annotationName.split('_');
  if (parts.length > 0 && parts[0].toLowerCase() === lowerPrefix) {
    return true;
  }
  
  return false;
}

// ============================================================================
// 模型分组构建
// ============================================================================

/**
 * 构建模型分组
 * 将模型字段、标注字段、附属信息字段按前缀分组
 * 
 * 边界处理：
 * 1. 同一字段不会同时出现在 model 和 annotation/model-meta 中（避免重复）
 * 2. 已被用作 model 的字段不会参与前缀匹配
 * 3. 无模型字段时返回空分组
 * 
 * @returns 模型分组数组 + 已匹配的标注/附属字段ID集合 + 警告信息
 */
export function buildModelGroups(fields: LayoutSourceField[]): {
  modelGroups: ModelGroup[];
  matchedAnnotationIds: Set<string>;
  matchedMetaIds: Set<string>;
  warnings: string[];
} {
  const warnings: string[] = [];
  const modelFields = fields.filter(f => f.category === 'model');
  
  // 边界：无模型字段，直接返回空
  if (modelFields.length === 0) {
    return {
      modelGroups: [],
      matchedAnnotationIds: new Set(),
      matchedMetaIds: new Set(),
      warnings: [],
    };
  }
  
  // 收集所有 model 字段的 ID，避免它们同时被当作 annotation/meta
  const modelFieldIds = new Set(modelFields.map(f => f.id));
  
  // 只选取真正独立的 annotation/meta 字段（排除已被分类为 model 的字段）
  const annotationFields = fields.filter(f => 
    f.category === 'annotation' && !modelFieldIds.has(f.id)
  );
  const metaFields = fields.filter(f => 
    f.category === 'model-meta' && !modelFieldIds.has(f.id)
  );
  
  const matchedAnnotationIds = new Set<string>();
  const matchedMetaIds = new Set<string>();
  
  // 按前缀分组模型字段，避免生成重复的容器 ID
  const prefixGroups = new Map<string, LayoutSourceField[]>();
  modelFields.forEach(modelField => {
    const prefix = extractPrefixFromModelField(modelField.name);
    if (!prefixGroups.has(prefix)) {
      prefixGroups.set(prefix, []);
    }
    prefixGroups.get(prefix)!.push(modelField);
  });
  
  const modelGroups: ModelGroup[] = Array.from(prefixGroups.entries()).map(([prefix, groupModelFields]) => {
    // 匹配标注字段（排除已匹配的，防止一个字段被多个模型分组引用）
    const matchedAnnotations = annotationFields.filter(af => 
      annotationMatchesPrefix(af.name, prefix) && !matchedAnnotationIds.has(af.id)
    );
    matchedAnnotations.forEach(af => matchedAnnotationIds.add(af.id));
    
    // 匹配模型附属信息字段（如链接）
    const matchedMeta = metaFields.filter(mf => 
      annotationMatchesPrefix(mf.name, prefix) && !matchedMetaIds.has(mf.id)
    );
    matchedMeta.forEach(mf => matchedMetaIds.add(mf.id));
    
    return { 
      prefix, 
      modelFields: groupModelFields, 
      metaFields: matchedMeta, 
      annotationFields: matchedAnnotations 
    };
  });
  
  // 生成警告：检测被重复分类的字段
  fields.forEach(f => {
    if (f.category === 'model' && 
        (annotationFields.some(af => af.id === f.id) || 
         metaFields.some(mf => mf.id === f.id))) {
      warnings.push(`字段 "${f.name}" 同时被分类为模型回复和其他类型，已按模型回复处理`);
    }
  });
  
  return { modelGroups, matchedAnnotationIds, matchedMetaIds, warnings };
}

// ============================================================================
// 字段转换
// ============================================================================

/**
 * 从 Build 模块的字段定义转换为布局源字段
 */
export function convertToLayoutSourceFields(
  fields: Array<{ id: string; name: string; type: string }>,
  categoryMap: Record<string, FieldCategory>
): LayoutSourceField[] {
  return fields.map(f => ({
    id: f.id,
    name: f.name,
    type: f.type,
    category: categoryMap[f.id] || 'uncategorized',
  }));
}

// ============================================================================
// 分类工具
// ============================================================================

/**
 * 获取分类的显示名称
 */
export function getCategoryDisplayName(category: FieldCategory): string {
  const names: Record<FieldCategory, string> = {
    'business-primary': '业务主要',
    'business-secondary': '业务次要',
    'model': '模型回复',
    'model-meta': '模型附属',
    'annotation': '标注字段',
    'uncategorized': '未分类',
  };
  return names[category] || '未分类';
}

/**
 * 获取分类的颜色
 */
export function getCategoryColor(category: FieldCategory): string {
  const colors: Record<FieldCategory, string> = {
    'business-primary': '#3b82f6',    // blue
    'business-secondary': '#8b5cf6',  // violet
    'model': '#10b981',               // emerald
    'model-meta': '#06b6d4',          // cyan
    'annotation': '#f59e0b',          // amber
    'uncategorized': '#6b7280',       // gray
  };
  return colors[category] || '#6b7280';
}

/**
 * 获取所有分类列表
 */
export function getAllCategories(): FieldCategory[] {
  return [
    'business-primary',
    'business-secondary',
    'model',
    'model-meta',
    'annotation',
    'uncategorized',
  ];
}
