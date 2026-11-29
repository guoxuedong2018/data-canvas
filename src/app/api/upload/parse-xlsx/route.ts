import { errorResponse, invalid, requireUser } from '@/lib/operations';
import { parseXlsxWorkbook } from '@/lib/spreadsheetParser';
import { type NextRequest, NextResponse } from 'next/server';

const MAX_SPREADSHEET_BYTES = 50 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    requireUser(request);
    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      throw invalid('未找到待解析的表格文件');
    }
    if (file.size > MAX_SPREADSHEET_BYTES) {
      throw invalid('表格文件不能超过 50MB');
    }
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'xls') {
      throw invalid('不支持旧版二进制 .xls 格式，请另存为 .xlsx 或 .csv 后导入');
    }

    const sheets = await parseXlsxWorkbook(await file.arrayBuffer());
    return NextResponse.json({ sheets });
  } catch (error) {
    return errorResponse(error);
  }
}
