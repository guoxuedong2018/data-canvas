import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { spawn } from 'child_process';
import { writeFileSync, unlinkSync, mkdtempSync, rmdirSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

/**
 * Python 代码执行 API
 * 
 * 用户在 FieldConfigPanel 中编写 Python 代码，系统在服务端执行。
 * 
 * 函数格式要求:
 * ```python
 * from typing import Dict, Any
 * 
 * def main(input: Dict[str, Any]) -> Dict[str, Any]:
 *     # input 包含所有配置的输入变量
 *     # 返回值需包含 result 字段
 *     return {"result": "输出内容"}
 * ```
 */

// Python 代码执行配置
interface PythonCodeConfig {
  code: string;
  inputVariables: Array<{
    name: string;
    fieldId: string;
  }>;
  timeout?: number;
}

// SSE 事件类型
interface SSEEvent {
  type: 'start' | 'progress' | 'row_start' | 'row_complete' | 'row_error' | 'complete' | 'error';
  data: Record<string, unknown>;
}

// 格式化 SSE 消息
function formatSSE(event: SSEEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

// 执行 Python 代码（沙箱执行）
async function executePythonCode(
  code: string,
  inputData: Record<string, unknown>,
  timeout: number = 30
): Promise<{ success: boolean; output?: string; error?: string }> {
  return new Promise((resolve) => {
    // 创建临时目录
    let tempDir: string;
    try {
      tempDir = mkdtempSync(join(tmpdir(), 'python-exec-'));
    } catch (err) {
      resolve({ 
        success: false, 
        error: 'Failed to create temp directory' 
      });
      return;
    }
    
    const scriptPath = join(tempDir, 'script.py');
    const inputPath = join(tempDir, 'input.json');
    
    // 清理函数
    const cleanup = () => {
      try {
        unlinkSync(scriptPath);
      } catch {}
      try {
        unlinkSync(inputPath);
      } catch {}
      try {
        rmdirSync(tempDir);
      } catch {}
    };
    
    try {
      // 写入输入数据
      writeFileSync(inputPath, JSON.stringify(inputData), 'utf-8');
      
      // 构建完整的 Python 脚本（包含包装代码）
      // 使用 repr() 正确处理文件路径中的特殊字符
      const inputPathEscaped = inputPath.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      
      const wrapperScript = `# -*- coding: utf-8 -*-
import json
import sys

# 读取输入
with open('${inputPathEscaped}', 'r', encoding='utf-8') as f:
    input_data = json.load(f)

# 用户代码
${code}

# 执行 main 函数并输出结果
if __name__ == '__main__':
    try:
        result = main(input_data)
        if isinstance(result, dict):
            output = result.get('result', json.dumps(result, ensure_ascii=False))
        else:
            output = str(result)
        print(json.dumps({"success": True, "output": output}, ensure_ascii=False))
    except Exception as e:
        import traceback
        print(json.dumps({"success": False, "error": str(e), "traceback": traceback.format_exc()}, ensure_ascii=False))
`;
      
      writeFileSync(scriptPath, wrapperScript, 'utf-8');
      
      // 执行 Python
      const python = spawn('python3', [scriptPath], {
        cwd: tempDir,
        env: {
          ...process.env,
          PYTHONIOENCODING: 'utf-8',
        },
      });
      
      let stdout = '';
      let stderr = '';
      let killed = false;
      
      // 设置超时
      const timeoutId = setTimeout(() => {
        killed = true;
        python.kill('SIGKILL');
      }, timeout * 1000);
      
      python.stdout.on('data', (data) => {
        stdout += data.toString();
      });
      
      python.stderr.on('data', (data) => {
        stderr += data.toString();
      });
      
      python.on('close', (exitCode) => {
        clearTimeout(timeoutId);
        cleanup();
        
        if (killed) {
          resolve({ success: false, error: `执行超时 (${timeout}秒)` });
          return;
        }
        
        if (exitCode === 0 && stdout) {
          try {
            // 获取最后一行输出（JSON结果）
            const lines = stdout.trim().split('\n');
            const lastLine = lines[lines.length - 1];
            const result = JSON.parse(lastLine);
            if (result.success) {
              resolve({ success: true, output: result.output });
            } else {
              resolve({ success: false, error: result.error || 'Unknown error' });
            }
          } catch {
            // 如果不是JSON，直接返回输出
            resolve({ success: true, output: stdout.trim() });
          }
        } else {
          resolve({ 
            success: false, 
            error: stderr || `Python 退出码: ${exitCode}` 
          });
        }
      });
      
      python.on('error', (err) => {
        clearTimeout(timeoutId);
        cleanup();
        resolve({ success: false, error: err.message });
      });
      
    } catch (err) {
      cleanup();
      resolve({ 
        success: false, 
        error: err instanceof Error ? err.message : 'Failed to execute Python code' 
      });
    }
  });
}

export async function POST(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { projectId, fieldId, rowIds, config, mode, stream = false } = body;

    if (!projectId || !fieldId || !rowIds?.length || !config) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const pythonConfig = config as PythonCodeConfig;

    if (!pythonConfig.code) {
      return NextResponse.json({ error: 'Python code is required' }, { status: 400 });
    }

    // 获取项目数据
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        fields: true,
        rows: {
          where: { id: { in: rowIds } },
          include: {
            cells: true,
          },
        },
      },
    });

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // 准备行数据
    const rowsData = project.rows.map(row => {
      const rowData: Record<string, string> = {};
      for (const cell of row.cells) {
        rowData[cell.fieldId] = cell.value || '';
      }
      return { id: row.id, data: rowData };
    });

    // 测试模式：只执行第一行
    if (mode === 'test') {
      const testRow = rowsData[0];
      if (!testRow) {
        return NextResponse.json({ 
          results: [{ rowId: '', success: false, error: '没有测试数据' }] 
        });
      }

      // 构建输入数据
      const inputData: Record<string, unknown> = {};
      for (const variable of pythonConfig.inputVariables || []) {
        inputData[variable.name] = testRow.data[variable.fieldId] || '';
      }

      const result = await executePythonCode(
        pythonConfig.code,
        inputData,
        pythonConfig.timeout || 30
      );

      return NextResponse.json({
        results: [{
          rowId: testRow.id,
          success: result.success,
          output: result.output,
          error: result.error,
        }]
      });
    }

    // 流式执行模式
    if (stream) {
      const encoder = new TextEncoder();
      
      const readableStream = new ReadableStream({
        async start(controller) {
          // 发送开始事件
          controller.enqueue(encoder.encode(formatSSE({
            type: 'start',
            data: { totalRows: rowsData.length }
          })));

          let completed = 0;
          let failed = 0;

          // 逐行执行
          for (let i = 0; i < rowsData.length; i++) {
            const row = rowsData[i];
            
            // 发送行开始事件
            controller.enqueue(encoder.encode(formatSSE({
              type: 'row_start',
              data: { rowId: row.id, index: i }
            })));

            try {
              // 构建输入数据
              const inputData: Record<string, unknown> = {};
              for (const variable of pythonConfig.inputVariables || []) {
                inputData[variable.name] = row.data[variable.fieldId] || '';
              }

              const result = await executePythonCode(
                pythonConfig.code,
                inputData,
                pythonConfig.timeout || 30
              );

              if (result.success && result.output !== undefined) {
                // 更新单元格
                await prisma.cellData.upsert({
                  where: {
                    rowId_fieldId: {
                      rowId: row.id,
                      fieldId,
                    },
                  },
                  update: { value: result.output },
                  create: {
                    rowId: row.id,
                    fieldId,
                    value: result.output,
                  },
                });

                completed++;
                controller.enqueue(encoder.encode(formatSSE({
                  type: 'row_complete',
                  data: { 
                    rowId: row.id, 
                    index: i, 
                    output: result.output,
                    completed,
                    failed,
                  }
                })));
              } else {
                failed++;
                controller.enqueue(encoder.encode(formatSSE({
                  type: 'row_error',
                  data: { 
                    rowId: row.id, 
                    index: i, 
                    error: result.error || 'Unknown error',
                    completed,
                    failed,
                  }
                })));
              }
            } catch (error) {
              failed++;
              controller.enqueue(encoder.encode(formatSSE({
                type: 'row_error',
                data: { 
                  rowId: row.id, 
                  index: i, 
                  error: error instanceof Error ? error.message : 'Execution failed',
                  completed,
                  failed,
                }
              })));
            }
          }

          // 发送完成事件
          controller.enqueue(encoder.encode(formatSSE({
            type: 'complete',
            data: { completed, failed, total: rowsData.length }
          })));

          controller.close();
        }
      });

      return new Response(readableStream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        },
      });
    }

    // 非流式批量执行
    const results = [];
    for (const row of rowsData) {
      try {
        // 构建输入数据
        const inputData: Record<string, unknown> = {};
        for (const variable of pythonConfig.inputVariables || []) {
          inputData[variable.name] = row.data[variable.fieldId] || '';
        }

        const result = await executePythonCode(
          pythonConfig.code,
          inputData,
          pythonConfig.timeout || 30
        );

        if (result.success && result.output !== undefined) {
          // 更新单元格
          await prisma.cellData.upsert({
            where: {
              rowId_fieldId: {
                rowId: row.id,
                fieldId,
              },
            },
            update: { value: result.output },
            create: {
              rowId: row.id,
              fieldId,
              value: result.output,
            },
          });
        }

        results.push({
          rowId: row.id,
          success: result.success,
          output: result.output,
          error: result.error,
        });
      } catch (error) {
        results.push({
          rowId: row.id,
          success: false,
          error: error instanceof Error ? error.message : 'Execution failed',
        });
      }
    }

    return NextResponse.json({ results });
  } catch (error) {
    console.error('Python execution error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * GET: 获取 Python 代码执行协议文档
 */
export async function GET() {
  return NextResponse.json({
    name: 'Python Code Execution API',
    version: '2.0',
    description: '在服务端执行用户编写的 Python 代码',
    functionFormat: {
      signature: 'def main(input: Dict[str, Any]) -> Dict[str, Any]',
      inputDescription: 'input 字典包含所有配置的输入变量',
      outputDescription: '返回字典需包含 result 字段作为输出',
    },
    example: `from typing import Dict, Any

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    # 获取输入变量
    text = input.get("text", "")
    category = input.get("category", "")
    
    # 处理逻辑
    result = f"分类: {category}, 文本长度: {len(text)}"
    
    return {"result": result}`,
    security: [
      '代码在临时目录中执行',
      '支持配置超时时间（默认30秒）',
      '执行完成后自动清理临时文件',
    ],
  });
}
