'use client';

/**
 * 按钮字段配置编辑器（嵌入 FieldConfigPanel，type='button' 时显示）。
 *
 * 自包含：拉取/新建项目工作流、选择工作流、把工作流的输入/输出变量映射到字段、设置按钮文案。
 * 产出 ButtonFieldConfig，由 FieldConfigPanel 存入 field.config.buttonConfig。
 */

import { useEffect, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { workflowApi } from '@/lib/api';
import { notify } from '@/lib/notify';
import type { ButtonFieldConfig, Workflow } from '@/types';

interface Props {
  projectId: string;
  /** 可作为输入/输出映射目标的字段（应排除按钮字段自身）。 */
  fields: Array<{ id: string; name: string }>;
  value: ButtonFieldConfig | null;
  onChange: (cfg: ButtonFieldConfig) => void;
}

const DEFAULT_CODE = `def main(input):
    # input 为 { 变量名: 值 } 字典
    # 返回 {"outputs": { 输出变量名: 值 }}
    return {"outputs": {"answer": input.get("text", "")}}`;

const selectCls =
  'w-full h-8 rounded border border-gray-300 bg-white px-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400';

export function ButtonFieldConfigEditor({ projectId, fields, value, onChange }: Props) {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [savingNew, setSavingNew] = useState(false);

  // 新建工作流表单
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState(DEFAULT_CODE);
  const [newInputs, setNewInputs] = useState('text');
  const [newOutputs, setNewOutputs] = useState('answer');

  useEffect(() => {
    let alive = true;
    workflowApi
      .getAll(projectId)
      .then((list) => { if (alive) setWorkflows(list); })
      .catch(() => { if (alive) setWorkflows([]); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [projectId]);

  const selected = workflows.find((w) => w.id === value?.workflowId) || null;

  function emit(patch: Partial<ButtonFieldConfig>) {
    const base: ButtonFieldConfig = value ?? {
      workflowId: '',
      buttonLabel: '运行',
      inputMapping: [],
      outputMapping: [],
    };
    onChange({ ...base, ...patch });
  }

  function selectWorkflow(wfId: string) {
    const wf = workflows.find((w) => w.id === wfId);
    const prevIn = new Map((value?.inputMapping ?? []).map((m) => [m.variableName, m.fieldId]));
    const prevOut = new Map((value?.outputMapping ?? []).map((m) => [m.variableName, m.fieldId]));
    const inVars = wf?.config?.inputVariables ?? [];
    const outVars = wf?.config?.outputVariables ?? [];
    emit({
      workflowId: wfId,
      inputMapping: inVars.map((v) => ({ variableName: v.name, fieldId: prevIn.get(v.name) ?? '' })),
      outputMapping: outVars.map((v) => ({ variableName: v.name, fieldId: prevOut.get(v.name) ?? '' })),
    });
  }

  function setMappingField(kind: 'input' | 'output', variableName: string, fieldId: string) {
    const key = kind === 'input' ? 'inputMapping' : 'outputMapping';
    const list = (value?.[key] ?? []).slice();
    const idx = list.findIndex((m) => m.variableName === variableName);
    if (idx >= 0) list[idx] = { variableName, fieldId };
    else list.push({ variableName, fieldId });
    emit({ [key]: list } as Partial<ButtonFieldConfig>);
  }

  function fieldIdFor(kind: 'input' | 'output', variableName: string): string {
    const list = kind === 'input' ? value?.inputMapping : value?.outputMapping;
    return list?.find((m) => m.variableName === variableName)?.fieldId ?? '';
  }

  async function createWorkflow() {
    if (!newName.trim()) { notify.error('请填写工作流名称'); return; }
    setSavingNew(true);
    try {
      const inputVariables = newInputs.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({ name }));
      const outputVariables = newOutputs.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({ name }));
      const wf = await workflowApi.create(projectId, {
        name: newName.trim(),
        config: {
          code: newCode,
          nodeChain: ['main'],
          inputVariables,
          outputVariables,
          timeout: 120,
        },
      });
      setWorkflows((prev) => [wf, ...prev]);
      setCreating(false);
      setNewName('');
      // 自动选中并按变量初始化映射
      const prevIn = new Map<string, string>();
      const prevOut = new Map<string, string>();
      emit({
        workflowId: wf.id,
        inputMapping: inputVariables.map((v) => ({ variableName: v.name, fieldId: prevIn.get(v.name) ?? '' })),
        outputMapping: outputVariables.map((v) => ({ variableName: v.name, fieldId: prevOut.get(v.name) ?? '' })),
      });
      notify.success('工作流已创建');
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '创建工作流失败');
    } finally {
      setSavingNew(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-400 py-3">
        <Loader2 className="w-4 h-4 animate-spin" /> 加载工作流…
      </div>
    );
  }

  return (
    <div className="space-y-4 border-t pt-4">
      <div className="space-y-1.5">
        <Label className="text-sm font-medium">工作流</Label>
        <div className="flex items-center gap-2">
          <select
            className={selectCls}
            value={value?.workflowId || ''}
            onChange={(e) => selectWorkflow(e.target.value)}
          >
            <option value="">— 选择工作流 —</option>
            {workflows.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 shrink-0"
            onClick={() => setCreating((v) => !v)}
          >
            <Plus className="w-3.5 h-3.5" /> 新建
          </Button>
        </div>
      </div>

      {creating && (
        <div className="space-y-2 rounded border border-dashed border-gray-300 p-3 bg-gray-50/50">
          <Input placeholder="工作流名称" value={newName} onChange={(e) => setNewName(e.target.value)} className="h-8" />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs text-gray-500">输入变量（逗号分隔）</Label>
              <Input value={newInputs} onChange={(e) => setNewInputs(e.target.value)} className="h-8" />
            </div>
            <div>
              <Label className="text-xs text-gray-500">输出变量（逗号分隔）</Label>
              <Input value={newOutputs} onChange={(e) => setNewOutputs(e.target.value)} className="h-8" />
            </div>
          </div>
          <div>
            <Label className="text-xs text-gray-500">Python 代码（main(input) → {'{'}&quot;outputs&quot;: {'{'}…{'}'}{'}'}）</Label>
            <Textarea value={newCode} onChange={(e) => setNewCode(e.target.value)} rows={6} className="font-mono text-xs" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setCreating(false)}>取消</Button>
            <Button type="button" size="sm" onClick={createWorkflow} disabled={savingNew}>
              {savingNew && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}创建
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-sm font-medium">按钮文案</Label>
        <Input
          value={value?.buttonLabel ?? ''}
          placeholder="运行"
          className="h-8"
          onChange={(e) => emit({ buttonLabel: e.target.value })}
        />
      </div>

      {selected && (
        <>
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">输入映射（变量 → 字段）</Label>
            {(selected.config?.inputVariables ?? []).length === 0 && (
              <p className="text-xs text-gray-400">该工作流无输入变量</p>
            )}
            {(selected.config?.inputVariables ?? []).map((v) => (
              <div key={v.name} className="flex items-center gap-2">
                <span className="text-xs font-mono text-gray-600 w-24 shrink-0 truncate" title={v.name}>{v.name}</span>
                <select
                  className={selectCls}
                  value={fieldIdFor('input', v.name)}
                  onChange={(e) => setMappingField('input', v.name, e.target.value)}
                >
                  <option value="">— 选择字段 —</option>
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label className="text-sm font-medium">输出映射（变量 → 字段）</Label>
            {(selected.config?.outputVariables ?? []).length === 0 && (
              <p className="text-xs text-gray-400">该工作流无输出变量</p>
            )}
            {(selected.config?.outputVariables ?? []).map((v) => (
              <div key={v.name} className="flex items-center gap-2">
                <span className="text-xs font-mono text-gray-600 w-24 shrink-0 truncate" title={v.name}>{v.name}</span>
                <select
                  className={selectCls}
                  value={fieldIdFor('output', v.name)}
                  onChange={(e) => setMappingField('output', v.name, e.target.value)}
                >
                  <option value="">— 选择字段 —</option>
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
