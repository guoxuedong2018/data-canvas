/**
 * 聚合表分组柱状图组件
 * 模块化设计，可独立使用或作为 AggregationTableWidget 的展示模式
 * 
 * X轴：聚合维度（如 理想态、优质、可用、1分、0分）
 * 每组：多个柱子代表不同模型/列
 * Y轴：占比百分比
 */

'use client';

import { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';

// 预定义的颜色方案（区分不同模型/列）
const COLUMN_COLORS = [
  '#3b82f6', // blue-500
  '#10b981', // emerald-500
  '#f59e0b', // amber-500
  '#ef4444', // red-500
  '#8b5cf6', // violet-500
  '#06b6d4', // cyan-500
  '#f97316', // orange-500
  '#84cc16', // lime-500
  '#ec4899', // pink-500
  '#6366f1', // indigo-500
];

// 静态样式对象，避免每次渲染创建新对象
const LEGEND_STYLE = { fontSize: 11 };

// 聚合行数据（从 AggregationTableWidget 传入）
export interface AggregatedRowData {
  label: string;
  originalValues: string[];
  isAggregated: boolean;
}

// 列数据（从 AggregationTableWidget 传入）
export interface ColumnChartData {
  fieldId: string;
  label: string;
  effectiveTotal: number;
  values: Map<string, number>;
}

export interface AggregationStackedChartProps {
  /** 聚合行数据 */
  aggregatedRows: AggregatedRowData[];
  /** 列数据 */
  columns: ColumnChartData[];
  /** 点击柱状图时的回调 */
  onSegmentClick?: (columnLabel: string, rowLabel: string) => void;
}

export function AggregationStackedChart({
  aggregatedRows,
  columns,
  onSegmentClick,
}: AggregationStackedChartProps) {
  // 转换数据为 recharts 分组柱状图格式
  // X轴为聚合行（评分档），每组有多个列（模型）的柱子
  const chartData = useMemo(() => {
    return aggregatedRows.map((aggRow) => {
      const dataPoint: Record<string, string | number> = {
        name: aggRow.label.length > 10 ? aggRow.label.slice(0, 10) + '...' : aggRow.label,
        fullName: aggRow.label,
      };

      // 计算每个列（模型）在该聚合行的占比
      columns.forEach((col) => {
        const count = col.values.get(aggRow.label) || 0;
        const percentage = col.effectiveTotal > 0 ? (count / col.effectiveTotal * 100) : 0;
        dataPoint[col.label] = Number(percentage.toFixed(2));
        dataPoint[`${col.label}_count`] = count;
        dataPoint[`${col.label}_total`] = col.effectiveTotal;
      });

      return dataPoint;
    });
  }, [columns, aggregatedRows]);

  // 为每个列（模型）分配颜色
  const columnColors = useMemo(() => {
    const colorMap = new Map<string, string>();
    columns.forEach((col, index) => {
      colorMap.set(col.label, COLUMN_COLORS[index % COLUMN_COLORS.length]);
    });
    return colorMap;
  }, [columns]);

  // 自定义 Tooltip
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;

    const data = payload[0]?.payload;
    
    return (
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg p-3 text-sm max-w-sm">
        <div className="font-semibold text-gray-900 dark:text-gray-100 mb-2 border-b border-gray-100 dark:border-gray-800 pb-1">
          {data?.fullName || label}
        </div>
        <div className="space-y-1.5">
          {payload.map((entry: any, index: number) => (
            <div key={index} className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-sm flex-shrink-0"
                  style={{ backgroundColor: entry.fill }}
                />
                <span className="text-gray-700 dark:text-gray-300 truncate max-w-[120px]">
                  {entry.name}
                </span>
              </div>
              <div className="text-right flex-shrink-0">
                <span className="font-mono font-semibold text-gray-900 dark:text-gray-100">
                  {entry.value}%
                </span>
                <span className="text-gray-400 text-xs ml-1">
                  ({data?.[`${entry.name}_count`]?.toLocaleString()}/{data?.[`${entry.name}_total`]?.toLocaleString()})
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // 处理柱状图点击
  const handleBarClick = (data: any, columnLabel: string) => {
    if (onSegmentClick && data?.fullName) {
      onSegmentClick(columnLabel, data.fullName);
    }
  };

  if (columns.length === 0 || aggregatedRows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-gray-400">
        <p className="text-sm">暂无数据</p>
      </div>
    );
  }

  return (
    <div className="h-full w-full p-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          margin={{ top: 20, right: 20, left: 0, bottom: 40 }}
          barCategoryGap="15%"
          barGap={2}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11 }}
            angle={-20}
            textAnchor="end"
            height={50}
            interval={0}
          />
          <YAxis
            tick={{ fontSize: 11 }}
            width={45}
            domain={[0, 'auto']}
            tickFormatter={(value) => `${value}%`}
          />
          <Tooltip content={<CustomTooltip />} />
          <Legend
            verticalAlign="top"
            height={36}
            wrapperStyle={LEGEND_STYLE}
          />
          {/* 每个列（模型）一个 Bar */}
          {columns.map((col) => (
            <Bar
              key={col.label}
              dataKey={col.label}
              fill={columnColors.get(col.label)}
              name={col.label}
              onClick={(data) => handleBarClick(data, col.label)}
              cursor={onSegmentClick ? 'pointer' : 'default'}
              radius={[2, 2, 0, 0]}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
