/**
 * TableViewV2 - 基于 react-data-grid 的表格组件
 *
 * 这是 Build 模式表格的新版实现，使用 react-data-grid 替代自定义实现。
 *
 * 功能特性：
 * - 虚拟滚动（内置）
 * - 列拖拽排序
 * - 列宽调整
 * - 单元格编辑
 * - 实时协作
 * - 多选行
 * - 多单元格选择（Shift+Click / Cmd+Click）
 * - 多单元格复制粘贴
 * - 保持原始数据顺序（禁用自动排序）
 */

'use client';

import { CellContextMenu } from '@/components/CellContextMenu';
import { MAX_CELL_LENGTH, formatCharCount, truncateToLimit } from '@/lib/cellLimits';
import { getClipboardUnavailableReason, isSecureContext, readFromClipboard, writeToClipboard } from '@/lib/clipboard';
import { notify } from '@/lib/notify';
import { useAppStore } from '@/lib/store';
import type { DataRow, FieldDefinition } from '@/types';
import { Lock } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataGrid, { SelectColumn } from 'react-data-grid';
import type { CellClickArgs, CellSelectArgs, Column, CopyEvent, FillEvent, PasteEvent } from 'react-data-grid';
import { createIndexColumn, fieldsToColumns } from './columns';
import { CollaborationProvider, useCollaboration } from './hooks';
import 'react-data-grid/lib/styles.css';
import './styles.css';

// ============= 类型定义 =============

/** 单元格位置 */
interface CellPosition {
  rowIdx: number;
  colIdx: number;
  rowId: string;
  fieldId: string;
}

interface TableViewV2Props {
  /** 项目 ID */
  projectId: string;
  /** 字段定义 */
  fields: FieldDefinition[];
  /** 数据行 */
  rows: DataRow[];
  /** 可见字段 ID 列表 */
  visibleFieldIds?: string[];
  /** 单元格更新回调 */
  onCellUpdate?: (rowId: string, fieldId: string, value: unknown) => void;
  /** 行点击回调 */
  onRowClick?: (row: DataRow) => void;
  /** 打开字段配置回调 */
  onOpenFieldConfig?: (fieldId: string) => void;
  /** AI/Python 工具批量执行回调 */
  onBatchExecute?: (fieldId: string) => void;
  /** 跳转到 Review 视图回调 */
  onGoToReview?: (rowId: string) => void;
  /** 字段重排序回调 */
  onReorderFields?: (sourceFieldId: string, targetFieldId: string) => void;
  /** 在指定行后插入新行回调 */
  onInsertRowAfter?: (afterRowId: string) => void;
  /** 删除多行回调 */
  onDeleteRows?: (rowIds: string[]) => void;
  /** 类名 */
  className?: string;
}

// ============= 内部表格组件 =============

interface InnerGridProps extends Omit<TableViewV2Props, 'projectId'> {
  /** 选中行集合 */
  selectedRows: ReadonlySet<string>;
  /** 选中行变更回调 */
  onSelectedRowsChange: (selectedRows: ReadonlySet<string>) => void;
}

function InnerGrid({
  fields,
  rows,
  visibleFieldIds,
  onCellUpdate,
  onRowClick,
  onOpenFieldConfig,
  onBatchExecute,
  onGoToReview,
  onReorderFields,
  onInsertRowAfter,
  selectedRows,
  onSelectedRowsChange,
  className,
}: InnerGridProps) {
  const { broadcastCellFocus, broadcastCellBlur } = useCollaboration();
  const canEditCell = useAppStore((state) => state.canEditCell);

  // 本地行状态（用于编辑）- 保持原始顺序
  const [localRows, setLocalRows] = useState(rows);

  // 多单元格选择状态
  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set()); // "rowId|fieldId" 格式
  const [anchorCell, setAnchorCell] = useState<CellPosition | null>(null); // 锚点单元格（Shift 选择起点）

  // 右键菜单状态
  const [contextMenuTarget, setContextMenuTarget] = useState<{
    rowId: string;
    rowIndex: number;
    fieldId: string;
    fieldName: string;
  } | null>(null);

  // 同步外部行数据变化（来自协作更新或其他来源）
  // 使用 optimisticUpdateManager 智能合并，保留有 pending 操作的单元格本地值
  useEffect(() => {
    // 动态导入避免循环依赖
    import('@/lib/optimisticUpdateManager').then(({ optimisticUpdateManager }) => {
      setLocalRows((prevLocal) => optimisticUpdateManager.mergeExternalData(prevLocal, rows));
    });
  }, [rows]);

  // 组件卸载时清除聚焦状态
  useEffect(() => {
    return () => {
      broadcastCellBlur();
    };
  }, [broadcastCellBlur]);

  // 构建列配置
  const columns = useMemo(() => {
    const dataColumns = fieldsToColumns(fields, {
      visibleFieldIds,
      onOpenConfig: onOpenFieldConfig,
      onCellUpdate,
      onBatchExecute,
    });

    // 自定义 SelectColumn 的宽度以确保一致性
    const customSelectColumn: Column<DataRow> = {
      ...SelectColumn,
      width: 35,
      minWidth: 35,
      maxWidth: 35,
    };

    // 添加选择列和序号列
    return [customSelectColumn, createIndexColumn(onGoToReview, onInsertRowAfter), ...dataColumns];
  }, [fields, visibleFieldIds, onOpenFieldConfig, onCellUpdate, onBatchExecute, onGoToReview, onInsertRowAfter]);

  // 行变更处理 - 保持原始顺序，只更新单元格值
  const handleRowsChange = useCallback(
    (newRows: DataRow[], { indexes, column }: { indexes: number[]; column: Column<DataRow> }) => {
      setLocalRows(newRows);

      // 通知外部更新
      if (onCellUpdate && column) {
        for (const idx of indexes) {
          const row = newRows[idx];
          if (row) {
            onCellUpdate(row.id, column.key as string, row[column.key]);
          }
        }
      }
    },
    [onCellUpdate],
  );

  // 计算选区范围的辅助函数
  const calculateSelectionRange = useCallback(
    (startCell: CellPosition, endRowIdx: number, endColIdx: number) => {
      const minRowIdx = Math.min(startCell.rowIdx, endRowIdx);
      const maxRowIdx = Math.max(startCell.rowIdx, endRowIdx);
      const minColIdx = Math.min(startCell.colIdx, endColIdx);
      const maxColIdx = Math.max(startCell.colIdx, endColIdx);

      const newSelection = new Set<string>();
      for (let r = minRowIdx; r <= maxRowIdx; r++) {
        for (let c = minColIdx; c <= maxColIdx; c++) {
          const col = columns[c];
          if (col && !col.key.startsWith('__')) {
            const targetRow = localRows[r];
            if (targetRow) {
              newSelection.add(`${targetRow.id}|${col.key}`);
            }
          }
        }
      }
      return newSelection;
    },
    [columns, localRows],
  );

  // 单元格点击 - 处理多选逻辑和触发其他事件
  const handleCellClick = useCallback(
    (args: CellClickArgs<DataRow, unknown>, event: React.MouseEvent) => {
      const { row, column, selectCell } = args;
      const fieldId = column.key as string;

      // 忽略系统列
      if (fieldId === '__select__' || fieldId === '__index__') {
        // 点击系统列时清除多单元格选择
        setSelectedCells(new Set());
        setAnchorCell(null);
        return;
      }

      // 获取行索引和列索引
      const rowIdx = localRows.findIndex((r) => r.id === row.id);
      const colIdx = columns.findIndex((c) => c.key === fieldId);
      if (rowIdx < 0 || colIdx < 0) return;

      const cellKey = `${row.id}|${fieldId}`;
      const cellPosition: CellPosition = { rowIdx, colIdx, rowId: row.id, fieldId };

      if (event.shiftKey && anchorCell) {
        // Shift+Click: 范围选择
        event.preventDefault();
        const newSelection = calculateSelectionRange(anchorCell, rowIdx, colIdx);
        setSelectedCells(newSelection);
        // 更新原生选择到当前单元格，不启用编辑器
        selectCell(false);
      } else if (event.metaKey || event.ctrlKey) {
        // Cmd/Ctrl+Click: 切换单个单元格
        event.preventDefault();
        const newSelection = new Set(selectedCells);
        if (newSelection.has(cellKey)) {
          newSelection.delete(cellKey);
        } else {
          newSelection.add(cellKey);
        }
        setSelectedCells(newSelection);
        setAnchorCell(cellPosition);
        // 更新原生选择到当前单元格，不启用编辑器
        selectCell(false);
      } else {
        // 普通点击: 设置单个单元格为锚点，清除之前的多选
        const newSet = new Set<string>([cellKey]);
        setSelectedCells(newSet);
        setAnchorCell(cellPosition);
      }

      // 广播编辑位置
      broadcastCellFocus(row.id, fieldId);

      // 触发行点击
      if (onRowClick) {
        onRowClick(row);
      }
    },
    [broadcastCellFocus, onRowClick, columns, localRows, anchorCell, selectedCells, calculateSelectionRange],
  );

  // 右键菜单处理
  const handleContextMenu = useCallback(
    (event: React.MouseEvent) => {
      // 找到点击的单元格
      const target = event.target as HTMLElement;
      const cell = target.closest('.rdg-cell') as HTMLElement | null;
      if (!cell) return;

      // 使用 aria-colindex 获取列索引（比 DOM 索引更可靠）
      // aria-colindex 是 1-based，需要减 1 转为数组索引
      const ariaColIndex = cell.getAttribute('aria-colindex');
      if (!ariaColIndex) return;

      const cellIndex = Number.parseInt(ariaColIndex, 10) - 1;
      if (cellIndex < 0 || cellIndex >= columns.length) return;

      // 获取列信息
      const col = columns[cellIndex];
      if (!col || col.key.startsWith('__')) return; // 忽略系统列

      // 获取行信息
      const row = cell.closest('.rdg-row') as HTMLElement | null;
      if (!row) return;

      const rowIndex = Number.parseInt(row.getAttribute('aria-rowindex') || '0', 10) - 2; // aria-rowindex 从 1 开始，且有表头行
      if (rowIndex < 0 || rowIndex >= localRows.length) return;

      const targetRow = localRows[rowIndex];
      if (!targetRow) return;

      // 找到字段名称
      const field = fields.find((f) => f.id === col.key);

      // 更新右键菜单目标
      setContextMenuTarget({
        rowId: targetRow.id,
        rowIndex,
        fieldId: col.key,
        fieldName: field?.name || col.key,
      });
    },
    [columns, localRows, fields],
  );

  // 列重排序处理
  const handleColumnsReorder = useCallback(
    (sourceKey: string, targetKey: string) => {
      // 忽略系统列的拖拽
      if (sourceKey.startsWith('__') || targetKey.startsWith('__')) return;

      if (onReorderFields) {
        onReorderFields(sourceKey, targetKey);
      }
    },
    [onReorderFields],
  );

  // 获取行 key
  const rowKeyGetter = useCallback((row: DataRow) => row.id, []);

  // 容器 ref
  const containerRef = useRef<HTMLDivElement>(null);

  // 当退出多选模式时，手动清除 DOM 上残留的多选样式
  useEffect(() => {
    if (selectedCells.size <= 1 && containerRef.current) {
      // 延迟执行，等待 DataGrid 完成渲染
      setTimeout(() => {
        if (containerRef.current) {
          const highlightedCells = containerRef.current.querySelectorAll('.rdg-cell-selected-multi');
          highlightedCells.forEach((cell) => {
            cell.classList.remove('rdg-cell-selected-multi');
          });
        }
      }, 50);
    }
  }, [selectedCells.size]);

  // 拖拽填充处理 - 将源单元格值复制到目标行
  const handleFill = useCallback(
    ({ columnKey, sourceRow, targetRow }: FillEvent<DataRow>): DataRow => {
      // 忽略系统列
      if (columnKey.startsWith('__')) return targetRow;

      const sourceValue = sourceRow[columnKey];
      const updatedRow = { ...targetRow, [columnKey]: sourceValue };

      // 通知外部更新
      if (onCellUpdate) {
        onCellUpdate(targetRow.id, columnKey, sourceValue);
      }

      return updatedRow;
    },
    [onCellUpdate],
  );

  // 复制处理 - 支持多单元格（由 react-data-grid 的 onCopy 触发）
  const handleCopy = useCallback(
    ({ sourceColumnKey, sourceRow }: CopyEvent<DataRow>): void => {
      // 忽略系统列
      if (sourceColumnKey.startsWith('__')) return;

      // 多单元格复制
      if (selectedCells.size > 1) {
        // 按行和列组织数据
        const cellsByRow = new Map<string, Map<string, unknown>>();
        const rowOrder: string[] = [];
        const colOrder: string[] = [];
        const colOrderSet = new Set<string>();

        // 收集所有选中的单元格
        selectedCells.forEach((cellKey) => {
          const [rowId, fieldId] = cellKey.split('|');
          if (!cellsByRow.has(rowId)) {
            cellsByRow.set(rowId, new Map());
            rowOrder.push(rowId);
          }
          const row = localRows.find((r) => r.id === rowId);
          if (row) {
            cellsByRow.get(rowId)!.set(fieldId, row[fieldId]);
            if (!colOrderSet.has(fieldId)) {
              colOrderSet.add(fieldId);
              colOrder.push(fieldId);
            }
          }
        });

        // 按原始行顺序排序
        rowOrder.sort((a, b) => {
          const idxA = localRows.findIndex((r) => r.id === a);
          const idxB = localRows.findIndex((r) => r.id === b);
          return idxA - idxB;
        });

        // 按原始列顺序排序
        colOrder.sort((a, b) => {
          const idxA = columns.findIndex((c) => c.key === a);
          const idxB = columns.findIndex((c) => c.key === b);
          return idxA - idxB;
        });

        // 转义单元格值
        const escapeCell = (value: unknown): string => {
          if (value === null || value === undefined) return '';
          const str = String(value);
          if (str.includes('\t') || str.includes('\n') || str.includes('\r') || str.includes('"')) {
            return '"' + str.replace(/"/g, '""') + '"';
          }
          return str;
        };

        // 生成 TSV 格式
        const lines = rowOrder.map((rowId) => {
          const rowData = cellsByRow.get(rowId)!;
          return colOrder
            .map((fieldId) => {
              const value = rowData.get(fieldId);
              return escapeCell(value);
            })
            .join('\t');
        });

        const textValue = lines.join('\n');

        writeToClipboard(textValue).then((success) => {
          if (success) {
            notify.info(`已复制 ${selectedCells.size} 个单元格`);
          } else {
            notify.error('复制失败，请检查浏览器权限');
          }
        });
        return;
      }

      // 单个单元格复制
      const value = sourceRow[sourceColumnKey];
      const textValue = value === null || value === undefined ? '' : String(value);

      writeToClipboard(textValue).catch((err) => {
        console.error('Failed to copy to clipboard:', err);
      });
    },
    [selectedCells, localRows, columns],
  );

  // 粘贴处理 - 从剪贴板粘贴值到目标单元格
  const handlePaste = useCallback(
    ({ sourceColumnKey, sourceRow, targetColumnKey, targetRow }: PasteEvent<DataRow>): DataRow => {
      // 忽略系统列
      if (targetColumnKey.startsWith('__')) return targetRow;

      // 找到目标单元格的位置
      const targetRowIdx = localRows.findIndex((r) => r.id === targetRow.id);
      const targetColIdx = columns.findIndex((c) => c.key === targetColumnKey);

      // 异步从系统剪贴板读取并粘贴（覆盖 DataGrid 的内部粘贴）
      readFromClipboard()
        .then((text) => {
          if (!text || text.length === 0) {
            // 剪贴板为空或读取失败
            if (!isSecureContext()) {
              notify.warning(`粘贴失败：${getClipboardUnavailableReason()}`);
            }
            return;
          }

          // 解析 TSV 格式
          const parseTSV = (text: string): string[][] => {
            const result: string[][] = [];
            let currentRow: string[] = [];
            let currentCell = '';
            let inQuotes = false;
            let i = 0;

            while (i < text.length) {
              const char = text[i];
              const nextChar = text[i + 1];

              if (inQuotes) {
                if (char === '"') {
                  if (nextChar === '"') {
                    currentCell += '"';
                    i += 2;
                  } else {
                    inQuotes = false;
                    i++;
                  }
                } else {
                  currentCell += char;
                  i++;
                }
              } else {
                if (char === '"') {
                  inQuotes = true;
                  i++;
                } else if (char === '\t') {
                  currentRow.push(currentCell);
                  currentCell = '';
                  i++;
                } else if (char === '\n' || (char === '\r' && nextChar === '\n')) {
                  currentRow.push(currentCell);
                  result.push(currentRow);
                  currentRow = [];
                  currentCell = '';
                  i += char === '\r' ? 2 : 1;
                } else if (char === '\r') {
                  currentRow.push(currentCell);
                  result.push(currentRow);
                  currentRow = [];
                  currentCell = '';
                  i++;
                } else {
                  currentCell += char;
                  i++;
                }
              }
            }

            if (currentCell || currentRow.length > 0) {
              currentRow.push(currentCell);
              result.push(currentRow);
            }

            while (result.length > 0 && result[result.length - 1].length === 1 && result[result.length - 1][0] === '') {
              result.pop();
            }

            return result;
          };

          const clipboardData = parseTSV(text);

          if (clipboardData.length === 0 || !clipboardData[0]) return;

          // 从系统剪贴板粘贴所有单元格
          if (targetRowIdx >= 0 && targetColIdx >= 0) {
            let pasteCount = 0;
            let skippedCount = 0;

            // 收集非系统列的索引
            const targetColIndices: number[] = [];
            for (let i = targetColIdx; i < columns.length && targetColIndices.length < clipboardData[0].length; i++) {
              if (!columns[i].key.startsWith('__')) {
                targetColIndices.push(i);
              }
            }

            let truncatedCount = 0;
            for (let rowOffset = 0; rowOffset < clipboardData.length; rowOffset++) {
              const rowData = clipboardData[rowOffset];
              const pasteRowIdx = targetRowIdx + rowOffset;

              if (pasteRowIdx >= localRows.length) break;

              const pasteRow = localRows[pasteRowIdx];

              for (let colOffset = 0; colOffset < rowData.length && colOffset < targetColIndices.length; colOffset++) {
                const pasteColIdx = targetColIndices[colOffset];
                const pasteCol = columns[pasteColIdx];
                const fieldId = pasteCol.key as string;

                // 检查权限
                if (!canEditCell(pasteRow.id, fieldId)) {
                  skippedCount++;
                  continue;
                }

                let value = rowData[colOffset];

                // 检查并截断超长内容
                if (typeof value === 'string' && value.length > MAX_CELL_LENGTH) {
                  value = value.slice(0, MAX_CELL_LENGTH);
                  truncatedCount++;
                }

                if (onCellUpdate) {
                  onCellUpdate(pasteRow.id, fieldId, value);
                  pasteCount++;
                }
              }
            }

            if (pasteCount > 0) {
              let message = `已粘贴 ${pasteCount} 个单元格`;
              if (skippedCount > 0) {
                message += `（${skippedCount} 个被跳过，锁定或无权限）`;
              }
              if (truncatedCount > 0) {
                message += `，其中 ${truncatedCount} 个因超出限制（${formatCharCount(MAX_CELL_LENGTH)} 字符）被截断`;
                notify.warning(message);
              } else {
                notify.info(message);
              }
            } else if (skippedCount > 0) {
              notify.warning('所有目标单元格无法编辑（锁定或无权限）');
            }
          }
        })
        .catch((err) => {
          console.error('[handlePaste] Failed to read clipboard:', err);
          notify.warning(`粘贴失败：${getClipboardUnavailableReason()}`);
        });

      // 同步返回（DataGrid 要求同步返回，但我们的异步更新会覆盖它）
      // 返回一个临时值，稍后会被 onCellUpdate 的结果替换
      return targetRow;
    },
    [onCellUpdate, localRows, columns, canEditCell],
  );

  // 键盘事件处理 - 多单元格复制粘贴和删除
  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      // 如果焦点在可编辑元素中，不处理（让原生行为生效）
      const activeElement = document.activeElement;
      const isInEditableElement =
        activeElement instanceof HTMLInputElement ||
        activeElement instanceof HTMLTextAreaElement ||
        activeElement instanceof HTMLSelectElement ||
        (activeElement instanceof HTMLElement && activeElement.isContentEditable);

      if (isInEditableElement) {
        return;
      }

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const modKey = isMac ? e.metaKey : e.ctrlKey;

      // Delete/Backspace: 清空选中的单元格
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedCells.size > 0) {
        e.preventDefault();

        // 过滤出可编辑的单元格
        const editableCells: Array<{ rowId: string; fieldId: string }> = [];
        const blockedCount = { locked: 0, noPermission: 0 };

        selectedCells.forEach((cellKey) => {
          const [rowId, fieldId] = cellKey.split('|');
          if (rowId && fieldId) {
            if (canEditCell(rowId, fieldId)) {
              editableCells.push({ rowId, fieldId });
            } else {
              blockedCount.locked++;
            }
          }
        });

        // 如果没有可编辑的单元格
        if (editableCells.length === 0) {
          notify.warning('所选单元格无法编辑（锁定或无权限）');
          return;
        }

        // 清空可编辑的单元格
        editableCells.forEach(({ rowId, fieldId }) => {
          if (onCellUpdate) {
            const field = fields.find((f) => f.id === fieldId);
            const emptyValue = field?.type === 'multi-select' ? [] : '';
            onCellUpdate(rowId, fieldId, emptyValue);
          }
        });

        // 显示结果消息
        if (blockedCount.locked > 0) {
          notify.info(`已清空 ${editableCells.length} 个单元格（${blockedCount.locked} 个被跳过，锁定或无权限）`);
        } else {
          notify.info(`已清空 ${editableCells.length} 个单元格`);
        }
        return;
      }

      // Escape: 清除选择
      if (e.key === 'Escape') {
        setSelectedCells(new Set());
        setAnchorCell(null);
        return;
      }

      // Cmd/Ctrl+A: 全选当前可见单元格
      if (modKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const allCells = new Set<string>();
        localRows.forEach((row) => {
          columns.forEach((col) => {
            if (!col.key.startsWith('__')) {
              allCells.add(`${row.id}|${col.key}`);
            }
          });
        });
        setSelectedCells(allCells);
        notify.info(`已选中 ${allCells.size} 个单元格`);
        return;
      }

      // Cmd/Ctrl+C: 复制选中的单元格
      if (modKey && e.key.toLowerCase() === 'c' && selectedCells.size > 0) {
        e.preventDefault();

        // 按行和列组织数据
        const cellsByRow = new Map<string, Map<string, unknown>>();
        const rowOrder: string[] = [];
        const colOrder: string[] = [];
        const colOrderSet = new Set<string>();

        // 收集所有选中的单元格
        selectedCells.forEach((cellKey) => {
          const [rowId, fieldId] = cellKey.split('|');
          if (!cellsByRow.has(rowId)) {
            cellsByRow.set(rowId, new Map());
            rowOrder.push(rowId);
          }
          const row = localRows.find((r) => r.id === rowId);
          if (row) {
            cellsByRow.get(rowId)!.set(fieldId, row[fieldId]);
            if (!colOrderSet.has(fieldId)) {
              colOrderSet.add(fieldId);
              colOrder.push(fieldId);
            }
          }
        });

        // 按原始行顺序排序
        rowOrder.sort((a, b) => {
          const idxA = localRows.findIndex((r) => r.id === a);
          const idxB = localRows.findIndex((r) => r.id === b);
          return idxA - idxB;
        });

        // 按原始列顺序排序
        colOrder.sort((a, b) => {
          const idxA = columns.findIndex((c) => c.key === a);
          const idxB = columns.findIndex((c) => c.key === b);
          return idxA - idxB;
        });

        // 转义单元格值：如果包含制表符、换行符或引号，需要用引号包裹
        const escapeCell = (value: unknown): string => {
          if (value === null || value === undefined) return '';
          const str = String(value);
          // 如果包含特殊字符（制表符、换行、引号），需要用引号包裹并转义内部引号
          if (str.includes('\t') || str.includes('\n') || str.includes('\r') || str.includes('"')) {
            return '"' + str.replace(/"/g, '""') + '"';
          }
          return str;
        };

        // 生成 TSV 格式（Tab 分隔，支持引号转义）
        const lines = rowOrder.map((rowId) => {
          const rowData = cellsByRow.get(rowId)!;
          return colOrder
            .map((fieldId) => {
              const value = rowData.get(fieldId);
              return escapeCell(value);
            })
            .join('\t');
        });

        const textValue = lines.join('\n');

        writeToClipboard(textValue).then((success) => {
          if (success) {
            notify.info(`已复制 ${selectedCells.size} 个单元格`);
          } else {
            notify.error('复制失败，请检查浏览器权限');
          }
        });
        return;
      }

      // Cmd/Ctrl+V: 粘贴（支持多单元格）
      if (modKey && e.key.toLowerCase() === 'v') {
        if (!anchorCell) {
          return;
        }
        e.preventDefault();
        try {
          const text = await readFromClipboard();
          if (!text) {
            if (!isSecureContext()) {
              notify.warning(`粘贴失败：${getClipboardUnavailableReason()}`);
            }
            return;
          }

          // 解析 TSV 格式（支持引号包裹的多行内容）
          const parseTSV = (text: string): string[][] => {
            const result: string[][] = [];
            let currentRow: string[] = [];
            let currentCell = '';
            let inQuotes = false;
            let i = 0;

            while (i < text.length) {
              const char = text[i];
              const nextChar = text[i + 1];

              if (inQuotes) {
                if (char === '"') {
                  if (nextChar === '"') {
                    // 转义的引号 ""
                    currentCell += '"';
                    i += 2;
                  } else {
                    // 结束引号
                    inQuotes = false;
                    i++;
                  }
                } else {
                  currentCell += char;
                  i++;
                }
              } else {
                if (char === '"') {
                  // 开始引号
                  inQuotes = true;
                  i++;
                } else if (char === '\t') {
                  // 列分隔符
                  currentRow.push(currentCell);
                  currentCell = '';
                  i++;
                } else if (char === '\n' || (char === '\r' && nextChar === '\n')) {
                  // 行分隔符
                  currentRow.push(currentCell);
                  result.push(currentRow);
                  currentRow = [];
                  currentCell = '';
                  i += char === '\r' ? 2 : 1;
                } else if (char === '\r') {
                  // 单独的 \r 也作为行分隔
                  currentRow.push(currentCell);
                  result.push(currentRow);
                  currentRow = [];
                  currentCell = '';
                  i++;
                } else {
                  currentCell += char;
                  i++;
                }
              }
            }

            // 处理最后一个单元格和行
            if (currentCell || currentRow.length > 0) {
              currentRow.push(currentCell);
              result.push(currentRow);
            }

            // 移除最后的空行（如果整行都是空的）
            while (result.length > 0 && result[result.length - 1].length === 1 && result[result.length - 1][0] === '') {
              result.pop();
            }

            return result;
          };

          const clipboardData = parseTSV(text);
          if (clipboardData.length === 0) return;

          let pasteCount = 0;

          // 如果有多个选中的单元格（>1），按选中区域的相对位置粘贴
          // 否则从当前单元格开始自动填充
          if (selectedCells.size > 1) {
            // 解析选中单元格的位置
            const cellPositions = Array.from(selectedCells)
              .map((key) => {
                const [rowId, fieldId] = key.split('|');
                const rowIdx = localRows.findIndex((r) => r.id === rowId);
                const colIdx = columns.findIndex((c) => c.key === fieldId);
                return { key, rowId, fieldId, rowIdx, colIdx };
              })
              .filter((c) => c.rowIdx >= 0 && c.colIdx >= 0);

            if (cellPositions.length === 0) return;

            // 找到选中区域的边界（左上角）
            const minRowIdx = Math.min(...cellPositions.map((c) => c.rowIdx));
            const minColIdx = Math.min(...cellPositions.map((c) => c.colIdx));

            // 对每个选中的单元格，计算它相对于左上角的偏移，然后从剪贴板对应位置取值
            let truncatedCount = 0;
            for (const cell of cellPositions) {
              if (cell.fieldId.startsWith('__')) continue;

              const rowOffset = cell.rowIdx - minRowIdx;
              const colOffset = cell.colIdx - minColIdx;

              // 检查剪贴板数据是否有对应位置的值
              if (rowOffset < clipboardData.length && colOffset < clipboardData[rowOffset].length) {
                let value = clipboardData[rowOffset][colOffset];
                // 检查并截断超长内容
                if (typeof value === 'string' && value.length > MAX_CELL_LENGTH) {
                  value = value.slice(0, MAX_CELL_LENGTH);
                  truncatedCount++;
                }
                if (onCellUpdate) {
                  onCellUpdate(cell.rowId, cell.fieldId, value);
                  pasteCount++;
                }
              }
            }
            if (truncatedCount > 0) {
              notify.warning(`${truncatedCount} 个单元格因超出限制（${formatCharCount(MAX_CELL_LENGTH)} 字符）被截断`);
            }
          } else {
            // 单个单元格或无选中：从当前位置开始按矩形粘贴
            const startRowIdx = anchorCell.rowIdx;
            const startColIdx = anchorCell.colIdx;

            // 收集非系统列的索引（从 startColIdx 开始）
            const targetColIndices: number[] = [];
            for (let i = startColIdx; i < columns.length && targetColIndices.length < clipboardData[0].length; i++) {
              if (!columns[i].key.startsWith('__')) {
                targetColIndices.push(i);
              }
            }

            let truncatedCount = 0;
            for (let rowOffset = 0; rowOffset < clipboardData.length; rowOffset++) {
              const rowData = clipboardData[rowOffset];
              const targetRowIdx = startRowIdx + rowOffset;

              if (targetRowIdx >= localRows.length) {
                break;
              }

              const targetRow = localRows[targetRowIdx];

              for (let colOffset = 0; colOffset < rowData.length && colOffset < targetColIndices.length; colOffset++) {
                const targetColIdx = targetColIndices[colOffset];
                const targetCol = columns[targetColIdx];
                let value = rowData[colOffset];

                // 检查并截断超长内容
                if (typeof value === 'string' && value.length > MAX_CELL_LENGTH) {
                  value = value.slice(0, MAX_CELL_LENGTH);
                  truncatedCount++;
                }

                if (onCellUpdate) {
                  onCellUpdate(targetRow.id, targetCol.key as string, value);
                  pasteCount++;
                }
              }
            }
            if (truncatedCount > 0) {
              notify.warning(`${truncatedCount} 个单元格因超出限制（${formatCharCount(MAX_CELL_LENGTH)} 字符）被截断`);
            }
          }

          if (pasteCount > 0) {
            notify.info(`已粘贴 ${pasteCount} 个单元格`);
          }
        } catch (err) {
          console.error('Failed to paste from clipboard:', err);
        }
        return;
      }
    };

    // 使用捕获阶段确保在 DataGrid 处理之前拦截事件
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [selectedCells, anchorCell, localRows, columns, fields, onCellUpdate, canEditCell]);

  // 生成带有多选高亮的列配置
  const columnsWithHighlight = useMemo(() => {
    // 只有多选时（>1个单元格）才显示高亮，单选时依赖原生选择框
    const showMultiSelectHighlight = selectedCells.size > 1;

    return columns.map((col) => {
      // 系统列不添加高亮
      if (col.key.startsWith('__')) return col;

      return {
        ...col,
        // 始终提供 cellClass 函数，确保能清除之前的样式
        cellClass: (row: DataRow) => {
          if (!showMultiSelectHighlight) return ''; // 非多选模式，返回空字符串清除样式
          const cellKey = `${row.id}|${col.key}`;
          return selectedCells.has(cellKey) ? 'rdg-cell-selected-multi' : '';
        },
      };
    });
  }, [columns, selectedCells]);

  return (
    <CellContextMenu
      rowId={contextMenuTarget?.rowId ?? null}
      fieldId={contextMenuTarget?.fieldId ?? null}
      fieldName={contextMenuTarget?.fieldName}
      rowIndex={contextMenuTarget?.rowIndex}
    >
      <div ref={containerRef} className="h-full w-full" onContextMenu={handleContextMenu}>
        <DataGrid
          className={`rdg-light fill-grid ${className || ''}`}
          columns={columnsWithHighlight}
          rows={localRows}
          rowKeyGetter={rowKeyGetter}
          onRowsChange={handleRowsChange}
          onCellClick={handleCellClick}
          onColumnsReorder={handleColumnsReorder}
          onFill={handleFill}
          onCopy={handleCopy}
          onPaste={handlePaste}
          selectedRows={selectedRows}
          onSelectedRowsChange={onSelectedRowsChange}
          defaultColumnOptions={{
            resizable: true,
            sortable: false, // 禁用排序，保持原始数据顺序
            draggable: true, // 启用列拖拽
          }}
        />
      </div>
    </CellContextMenu>
  );
}

// ============= 主组件 =============

/**
 * TableViewV2 主组件
 *
 * 包装了 CollaborationProvider，提供实时协作功能
 * 支持批量选择和删除行
 */
export function TableViewV2(props: TableViewV2Props) {
  const { projectId, rows, onDeleteRows, ...rest } = props;

  // 选中行状态（提升到主组件以便显示批量操作工具栏）
  const [selectedRows, setSelectedRows] = useState<ReadonlySet<string>>(new Set());
  const [isLocking, setIsLocking] = useState(false);

  // 从 store 获取批量锁定方法和权限检查
  const { batchAddCellLocks, isOwner } = useAppStore();
  const canManageLocks = isOwner();

  // 全选状态
  const isAllSelected = selectedRows.size > 0 && selectedRows.size === rows.length;

  // 全选/取消全选
  const handleSelectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedRows(new Set());
    } else {
      setSelectedRows(new Set(rows.map((r) => r.id)));
    }
  }, [rows, isAllSelected]);

  // 批量删除
  const handleDeleteSelected = useCallback(() => {
    if (selectedRows.size === 0) return;

    const rowIds = Array.from(selectedRows);
    if (onDeleteRows) {
      onDeleteRows(rowIds);
    }
    // 删除后清空选择
    setSelectedRows(new Set());
  }, [selectedRows, onDeleteRows]);

  // 批量锁定选中行
  const handleLockSelected = useCallback(async () => {
    if (selectedRows.size === 0 || isLocking) return;

    setIsLocking(true);
    try {
      const locks = Array.from(selectedRows).map((rowId) => ({
        lockType: 'row' as const,
        targetId: rowId,
      }));

      const success = await batchAddCellLocks(locks);
      if (success) {
        notify.success(`已锁定 ${selectedRows.size} 行`);
        // 锁定后清空选择
        setSelectedRows(new Set());
      } else {
        notify.error('批量锁定失败');
      }
    } catch (error) {
      console.error('Batch lock failed:', error);
      notify.error('批量锁定失败');
    } finally {
      setIsLocking(false);
    }
  }, [selectedRows, batchAddCellLocks, isLocking]);

  return (
    <CollaborationProvider projectId={projectId}>
      <div className="relative h-full">
        <InnerGrid {...rest} rows={rows} selectedRows={selectedRows} onSelectedRowsChange={setSelectedRows} />

        {/* 批量操作浮动工具栏 */}
        {selectedRows.size > 0 && (
          <div
            className="absolute bottom-6 left-1/2 -translate-x-1/2 z-50 
                       flex items-center gap-3 px-4 py-2.5
                       bg-white rounded-xl shadow-lg border border-gray-200"
          >
            <span className="text-sm text-gray-600 font-medium">{selectedRows.size} Selected</span>

            <button
              onClick={handleSelectAll}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium
                         text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <input
                type="checkbox"
                checked={isAllSelected}
                readOnly
                className="w-4 h-4 rounded border-gray-300 text-blue-600 cursor-pointer"
              />
              选择全部
            </button>

            {/* 批量锁定按钮 - 仅管理员可见 */}
            {canManageLocks && (
              <button
                onClick={handleLockSelected}
                disabled={isLocking}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium
                           text-orange-600 hover:bg-orange-50 rounded-lg transition-colors
                           disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Lock className="w-4 h-4" />
                {isLocking ? '锁定中...' : '锁定'}
              </button>
            )}

            <button
              onClick={handleDeleteSelected}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium
                         text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
              删除
            </button>
          </div>
        )}
      </div>
    </CollaborationProvider>
  );
}

// 默认导出
export default TableViewV2;
