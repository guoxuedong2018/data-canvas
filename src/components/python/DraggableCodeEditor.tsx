'use client';

import { Button } from '@/components/ui/button';
import {
  AlertCircle,
  CheckCircle2,
  GripHorizontal,
  Lock,
  Minimize2,
  Moon,
  Play,
  Plus,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiChatPanel } from './AiChatPanel';
import { type QianjiEditorHandle, QianjiPythonEditor } from './QianjiPythonEditor';
import { useQianjiEditorTheme } from './useQianjiEditorTheme';

export interface DraggableCodeEditorProps {
  pythonCode: string;
  setPythonCode: (code: string) => void;
  isPythonCodeValid: boolean;
  pythonCodeError: string;
  fieldName: string;
  fieldType: string;
  pythonInputVars: Array<{ name: string; fieldId: string; accessor?: 'value' | 'highlights' }>;
  otherFields: Array<{ id: string; name: string; type: string }>;
  setPythonInputVars: (vars: Array<{ name: string; fieldId: string; accessor?: 'value' | 'highlights' }>) => void;
  onClose: () => void;
  pythonTimeout: number;
  setPythonTimeout: (t: number) => void;
  isTestingPython: boolean;
  pythonTestResult: string | null;
  onTestPython: () => void;
  /** 字段场景输出去向，给 AI Prompt 分流用；仅 markdown 可选 highlights/both */
  outputAccessor?: 'value' | 'highlights' | 'both';
  /** 全屏下修改输出去向（与普通面板同步）；不传则该控件隐藏不可改 */
  setOutputAccessor?: (v: 'value' | 'highlights' | 'both') => void;
  /** 字段被他人锁定（如批量执行中），编辑器只读 + 标题栏徽章 */
  lockedBy?: { userName: string; reason?: string } | null;
}

export function DraggableCodeEditor(props: DraggableCodeEditorProps) {
  const {
    pythonCode,
    setPythonCode,
    isPythonCodeValid,
    pythonCodeError,
    fieldName,
    fieldType,
    pythonInputVars,
    otherFields,
    setPythonInputVars,
    onClose,
    pythonTimeout,
    setPythonTimeout,
    isTestingPython,
    pythonTestResult,
    onTestPython,
    outputAccessor,
    setOutputAccessor,
    lockedBy,
  } = props;

  const isLocked = !!lockedBy;

  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<QianjiEditorHandle>(null);

  // V15 焦点回归：记住打开前的焦点元素，关闭时归还
  const triggerElementRef = useRef<Element | null>(null);
  useEffect(() => {
    triggerElementRef.current = document.activeElement;
  }, []);

  const handleClose = useCallback(() => {
    onClose();
    requestAnimationFrame(() => {
      (triggerElementRef.current as HTMLElement | null)?.focus();
    });
  }, [onClose]);

  const [position, setPosition] = useState({ x: 200, y: 80 });
  const [size, setSize] = useState({ width: 960, height: 520 });
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [theme, setTheme] = useQianjiEditorTheme();

  useEffect(() => {
    const x = Math.max(50, (window.innerWidth - size.width) / 2);
    const y = Math.max(40, (window.innerHeight - size.height) / 2);
    setPosition({ x, y });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDragStart = useCallback(
    (e: React.MouseEvent) => {
      // 不在按钮、input、select 或 CM 编辑区上触发拖拽
      if ((e.target as HTMLElement).closest('button, input, select, .cm-editor')) return;
      e.preventDefault();
      setIsDragging(true);
      setDragOffset({ x: e.clientX - position.x, y: e.clientY - position.y });
    },
    [position],
  );

  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        const newX = Math.max(0, Math.min(window.innerWidth - size.width, e.clientX - dragOffset.x));
        const newY = Math.max(0, Math.min(window.innerHeight - 50, e.clientY - dragOffset.y));
        setPosition({ x: newX, y: newY });
      }
      if (isResizing) {
        setSize({ width: Math.max(600, e.clientX - position.x), height: Math.max(320, e.clientY - position.y) });
      }
    };
    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
    };
    if (isDragging || isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging, isResizing, dragOffset, position, size]);

  useEffect(() => {
    if (showAiPanel) setSize((prev) => ({ ...prev, width: Math.max(prev.width, 1340) }));
    else setSize((prev) => ({ ...prev, width: Math.min(prev.width, 960) }));
  }, [showAiPanel]);

  // 说明：Cmd/Ctrl+Z 与 Esc 拦截已下沉到 QianjiPythonEditor 内核（disableEscapeClose=true）。
  // 本组件不再重复实现，避免三入口各自维护一份。

  // completionItems：从 pythonInputVars 派生，useMemo 稳定引用
  const completionItems = useMemo(
    () =>
      pythonInputVars
        .filter((v) => v.name && v.fieldId)
        .map((v) => ({ label: v.name, detail: '输入变量', type: 'variable' as const })),
    [pythonInputVars],
  );

  // AI 插码：整段替换（与旧行为一致）
  const handleInsertCode = useCallback((code: string) => {
    editorRef.current?.setValue(code);
  }, []);

  const handleOverlayClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };

  return (
    <>
      <div
        className="fixed inset-0 bg-black/50 z-[99998]"
        data-fullscreen-editor="true"
        onClick={handleOverlayClick}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
        }}
      />

      <div
        ref={containerRef}
        tabIndex={-1}
        className="fixed z-[99999] bg-white rounded-lg shadow-2xl flex flex-col overflow-hidden border border-gray-300"
        style={{ left: position.x, top: position.y, width: size.width, height: size.height }}
        data-fullscreen-editor="true"
      >
        {/* 标题栏 */}
        <div
          className="flex items-center justify-between px-3 py-2 bg-[#f5f5f5] border-b border-gray-200 cursor-move select-none flex-shrink-0"
          onMouseDown={handleDragStart}
        >
          <div className="flex items-center gap-2">
            <GripHorizontal className="w-4 h-4 text-gray-400" />
            <span className="text-sm font-medium text-gray-700">{fieldName || 'Python'} / Query</span>
            {isLocked && (
              <span className="flex items-center gap-1 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                <Lock className="w-3 h-3" />
                {lockedBy!.userName} 正在编辑{lockedBy!.reason ? `·${lockedBy!.reason}` : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isPythonCodeValid ? (
              <span className="flex items-center gap-1 text-xs text-green-600">
                <CheckCircle2 className="w-3 h-3" />
                格式正确
              </span>
            ) : (
              <span className="flex items-center gap-1 text-xs text-red-500">
                <AlertCircle className="w-3 h-3" />
                {pythonCodeError}
              </span>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0"
              title={theme === 'dark' ? '切换到亮色' : '切换到暗色'}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setTheme(theme === 'dark' ? 'light' : 'dark');
              }}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </Button>
            <Button
              variant={showAiPanel ? 'default' : 'outline'}
              size="sm"
              className={`h-7 px-2 text-xs ${showAiPanel ? 'bg-purple-600 hover:bg-purple-700' : 'border-purple-200 text-purple-600 hover:bg-purple-50 hover:border-purple-400'}`}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setShowAiPanel((v) => !v);
              }}
              disabled={isLocked}
            >
              <Sparkles className="w-3 h-3 mr-1" />
              AI 助手
            </Button>
            <Button
              variant="default"
              size="sm"
              className="h-7 px-3 text-xs bg-purple-600 hover:bg-purple-700"
              onClick={handleClose}
            >
              <Minimize2 className="w-3 h-3 mr-1" />
              完成并返回
            </Button>
          </div>
        </div>

        {/* 主体 */}
        <div className="flex-1 flex overflow-hidden bg-[#fafafa]">
          {/* 左侧：变量映射 + 测试执行 */}
          <div className="w-52 flex-shrink-0 flex flex-col border-r border-gray-200 bg-gray-50 overflow-y-auto">
            <div className="p-3 space-y-2 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-gray-700">输入变量映射</span>
                <button
                  className="flex items-center gap-0.5 text-[10px] text-purple-600 hover:text-purple-800"
                  onClick={() => setPythonInputVars([...pythonInputVars, { name: '', fieldId: '' }])}
                >
                  <Plus className="w-3 h-3" />
                  添加
                </button>
              </div>

              {pythonInputVars.length === 0 ? (
                <p className="text-[10px] text-gray-400 leading-relaxed">点击"添加"映射其他字段到变量</p>
              ) : (
                <div className="space-y-1.5">
                  {pythonInputVars.map((v, idx) => {
                    const selectedField = otherFields.find((f) => f.id === v.fieldId);
                    const supportsHighlights = selectedField?.type === 'markdown';
                    const accessor = v.accessor ?? 'value';
                    return (
                      <div key={idx} className="flex flex-col gap-1 p-1.5 bg-white rounded border border-gray-200">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={v.name}
                            onChange={(e) => {
                              const nv = [...pythonInputVars];
                              nv[idx] = { ...nv[idx], name: e.target.value };
                              setPythonInputVars(nv);
                            }}
                            placeholder="变量名"
                            className="h-6 text-[11px] font-mono flex-1 min-w-0 rounded border border-gray-200 px-1.5 focus:outline-none focus:ring-1 focus:ring-purple-400"
                          />
                          <button
                            type="button"
                            aria-label={`移除变量 ${v.name || idx + 1}`}
                            className="w-5 h-5 flex items-center justify-center text-gray-300 hover:text-red-500 flex-shrink-0"
                            onClick={() => setPythonInputVars(pythonInputVars.filter((_, i) => i !== idx))}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <select
                            value={v.fieldId}
                            onChange={(e) => {
                              const nv = [...pythonInputVars];
                              nv[idx] = { ...nv[idx], fieldId: e.target.value };
                              // 切到非 markdown 字段时清理 accessor，避免脏数据
                              const nextField = otherFields.find((f) => f.id === e.target.value);
                              if (nextField?.type !== 'markdown') {
                                delete nv[idx].accessor;
                              }
                              setPythonInputVars(nv);
                            }}
                            className="h-6 text-[11px] flex-1 min-w-0 rounded border border-gray-200 px-1.5 bg-white truncate"
                          >
                            <option value="">← 选择字段</option>
                            {otherFields.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>
                          {supportsHighlights && (
                            <button
                              type="button"
                              onClick={() => {
                                const nv = [...pythonInputVars];
                                const next = accessor === 'highlights' ? 'value' : 'highlights';
                                nv[idx] = { ...nv[idx], accessor: next };
                                setPythonInputVars(nv);
                              }}
                              title={
                                accessor === 'highlights'
                                  ? '当前：读取该字段的高亮列表（点击切回读值）'
                                  : '当前：读取该字段的值（点击切到读高亮）'
                              }
                              className={`h-6 px-1.5 text-[10px] rounded border shrink-0 transition-colors ${
                                accessor === 'highlights'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                  : 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100'
                              }`}
                            >
                              {accessor === 'highlights' ? '高亮' : '读值'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="text-[10px] text-gray-400">
                用 <code className="bg-gray-100 px-0.5 rounded">input.get(&quot;变量名&quot;)</code> 读取
              </p>
            </div>

            {/* 输出去向：仅 markdown 字段 + 提供 setter 时显示 */}
            {fieldType === 'markdown' && setOutputAccessor && (
              <div className="px-3 pt-2.5 pb-2 border-b border-gray-200">
                <span className="text-[11px] font-semibold text-gray-700 block mb-1.5">输出去向</span>
                <div className="inline-flex items-center rounded-md border border-gray-200 bg-white p-0.5 text-[11px]">
                  {(
                    [
                      { v: 'value', label: '值', hint: '脚本返回 {result}，写入单元格文本' },
                      {
                        v: 'highlights',
                        label: '高亮',
                        hint: '脚本返回 {metadata: {highlights}}，只写高亮（保留原文本）',
                      },
                      { v: 'both', label: '双写', hint: '脚本同时返回 result 和 metadata.highlights' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setOutputAccessor(opt.v)}
                      title={opt.hint}
                      disabled={isLocked}
                      className={`px-2.5 h-6 rounded transition-colors disabled:opacity-50 ${
                        (outputAccessor ?? 'value') === opt.v
                          ? 'bg-gray-900 text-white'
                          : 'text-gray-600 hover:bg-gray-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="px-3 pt-2.5 pb-2 border-b border-gray-200">
              <span className="text-[11px] font-semibold text-gray-700 block mb-1.5">超时 (秒)</span>
              <input
                type="number"
                value={pythonTimeout}
                onChange={(e) => setPythonTimeout(Number(e.target.value))}
                min={5}
                max={300}
                className="h-7 w-full text-[11px] rounded border border-gray-200 px-2 bg-white focus:outline-none focus:ring-1 focus:ring-purple-400"
              />
            </div>

            <div className="p-3 space-y-2">
              <span className="text-[11px] font-semibold text-gray-700 block">测试执行</span>
              <button
                onClick={onTestPython}
                disabled={isTestingPython || !isPythonCodeValid || isLocked}
                className="w-full h-8 flex items-center justify-center gap-1.5 text-[11px] rounded-md border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <Play className="w-3 h-3" />
                {isTestingPython ? '执行中...' : '测试（第1行）'}
              </button>
              {pythonTestResult && (
                <div
                  className={`p-2 rounded text-[10px] break-all leading-relaxed ${
                    pythonTestResult.startsWith('✅') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
                  }`}
                >
                  {pythonTestResult}
                </div>
              )}
            </div>
          </div>

          {/* 代码编辑区（CodeMirror 内核） */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <QianjiPythonEditor
              ref={editorRef}
              value={pythonCode}
              onChange={setPythonCode}
              mode="fullscreen"
              completionItems={completionItems}
              autoFocus
              disableEscapeClose
              height="100%"
              theme={theme}
              onCursorChange={setCursor}
              readOnly={isLocked}
            />
          </div>

          {/* AI 对话面板 */}
          {showAiPanel && (
            <div className="w-[380px] shrink-0 flex flex-col border-l border-gray-200 overflow-hidden">
              <AiChatPanel
                scene="field"
                subjectName={fieldName}
                outputContract={{ kind: 'field', fieldType, outputAccessor }}
                subjectDescription={`字段类型：${fieldType}`}
                code={pythonCode}
                inputVars={pythonInputVars}
                mentionableFields={otherFields}
                onInputVarsChange={setPythonInputVars}
                onInsertCode={handleInsertCode}
              />
            </div>
          )}
        </div>

        {/* 底部状态栏 */}
        <div className="flex items-center justify-between px-3 py-1 bg-[#f5f5f5] border-t border-gray-200 text-xs text-gray-500 flex-shrink-0">
          <div className="flex items-center gap-3">
            <span>Python</span>
            <span>{pythonCode.split('\n').length} 行</span>
            <span className="font-mono">
              Ln {cursor.line}, Col {cursor.column}
            </span>
          </div>
          <div className="flex items-center gap-3 pr-5">
            <span>
              <kbd className="px-1 py-0.5 bg-gray-200 rounded text-[10px]">Tab</kbd> 缩进
            </span>
            {pythonInputVars.filter((v) => v.name && v.fieldId).length > 0 && (
              <span className="text-purple-600">
                {pythonInputVars.filter((v) => v.name && v.fieldId).length} 个变量
              </span>
            )}
          </div>
        </div>

        <div
          className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize"
          onMouseDown={handleResizeStart}
          style={{ background: 'linear-gradient(135deg, transparent 50%, #8b5cf6 50%)' }}
        />
      </div>
    </>
  );
}
