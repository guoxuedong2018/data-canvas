'use client';

import { useState, useMemo, useCallback } from 'react';
import { 
  Sheet, 
  SheetContent, 
  SheetHeader, 
  SheetTitle, 
  SheetFooter 
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChevronRight, ChevronLeft, Check, Layers, ArrowRightLeft, Eye, Settings2, LayoutList, Rows3, Info, Sparkles } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FieldConfigPanel } from '@/components/FieldConfigPanel';
import { notify } from '@/lib/notify';
import { cn } from '@/lib/utils';
import {
  generateCanvasLayoutExport,
  convertToLayoutSourceFields,
  getCategoryDisplayName,
  getCategoryColor,
  getAllCategories,
  buildModelGroups,
} from '@/lib/layoutGenerator';
import type { 
  FieldCategory, 
  LayoutMode, 
  FieldCategoryMap,
  LayoutSourceField,
  CanvasLayoutExport,
} from '@/types/layout';
import type { FieldDefinition } from '@/types';
import { LAYOUT_MODES } from '@/types/layout';

interface LayoutGeneratorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fields: FieldDefinition[];
  /** 保存的字段分类映射（从 localStorage 恢复） */
  savedCategoryMap?: FieldCategoryMap;
  /** 保存的布局模式 */
  savedLayoutMode?: LayoutMode;
  /** 应用生成的布局 */
  onApplyLayout: (layoutData: CanvasLayoutExport) => void;
  /** 保存字段分类映射（用于持久化） */
  onSaveCategoryMap?: (categoryMap: FieldCategoryMap) => void;
  /** 保存布局模式 */
  onSaveLayoutMode?: (layoutMode: LayoutMode) => void;
}

/** 分类顺序（不包含 model，model 在 Step1 单独处理） */
const CATEGORY_ORDER: FieldCategory[] = [
  'business-primary',
  'business-secondary',
  'model',
  'model-meta',
  'annotation',
  'uncategorized',
];

/** Step2 的分类顺序（排除 model） */
const STEP2_CATEGORY_ORDER: FieldCategory[] = [
  'business-primary',
  'business-secondary',
  'model-meta',
  'annotation',
  'uncategorized',
];

export function LayoutGeneratorSheet({
  open,
  onOpenChange,
  fields,
  savedCategoryMap = {},
  savedLayoutMode = 'three-column',
  onApplyLayout,
  onSaveCategoryMap,
  onSaveLayoutMode,
}: LayoutGeneratorSheetProps) {
  // 字段分类状态
  const [categoryMap, setCategoryMap] = useState<FieldCategoryMap>(() => {
    // 初始化：使用已保存的分类，未分类的字段默认为 uncategorized
    const map: FieldCategoryMap = {};
    fields.forEach(f => {
      map[f.id] = savedCategoryMap[f.id] || 'uncategorized';
    });
    return map;
  });

  // 布局模式 - 使用保存的值初始化
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(savedLayoutMode);

  // 当前步骤（1: 选择模型字段, 2: 分类其他字段）
  // 初始值根据初始布局模式的 requiresModelGrouping 决定
  const [currentStep, setCurrentStep] = useState<1 | 2>(() => {
    const initialMode = LAYOUT_MODES.find(m => m.id === savedLayoutMode);
    return initialMode?.requiresModelGrouping ? 1 : 2;
  });
  
  // 切换布局模式时，自动调整 currentStep
  const handleLayoutModeChange = (newMode: LayoutMode) => {
    setLayoutMode(newMode);
    const modeConfig = LAYOUT_MODES.find(m => m.id === newMode);
    if (modeConfig) {
      // 如果新模式不需要模型分组，跳到 Step 2
      // 如果需要模型分组，重置到 Step 1
      setCurrentStep(modeConfig.requiresModelGrouping ? 1 : 2);
    }
  };

  // 当前选中的字段（用于穿梭操作）
  const [selectedFieldIds, setSelectedFieldIds] = useState<Set<string>>(new Set());

  // 当前活跃的分类面板
  const [activeCategory, setActiveCategory] = useState<FieldCategory>('uncategorized');

  // 预览标签
  const [previewTab, setPreviewTab] = useState<'structure' | 'json'>('structure');

  // 字段配置弹窗状态
  const [configFieldId, setConfigFieldId] = useState<string | null>(null);

  // 当前布局模式配置
  const currentModeConfig = useMemo(() => 
    LAYOUT_MODES.find(m => m.id === layoutMode) || LAYOUT_MODES[0],
    [layoutMode]
  );

  // 是否需要模型分组（决定是否显示 Step 引导）
  const requiresModelGrouping = currentModeConfig.requiresModelGrouping;

  // 按分类分组的字段
  const fieldsByCategory = useMemo(() => {
    const result: Record<FieldCategory, FieldDefinition[]> = {
      'business-primary': [],
      'business-secondary': [],
      'model': [],
      'model-meta': [],
      'annotation': [],
      'uncategorized': [],
    };
    fields.forEach(f => {
      const cat = categoryMap[f.id] || 'uncategorized';
      result[cat].push(f);
    });
    return result;
  }, [fields, categoryMap]);

  // 生成布局数据
  const layoutExport = useMemo(() => {
    const sourceFields = convertToLayoutSourceFields(fields, categoryMap);
    return generateCanvasLayoutExport(sourceFields, layoutMode);
  }, [fields, categoryMap, layoutMode]);

  // 模型分组预览（包含警告信息）
  const modelGroupsPreview = useMemo(() => {
    const sourceFields = convertToLayoutSourceFields(fields, categoryMap);
    return buildModelGroups(sourceFields);
  }, [fields, categoryMap]);

  // 检测潜在的分类冲突
  const categoryWarnings = useMemo(() => {
    const warnings: string[] = [];
    const modelFieldIds = new Set(
      fields.filter(f => categoryMap[f.id] === 'model').map(f => f.id)
    );
    
    // 检测同一字段被分配到多个互斥分类
    fields.forEach(f => {
      const cat = categoryMap[f.id];
      if (cat === 'annotation' || cat === 'model-meta') {
        if (modelFieldIds.has(f.id)) {
          warnings.push(`"${f.name}" 被同时分类为模型回复和${cat === 'annotation' ? '标注' : '附属'}，将按模型回复处理`);
        }
      }
    });
    
    // 检测没有模型字段时的标注字段
    if (modelFieldIds.size === 0) {
      const annotationCount = fields.filter(f => categoryMap[f.id] === 'annotation').length;
      const metaCount = fields.filter(f => categoryMap[f.id] === 'model-meta').length;
      if (annotationCount > 0 || metaCount > 0) {
        warnings.push(`未设置模型回复字段，${annotationCount + metaCount} 个标注/附属字段将无法自动聚合`);
      }
    }
    
    // 添加 buildModelGroups 返回的警告
    return [...warnings, ...modelGroupsPreview.warnings];
  }, [fields, categoryMap, modelGroupsPreview.warnings]);

  // 处理字段选择
  const handleFieldSelect = useCallback((fieldId: string, selected: boolean) => {
    setSelectedFieldIds(prev => {
      const next = new Set(prev);
      if (selected) {
        next.add(fieldId);
      } else {
        next.delete(fieldId);
      }
      return next;
    });
  }, []);

  // 处理全选/取消全选
  const handleSelectAll = useCallback((category: FieldCategory, selected: boolean) => {
    const categoryFields = fieldsByCategory[category];
    setSelectedFieldIds(prev => {
      const next = new Set(prev);
      categoryFields.forEach(f => {
        if (selected) {
          next.add(f.id);
        } else {
          next.delete(f.id);
        }
      });
      return next;
    });
  }, [fieldsByCategory]);

  // 移动选中字段到目标分类
  const handleMoveToCategory = useCallback((targetCategory: FieldCategory) => {
    if (selectedFieldIds.size === 0) {
      notify.info('请先选择要移动的字段');
      return;
    }
    setCategoryMap(prev => {
      const next = { ...prev };
      selectedFieldIds.forEach(id => {
        next[id] = targetCategory;
      });
      return next;
    });
    setSelectedFieldIds(new Set());
  }, [selectedFieldIds]);

  // 应用布局
  const handleApply = useCallback(() => {
    onApplyLayout(layoutExport);
    // 保存分类映射
    if (onSaveCategoryMap) {
      onSaveCategoryMap(categoryMap);
    }
    // 保存布局模式
    if (onSaveLayoutMode) {
      onSaveLayoutMode(layoutMode);
    }
    notify.success('布局已更新');
    onOpenChange(false);
  }, [layoutExport, categoryMap, layoutMode, onApplyLayout, onSaveCategoryMap, onSaveLayoutMode, onOpenChange]);

  // 渲染字段列表项
  const renderFieldItem = (field: FieldDefinition, category: FieldCategory) => {
    const isSelected = selectedFieldIds.has(field.id);
    const isConfigOpen = configFieldId === field.id;
    
    return (
      <div
        key={field.id}
        className={cn(
          'flex items-center gap-2 px-3 py-2 rounded-md transition-colors',
          isSelected 
            ? 'bg-blue-100 dark:bg-blue-900/30 border border-blue-300 dark:border-blue-700' 
            : 'hover:bg-gray-100 dark:hover:bg-gray-800 border border-transparent'
        )}
      >
        {/* 选择框 */}
        <div 
          onClick={() => handleFieldSelect(field.id, !isSelected)}
          className={cn(
            'w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 cursor-pointer',
            isSelected 
              ? 'bg-blue-500 border-blue-500 text-white' 
              : 'border-gray-300 dark:border-gray-600'
          )}
        >
          {isSelected && <Check className="w-3 h-3" />}
        </div>
        
        {/* 字段名称 - 点击选择 */}
        <span 
          className="text-sm truncate flex-1 cursor-pointer"
          onClick={() => handleFieldSelect(field.id, !isSelected)}
        >
          {field.name}
        </span>
        
        {/* 属性配置按钮 */}
        <Popover open={isConfigOpen} onOpenChange={(open) => setConfigFieldId(open ? field.id : null)}>
          <PopoverTrigger asChild>
            <Button
              variant={isConfigOpen ? "default" : "ghost"}
              size="sm"
              className={cn(
                "h-6 px-2 text-xs gap-1",
                isConfigOpen 
                  ? "bg-red-500 hover:bg-red-600 text-white" 
                  : "text-gray-500 hover:text-gray-700"
              )}
              onClick={(e) => e.stopPropagation()}
            >
              <Settings2 className="w-3 h-3" />
              属性配置
            </Button>
          </PopoverTrigger>
          <PopoverContent 
            side="left" 
            align="start"
            className="w-[400px] max-h-[80vh] overflow-auto p-0"
            onInteractOutside={(e) => {
              // 阻止全屏编辑器弹窗触发关闭
              const target = e.target as HTMLElement;
              if (target.closest('[data-fullscreen-editor]') || target.closest('.fixed.inset-0')) {
                e.preventDefault();
              }
            }}
            onPointerDownOutside={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest('[data-fullscreen-editor]') || target.closest('.fixed.inset-0')) {
                e.preventDefault();
              }
            }}
          >
            <FieldConfigPanel
              fieldId={field.id}
              onClose={() => setConfigFieldId(null)}
            />
          </PopoverContent>
        </Popover>
        
        {/* 字段类型标签 */}
        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5">
          {field.type}
        </Badge>
      </div>
    );
  };

  // 渲染分类面板
  const renderCategoryPanel = (category: FieldCategory) => {
    const categoryFields = fieldsByCategory[category];
    const selectedCount = categoryFields.filter(f => selectedFieldIds.has(f.id)).length;
    const isAllSelected = categoryFields.length > 0 && selectedCount === categoryFields.length;

    return (
      <div className="flex flex-col h-full">
        {/* 分类标题 */}
        <div 
          className="flex items-center justify-between px-3 py-2 border-b"
          style={{ borderLeftColor: getCategoryColor(category), borderLeftWidth: 3 }}
        >
          <div className="flex items-center gap-2">
            <span className="font-medium text-sm">{getCategoryDisplayName(category)}</span>
            <Badge variant="secondary" className="text-xs">
              {categoryFields.length}
            </Badge>
          </div>
          {categoryFields.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 text-xs"
              onClick={() => handleSelectAll(category, !isAllSelected)}
            >
              {isAllSelected ? '取消全选' : '全选'}
            </Button>
          )}
        </div>

        {/* 字段列表 */}
        <ScrollArea className="flex-1">
          <div className="p-2 space-y-1">
            {categoryFields.length === 0 ? (
              <div className="text-center text-gray-400 text-sm py-4">
                暂无字段
              </div>
            ) : (
              categoryFields.map(f => renderFieldItem(f, category))
            )}
          </div>
        </ScrollArea>
      </div>
    );
  };

  // 渲染布局模式选择（独立区域，始终显示）
  const renderLayoutModeSelector = () => (
    <div className="p-4 border-b bg-gray-50/50 dark:bg-gray-800/50">
      <div className="font-medium mb-3 flex items-center gap-2">
        <Layers className="w-4 h-4 text-blue-500" />
        选择布局模式
      </div>
      <div className="grid grid-cols-2 gap-2">
        {LAYOUT_MODES.filter(m => m.enabled).map(mode => (
          <button
            key={mode.id}
            onClick={() => handleLayoutModeChange(mode.id)}
            className={cn(
              'p-3 rounded-lg border text-left text-sm transition-all',
              layoutMode === mode.id
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 ring-2 ring-blue-500/20'
                : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
            )}
          >
            <div className="flex items-center gap-2 mb-1">
              {mode.id === 'three-column' && <LayoutList className="w-4 h-4 text-blue-500" />}
              {mode.id === 'three-column-vertical' && <Rows3 className="w-4 h-4 text-blue-500" />}
              <span className="font-medium">{mode.name}</span>
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {mode.description}
            </div>
          </button>
        ))}
      </div>
    </div>
  );

  // 渲染模型字段选择内容（仅当 requiresModelGrouping 时的 Step 1）
  const renderModelFieldSelectionContent = () => {
    const modelFields = fieldsByCategory['model'];
    const nonModelFields = fields.filter(f => categoryMap[f.id] !== 'model');
    
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="p-4 border-b bg-emerald-50/50 dark:bg-emerald-900/10">
          <div className="font-medium mb-2 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-500" />
            选择模型回复字段
          </div>
          {/* 提示信息 */}
          <div className="space-y-2">
            <div className="flex items-start gap-2 p-2 bg-white dark:bg-gray-800 rounded-md border border-gray-200 dark:border-gray-700">
              <Info className="w-4 h-4 text-gray-500 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-gray-600 dark:text-gray-400">
                {currentModeConfig.modelFieldHint}
                <p>
                  <a href="https://alidocs.dingtalk.com/i/nodes/R1zknDm0WR6XzZ4LtBeln11BWBQEx5rG" target="_blank" rel="noopener noreferrer" style={{ color: '#3b82f6' }}>
                  查看详细说明与示例
                  </a>
                </p>
              </div>
            </div>
            {/* 红色警示提示 */}
            <div className="flex items-start gap-2 p-2 bg-red-50 dark:bg-red-900/20 rounded-md border border-red-200 dark:border-red-800">
              <span className="text-red-500 flex-shrink-0">⚠️</span>
              <div className="text-xs text-red-600 dark:text-red-400 space-y-1">
                <p><strong>命名规则：</strong>模型字段名必须是待聚合字段的<strong>前缀</strong></p>
                <p className="text-red-500 dark:text-red-300">
                  例如：选择 <code className="bg-red-100 dark:bg-red-900 px-1 rounded">ModelA</code> 作为模型字段，将自动聚合 <code className="bg-red-100 dark:bg-red-900 px-1 rounded">ModelA_打分</code>、<code className="bg-red-100 dark:bg-red-900 px-1 rounded">ModelA_问题标签</code> 等字段
                </p>
              </div>
            </div>
          </div>
        </div>
        
        {/* 双栏布局：左侧待选，右侧已选 */}
        <div className="flex-1 flex overflow-hidden">
          {/* 左侧：待选字段 */}
          <div className="flex-1 flex flex-col border-r">
            <div className="px-3 py-2 border-b bg-gray-50 dark:bg-gray-800 text-xs text-gray-500">
              待选字段 ({nonModelFields.length})
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2 space-y-1">
                {nonModelFields.map(field => (
                  <div
                    key={field.id}
                    className="flex items-center gap-2 px-3 py-2 rounded-md hover:bg-emerald-50 dark:hover:bg-emerald-900/20 border border-transparent hover:border-emerald-200 dark:hover:border-emerald-800 transition-colors group"
                  >
                    {/* 点击字段名添加到模型字段 */}
                    <span 
                      className="text-sm flex-1 truncate cursor-pointer"
                      onClick={() => {
                        setCategoryMap(prev => ({ ...prev, [field.id]: 'model' }));
                      }}
                    >
                      {field.name}
                    </span>
                    {/* 属性配置按钮 */}
                    <Popover 
                      open={configFieldId === field.id} 
                      onOpenChange={(open) => setConfigFieldId(open ? field.id : null)}
                    >
                      <PopoverTrigger asChild>
                        <Button
                          variant={configFieldId === field.id ? "default" : "ghost"}
                          size="sm"
                          className={cn(
                            "h-6 px-1.5 text-xs gap-1 transition-opacity",
                            configFieldId === field.id 
                              ? "bg-red-500 hover:bg-red-600 text-white opacity-100" 
                              : "opacity-0 group-hover:opacity-100 text-gray-500 hover:text-gray-700"
                          )}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Settings2 className="w-3 h-3" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent 
                        side="left" 
                        align="start"
                        className="w-[400px] max-h-[80vh] overflow-auto p-0"
                        onInteractOutside={(e) => {
                          const target = e.target as HTMLElement;
                          if (target.closest('[data-fullscreen-editor]') || target.closest('.fixed.inset-0')) {
                            e.preventDefault();
                          }
                        }}
                        onPointerDownOutside={(e) => {
                          const target = e.target as HTMLElement;
                          if (target.closest('[data-fullscreen-editor]') || target.closest('.fixed.inset-0')) {
                            e.preventDefault();
                          }
                        }}
                      >
                        <FieldConfigPanel
                          fieldId={field.id}
                          onClose={() => setConfigFieldId(null)}
                        />
                      </PopoverContent>
                    </Popover>
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5">
                      {field.type}
                    </Badge>
                    <ChevronRight 
                      className="w-4 h-4 text-gray-400 cursor-pointer hover:text-emerald-500" 
                      onClick={() => {
                        setCategoryMap(prev => ({ ...prev, [field.id]: 'model' }));
                      }}
                    />
                  </div>
                ))}
                {nonModelFields.length === 0 && (
                  <div className="text-center text-gray-400 text-sm py-8">
                    所有字段都已选为模型字段
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>
          
          {/* 右侧：已选模型字段 */}
          <div className="w-[260px] flex flex-col bg-emerald-50/30 dark:bg-emerald-900/10">
            <div className="px-3 py-2 border-b bg-emerald-100/50 dark:bg-emerald-900/30 text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              已选模型字段 ({modelFields.length})
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2 space-y-1">
                {modelFields.map(field => (
                  <div
                    key={field.id}
                    className="flex items-center gap-2 px-3 py-2 rounded-md bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-700 group"
                  >
                    <span className="text-sm flex-1 truncate font-medium text-emerald-700 dark:text-emerald-400">
                      {field.name}
                    </span>
                    {/* 属性配置按钮 */}
                    <Popover 
                      open={configFieldId === field.id} 
                      onOpenChange={(open) => setConfigFieldId(open ? field.id : null)}
                    >
                      <PopoverTrigger asChild>
                        <Button
                          variant={configFieldId === field.id ? "default" : "ghost"}
                          size="sm"
                          className={cn(
                            "h-6 px-1.5 text-xs gap-1 transition-opacity",
                            configFieldId === field.id 
                              ? "bg-red-500 hover:bg-red-600 text-white opacity-100" 
                              : "opacity-0 group-hover:opacity-100 text-gray-500 hover:text-gray-700"
                          )}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Settings2 className="w-3 h-3" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent 
                        side="left" 
                        align="start"
                        className="w-[400px] max-h-[80vh] overflow-auto p-0"
                        onInteractOutside={(e) => {
                          const target = e.target as HTMLElement;
                          if (target.closest('[data-fullscreen-editor]') || target.closest('.fixed.inset-0')) {
                            e.preventDefault();
                          }
                        }}
                        onPointerDownOutside={(e) => {
                          const target = e.target as HTMLElement;
                          if (target.closest('[data-fullscreen-editor]') || target.closest('.fixed.inset-0')) {
                            e.preventDefault();
                          }
                        }}
                      >
                        <FieldConfigPanel
                          fieldId={field.id}
                          onClose={() => setConfigFieldId(null)}
                        />
                      </PopoverContent>
                    </Popover>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0 text-gray-400 hover:text-red-500"
                      onClick={() => {
                        setCategoryMap(prev => ({ ...prev, [field.id]: 'uncategorized' }));
                      }}
                    >
                      ×
                    </Button>
                  </div>
                ))}
                {modelFields.length === 0 && (
                  <div className="text-center text-gray-400 text-sm py-8">
                    点击左侧字段添加
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>
        </div>
      </div>
    );
  };

  // 渲染 Step 1 内容（根据 requiresModelGrouping 决定显示什么）
  const renderStep1Content = () => {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* 布局模式选择 - 独立顶部区域 */}
        {renderLayoutModeSelector()}

        {/* 模型字段选择（仅当布局需要模型聚合时显示） */}
        {requiresModelGrouping && renderModelFieldSelectionContent()}
      </div>
    );
  };

  // 渲染 Step 2：分类其他字段
  const renderStep2Content = () => {
    // 获取当前应该显示的分类（排除 model）
    const displayCategories = requiresModelGrouping ? STEP2_CATEGORY_ORDER : CATEGORY_ORDER;
    const displayActiveCategory = activeCategory === 'model' ? 'uncategorized' : activeCategory;
    
    return (
      <div className="flex-1 flex flex-col border-r overflow-hidden">
        {/* 如果不需要模型分组，在 Step2 顶部也显示布局模式选择 */}
        {!requiresModelGrouping && renderLayoutModeSelector()}
        
        {/* 分类选择标签 */}
        <div className="flex border-b">
          {displayCategories.map(cat => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={cn(
                'flex-1 py-2 px-2 text-xs font-medium transition-colors relative',
                displayActiveCategory === cat 
                  ? 'text-gray-900 dark:text-gray-100' 
                  : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'
              )}
            >
              <span className="truncate block">{getCategoryDisplayName(cat)}</span>
              <Badge 
                variant="secondary" 
                className="ml-1 text-[10px] px-1 py-0 h-4"
              >
                {fieldsByCategory[cat].length}
              </Badge>
              {displayActiveCategory === cat && (
                <div 
                  className="absolute bottom-0 left-0 right-0 h-0.5" 
                  style={{ backgroundColor: getCategoryColor(cat) }}
                />
              )}
            </button>
          ))}
        </div>

        {/* 当前分类的字段列表 */}
        <div className="flex-1 overflow-hidden">
          {renderCategoryPanel(displayActiveCategory)}
        </div>

        {/* 操作按钮区 */}
        {selectedFieldIds.size > 0 && (
          <div className="border-t p-3 bg-gray-50 dark:bg-gray-900">
            <div className="text-xs text-gray-500 mb-2">
              已选择 {selectedFieldIds.size} 个字段，移动到：
            </div>
            <div className="flex flex-wrap gap-1">
              {displayCategories
                .filter(cat => cat !== displayActiveCategory)
                .map(cat => (
                  <Button
                    key={cat}
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1"
                    onClick={() => handleMoveToCategory(cat)}
                  >
                    <ChevronRight className="w-3 h-3" />
                    {getCategoryDisplayName(cat)}
                  </Button>
                ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  // 渲染预览区域
  const renderPreviewPanel = () => (
    <div className="w-[320px] flex flex-col bg-gray-50 dark:bg-gray-900">
      <Tabs value={previewTab} onValueChange={(v) => setPreviewTab(v as 'structure' | 'json')} className="flex flex-col h-full">
        <TabsList className="mx-3 mt-3">
          <TabsTrigger value="structure" className="flex-1 gap-1">
            <Eye className="w-3 h-3" />
            结构预览
          </TabsTrigger>
          <TabsTrigger value="json" className="flex-1 gap-1">
            <ArrowRightLeft className="w-3 h-3" />
            JSON
          </TabsTrigger>
        </TabsList>

        <TabsContent value="structure" className="flex-1 overflow-hidden m-0 p-3">
          <ScrollArea className="h-full">
            <div className="space-y-3 text-sm">
              {/* 警告提示 */}
              {categoryWarnings.length > 0 && (
                <div className="p-3 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-200 dark:border-amber-800">
                  <div className="font-medium mb-2 flex items-center gap-2 text-amber-700 dark:text-amber-400">
                    <div className="w-2 h-2 rounded-full bg-amber-500" />
                    配置提示
                  </div>
                  <div className="space-y-1">
                    {categoryWarnings.map((warning, idx) => (
                      <div key={idx} className="text-xs text-amber-600 dark:text-amber-400">
                        ⚠️ {warning}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 容器结构 */}
              <div className="p-3 bg-white dark:bg-gray-800 rounded-lg border">
                <div className="font-medium mb-2 flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-green-500" />
                  容器结构
                </div>
                <div className="space-y-2">
                  {layoutExport.containers
                    .filter(c => !c.parentContainerId)
                    .map(container => (
                      <div key={container.id} className="text-gray-600 dark:text-gray-400">
                        <div className="flex items-center gap-1">
                          <span>📦</span>
                          <span className="font-medium">{container.name}</span>
                          <span className="text-xs text-gray-400">
                            ({container.layout.w}×{container.layout.h})
                          </span>
                        </div>
                        {/* 子容器 */}
                        {container.childContainerIds && container.childContainerIds.length > 0 && (
                          <div className="ml-4 mt-1 space-y-1">
                            {[...new Set(container.childContainerIds)].map((childId, idx) => {
                              const child = layoutExport.containers.find(c => c.id === childId);
                              return child ? (
                                <div key={`${childId}-${idx}`} className="flex items-center gap-1 text-xs">
                                  <span>└ 📁</span>
                                  <span>{child.name}</span>
                                  <span className="text-gray-400">
                                    ({child.fieldIds.length} 字段)
                                  </span>
                                </div>
                              ) : null;
                            })}
                          </div>
                        )}
                        {/* 直接字段 */}
                        {container.fieldIds.length > 0 && !container.childContainerIds?.length && (
                          <div className="ml-4 text-xs text-gray-400">
                            {container.fieldIds.length} 个字段
                          </div>
                        )}
                      </div>
                    ))}
                  {layoutExport.containers.length === 0 && (
                    <div className="text-xs text-gray-400">暂无容器</div>
                  )}
                </div>
              </div>

              {/* 模型分组 */}
              {modelGroupsPreview.modelGroups.length > 0 && (
                <div className="p-3 bg-white dark:bg-gray-800 rounded-lg border">
                  <div className="font-medium mb-2 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-500" />
                    模型分组 ({modelGroupsPreview.modelGroups.length})
                  </div>
                  <div className="space-y-2">
                    {modelGroupsPreview.modelGroups.map(group => (
                      <div key={group.prefix} className="text-gray-600 dark:text-gray-400 p-2 bg-gray-50 dark:bg-gray-700 rounded">
                        <div className="font-medium text-xs text-emerald-600 dark:text-emerald-400">{group.prefix}</div>
                        <div className="text-xs ml-2 space-y-0.5 mt-1">
                          <div>📄 {group.modelFields.map(f => f.name).join(', ')}</div>
                          {group.metaFields.length > 0 && (
                            <div className="text-gray-400">🔗 {group.metaFields.map(f => f.name).join(', ')}</div>
                          )}
                          {group.annotationFields.length > 0 && (
                            <div className="text-gray-400">✏️ {group.annotationFields.map(f => f.name).join(', ')}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 独立字段 */}
              {Object.keys(layoutExport.layout).length > 0 && (
                <div className="p-3 bg-white dark:bg-gray-800 rounded-lg border">
                  <div className="font-medium mb-2 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-gray-500" />
                    独立字段
                  </div>
                  <div className="text-xs text-gray-400">
                    {Object.keys(layoutExport.layout).length} 个未分类字段
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="json" className="flex-1 overflow-hidden m-0 p-3">
          <ScrollArea className="h-full">
            <pre className="text-xs bg-gray-900 text-gray-100 p-3 rounded-lg overflow-x-auto">
              {JSON.stringify(layoutExport, null, 2)}
            </pre>
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  );

  // 判断是否可以进入下一步
  const canProceedToStep2 = !requiresModelGrouping || fieldsByCategory['model'].length > 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent 
        side="right" 
        className="w-[900px] sm:max-w-[900px] p-0 flex flex-col"
      >
        <SheetHeader className="px-6 py-4 border-b">
          <SheetTitle className="flex items-center gap-2">
            <Layers className="w-5 h-5" />
            布局生成器
          </SheetTitle>
          {/* 统一使用 div 保持一致的间距和样式 */}
          <div className="flex items-center gap-4 mt-2 text-sm text-muted-foreground h-6">
            {requiresModelGrouping ? (
              // Step 指示器
              <>
                <div className="flex items-center gap-2">
                  <span className={cn(
                    'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-colors',
                    currentStep === 1 
                      ? 'bg-blue-500 text-white' 
                      : 'bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-400'
                  )}>
                    {currentStep > 1 ? <Check className="w-4 h-4" /> : '1'}
                  </span>
                  <span className={cn('text-xs', currentStep === 1 ? 'text-gray-900 dark:text-gray-100' : 'text-gray-500')}>
                    选择模型字段
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-gray-300" />
                <div className="flex items-center gap-2">
                  <span className={cn(
                    'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-colors',
                    currentStep === 2 
                      ? 'bg-blue-500 text-white' 
                      : 'bg-gray-200 text-gray-500 dark:bg-gray-700 dark:text-gray-400'
                  )}>
                    2
                  </span>
                  <span className={cn('text-xs', currentStep === 2 ? 'text-gray-900 dark:text-gray-100' : 'text-gray-500')}>
                    分类其他字段
                  </span>
                </div>
              </>
            ) : (
              // 无 Step 时的描述文字，保持相同高度
              <span className="text-xs text-gray-500">
                选择布局模式，将字段分类到不同区域
              </span>
            )}
          </div>
        </SheetHeader>

        <div className="flex-1 flex overflow-hidden">
          {/* 左侧内容区 */}
          {requiresModelGrouping ? (
            currentStep === 1 ? renderStep1Content() : renderStep2Content()
          ) : (
            renderStep2Content()
          )}
          
          {/* 右侧预览区 */}
          {renderPreviewPanel()}
        </div>

        <SheetFooter className="px-6 py-4 border-t">
          <div className="flex justify-between w-full">
            <div>
              {requiresModelGrouping && currentStep === 2 && (
                <Button variant="outline" onClick={() => setCurrentStep(1)} className="gap-1">
                  <ChevronLeft className="w-4 h-4" />
                  上一步
                </Button>
              )}
              {!requiresModelGrouping && (
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  取消
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              {requiresModelGrouping && currentStep === 1 && (
                <>
                  <Button variant="outline" onClick={() => onOpenChange(false)}>
                    取消
                  </Button>
                  <Button 
                    onClick={() => setCurrentStep(2)} 
                    disabled={!canProceedToStep2}
                    className="gap-1"
                  >
                    下一步
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </>
              )}
              {(currentStep === 2 || !requiresModelGrouping) && (
                <Button onClick={handleApply} className="gap-2">
                  <Check className="w-4 h-4" />
                  应用布局
                </Button>
              )}
            </div>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
