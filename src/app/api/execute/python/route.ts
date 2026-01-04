import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/auth';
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
 * 
 * 安全限制:
 * - 禁止导入危险模块 (os, subprocess, sys.exit 等)
 * - 禁止文件系统操作 (open, read, write 等)
 * - 禁止网络操作 (socket, urllib, requests 等)
 * - 禁止执行系统命令 (exec, eval, compile 等)
 * - 执行超时限制 (默认 30 秒，最大 120 秒)
 * - 输出大小限制 (最大 1MB)
 */

// ============== 安全配置 ==============

// 危险模块黑名单
const DANGEROUS_MODULES = [
  'os', 'sys', 'subprocess', 'shutil', 'pathlib',
  'socket', 'urllib', 'requests', 'http', 'ftplib', 'smtplib', 'telnetlib',
  'pickle', 'shelve', 'marshal',
  'ctypes', 'multiprocessing', 'threading',
  'importlib', 'imp', 'pkgutil',
  'code', 'codeop', 'compileall',
  'pty', 'tty', 'termios', 'fcntl',
  'resource', 'sysconfig', 'platform',
  'builtins', '__builtins__',
];

// 危险函数/语句黑名单
const DANGEROUS_PATTERNS = [
  // 文件操作
  /\bopen\s*\(/,
  /\bfile\s*\(/,
  /\breadlines?\s*\(/,
  /\bwritelines?\s*\(/,
  // 执行相关
  /\bexec\s*\(/,
  /\beval\s*\(/,
  /\bcompile\s*\(/,
  /\b__import__\s*\(/,
  /\bgetattr\s*\(/,
  /\bsetattr\s*\(/,
  /\bdelattr\s*\(/,
  /\bglobals\s*\(/,
  /\blocals\s*\(/,
  /\bvars\s*\(/,
  /\bdir\s*\(/,
  // 系统相关
  /\bexit\s*\(/,
  /\bquit\s*\(/,
  /\bbreakpoint\s*\(/,
  /\binput\s*\(/,
  // 危险属性访问
  /\.__class__/,
  /\.__bases__/,
  /\.__subclasses__/,
  /\.__mro__/,
  /\.__globals__/,
  /\.__code__/,
  /\.__builtins__/,
  /\.__import__/,
  /\.__loader__/,
  /\.__spec__/,
];

// 允许导入的安全模块白名单
const SAFE_MODULES = [
  'json', 'math', 'random', 'datetime', 'time', 'calendar',
  're', 'string', 'textwrap', 'unicodedata',
  'collections', 'itertools', 'functools', 'operator',
  'decimal', 'fractions', 'statistics',
  'hashlib', 'hmac', 'base64', 'binascii',
  'copy', 'pprint', 'enum', 'dataclasses',
  'typing', 'types', 'abc',
  'csv', 'html', 'xml.etree.ElementTree',
  'difflib', 'heapq', 'bisect',
];

// 最大超时时间（秒）
const MAX_TIMEOUT = 120;

// 最大输出大小（字节）
const MAX_OUTPUT_SIZE = 1024 * 1024; // 1MB

// 最大代码长度（字符）
const MAX_CODE_LENGTH = 100000; // 100KB

// ============== 安全检查函数 ==============

/**
 * 检查代码是否包含危险模块导入
 */
function checkDangerousImports(code: string): { safe: boolean; reason?: string } {
  // 检查 import 语句
  const importPattern = /^\s*(?:from\s+(\S+)|import\s+(\S+))/gm;
  let match;
  
  while ((match = importPattern.exec(code)) !== null) {
    const moduleName = (match[1] || match[2]).split('.')[0].split(',')[0].trim();
    
    if (DANGEROUS_MODULES.includes(moduleName)) {
      return { safe: false, reason: `禁止导入危险模块: ${moduleName}` };
    }
    
    // 检查是否在白名单中（可选：严格模式下只允许白名单模块）
    // if (!SAFE_MODULES.some(m => moduleName === m || moduleName.startsWith(m + '.'))) {
    //   return { safe: false, reason: `不允许导入模块: ${moduleName}` };
    // }
  }
  
  return { safe: true };
}

/**
 * 检查代码是否包含危险模式
 */
function checkDangerousPatterns(code: string): { safe: boolean; reason?: string } {
  for (const pattern of DANGEROUS_PATTERNS) {
    if (pattern.test(code)) {
      return { safe: false, reason: `检测到危险代码模式: ${pattern.source}` };
    }
  }
  return { safe: true };
}

/**
 * 综合安全检查
 */
function validatePythonCode(code: string): { valid: boolean; error?: string } {
  // 检查代码长度
  if (code.length > MAX_CODE_LENGTH) {
    return { valid: false, error: `代码长度超过限制 (最大 ${MAX_CODE_LENGTH} 字符)` };
  }
  
  // 检查是否为空
  if (!code.trim()) {
    return { valid: false, error: '代码不能为空' };
  }
  
  // 检查是否定义了 main 函数
  if (!/def\s+main\s*\(/.test(code)) {
    return { valid: false, error: '代码必须定义 main(input) 函数' };
  }
  
  // 检查危险导入
  const importCheck = checkDangerousImports(code);
  if (!importCheck.safe) {
    return { valid: false, error: importCheck.reason };
  }
  
  // 检查危险模式
  const patternCheck = checkDangerousPatterns(code);
  if (!patternCheck.safe) {
    return { valid: false, error: patternCheck.reason };
  }
  
  return { valid: true };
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
  
  // 1. 安全验证
  const validation = validatePythonCode(code);
  if (!validation.valid) {
    return { success: false, error: `安全检查失败: ${validation.error}` };
  }
  
  // 2. 限制超时时间
  const safeTimeout = Math.min(Math.max(timeout, 1), MAX_TIMEOUT);
  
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
      
      // 构建安全的 Python 沙箱脚本
      const inputPathEscaped = inputPath.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      
      // 沙箱包装代码 - 限制危险操作
      const wrapperScript = `# -*- coding: utf-8 -*-
import json
import sys

# ============== 安全沙箱设置 ==============

# 移除危险的内置函数
_safe_builtins = {
    'True': True, 'False': False, 'None': None,
    'abs': abs, 'all': all, 'any': any, 'bin': bin,
    'bool': bool, 'bytes': bytes, 'callable': callable,
    'chr': chr, 'dict': dict, 'divmod': divmod,
    'enumerate': enumerate, 'filter': filter, 'float': float,
    'format': format, 'frozenset': frozenset, 'hash': hash,
    'hex': hex, 'int': int, 'isinstance': isinstance,
    'issubclass': issubclass, 'iter': iter, 'len': len,
    'list': list, 'map': map, 'max': max, 'min': min,
    'next': next, 'object': object, 'oct': oct, 'ord': ord,
    'pow': pow, 'print': print, 'range': range, 'repr': repr,
    'reversed': reversed, 'round': round, 'set': set,
    'slice': slice, 'sorted': sorted, 'str': str, 'sum': sum,
    'tuple': tuple, 'type': type, 'zip': zip,
    # 允许的类型检查
    'hasattr': hasattr,
    # 数学函数需要导入 math 模块
}

# 限制资源（如果 resource 模块可用）
try:
    import resource
    # 限制内存使用 (256MB)
    resource.setrlimit(resource.RLIMIT_AS, (256 * 1024 * 1024, 256 * 1024 * 1024))
    # 限制 CPU 时间 (30秒)
    resource.setrlimit(resource.RLIMIT_CPU, (${safeTimeout}, ${safeTimeout}))
    # 禁止创建子进程
    resource.setrlimit(resource.RLIMIT_NPROC, (0, 0))
    # 限制文件大小
    resource.setrlimit(resource.RLIMIT_FSIZE, (1024 * 1024, 1024 * 1024))
except:
    pass  # Windows 不支持 resource 模块

# 读取输入（这是唯一允许的文件操作，在沙箱外执行）
with open('${inputPathEscaped}', 'r', encoding='utf-8') as f:
    input_data = json.load(f)

# 禁用危险的内置函数
import builtins
_original_builtins = builtins.__dict__.copy()

# 安全的 __import__ 函数 - 禁止危险模块（黑名单模式）
# 注意：sys 是很多标准库的依赖，不能禁用，但已通过静态检查拦截危险用法
_blocked_modules = {
    # 系统操作（os 是最危险的）
    'os', 'subprocess', 'shutil', 'pathlib',
    # 进程/线程
    'multiprocessing', 'threading', 'concurrent',
    # 网络
    'socket', 'http', 'urllib', 'ftplib', 'smtplib', 'telnetlib',
    'ssl', 'asyncio', 'aiohttp', 'requests', 'httpx',
    # 代码执行
    'code', 'codeop', 'runpy',
    # 文件系统
    'glob', 'fnmatch', 'tempfile', 'fileinput',
    # C 扩展加载
    'ctypes', 'cffi', '_ctypes',
    # 序列化（可能导致代码执行）
    'pickle', 'shelve', 'marshal',
    # 终端/信号
    'pty', 'tty', 'termios', 'signal',
    # 其他
    'mmap', 'platform', 'sysconfig', 'site',
}

_original_import = builtins.__import__
def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    module_name = name.split('.')[0]
    if module_name in _blocked_modules:
        raise ImportError(f"禁止导入模块: {name}")
    return _original_import(name, globals, locals, fromlist, level)

builtins.__import__ = _safe_import

# 禁用危险的内置函数
# 注意：保留 getattr/setattr/delattr/compile，因为 Python 内部 importlib 需要它们
# 注意：不删除 __import__，因为已替换为安全版本
# exec/eval/compile 的危险使用已通过静态代码检查拦截
for dangerous in ['open', 'input', 'exit', 'quit', 'breakpoint']:
    if dangerous in builtins.__dict__:
        del builtins.__dict__[dangerous]

# ============== 用户代码区域 ==============

${code}

# ============== 执行并返回结果 ==============

if __name__ == '__main__':
    try:
        result = main(input_data)
        if isinstance(result, dict):
            output = result.get('result', json.dumps(result, ensure_ascii=False))
        else:
            output = str(result)
        # 限制输出大小
        if len(output) > ${MAX_OUTPUT_SIZE}:
            output = output[:${MAX_OUTPUT_SIZE}] + '... [输出被截断]'
        print(json.dumps({"success": True, "output": output}, ensure_ascii=False))
    except Exception as e:
        import traceback
        error_msg = str(e)
        # 隐藏敏感路径信息
        error_msg = error_msg.replace('${inputPathEscaped}', '[INPUT_FILE]')
        error_msg = error_msg.replace('${tempDir}', '[TEMP_DIR]')
        print(json.dumps({"success": False, "error": error_msg}, ensure_ascii=False))
`;
      
      writeFileSync(scriptPath, wrapperScript, 'utf-8');
      
      // 执行 Python，使用受限环境
      const safeEnv = {
        // 最小化环境变量，移除敏感信息
        PATH: process.env.PATH,
        NODE_ENV: process.env.NODE_ENV,
        PYTHONIOENCODING: 'utf-8',
        PYTHONDONTWRITEBYTECODE: '1',
        PYTHONUNBUFFERED: '1',
        // 不传递其他环境变量（如 DATABASE_URL 等）
      };
      
      const python = spawn('python3', ['-u', scriptPath], {
        cwd: tempDir,
        env: safeEnv,
        // 设置 uid/gid（如果以 root 运行，降权执行）
        // uid: 65534, // nobody
        // gid: 65534, // nogroup
      });
      
      let stdout = '';
      let stderr = '';
      let killed = false;
      let outputSize = 0;
      
      // 设置超时
      const timeoutId = setTimeout(() => {
        killed = true;
        python.kill('SIGKILL');
      }, safeTimeout * 1000);
      
      python.stdout.on('data', (data: Buffer) => {
        outputSize += data.length;
        if (outputSize <= MAX_OUTPUT_SIZE) {
          stdout += data.toString();
        } else if (!killed) {
          // 输出过大，终止执行
          killed = true;
          python.kill('SIGKILL');
        }
      });
      
      python.stderr.on('data', (data: Buffer) => {
        outputSize += data.length;
        if (outputSize <= MAX_OUTPUT_SIZE) {
          stderr += data.toString();
        }
      });
      
      python.on('close', (exitCode: number | null) => {
        clearTimeout(timeoutId);
        cleanup();
        
        if (killed && outputSize > MAX_OUTPUT_SIZE) {
          resolve({ success: false, error: `输出超过大小限制 (最大 ${MAX_OUTPUT_SIZE / 1024}KB)` });
          return;
        }
        
        if (killed) {
          resolve({ success: false, error: `执行超时 (${safeTimeout}秒)` });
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
          // 清理错误信息中的敏感路径
          let safeError = stderr || `Python 退出码: ${exitCode}`;
          safeError = safeError.replace(new RegExp(tempDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '[TEMP_DIR]');
          resolve({ 
            success: false, 
            error: safeError
          });
        }
      });
      
      python.on('error', (err: Error) => {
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
    // ============== 速率限制检查 ==============
    // Python 执行是资源密集型操作，限制为每分钟 10 次
    const { checkRateLimit, rateLimitResponse } = await import('@/lib/rateLimit');
    const rateLimitResult = await checkRateLimit(request, 'execute');
    if (!rateLimitResult.success) {
      return rateLimitResponse(rateLimitResult.retryAfter || 60);
    }

    const userId = getAuthenticatedUserId(request);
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
