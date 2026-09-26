import { checkEditPermission, getAuthenticatedUserId } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';

// DeepSeek API 配置（使用 OpenAI SDK 兼容方式）
const getOpenAIClient = () => {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    throw new Error('DEEPSEEK_API_KEY is not configured');
  }

  return new OpenAI({
    baseURL: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
    apiKey,
  });
};

// 替换模板中的变量 {{字段名}} -> 实际值
function replaceVariables(
  template: string,
  rowData: Record<string, string>,
  fields: { id: string; name: string }[],
): string {
  let result = template;

  // 创建字段名到值的映射
  for (const field of fields) {
    const value = rowData[field.id] || '';
    const placeholder = `{{${field.name}}}`;
    result = result.split(placeholder).join(value);
  }

  return result;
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

export async function POST(request: NextRequest) {
  try {
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { projectId, fieldId, rowIds, config, mode, stream = false } = body;

    if (!projectId || !fieldId || !rowIds?.length || !config) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // IDOR 防护：验证用户是否有编辑此项目的权限
    const canEdit = await checkEditPermission(userId, projectId);
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // 获取项目数据，包含所有字段和指定行的单元格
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

    // 构建字段映射
    const fieldMap = project.fields.map((f) => ({
      id: f.id,
      name: f.name,
    }));

    const openai = getOpenAIClient();

    // 如果启用流式输出
    if (stream) {
      const encoder = new TextEncoder();

      const readable = new ReadableStream({
        async start(controller) {
          const results: Array<{
            rowId: string;
            success: boolean;
            output?: string;
            error?: string;
            duration?: number;
          }> = [];

          // 发送开始事件
          controller.enqueue(
            encoder.encode(
              formatSSE({
                type: 'start',
                data: { total: project.rows.length },
              }),
            ),
          );

          let processedCount = 0;

          // 逐行处理
          for (const row of project.rows) {
            const startTime = Date.now();
            const rowIndex = project.rows.indexOf(row);

            // 发送行开始事件
            controller.enqueue(
              encoder.encode(
                formatSSE({
                  type: 'row_start',
                  data: { rowId: row.id, index: rowIndex, total: project.rows.length },
                }),
              ),
            );

            try {
              // 构建行数据
              const rowData: Record<string, string> = {};
              for (const cell of row.cells) {
                rowData[cell.fieldId] = cell.value;
              }

              const systemPrompt = config.systemPrompt || 'You are a helpful assistant.';
              const userPrompt = replaceVariables(config.userPromptTemplate, rowData, fieldMap);

              // 调用 DeepSeek API
              const completion = await openai.chat.completions.create({
                model: config.model || 'deepseek-chat',
                messages: [
                  { role: 'system', content: systemPrompt },
                  { role: 'user', content: userPrompt },
                ],
                temperature: config.temperature ?? 1,
                max_tokens: config.maxTokens ?? 2048,
              });

              const output = completion.choices[0]?.message?.content || '';
              const duration = Date.now() - startTime;

              const result = {
                rowId: row.id,
                success: true,
                output,
                duration,
              };
              results.push(result);
              processedCount++;

              // 如果不是测试模式，更新数据库
              if (mode !== 'test') {
                const existingCell = row.cells.find((c) => c.fieldId === fieldId);
                if (existingCell) {
                  await prisma.cellData.update({
                    where: { id: existingCell.id },
                    data: { value: output },
                  });
                } else {
                  await prisma.cellData.create({
                    data: {
                      rowId: row.id,
                      fieldId: fieldId,
                      value: output,
                    },
                  });
                }
              }

              // 发送行完成事件
              controller.enqueue(
                encoder.encode(
                  formatSSE({
                    type: 'row_complete',
                    data: {
                      rowId: row.id,
                      index: rowIndex,
                      output: output.length > 200 ? output.slice(0, 200) + '...' : output,
                      duration,
                      processed: processedCount,
                      total: project.rows.length,
                    },
                  }),
                ),
              );
            } catch (error) {
              const duration = Date.now() - startTime;
              const errorMessage = error instanceof Error ? error.message : 'Unknown error';

              results.push({
                rowId: row.id,
                success: false,
                error: errorMessage,
                duration,
              });
              processedCount++;

              // 发送行错误事件
              controller.enqueue(
                encoder.encode(
                  formatSSE({
                    type: 'row_error',
                    data: {
                      rowId: row.id,
                      index: rowIndex,
                      error: errorMessage,
                      duration,
                      processed: processedCount,
                      total: project.rows.length,
                    },
                  }),
                ),
              );
            }

            // 发送进度事件
            controller.enqueue(
              encoder.encode(
                formatSSE({
                  type: 'progress',
                  data: {
                    processed: processedCount,
                    total: project.rows.length,
                    percent: Math.round((processedCount / project.rows.length) * 100),
                  },
                }),
              ),
            );
          }

          // 发送完成事件
          const successCount = results.filter((r) => r.success).length;
          const failedCount = results.filter((r) => !r.success).length;

          controller.enqueue(
            encoder.encode(
              formatSSE({
                type: 'complete',
                data: {
                  results,
                  summary: {
                    total: results.length,
                    success: successCount,
                    failed: failedCount,
                  },
                },
              }),
            ),
          );

          controller.close();
        },
      });

      return new Response(readable, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        },
      });
    }

    // 非流式模式（原有逻辑）
    const results: Array<{
      rowId: string;
      success: boolean;
      output?: string;
      error?: string;
      duration?: number;
    }> = [];

    for (const row of project.rows) {
      const startTime = Date.now();

      try {
        const rowData: Record<string, string> = {};
        for (const cell of row.cells) {
          rowData[cell.fieldId] = cell.value;
        }

        const systemPrompt = config.systemPrompt || 'You are a helpful assistant.';
        const userPrompt = replaceVariables(config.userPromptTemplate, rowData, fieldMap);

        const completion = await openai.chat.completions.create({
          model: config.model || 'deepseek-chat',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: config.temperature ?? 1,
          max_tokens: config.maxTokens ?? 2048,
        });

        const output = completion.choices[0]?.message?.content || '';
        const duration = Date.now() - startTime;

        results.push({
          rowId: row.id,
          success: true,
          output,
          duration,
        });

        if (mode !== 'test') {
          const existingCell = row.cells.find((c) => c.fieldId === fieldId);
          if (existingCell) {
            await prisma.cellData.update({
              where: { id: existingCell.id },
              data: { value: output },
            });
          } else {
            await prisma.cellData.create({
              data: {
                rowId: row.id,
                fieldId: fieldId,
                value: output,
              },
            });
          }
        }
      } catch (error) {
        const duration = Date.now() - startTime;
        results.push({
          rowId: row.id,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
          duration,
        });
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const failedCount = results.filter((r) => !r.success).length;

    return NextResponse.json({
      results,
      summary: {
        total: results.length,
        success: successCount,
        failed: failedCount,
      },
    });
  } catch (error) {
    console.error('AI execution error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 },
    );
  }
}
