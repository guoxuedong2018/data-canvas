import { useState, useEffect } from 'react';
import { X, ChevronDown, ChevronRight, Settings2, ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { FieldDefinition } from '@/types';

interface DrillDownDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  rows: any[];
  fields: FieldDefinition[];
  projectId?: string; // 用于持久化字段可见性配置
}

// localStorage key 生成函数
const getStorageKey = (projectId: string) => `drilldown-visible-fields-${projectId}`;

// 从 localStorage 加载可见字段配置
const loadVisibleFields = (projectId: string | undefined, fields: FieldDefinition[]): Set<string> => {
  if (!projectId) {
    return new Set(fields.map(f => f.id));
  }
  
  try {
    const stored = localStorage.getItem(getStorageKey(projectId));
    if (stored) {
      const parsed = JSON.parse(stored) as string[];
      // 过滤掉已删除的字段，保留有效的字段 ID
      const validIds = parsed.filter(id => fields.some(f => f.id === id));
      // 如果存储的配置全部无效，则返回全选
      if (validIds.length === 0) {
        return new Set(fields.map(f => f.id));
      }
      return new Set(validIds);
    }
  } catch {
    // 解析失败，返回全选
  }
  return new Set(fields.map(f => f.id));
};

// 保存可见字段配置到 localStorage
const saveVisibleFields = (projectId: string | undefined, visibleIds: Set<string>) => {
  if (!projectId) return;
  
  try {
    localStorage.setItem(getStorageKey(projectId), JSON.stringify(Array.from(visibleIds)));
  } catch {
    // 保存失败，静默忽略
  }
};

export function DrillDownDrawer({ isOpen, onClose, title, rows, fields, projectId }: DrillDownDrawerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [visibleFieldIds, setVisibleFieldIds] = useState<Set<string>>(new Set());
  const [isInitialized, setIsInitialized] = useState(false);

  // 初始化可见字段（从 localStorage 加载或默认全选）
  useEffect(() => {
    if (isOpen && fields.length > 0) {
      const loadedFields = loadVisibleFields(projectId, fields);
      setVisibleFieldIds(loadedFields);
      setCurrentIndex(0);
      setIsInitialized(true);
    } else if (!isOpen) {
      setIsInitialized(false);
    }
  }, [isOpen, fields, projectId]);

  if (!isOpen) return null;

  const currentRow = rows[currentIndex] || {};
  const visibleFields = fields.filter(f => visibleFieldIds.has(f.id));

  const handlePrev = () => {
    if (currentIndex > 0) setCurrentIndex(prev => prev - 1);
  };

  const handleNext = () => {
    if (currentIndex < rows.length - 1) setCurrentIndex(prev => prev + 1);
  };

  const toggleFieldVisibility = (fieldId: string) => {
    const newSet = new Set(visibleFieldIds);
    if (newSet.has(fieldId)) {
      newSet.delete(fieldId);
    } else {
      newSet.add(fieldId);
    }
    setVisibleFieldIds(newSet);
    saveVisibleFields(projectId, newSet);
  };

  // 全选/取消全选时也保存
  const handleSelectAll = () => {
    const allFields = new Set(fields.map(f => f.id));
    setVisibleFieldIds(allFields);
    saveVisibleFields(projectId, allFields);
  };

  const handleDeselectAll = () => {
    const emptySet = new Set<string>();
    setVisibleFieldIds(emptySet);
    saveVisibleFields(projectId, emptySet);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/20 backdrop-blur-sm transition-opacity" 
        onClick={onClose}
      />
      
      {/* Drawer Content */}
      <div className="relative w-[600px] max-w-full bg-background h-full shadow-2xl flex flex-col border-l animate-in slide-in-from-right duration-300">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold text-foreground">数据详情</span>
            <Badge variant="outline" className="font-normal text-muted-foreground">
              {rows.length} 条记录
            </Badge>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="h-8 w-8 rounded-full">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Toolbar */}
        <div className="flex items-center justify-between px-6 py-3 border-b bg-muted/40">
          <div className="flex items-center gap-2">
            <Button 
              variant="outline" 
              size="sm" 
              onClick={handlePrev} 
              disabled={currentIndex === 0}
              className="h-8 px-2"
            >
              <ArrowLeft className="h-4 w-4 mr-1" /> 上一条
            </Button>
            <div className="px-3 py-1 bg-background border rounded text-sm font-medium min-w-[80px] text-center">
              {rows.length > 0 ? currentIndex + 1 : 0} / {rows.length}
            </div>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={handleNext} 
              disabled={currentIndex === rows.length - 1}
              className="h-8 px-2"
            >
              下一条 <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </div>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-2">
                <Settings2 className="h-3.5 w-3.5" />
                字段设置
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-0" align="end">
              <div className="p-2 border-b bg-muted/40 font-medium text-xs text-muted-foreground flex items-center justify-between">
                <span>显示字段</span>
                <div className="flex gap-1">
                  <button 
                    className="text-xs text-primary hover:underline px-1"
                    onClick={handleSelectAll}
                  >
                    全选
                  </button>
                  <button 
                    className="text-xs text-muted-foreground hover:underline px-1"
                    onClick={handleDeselectAll}
                  >
                    取消
                  </button>
                </div>
              </div>
              <div className="max-h-[300px] overflow-y-auto p-1">
                {fields.map(field => (
                  <div
                    key={field.id}
                    className="flex items-center px-2 py-1.5 hover:bg-muted rounded cursor-pointer text-sm"
                    onClick={() => toggleFieldVisibility(field.id)}
                  >
                    <div className={`w-4 h-4 mr-2 rounded border flex items-center justify-center transition-colors ${
                      visibleFieldIds.has(field.id) ? 'bg-primary border-primary' : 'border-input'
                    }`}>
                      {visibleFieldIds.has(field.id) && <Check className="w-3 h-3 text-primary-foreground" />}
                    </div>
                    <span className="truncate">{field.name}</span>
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-6 bg-background">
          {rows.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              暂无详细数据
            </div>
          ) : (
            <div className="space-y-4">
              {visibleFields.map(field => (
                <FieldItem 
                  key={field.id} 
                  field={field} 
                  value={currentRow[field.id]} 
                />
              ))}
              {visibleFields.length === 0 && (
                <div className="text-center py-8 text-muted-foreground text-sm border-2 border-dashed rounded-lg">
                  没有显示的字段，请点击右上角"字段设置"
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FieldItem({ field, value }: { field: FieldDefinition, value: any }) {
  const [isExpanded, setIsExpanded] = useState(true);

  return (
    <div className="border rounded-lg overflow-hidden shadow-sm bg-card">
      <div 
        className="flex items-center justify-between px-4 py-2 bg-muted/50 cursor-pointer hover:bg-muted transition-colors select-none"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-2">
          {isExpanded ? <ChevronDown className="h-4 w-4 text-primary" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
          <span className="font-semibold text-sm text-foreground">{field.name}</span>
        </div>
        <Badge variant="secondary" className="text-[10px] h-5 font-normal">
          {field.type}
        </Badge>
      </div>
      
      {isExpanded && (
        <div className="p-4 border-t">
          <FieldValue value={value} field={field} />
        </div>
      )}
    </div>
  );
}

function FieldValue({ value, field }: { value: any, field: FieldDefinition }) {
  const stringValue = String(value ?? '');
  
  if (value === null || value === undefined || value === '' || stringValue.trim() === '') {
    return <span className="text-muted-foreground italic text-sm">Empty</span>;
  }

  switch (field.type) {
    case 'markdown':
      return (
        <div className="prose prose-sm max-w-none p-2">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {stringValue}
          </ReactMarkdown>
        </div>
      );
    case 'image':
      return (
        <div className="relative max-w-full rounded overflow-hidden border bg-muted/20">
          <img 
            src={stringValue} 
            alt={field.name} 
            className="max-h-[300px] w-auto mx-auto object-contain"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
              (e.target as HTMLImageElement).parentElement!.innerHTML = '<div class="p-4 text-muted-foreground text-sm text-center">Image load failed</div>';
            }}
          />
        </div>
      );
    case 'video':
      return (
        <div className="relative aspect-video bg-black rounded overflow-hidden">
          <video 
            src={stringValue} 
            controls 
            className="w-full h-full"
          />
        </div>
      );
    case 'iframe':
      return (
        <div className="relative h-[450px] w-full bg-muted rounded overflow-hidden border">
          <iframe 
            src={stringValue} 
            className="w-full h-full border-0"
            sandbox="allow-scripts allow-same-origin"
          />
        </div>
      );
    default:
      return <div className="whitespace-pre-wrap break-words text-sm text-foreground">{stringValue}</div>;
  }
}
