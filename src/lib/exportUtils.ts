/**
 * 数据导出：工作簿由服务端生成（D2），这里只负责下载
 */

import { request } from './api';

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

/** 导出项目中给定的行（Build 视图筛选后的行）为 Excel。 */
export async function exportData(projectId: string, rowIds: string[], projectName: string): Promise<void> {
  const workbook = await request<Blob>(`/projects/${projectId}/export`, {
    method: 'POST',
    body: JSON.stringify({ rowIds }),
  });
  downloadFile(workbook, generateFileName(projectName, 'xlsx'));
}
