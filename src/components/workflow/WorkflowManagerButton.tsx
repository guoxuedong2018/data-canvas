'use client';

/**
 * 工作流管理入口（表格工具栏）。
 *
 * 右侧 Sheet：列出当前项目工作流 + 新建 / 编辑 / 删除。
 * 编辑器复用 PR#1 抽离的能力：
 *  - QianjiPythonEditor（CodeMirror 6，语法高亮 + lint + 明暗主题）
 *  - SnippetPicker（代码片段）
 *  - AiChatPanel（AI 代码助手，按需展开）
 *  - 调试面板（pythonApi.debugRun，未配置执行器时走 mock）
 * 输入/输出变量从代码自动解析（input.get / "outputs" 块），无需手填。
 * 变量到字段的映射在「按钮字段配置」里完成。
 */

import type { QianjiEditorHandle } from '@/components/python/QianjiPythonEditor';
import { SnippetPicker } from '@/components/python/SnippetPicker';
import {
  LazyAiChatPanel as AiChatPanel,
  LazyQianjiPythonEditor as QianjiPythonEditor,
} from '@/components/python/lazyEditors';
import { useQianjiEditorTheme } from '@/components/python/useQianjiEditorTheme';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { pythonApi, workflowApi } from '@/lib/api';
import { requestConfirm } from '@/lib/confirmDialog';
import { notify } from '@/lib/notify';
import { useAppStore } from '@/lib/store';
import type { Workflow, WorkflowConfig } from '@/types';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Bug,
  CheckCircle2,
  Loader2,
  Moon,
  Play,
  Plus,
  Save,
  Sparkles,
  Sun,
  Trash2,
  Workflow as WorkflowIcon,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseWorkflowInterface } from './parseWorkflowInterface';

const DEFAULT_CODE = `from typing import Dict, Any

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    """工作流处理函数：input.get("变量名") 读输入，返回 {"outputs": {...}}"""
    text = input.get("text", "")
    return {
        "outputs": {
            "result": text.upper()
        }
    }
`;

// ── 调试面板（独立测试，原始 key-value 输入）──
function DebugPanel({
  code,
  inputs,
  timeout,
  onClose,
}: {
  code: string;
  inputs: string[];
  timeout: number;
  onClose: () => void;
}) {
  const [testInputs, setTestInputs] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    outputs?: Record<string, unknown>;
    error?: string;
    duration?: number;
  } | null>(null);

  const run = async () => {
    setRunning(true);
    setResult(null);
    try {
      setResult(await pythonApi.debugRun({ code, inputs: testInputs, timeout }));
    } catch (err) {
      setResult({ success: false, error: err instanceof Error ? err.message : '请求失败' });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b shrink-0">
        <div className="flex items-center gap-2">
          <Bug className="w-4 h-4 text-amber-500" />
          <span className="text-sm font-semibold text-gray-800">调试</span>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600" title="关闭调试面板">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {inputs.length === 0 ? (
          <p className="text-xs text-gray-400 py-4 text-center">
            未检测到输入变量，请在代码中使用{' '}
            <code className="bg-gray-100 px-0.5 rounded">input.get(&quot;变量名&quot;)</code>
          </p>
        ) : (
          inputs.map((name) => (
            <div key={name}>
              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                <code className="bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-mono">{name}</code>
              </label>
              <Textarea
                value={testInputs[name] ?? ''}
                onChange={(e) => setTestInputs((p) => ({ ...p, [name]: e.target.value }))}
                placeholder={`${name} 的测试值...`}
                rows={2}
                className="text-xs resize-y"
              />
            </div>
          ))
        )}
        <Button onClick={run} disabled={running || inputs.length === 0} className="w-full h-8 text-xs">
          <Play className="w-3.5 h-3.5 mr-1.5" />
          {running ? '执行中...' : '运行'}
        </Button>
        {result && (
          <div
            className={`p-3 rounded-lg border text-xs ${result.success ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}
          >
            <div className="flex items-center gap-1.5 font-medium mb-2">
              {result.success ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
              )}
              <span>{result.success ? '执行成功' : '执行失败'}</span>
              {result.duration !== undefined && (
                <span className="text-gray-400 font-normal ml-auto">{result.duration}ms</span>
              )}
            </div>
            <pre className="whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed">
              {result.success ? JSON.stringify(result.outputs, null, 2) : result.error}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

export function WorkflowManagerButton() {
  const currentProject = useAppStore((s) => s.currentProject);
  const projectId = currentProject?.id;
  const fields = useAppStore((s) => s.currentProject?.fields ?? []);

  const [open, setOpen] = useState(false);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(false);
  const [theme, setTheme] = useQianjiEditorTheme();

  // 编辑态
  const [editingId, setEditingId] = useState<string | null>(null); // null 且 isNew=false → 未选中
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [code, setCode] = useState(DEFAULT_CODE);
  const [timeout, setTimeoutSec] = useState(120);
  const [saving, setSaving] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const codeRef = useRef<QianjiEditorHandle>(null);

  const editing = useMemo(() => workflows.find((w) => w.id === editingId) ?? null, [workflows, editingId]);
  const active = isNew || !!editing; // 是否处于编辑视图
  const { inputs, outputs } = useMemo(() => parseWorkflowInterface(code), [code]);

  const load = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      setWorkflows(await workflowApi.getAll(projectId));
    } catch {
      setWorkflows([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  function resetEditor() {
    setEditingId(null);
    setIsNew(false);
    setAiOpen(false);
    setDebugOpen(false);
  }

  function startNew() {
    setEditingId(null);
    setIsNew(true);
    setName('');
    setDescription('');
    setCode(DEFAULT_CODE);
    setTimeoutSec(120);
    setAiOpen(false);
    setDebugOpen(false);
  }

  function startEdit(wf: Workflow) {
    const cfg = wf.config as WorkflowConfig;
    setEditingId(wf.id);
    setIsNew(false);
    setName(wf.name);
    setDescription(wf.description ?? '');
    setCode(cfg?.code || DEFAULT_CODE);
    setTimeoutSec(cfg?.timeout ?? 120);
    setAiOpen(false);
    setDebugOpen(false);
  }

  const validationErrors: string[] = [];
  if (active && !name.trim()) validationErrors.push('工作流名称不能为空');
  if (active && !code.includes('def main')) validationErrors.push('代码必须包含 main 函数');
  if (active && !code.includes('return')) validationErrors.push('main 函数必须包含 return 语句');

  async function save() {
    if (!projectId || validationErrors.length > 0) return;
    setSaving(true);
    try {
      const prevIn = new Map(
        (editing?.config as WorkflowConfig)?.inputVariables?.map((v) => [v.name, v.fieldId]) ?? [],
      );
      const prevOut = new Map(
        (editing?.config as WorkflowConfig)?.outputVariables?.map((v) => [v.name, v.fieldId]) ?? [],
      );
      const config = {
        code,
        nodeChain: ['main'],
        inputVariables: inputs.map((n) => ({ name: n, fieldId: prevIn.get(n) ?? '' })),
        outputVariables: outputs.map((n) => ({ name: n, fieldId: prevOut.get(n) ?? '' })),
        timeout,
      };
      if (editing) {
        await workflowApi.update(projectId, editing.id, { name: name.trim(), description: description.trim(), config });
        notify.success('已保存');
      } else {
        await workflowApi.create(projectId, { name: name.trim(), description: description.trim(), config });
        notify.success('工作流已创建');
      }
      await load();
      resetEditor();
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!projectId || !editing) return;
    const confirmed = await requestConfirm({
      title: '删除工作流',
      description: `确定删除工作流 "${editing.name}"？关联按钮字段将失效。`,
      confirmText: '删除',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await workflowApi.delete(projectId, editing.id);
      notify.success('已删除');
      await load();
      resetEditor();
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '删除失败');
    }
  }

  const width = 240 + 560 + (aiOpen ? 400 : 0) + (debugOpen ? 340 : 0);

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) resetEditor();
      }}
    >
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" title="工作流管理">
          <WorkflowIcon className="w-3.5 h-3.5" /> 工作流
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="p-0 flex flex-col gap-0 [&>button:last-child]:hidden"
        style={{ width: `min(${width}px, 96vw)`, maxWidth: '96vw' }}
        onInteractOutside={(e) => {
          if (aiOpen || debugOpen) e.preventDefault();
        }}
      >
        <SheetHeader className="px-4 py-3 border-b shrink-0">
          <SheetTitle className="flex items-center gap-2 text-base">
            <WorkflowIcon className="w-4 h-4" /> 工作流管理
          </SheetTitle>
        </SheetHeader>

        <div className="flex-1 flex min-h-0">
          {/* 列表 */}
          <div className="w-60 border-r flex flex-col min-h-0 shrink-0">
            <div className="p-2">
              <Button variant="outline" size="sm" className="w-full h-8 gap-1 text-xs" onClick={startNew}>
                <Plus className="w-3.5 h-3.5" /> 新建工作流
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
              {loading && (
                <div className="flex items-center gap-2 text-xs text-gray-400 px-2 py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> 加载中…
                </div>
              )}
              {!loading && workflows.length === 0 && <p className="text-xs text-gray-400 px-2 py-2">暂无工作流</p>}
              {workflows.map((wf) => {
                const cfg = wf.config as WorkflowConfig;
                const iface = cfg?.code
                  ? parseWorkflowInterface(cfg.code)
                  : {
                      inputs: cfg?.inputVariables?.map((v) => v.name) ?? [],
                      outputs: cfg?.outputVariables?.map((v) => v.name) ?? [],
                    };
                return (
                  <button
                    key={wf.id}
                    onClick={() => startEdit(wf)}
                    className={`w-full text-left px-2 py-1.5 rounded transition-colors ${editingId === wf.id ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
                    title={wf.name}
                  >
                    <div
                      className={`text-xs font-medium truncate ${editingId === wf.id ? 'text-blue-700' : 'text-gray-700'}`}
                    >
                      {wf.name}
                    </div>
                    <div className="text-[10px] text-gray-400 mt-0.5">
                      {iface.inputs.length} 入参 · {iface.outputs.length} 出参
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 编辑器 */}
          <div className="flex-1 min-w-0 flex flex-col">
            {!active ? (
              <div className="flex-1 flex items-center justify-center text-sm text-gray-400 text-center px-6">
                选择左侧工作流编辑，或点击「新建工作流」。
                <br />
                工作流定义后，在「按钮」字段配置里选择并映射字段。
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-sm font-medium">名称</Label>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="h-8"
                      placeholder="工作流名称"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-gray-500">描述（选填）</Label>
                    <Textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={2}
                      className="text-xs resize-none"
                      placeholder="工作流用途说明..."
                    />
                  </div>

                  {/* 代码 */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <Label className="text-xs font-medium text-gray-700">Python 代码</Label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                          className="text-gray-400 hover:text-gray-600"
                          title={theme === 'dark' ? '浅色模式' : '暗色模式'}
                        >
                          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                        </button>
                        <SnippetPicker
                          scene="workflow"
                          currentCode={code}
                          emptyCode={DEFAULT_CODE}
                          onPick={(s) => {
                            codeRef.current?.setValue(s.code);
                            codeRef.current?.focus();
                          }}
                        />
                        <Button
                          variant={debugOpen ? 'default' : 'outline'}
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => setDebugOpen((v) => !v)}
                        >
                          <Bug className="w-3 h-3 mr-1" />
                          调试
                        </Button>
                        <Button
                          variant={aiOpen ? 'default' : 'outline'}
                          size="sm"
                          className={`h-6 px-2 text-[11px] ${aiOpen ? 'bg-purple-600 hover:bg-purple-700' : 'border-purple-200 text-purple-600 hover:bg-purple-50'}`}
                          onClick={() => setAiOpen((v) => !v)}
                        >
                          <Sparkles className="w-3 h-3 mr-1" />
                          AI 助手
                        </Button>
                      </div>
                    </div>
                    <div
                      className={`relative w-full border rounded overflow-hidden focus-within:ring-1 focus-within:ring-blue-500 resize-y flex flex-col ${theme === 'dark' ? 'bg-[#282c34] border-gray-600' : 'bg-gray-50'}`}
                      style={{ height: 300, minHeight: 200, maxHeight: 720 }}
                    >
                      <QianjiPythonEditor
                        ref={codeRef}
                        value={code}
                        onChange={setCode}
                        mode="workflow"
                        placeholder="# Python 代码..."
                        height="100%"
                        disableEscapeClose
                        theme={theme}
                      />
                    </div>
                    <p className="text-[10px] text-gray-400 mt-1">
                      用 <code>input.get(&quot;变量名&quot;)</code> 读输入，返回{' '}
                      <code>{`{"outputs": {"key": ...}}`}</code> 格式。
                    </p>
                  </div>

                  {/* 执行超时 */}
                  <div>
                    <Label className="text-xs font-medium text-gray-700 block mb-1.5">执行超时</Label>
                    <div className="flex items-center gap-2">
                      {[30, 60, 120, 180, 300].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setTimeoutSec(sec)}
                          className={`px-3 py-1 rounded text-xs border transition-colors ${timeout === sec ? 'bg-blue-50 border-blue-400 text-blue-600 font-medium' : 'border-gray-200 text-gray-500 hover:border-gray-400'}`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 接口预览（从代码自动解析）*/}
                  <div>
                    <Label className="text-xs font-medium text-gray-700 block mb-1.5">接口预览（自动解析）</Label>
                    <div className="p-3 border rounded-lg bg-gray-50 flex gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1 text-[11px] text-gray-500 font-medium mb-1.5">
                          <ArrowDownToLine className="w-3 h-3 text-blue-400" />
                          输入
                        </div>
                        {inputs.length === 0 ? (
                          <p className="text-[11px] text-gray-400 italic">无</p>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {inputs.map((v) => (
                              <code
                                key={v}
                                className="text-[11px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-mono"
                              >
                                {v}
                              </code>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1 text-[11px] text-gray-500 font-medium mb-1.5">
                          <ArrowUpFromLine className="w-3 h-3 text-emerald-400" />
                          输出
                        </div>
                        {outputs.length === 0 ? (
                          <p className="text-[11px] text-gray-400 italic">无</p>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {outputs.map((v) => (
                              <code
                                key={v}
                                className="text-[11px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded font-mono"
                              >
                                {v}
                              </code>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <p className="text-[10px] text-gray-400 mt-1">变量到字段的映射在「按钮」字段配置里完成。</p>
                  </div>

                  {validationErrors.length > 0 && (
                    <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-700">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <ul className="list-disc list-inside space-y-0.5">
                        {validationErrors.map((e, i) => (
                          <li key={i}>{e}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* 底部操作 */}
                <div className="px-4 py-3 border-t shrink-0 flex items-center justify-between gap-2">
                  {editing ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 text-xs text-red-500 hover:text-red-600 hover:bg-red-50"
                      onClick={remove}
                    >
                      <Trash2 className="w-3.5 h-3.5" /> 删除
                    </Button>
                  ) : (
                    <span />
                  )}
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" className="h-8" onClick={resetEditor}>
                      取消
                    </Button>
                    <Button
                      size="sm"
                      className="h-8 gap-1"
                      onClick={save}
                      disabled={saving || validationErrors.length > 0}
                    >
                      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      {editing ? '保存' : '创建'}
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* AI 助手面板 */}
          {aiOpen && active && (
            <div className="w-[400px] shrink-0 border-l flex flex-col overflow-hidden">
              <AiChatPanel
                scene="workflow"
                subjectName={name || '未命名工作流'}
                outputContract={{ kind: 'workflow', outputNames: outputs }}
                subjectDescription={outputs.length > 0 ? `输出：${outputs.join('、')}` : '尚未声明输出键'}
                code={code}
                inputVars={inputs.map((n) => ({ name: n, fieldId: '' }))}
                mentionableFields={fields.map((f) => ({ id: f.id, name: f.name, type: f.type }))}
                onInsertCode={(c) => codeRef.current?.setValue(c)}
              />
            </div>
          )}

          {/* 调试面板 */}
          {debugOpen && active && (
            <div className="w-[340px] shrink-0 border-l">
              <DebugPanel code={code} inputs={inputs} timeout={timeout} onClose={() => setDebugOpen(false)} />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
