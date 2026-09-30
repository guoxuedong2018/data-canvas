/**
 * 数据导出工具函数
 */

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
    members.forEach((m) => {
      if (m.userId && m.userName) {
        map.set(m.userId, m.userName);
      }
    });
  }
  return map;
};

// 格式化单元格值（处理特殊类型）
const formatCellValue = (value: unknown, field: FieldDefinition, memberMap: Map<string, string>): unknown => {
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
export async function exportToExcel(
  data: DataRow[],
  fields: FieldDefinition[],
  projectName: string,
  members?: ProjectMember[],
): Promise<void> {
  const memberMap = buildMemberMap(members);

  // 构建表头（使用字段 key 或 name）
  const headers = fields.map((f) => f.key || f.name);

  // 构建数据行
  const rows = data.map((row) => {
    return fields.map((field) => {
      return formatCellValue(row[field.id], field, memberMap);
    });
  });

  // 创建工作簿和工作表（exceljs 约 900 KB，只在导出 Excel 时加载）
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Data');

  // 添加表头
  worksheet.addRow(headers);

  // 设置表头样式
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' },
  };

  // 添加数据行
  rows.forEach((row) => {
    worksheet.addRow(row);
  });

  // 设置列宽（自适应）
  worksheet.columns.forEach((column, colIndex) => {
    let maxWidth = headers[colIndex]?.length || 10;
    rows.forEach((row) => {
      const cellValue = String(row[colIndex] || '');
      // 中文字符占 2 个宽度
      const cellWidth = cellValue.split('').reduce((acc, char) => {
        return acc + (/[\u4e00-\u9fa5]/.test(char) ? 2 : 1);
      }, 0);
      maxWidth = Math.max(maxWidth, cellWidth);
    });
    column.width = Math.min(maxWidth + 2, 50); // 最大宽度 50
  });

  // 导出文件
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const fileName = generateFileName(projectName, 'xlsx');
  downloadFile(blob, fileName);
}

/**
 * 导出数据为 Excel 格式
 */
export async function exportData(
  data: DataRow[],
  fields: FieldDefinition[],
  projectName: string,
  members?: ProjectMember[],
): Promise<void> {
  await exportToExcel(data, fields, projectName, members);
}
