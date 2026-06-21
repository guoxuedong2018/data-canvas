'use client';

import { Upload, Plus, Table2, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/lib/store';

/**
 * 空表格引导卡片
 *
 * 在项目数据为空时，替代空白表格区域显示引导内容。
 * 用户执行任意操作（导入/添加行）后，自动由数据驱动消失。
 *
 * 解耦设计：
 * - 不修改 TableViewV2 内部逻辑
 * - 通过 store action 触发操作
 * - 整个组件可直接删除而不影响任何功能
 */
export function EmptyTableGuide() {
  const addRow = useAppStore(state => state.addRow);
  const addField = useAppStore(state => state.addField);
  const currentProject = useAppStore(state => state.currentProject);
  const setImportDialogOpen = useAppStore(state => state.setImportDialogOpen);

  const handleImport = () => {
    setImportDialogOpen(true);
  };

  const handleAddRow = async () => {
    // 空表场景下，添加首行的同时确保至少存在一个字段列，
    // 否则用户会看到一行空数据但没有任何列，无法继续操作
    const hasField = (currentProject?.fields?.length ?? 0) > 0;
    const hasRow = (currentProject?.data?.length ?? 0) > 0;
    if (!hasField) {
      await addField({
        id: `field-${Date.now()}`,
        name: '字段 1',
        type: 'text',
        componentType: 'input',
      });
      if ((useAppStore.getState().currentProject?.fields?.length ?? 0) === 0) {
        return;
      }
    }
    if (!hasRow) {
      await addRow();
    }
  };

  return (
    <div className="flex items-center justify-center h-full bg-gray-50/30">
      <div className="max-w-lg w-full mx-auto px-6">
        {/* 主引导卡片 */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-8">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-blue-50 mb-3">
              <Table2 className="w-6 h-6 text-blue-500" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">开始构建你的数据</h3>
            <p className="text-sm text-gray-500 mt-1">导入已有文件，或从空表格开始</p>
          </div>

          {/* 两个主要操作 */}
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={handleImport}
              className="group flex flex-col items-center gap-2 p-4 rounded-lg border border-gray-200 hover:border-blue-300 hover:bg-blue-50/50 transition-all cursor-pointer"
            >
              <div className="w-10 h-10 rounded-lg bg-blue-50 group-hover:bg-blue-100 flex items-center justify-center transition-colors">
                <Upload className="w-5 h-5 text-blue-500" />
              </div>
              <div className="text-center">
                <div className="text-sm font-medium text-gray-900">导入数据</div>
                <div className="text-xs text-gray-400 mt-0.5">Excel / CSV</div>
              </div>
            </button>

            <button
              onClick={handleAddRow}
              className="group flex flex-col items-center gap-2 p-4 rounded-lg border border-gray-200 hover:border-green-300 hover:bg-green-50/50 transition-all cursor-pointer"
            >
              <div className="w-10 h-10 rounded-lg bg-green-50 group-hover:bg-green-100 flex items-center justify-center transition-colors">
                <Plus className="w-5 h-5 text-green-500" />
              </div>
              <div className="text-center">
                <div className="text-sm font-medium text-gray-900">添加首行</div>
                <div className="text-xs text-gray-400 mt-0.5">从空表开始</div>
              </div>
            </button>
          </div>

          {/* 快速提示 */}
          <div className="mt-5 pt-4 border-t border-gray-100">
            <div className="flex items-start gap-2 text-xs text-gray-400">
              <ArrowRight className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
              <span>
                添加数据后，双击表头可配置字段类型（AI 自动填充、Python 计算等）
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
