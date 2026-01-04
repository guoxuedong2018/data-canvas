'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  BookTemplate,
  Search,
  Upload,
  Users,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Trash2,
  Loader2,
  Link2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/lib/store';
import {
  fetchTemplates,
  fetchTemplate,
  publishTemplate,
  deleteTemplate,
  recordTemplateUse,
  prepareTemplateForPublish,
  analyzeTemplateApplication,
  reanalyzeWithCustomMapping,
  applyTemplate,
  mergeTemplateConfig,
  TEMPLATE_CATEGORIES,
  type TemplateCategory,
  type TemplateListItem,
  type CustomFieldMapping,
} from '@/lib/dashboardTemplate';
import type { FieldDefinition } from '@/types';
import type {
  MultiTabDashboardConfig,
  DashboardTemplate,
  TemplateImportResult,
} from '@/types/visualize';

interface TemplateLibraryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: MultiTabDashboardConfig;
  fields: FieldDefinition[];
  onConfigChange: (config: MultiTabDashboardConfig) => void;
  projectId?: string;
  projectName?: string;
}

type DialogMode = 'browse' | 'publish' | 'apply';

/**
 * 模板库对话框
 * 支持浏览、发布、应用模板
 */
export function TemplateLibraryDialog({
  open,
  onOpenChange,
  config,
  fields,
  onConfigChange,
  projectId,
  projectName,
}: TemplateLibraryDialogProps) {
  const { currentUser } = useAppStore();
  
  // 模式状态
  const [mode, setMode] = useState<DialogMode>('browse');
  
  // 浏览模式状态
  const [templates, setTemplates] = useState<TemplateListItem[]>([]);
  const [category, setCategory] = useState<TemplateCategory>('all');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateListItem | null>(null);
  
  // 发布模式状态
  const [publishName, setPublishName] = useState('');
  const [publishDesc, setPublishDesc] = useState('');
  const [publishCategory, setPublishCategory] = useState<TemplateCategory>('custom');
  const [isPublishing, setIsPublishing] = useState(false);
  
  // 应用模式状态
  const [applyResult, setApplyResult] = useState<TemplateImportResult | null>(null);
  const [applyMode, setApplyMode] = useState<'overwrite' | 'merge'>('overwrite');
  const [includePartial, setIncludePartial] = useState(true);
  const [isApplying, setIsApplying] = useState(false);
  
  // 自定义字段映射状态：模板字段名 -> 目标字段 ID
  const [customFieldMapping, setCustomFieldMapping] = useState<Record<string, string>>({});
  // 缓存完整模板数据（用于重新分析）
  const [fullTemplate, setFullTemplate] = useState<DashboardTemplate | null>(null);

  // 加载模板列表
  const loadTemplates = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await fetchTemplates({
        category: category === 'all' ? undefined : category,
        search: search || undefined,
      });
      setTemplates(result.templates);
    } catch (error) {
      console.error('Failed to load templates:', error);
    } finally {
      setIsLoading(false);
    }
  }, [category, search]);

  // 打开时加载模板
  useEffect(() => {
    if (open && mode === 'browse') {
      loadTemplates();
    }
  }, [open, mode, loadTemplates]);

  // 重置状态
  useEffect(() => {
    if (!open) {
      setMode('browse');
      setSelectedTemplate(null);
      setApplyResult(null);
      setIsApplying(false);
      setCustomFieldMapping({});
      setFullTemplate(null);
      setPublishName(projectName ? `${projectName}_模板` : '');
      setPublishDesc('');
    }
  }, [open, projectName]);

  // 检查当前配置是否有 Widget
  const hasWidgets = config.tabs.some(tab => tab.widgets.length > 0);

  // ============= 发布模板 =============

  const handlePublish = async () => {
    if (!currentUser || !publishName.trim()) return;

    setIsPublishing(true);
    try {
      const data = prepareTemplateForPublish(
        config,
        fields,
        publishName.trim(),
        publishDesc.trim() || undefined,
        publishCategory
      );

      await publishTemplate(currentUser.id, {
        ...data,
        sourceProjectId: projectId,
        sourceProjectName: projectName,
      });

      // 刷新列表并返回浏览模式
      setMode('browse');
      loadTemplates();
    } catch (error) {
      console.error('Failed to publish template:', error);
      alert('发布失败，请重试');
    } finally {
      setIsPublishing(false);
    }
  };

  // ============= 应用模板 =============

  const handleSelectTemplate = async (template: TemplateListItem) => {
    setSelectedTemplate(template);
    setIsLoading(true);
    setCustomFieldMapping({}); // 重置自定义映射
    
    try {
      const loadedTemplate = await fetchTemplate(template.id);
      setFullTemplate(loadedTemplate);
      const result = analyzeTemplateApplication(loadedTemplate, fields);
      setApplyResult(result);
      setMode('apply');
    } catch (error) {
      console.error('Failed to load template:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // 处理字段映射变更
  const handleFieldMappingChange = (templateFieldName: string, targetFieldId: string) => {
    const newMapping = { ...customFieldMapping };
    if (targetFieldId === '__none__') {
      delete newMapping[templateFieldName];
    } else {
      newMapping[templateFieldName] = targetFieldId;
    }
    setCustomFieldMapping(newMapping);
    
    // 使用新映射重新分析
    if (fullTemplate) {
      const mappingMap: CustomFieldMapping = new Map(Object.entries(newMapping));
      const newResult = reanalyzeWithCustomMapping(fullTemplate, fields, mappingMap);
      setApplyResult(newResult);
    }
  };

  const handleApplyTemplate = async () => {
    if (!selectedTemplate || !applyResult) return;

    setIsApplying(true);
    try {
      const templateToApply = fullTemplate || await fetchTemplate(selectedTemplate.id);
      const mappingMap: CustomFieldMapping = new Map(Object.entries(customFieldMapping));
      const newConfig = applyTemplate(templateToApply, fields, { 
        includePartial,
        customMapping: mappingMap,
      });

      if (applyMode === 'overwrite') {
        onConfigChange(newConfig);
      } else {
        onConfigChange(mergeTemplateConfig(config, newConfig));
      }

      // 记录使用（失败不影响主流程）
      recordTemplateUse(selectedTemplate.id).catch(() => {});
      
      // 重置加载状态
      setIsApplying(false);
      
      // 显示成功通知
      try {
        const { notify } = await import('@/lib/notify');
        notify.success(`模板 "${selectedTemplate.name}" 已应用`);
      } catch {
        // notify 模块不可用时忽略
      }
      
      onOpenChange(false);
    } catch (error) {
      console.error('Failed to apply template:', error);
      setIsApplying(false);
      // 显示错误通知
      try {
        const { notify } = await import('@/lib/notify');
        notify.error('应用模板失败，请重试');
      } catch {
        // notify 模块不可用时忽略
      }
    }
  };

  // ============= 删除模板 =============

  const handleDeleteTemplate = async (templateId: string) => {
    if (!currentUser) return;
    if (!confirm('确定要删除这个模板吗？')) return;

    try {
      await deleteTemplate(templateId, currentUser.id);
      loadTemplates();
    } catch (error) {
      console.error('Failed to delete template:', error);
      alert('删除失败');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        {mode === 'browse' && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BookTemplate className="h-5 w-5" />
                模板库
              </DialogTitle>
              <DialogDescription>
                浏览和应用全平台共享的看板模板
              </DialogDescription>
            </DialogHeader>

            {/* 工具栏 */}
            <div className="flex items-center gap-3 py-2">
              {/* 分类筛选 */}
              <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1">
                {TEMPLATE_CATEGORIES.map(cat => (
                  <button
                    key={cat.id}
                    onClick={() => setCategory(cat.id)}
                    className={cn(
                      'px-3 py-1 text-sm rounded-md transition-colors',
                      category === cat.id
                        ? 'bg-background shadow-sm font-medium'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* 搜索 */}
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="搜索模板..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>

              {/* 发布按钮 */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMode('publish')}
                disabled={!hasWidgets}
                className="gap-1.5"
              >
                <Upload className="h-4 w-4" />
                发布
              </Button>
            </div>

            {/* 模板列表 */}
            <div className="flex-1 overflow-y-auto">
              {isLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : templates.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  暂无模板
                </div>
              ) : (
                <div className="grid gap-3">
                  {templates.map(template => (
                    <TemplateCard
                      key={template.id}
                      template={template}
                      onSelect={() => handleSelectTemplate(template)}
                      onDelete={
                        template.authorId === currentUser?.id
                          ? () => handleDeleteTemplate(template.id)
                          : undefined
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {mode === 'publish' && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Upload className="h-5 w-5" />
                发布到模板库
              </DialogTitle>
              <DialogDescription>
                将当前看板配置发布到模板库，供全平台用户使用
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">模板名称 *</label>
                <Input
                  value={publishName}
                  onChange={(e) => setPublishName(e.target.value)}
                  placeholder="如：销售分析看板"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">描述</label>
                <Input
                  value={publishDesc}
                  onChange={(e) => setPublishDesc(e.target.value)}
                  placeholder="简要描述模板用途和所需字段..."
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">分类</label>
                <div className="flex flex-wrap gap-2">
                  {TEMPLATE_CATEGORIES.filter(c => c.id !== 'all').map(cat => (
                    <button
                      key={cat.id}
                      onClick={() => setPublishCategory(cat.id)}
                      className={cn(
                        'px-3 py-1.5 text-sm rounded-md border transition-colors',
                        publishCategory === cat.id
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'hover:bg-muted'
                      )}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setMode('browse')}>
                取消
              </Button>
              <Button
                onClick={handlePublish}
                disabled={!publishName.trim() || isPublishing}
              >
                {isPublishing && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                发布
              </Button>
            </DialogFooter>
          </>
        )}

        {mode === 'apply' && selectedTemplate && applyResult && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BookTemplate className="h-5 w-5" />
                应用模板：{selectedTemplate.name}
              </DialogTitle>
              {selectedTemplate.description && (
                <DialogDescription>{selectedTemplate.description}</DialogDescription>
              )}
            </DialogHeader>

            <div className="flex-1 overflow-y-auto space-y-4 py-2">
              {/* 版本兼容性 */}
              {!applyResult.versionCheck.compatible && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-600">
                  {applyResult.versionCheck.message}
                </div>
              )}

              {/* 字段匹配 */}
              <div className="border rounded-lg p-4 space-y-3">
                <h4 className="font-medium flex items-center gap-2">
                  字段匹配
                  <Badge variant="outline">
                    {applyResult.fieldSummary.matched.length}/
                    {applyResult.fieldSummary.matched.length + applyResult.fieldSummary.unmatched.length}
                  </Badge>
                </h4>
                
                {/* 已匹配字段 */}
                {applyResult.fieldSummary.matched.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs text-muted-foreground">已匹配</div>
                    <div className="flex flex-wrap gap-1.5">
                      {applyResult.fieldSummary.matched.map(m => (
                        <Badge key={m.targetId} variant="outline" className="bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          {m.templateName}
                          {m.templateName !== m.targetName && (
                            <span className="ml-1 opacity-70">→ {m.targetName}</span>
                          )}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
                
                {/* 未匹配字段（可手动映射） */}
                {applyResult.fieldSummary.unmatched.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Link2 className="h-3 w-3" />
                      未匹配字段（可手动映射）
                    </div>
                    <div className="space-y-2">
                      {applyResult.fieldSummary.unmatched.map(name => (
                        <div key={name} className="flex items-center gap-2">
                          <Badge variant="outline" className="bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 shrink-0">
                            <AlertTriangle className="h-3 w-3 mr-1" />
                            {name}
                          </Badge>
                          <span className="text-muted-foreground text-sm">→</span>
                          <Select
                            value={customFieldMapping[name] || '__none__'}
                            onValueChange={(val) => handleFieldMappingChange(name, val)}
                          >
                            <SelectTrigger className="h-8 text-xs flex-1 max-w-[200px]">
                              <SelectValue placeholder="选择映射字段" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">
                                <span className="text-muted-foreground">不映射</span>
                              </SelectItem>
                              {fields.filter(field => field.id).map(field => (
                                <SelectItem key={field.id} value={field.id}>
                                  {field.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Widget 预览 */}
              <div className="border rounded-lg p-4 space-y-3">
                <h4 className="font-medium">Widget 预览</h4>
                
                <WidgetGroup
                  title="可完整应用"
                  icon={CheckCircle2}
                  iconClass="text-green-500"
                  widgets={applyResult.widgets.success}
                />
                
                <WidgetGroup
                  title="部分匹配"
                  icon={AlertTriangle}
                  iconClass="text-amber-500"
                  widgets={applyResult.widgets.partial}
                  checkbox
                  checked={includePartial}
                  onCheckedChange={setIncludePartial}
                />
                
                {applyResult.widgets.failed.length > 0 && (
                  <WidgetGroup
                    title="无法应用"
                    icon={XCircle}
                    iconClass="text-red-500"
                    widgets={applyResult.widgets.failed}
                  />
                )}
              </div>

              {/* 应用模式 */}
              <div className="border rounded-lg p-4 space-y-3">
                <h4 className="font-medium">应用模式</h4>
                <div className="grid grid-cols-2 gap-3">
                  <ModeOption
                    mode="overwrite"
                    currentMode={applyMode}
                    onSelect={setApplyMode}
                    title="覆盖"
                    description="替换当前看板配置"
                  />
                  <ModeOption
                    mode="merge"
                    currentMode={applyMode}
                    onSelect={setApplyMode}
                    title="合并"
                    description="追加到当前看板"
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setMode('browse')}>
                返回
              </Button>
              <Button
                onClick={handleApplyTemplate}
                disabled={
                  !applyResult.versionCheck.compatible ||
                  (applyResult.widgets.success.length === 0 && !includePartial) ||
                  isApplying
                }
              >
                {isApplying && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
                应用
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ============= 子组件 =============

function TemplateCard({
  template,
  onSelect,
  onDelete,
}: {
  template: TemplateListItem;
  onSelect: () => void;
  onDelete?: () => void;
}) {
  const categoryLabel = TEMPLATE_CATEGORIES.find(c => c.id === template.category)?.label || template.category;

  return (
    <div
      className="border rounded-lg p-4 hover:border-primary/50 hover:bg-muted/30 transition-colors cursor-pointer group"
      onClick={onSelect}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h4 className="font-medium truncate">{template.name}</h4>
            <Badge variant="secondary" className="text-xs shrink-0">
              {categoryLabel}
            </Badge>
          </div>
          
          {template.description && (
            <p className="text-sm text-muted-foreground line-clamp-1 mb-2">
              {template.description}
            </p>
          )}
          
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Users className="h-3 w-3" />
              {template.authorName}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {new Date(template.createdAt).toLocaleDateString()}
            </span>
            <span>使用 {template.useCount} 次</span>
          </div>
        </div>

        {onDelete && (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 opacity-0 group-hover:opacity-100 shrink-0"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
          >
            <Trash2 className="h-4 w-4 text-muted-foreground hover:text-red-500" />
          </Button>
        )}
      </div>
    </div>
  );
}

function WidgetGroup({
  title,
  icon: Icon,
  iconClass,
  widgets,
  checkbox,
  checked,
  onCheckedChange,
}: {
  title: string;
  icon: React.ElementType;
  iconClass: string;
  widgets: TemplateImportResult['widgets']['success'];
  checkbox?: boolean;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}) {
  if (widgets.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Icon className={cn('h-4 w-4', iconClass)} />
        <span className="text-sm font-medium">{title}</span>
        <Badge variant="secondary" className="text-xs">
          {widgets.length}
        </Badge>
        {checkbox && onCheckedChange && (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer ml-auto">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => onCheckedChange(e.target.checked)}
              className="rounded border-gray-300"
            />
            包含
          </label>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 pl-6">
        {widgets.map(w => (
          <Badge key={w.widget.id} variant="outline" className="text-xs">
            {w.widget.title}
          </Badge>
        ))}
      </div>
    </div>
  );
}

function ModeOption({
  mode,
  currentMode,
  onSelect,
  title,
  description,
}: {
  mode: 'overwrite' | 'merge';
  currentMode: 'overwrite' | 'merge';
  onSelect: (mode: 'overwrite' | 'merge') => void;
  title: string;
  description: string;
}) {
  const isSelected = mode === currentMode;

  return (
    <button
      type="button"
      className={cn(
        'flex flex-col items-start p-3 rounded-lg border-2 transition-all text-left',
        isSelected
          ? 'border-primary bg-primary/5'
          : 'border-muted hover:border-muted-foreground/20'
      )}
      onClick={() => onSelect(mode)}
    >
      <span className="font-medium">{title}</span>
      <span className="text-xs text-muted-foreground">{description}</span>
    </button>
  );
}
