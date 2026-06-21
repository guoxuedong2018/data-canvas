'use client';

/**
 * 工作流管理入口（表格工具栏）。
 *
 * 点击打开右侧 Sheet：列出当前项目工作流 + 新建 / 编辑 / 删除。
 * 工作流定义 Python 代码与输入/输出变量名；变量到字段的映射在按钮字段配置里完成。
 */

import { useState, useEffect, useCallback } from 'react';
import { Workflow as WorkflowIcon, Plus, Loader2, Trash2 } from 'lucide-react';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAppStore } from '@/lib/store';
import { workflowApi } from '@/lib/api';
import { notify } from '@/lib/notify';
import type { Workflow } from '@/types';

const DEFAULT_CODE = `def main(input):
    # input 为 { 变量名: 值 } 字典
    # 返回 {"outputs": { 输出变量名: 值 }}
    return {"outputs": {"answer": input.get("text", "")}}`;

interface Draft {
  id: string | null; // null = 新建
  name: string;
  code: string;
  inputs: string;
  outputs: string;
  status: 'draft' | 'published';
}

const emptyDraft: Draft = { id: null, name: '', code: DEFAULT_CODE, inputs: 'text', outputs: 'answer', status: 'published' };

export function WorkflowManagerButton() {
  const currentProject = useAppStore((s) => s.currentProject);
  const projectId = currentProject?.id;

  const [open, setOpen] = useState(false);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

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

  useEffect(() => { if (open) void load(); }, [open, load]);

  function editWorkflow(wf: Workflow) {
    setDraft({
      id: wf.id,
      name: wf.name,
      code: wf.config?.code ?? DEFAULT_CODE,
      inputs: (wf.config?.inputVariables ?? []).map((v) => v.name).join(', '),
      outputs: (wf.config?.outputVariables ?? []).map((v) => v.name).join(', '),
      status: wf.status ?? 'published',
    });
  }

  async function save() {
    if (!projectId || !draft) return;
    if (!draft.name.trim()) { notify.error('请填写工作流名称'); return; }
    setSaving(true);
    try {
      const config = {
        code: draft.code,
        nodeChain: ['main'],
        inputVariables: draft.inputs.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({ name })),
        outputVariables: draft.outputs.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({ name })),
        timeout: 120,
      };
      if (draft.id) {
        await workflowApi.update(projectId, draft.id, { name: draft.name.trim(), config, status: draft.status });
        notify.success('已保存');
      } else {
        await workflowApi.create(projectId, { name: draft.name.trim(), config });
        notify.success('工作流已创建');
      }
      await load();
      setDraft(null);
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function remove(wf: Workflow) {
    if (!projectId) return;
    if (!window.confirm(`确定删除工作流 "${wf.name}"？关联按钮字段将失效。`)) return;
    try {
      await workflowApi.delete(projectId, wf.id);
      notify.success('已删除');
      if (draft?.id === wf.id) setDraft(null);
      await load();
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '删除失败');
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" title="工作流管理">
          <WorkflowIcon className="w-3.5 h-3.5" />
          工作流
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-[560px] sm:max-w-[560px] p-0 flex flex-col">
        <SheetHeader className="px-4 py-3 border-b">
          <SheetTitle className="flex items-center gap-2 text-base">
            <WorkflowIcon className="w-4 h-4" /> 工作流管理
          </SheetTitle>
        </SheetHeader>

        <div className="flex-1 flex min-h-0">
          {/* 列表 */}
          <div className="w-48 border-r flex flex-col min-h-0">
            <div className="p-2">
              <Button
                variant="outline" size="sm" className="w-full h-8 gap-1 text-xs"
                onClick={() => setDraft({ ...emptyDraft })}
              >
                <Plus className="w-3.5 h-3.5" /> 新建工作流
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
              {loading && (
                <div className="flex items-center gap-2 text-xs text-gray-400 px-2 py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> 加载中…
                </div>
              )}
              {!loading && workflows.length === 0 && (
                <p className="text-xs text-gray-400 px-2 py-2">暂无工作流</p>
              )}
              {workflows.map((wf) => (
                <button
                  key={wf.id}
                  onClick={() => editWorkflow(wf)}
                  className={`w-full text-left px-2 py-1.5 rounded text-xs truncate transition-colors ${
                    draft?.id === wf.id ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50 text-gray-700'
                  }`}
                  title={wf.name}
                >
                  {wf.name}
                </button>
              ))}
            </div>
          </div>

          {/* 编辑器 */}
          <div className="flex-1 min-w-0 overflow-y-auto p-4">
            {!draft ? (
              <div className="h-full flex items-center justify-center text-sm text-gray-400 text-center px-6">
                选择左侧工作流编辑，或点击「新建工作流」。<br />
                工作流定义后，可在「按钮」字段的配置里选择并映射字段。
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-sm font-medium">名称</Label>
                  <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-8" placeholder="工作流名称" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-gray-500">输入变量（逗号分隔）</Label>
                    <Input value={draft.inputs} onChange={(e) => setDraft({ ...draft, inputs: e.target.value })} className="h-8" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-gray-500">输出变量（逗号分隔）</Label>
                    <Input value={draft.outputs} onChange={(e) => setDraft({ ...draft, outputs: e.target.value })} className="h-8" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-gray-500">
                    Python 代码（main(input) → {'{'}&quot;outputs&quot;: {'{'}…{'}'}{'}'}）
                  </Label>
                  <Textarea
                    value={draft.code}
                    onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                    rows={12}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  {draft.id ? (
                    <Button
                      variant="ghost" size="sm"
                      className="h-8 gap-1 text-xs text-red-500 hover:text-red-600 hover:bg-red-50"
                      onClick={() => { const wf = workflows.find((w) => w.id === draft.id); if (wf) void remove(wf); }}
                    >
                      <Trash2 className="w-3.5 h-3.5" /> 删除
                    </Button>
                  ) : <span />}
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" className="h-8" onClick={() => setDraft(null)}>取消</Button>
                    <Button size="sm" className="h-8" onClick={save} disabled={saving}>
                      {saving && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}
                      {draft.id ? '保存' : '创建'}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
