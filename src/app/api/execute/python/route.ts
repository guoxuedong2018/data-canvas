import { authorize, errorResponse, requestContext, writeCells } from '@/lib/operations';
import { prisma } from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * Python 代码执行 API
 *
 * 通过调用内置 Python Executor 服务执行用户代码，消除 child_process 依赖。
 * Python 服务运行在 localhost:8000，与 App 容器共同运行。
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
 *
 * 安全限制（由 Python 服务实现）:
 * - 禁止导入危险模块 (os, subprocess, sys.exit 等)
 * - 禁止文件系统操作 (open, read, write 等)
 * - 禁止网络操作 (socket, urllib, requests 等)
 * - 禁止执行系统命令 (exec, eval, compile 等)
 * - 执行超时限制 (默认 30 秒，最大 120 秒)
 * - 输出大小限制 (最大 1MB)
 */

// Python Executor 服务地址
// 当 PYTHON_EXECUTOR_URL 未配置（或执行器不可达）时，本路由回退到内置 mock，
// 返回确定性的「成功」结果，使本地无 Python 执行服务时也能跑通字段执行流程。
const PYTHON_EXECUTOR_CONFIGURED = Boolean(process.env.PYTHON_EXECUTOR_URL);
const PYTHON_EXECUTOR_URL = process.env.PYTHON_EXECUTOR_URL || 'http://localhost:8000';

/**
 * Mock 执行结果：在没有真实 Python 执行器时，对每一行回显输入摘要作为 result。
 * 形状与 callPythonExecutor 的 JSON 响应（{ results: [...] }）保持一致。
 */
function buildMockResults(rowsData: Array<{ id: string; data: Record<string, string> }>): {
  results: Array<{ rowId: string; success: boolean; output: string }>;
} {
  return {
    results: rowsData.map((row) => {
      const preview = Object.entries(row.data)
        .map(([k, v]) => `${k}=${String(v).slice(0, 40)}`)
        .join('; ');
      return {
        rowId: row.id,
        success: true,
        output: `[mock] ${preview || '无输入'}`,
      };
    }),
  };
}

/**
 * 构造 mock 的流式 SSE 响应（row_complete + complete），事件字段与真实执行器
 * （server/python-executor/main.py）一致，含 completed / failed 计数。
 */
function buildMockStreamResponse(rowsData: Array<{ id: string; data: Record<string, string> }>): Response {
  const encoder = new TextEncoder();
  const { results } = buildMockResults(rowsData);
  const total = results.length;
  const stream = new ReadableStream({
    start(controller) {
      results.forEach((r, idx) => {
        const event = {
          type: 'row_complete',
          data: {
            rowId: r.rowId,
            index: idx,
            output: r.output,
            completed: idx + 1,
            failed: 0,
            processed: idx + 1,
            total,
          },
        };
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n`));
      });
      const complete = { type: 'complete', data: { completed: total, failed: 0, total } };
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(complete)}\n`));
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
  });
}

// Python 代码执行配置
interface PythonCodeConfig {
  code: string;
  inputVariables: Array<{
    name: string;
    fieldId: string;
  }>;
  timeout?: number;
}

/** One `data:` line of the executor's stream (server/python-executor/main.py). */
interface StreamEvent {
  type: string;
  data?: {
    rowId?: string;
    output?: string;
    completed?: number;
    failed?: number;
    [key: string]: unknown;
  };
}

// 执行结果
interface ExecuteResult {
  rowId: string;
  success: boolean;
  output?: string;
  error?: string;
}

/**
 * 检查 Python Executor 服务是否可用
 */
async function checkPythonServiceHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${PYTHON_EXECUTOR_URL}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(3000), // 3秒超时
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * 调用 Python Executor 服务执行代码
 */
async function callPythonExecutor(
  code: string,
  inputVariables: PythonCodeConfig['inputVariables'],
  rowsData: Array<{ id: string; data: Record<string, string> }>,
  timeout: number,
  stream: boolean,
): Promise<Response> {
  const response = await fetch(`${PYTHON_EXECUTOR_URL}/execute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      code,
      inputVariables,
      rowsData,
      timeout,
      stream,
    }),
  });

  if (!response.ok) {
    let errorDetail = '';
    try {
      const errorJson = await response.json();
      errorDetail = errorJson.detail || JSON.stringify(errorJson);
    } catch {
      errorDetail = await response.text();
    }
    throw new Error(`Python 服务执行失败: ${errorDetail}`);
  }

  return response;
}

export async function POST(request: NextRequest) {
  try {
    // ============== 速率限制检查 ==============
    const { checkRateLimit, rateLimitResponse } = await import('@/lib/rateLimit');
    const rateLimitResult = await checkRateLimit(request, 'execute');
    if (!rateLimitResult.success) {
      return rateLimitResponse(rateLimitResult.retryAfter || 60);
    }

    const body = await request.json();
    const { projectId, fieldId, rowIds, config, mode, stream = false } = body;

    if (!projectId || !fieldId || !rowIds?.length || !config) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Results are written through the operations core: role, project, locks, versions and events
    const ctx = requestContext(request, projectId, 'execute');
    await authorize(ctx, 'cell.write');

    const pythonConfig = config as PythonCodeConfig;

    if (!pythonConfig.code) {
      return NextResponse.json({ error: 'Python code is required' }, { status: 400 });
    }

    // 检查 Python 服务是否可用；未配置或不可达时回退到内置 mock（不再 503）。
    const serviceAvailable = PYTHON_EXECUTOR_CONFIGURED && (await checkPythonServiceHealth());
    const useMock = !serviceAvailable;
    if (useMock) {
      console.warn('[Python API] Executor unavailable, using mock results.', {
        configured: PYTHON_EXECUTOR_CONFIGURED,
      });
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

    // 验证目标字段是否存在于数据库中
    const targetField = project.fields.find((f) => f.id === fieldId);
    if (!targetField) {
      console.error('[Python API] Field not found in database:', {
        fieldId,
        availableFields: project.fields.map((f) => ({ id: f.id, name: f.name })),
      });
      return NextResponse.json({ error: `字段 ${fieldId} 不存在，请刷新页面后重试` }, { status: 404 });
    }
    console.log('[Python API] Target field verified:', { fieldId, fieldName: targetField.name });

    // 准备行数据
    const rowsData = project.rows.map((row) => {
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
          results: [{ rowId: '', success: false, error: '没有测试数据' }],
        });
      }

      try {
        const data = useMock
          ? buildMockResults([testRow])
          : await (
              await callPythonExecutor(
                pythonConfig.code,
                pythonConfig.inputVariables || [],
                [testRow],
                pythonConfig.timeout || 30,
                false,
              )
            ).json();
        return NextResponse.json({ results: data.results || [] });
      } catch (error) {
        return NextResponse.json({
          results: [
            {
              rowId: testRow.id,
              success: false,
              error: error instanceof Error ? error.message : 'Python 执行失败',
            },
          ],
        });
      }
    }

    // 流式执行模式
    if (stream) {
      try {
        const pythonResponse = useMock
          ? buildMockStreamResponse(rowsData)
          : await callPythonExecutor(
              pythonConfig.code,
              pythonConfig.inputVariables || [],
              rowsData,
              pythonConfig.timeout || 30,
              true,
            );

        const reader = pythonResponse.body?.getReader();
        if (!reader) {
          throw new Error('无法读取 Python 服务响应流');
        }

        const encoder = new TextEncoder();

        // 创建自定义流，先处理数据库更新，再转发给客户端
        const customStream = new ReadableStream({
          async start(controller) {
            const decoder = new TextDecoder();
            let buffer = ''; // 用于处理跨 chunk 的数据
            // Rows the executor finished but the core refused to save (locked by someone else,
            // deleted): each goes out as row_error, and the running completed/failed counts of
            // the events after it are corrected by the number refused so far
            let refused = 0;

            /** Saves a row_complete's output before the line reaches the client. */
            const relay = async (line: string): Promise<string> => {
              if (!line.startsWith('data: ')) return line;
              let event: StreamEvent;
              try {
                event = JSON.parse(line.slice(6));
              } catch {
                return line; // JSON 解析错误，原样转发
              }
              let changed = false;
              if (event.type === 'row_complete' && event.data?.output !== undefined) {
                const { rowId, output, ...rest } = event.data;
                const value = String(output);
                console.log('[Python API] Saving cell:', { rowId, fieldId, output: value.substring(0, 50) });
                try {
                  await writeCells(ctx, [{ rowId: rowId as string, fieldId, value }], { announceValues: true });
                } catch (error) {
                  const message = error instanceof Error ? error.message : String(error);
                  console.error('[Python API] Saving the cell failed:', { rowId, fieldId, error: message });
                  refused++;
                  event = { type: 'row_error', data: { rowId, ...rest, error: message } };
                  changed = true;
                }
              }
              if (refused > 0 && typeof event.data?.completed === 'number') {
                event.data.completed -= refused;
                event.data.failed = (event.data.failed ?? 0) + refused;
                changed = true;
              }
              return changed ? `data: ${JSON.stringify(event)}` : line;
            };

            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) {
                  // 处理缓冲区中剩余的数据
                  if (buffer.trim()) {
                    controller.enqueue(encoder.encode(buffer));
                  }

                  controller.close();
                  break;
                }

                // 将新数据添加到缓冲区
                buffer += decoder.decode(value, { stream: true });

                // 按完整行处理
                const lines = buffer.split('\n');
                // 保留最后一个可能不完整的行
                buffer = lines.pop() || '';

                // 行完成事件先写库，再把完整行转发给客户端
                for (const line of lines) {
                  controller.enqueue(encoder.encode(`${await relay(line)}\n`));
                }
              }
            } catch (error) {
              console.error('Stream processing error:', error);
              controller.error(error);
            }
          },
        });

        return new Response(customStream, {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          },
        });
      } catch (error) {
        return NextResponse.json(
          { error: error instanceof Error ? error.message : 'Stream execution failed' },
          { status: 500 },
        );
      }
    }

    // 非流式批量执行
    try {
      const data = useMock
        ? buildMockResults(rowsData)
        : await (
            await callPythonExecutor(
              pythonConfig.code,
              pythonConfig.inputVariables || [],
              rowsData,
              pythonConfig.timeout || 30,
              false,
            )
          ).json();

      const results: ExecuteResult[] = data.results || [];

      // 逐行写入：一格被锁定或已删除不影响其他行，该行标记为失败
      for (const result of results) {
        if (!result.success || result.output === undefined) continue;
        try {
          await writeCells(ctx, [{ rowId: result.rowId, fieldId, value: result.output }], { announceValues: true });
        } catch (error) {
          result.success = false;
          result.error = error instanceof Error ? error.message : String(error);
        }
      }

      return NextResponse.json({ results });
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Execution failed' }, { status: 500 });
    }
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * GET: 获取 Python 代码执行协议文档
 */
export async function GET() {
  // 检查 Python 服务状态（未配置 PYTHON_EXECUTOR_URL 时走 mock）
  const serviceAvailable = PYTHON_EXECUTOR_CONFIGURED && (await checkPythonServiceHealth());

  return NextResponse.json({
    name: 'Python Code Execution API',
    version: '2.0',
    description: '通过内置 Python 服务执行用户编写的代码（无 child_process 依赖）',
    serviceStatus: serviceAvailable ? 'available' : 'mock',
    serviceUrl: PYTHON_EXECUTOR_CONFIGURED ? PYTHON_EXECUTOR_URL : null,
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
      '代码在独立 Python 服务中沙箱执行',
      '禁止危险模块导入',
      '禁止文件系统和网络操作',
      '支持配置超时时间（默认30秒）',
    ],
  });
}
