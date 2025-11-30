/**
 * 数据导出工具函数
 */

import * as XLSX from 'xlsx';
import type { DataRow, FieldDefinition, ProjectMember } from '@/types';

// 生成时间戳文件名
const generateFileName = (projectName: string, extension: string): string => {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 15);
  const safeName = projectName.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_');
  return `${safeName}_${timestamp}.${extension}`;
};

// 触发浏览器下载
const downloadFile = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

// 构建 userId -> userName 映射
const buildMemberMap = (members?: ProjectMember[]): Map<string, string> => {
  const map = new Map<string, string>();
  if (members) {
    members.forEach(m => {
      if (m.userId && m.userName) {
        map.set(m.userId, m.userName);
      }
    });
  }
  return map;
};

// 格式化单元格值（处理特殊类型）
const formatCellValue = (
  value: unknown,
  field: FieldDefinition,
  memberMap: Map<string, string>
): unknown => {
  if (value === null || value === undefined) {
    return '';
  }

  // Assignee 类型：将 userId 转换为 userName
  if (field.type === 'assignee' && typeof value === 'string') {
    return memberMap.get(value) || value;
  }

  // 数组类型（如 multi-select）
  if (Array.isArray(value)) {
    return value.join(', ');
  }

  // 对象类型
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }

  return value;
};

/**
 * 导出为 Excel 格式
 */
export function exportToExcel(
  data: DataRow[],
  fields: FieldDefinition[],
  projectName: string,
  members?: ProjectMember[]
): void {
  const memberMap = buildMemberMap(members);

  // 构建表头（使用字段 key 或 name）
  const headers = fields.map(f => f.key || f.name);
  
  // 构建数据行
  const rows = data.map(row => {
    return fields.map(field => {
      return formatCellValue(row[field.id], field, memberMap);
    });
  });

  // 创建工作表数据（表头 + 数据）
  const wsData = [headers, ...rows];
  
  // 创建工作表
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  
  // 设置列宽（自适应）
  const colWidths = headers.map((header, colIndex) => {
    let maxWidth = header.length;
    rows.forEach(row => {
      const cellValue = String(row[colIndex] || '');
      // 中文字符占 2 个宽度
      const cellWidth = cellValue.split('').reduce((acc, char) => {
        return acc + (/[\u4e00-\u9fa5]/.test(char) ? 2 : 1);
      }, 0);
      maxWidth = Math.max(maxWidth, cellWidth);
    });
    return { wch: Math.min(maxWidth + 2, 50) }; // 最大宽度 50
  });
  ws['!cols'] = colWidths;

  // 设置表头样式（加粗）- xlsx 免费版不支持样式，需要 xlsx-style 或 exceljs
  // 这里只设置列宽

  // 创建工作簿
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data');

  // 导出文件
  const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([excelBuffer], { 
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' 
  });
  const fileName = generateFileName(projectName, 'xlsx');
  downloadFile(blob, fileName);
}

/**
 * 导出数据为 Excel 格式
 */
export function exportData(
  data: DataRow[],
  fields: FieldDefinition[],
  projectName: string,
  members?: ProjectMember[]
): void {
  exportToExcel(data, fields, projectName, members);
}
