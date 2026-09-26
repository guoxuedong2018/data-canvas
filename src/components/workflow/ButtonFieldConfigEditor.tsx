'use client';

/**
 * 按钮字段配置编辑器（嵌入 FieldConfigPanel，type='button' 时显示）。
 *
 * 职责：选择项目工作流 + 把工作流的输入/输出变量映射到字段 + 设置按钮文案。
 * 工作流的创建/代码编辑/AI 助手/调试在工具栏「工作流」管理面板里完成（职责分离）。
 * 产出 ButtonFieldConfig，由 FieldConfigPanel 存入 field.config.buttonConfig。
 */

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { workflowApi } from '@/lib/api';
import type { ButtonFieldConfig, Workflow } from '@/types';
import { Loader2, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';

interface Props {
  projectId: string;
  /** 可作为输入/输出映射目标的字段（应排除按钮字段自身）。 */
  fields: Array<{ id: string; name: string }>;
  value: ButtonFieldConfig | null;
  onChange: (cfg: ButtonFieldConfig) => void;
}

const selectCls =
  'w-full h-8 rounded border border-gray-300 bg-white px-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400';

export function ButtonFieldConfigEditor({ projectId, fields, value, onChange }: Props) {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    workflowApi
      .getAll(projectId)
      .then(setWorkflows)
      .catch(() => setWorkflows([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let alive = true;
    workflowApi
      .getAll(projectId)
      .then((list) => {
        if (alive) setWorkflows(list);
      })
      .catch(() => {
        if (alive) setWorkflows([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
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
        <div className="flex items-center justify-between">
          <Label className="text-sm font-medium">工作流</Label>
          <button type="button" onClick={load} className="text-gray-400 hover:text-gray-600" title="刷新列表">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
        <select className={selectCls} value={value?.workflowId || ''} onChange={(e) => selectWorkflow(e.target.value)}>
          <option value="">— 选择工作流 —</option>
          {workflows.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        {workflows.length === 0 && (
          <p className="text-xs text-gray-400">还没有工作流。在表格工具栏的「工作流」中新建后回来选择。</p>
        )}
      </div>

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
                <span className="text-xs font-mono text-gray-600 w-24 shrink-0 truncate" title={v.name}>
                  {v.name}
                </span>
                <select
                  className={selectCls}
                  value={fieldIdFor('input', v.name)}
                  onChange={(e) => setMappingField('input', v.name, e.target.value)}
                >
                  <option value="">— 选择字段 —</option>
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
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
                <span className="text-xs font-mono text-gray-600 w-24 shrink-0 truncate" title={v.name}>
                  {v.name}
                </span>
                <select
                  className={selectCls}
                  value={fieldIdFor('output', v.name)}
                  onChange={(e) => setMappingField('output', v.name, e.target.value)}
                >
                  <option value="">— 选择字段 —</option>
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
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
