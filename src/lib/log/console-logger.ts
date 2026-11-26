import fs from 'node:fs';
import path from 'node:path';

/** 去除 ANSI 颜色/控制码，保留纯文本内容 */
// eslint-disable-next-line no-control-regex
const ANSI_RE = /\x1B\[[0-9;]*[mGKHF]|\x1B\][^\x07]*\x07/g;
function stripAnsi(str: string): string {
  return str.replace(ANSI_RE, '');
}

/** 幂等保护：避免热重载等场景下重复拦截导致日志重复写入 */
let patched = false;

/**
 * 清理指定目录下超过保留天数的旧 console.log.YYYY-MM-DD 归档文件。
 * 只清理 console-logger 自身写入的文件。
 */
function cleanOldLogsInDir(dir: string, cutoff: number): void {
  try {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      // 只匹配 console.log.YYYY-MM-DD 格式，不清理 app.log.* 等其他日志
      const match = file.match(/^console\.log\.(\d{4}-\d{2}-\d{2})$/);
      if (!match) continue;
      const fileDate = new Date(match[1]).getTime();
      if (fileDate < cutoff) {
        try {
          fs.unlinkSync(path.join(dir, file));
        } catch {
          /* 删除失败时静默忽略 */
        }
      }
    }
  } catch {
    /* 目录不存在或读取失败时静默忽略 */
  }
}

/**
 * 清理 dir 目录下超过保留天数的旧 console.log.* 归档文件。
 */
function cleanOldLogs(dir: string, maxDays: number): void {
  try {
    const cutoff = Date.now() - maxDays * 24 * 60 * 60 * 1000;
    cleanOldLogsInDir(dir, cutoff);
  } catch {
    /* 清理失败时静默忽略，不影响服务运行 */
  }
}

/**
 * 拦截 process.stdout 和 process.stderr，将所有终端输出原样写入按天归档的日志文件。
 * 文件路径：{dir}/console.log.YYYY-MM-DD，并维护软链接 console.log 指向当天文件。
 * 幂等：多次调用只生效一次。
 * 清理范围：仅清理 dir 目录下的 console.log.YYYY-MM-DD 文件。
 *
 * @param dir      console 日志写入目录（如 logs/app）
 * @param maxDays  日志保留天数，默认读取 LOG_MAX_DAYS 环境变量，fallback 为 30
 */
export function patchStdioToFile(dir: string, maxDays?: number): void {
  if (patched) return;

  // 保留天数：优先使用参数，其次读取环境变量，最后默认 30 天
  const retainDays = maxDays ?? Number.parseInt(process.env.LOG_MAX_DAYS || '30', 10);

  // Logging is optional: an unavailable volume must not prevent the app starting.
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    return;
  }
  patched = true;

  // 启动时清理一次旧 console.log.* 归档文件
  cleanOldLogs(dir, retainDays);

  let currentDate = '';
  let stream: fs.WriteStream | null = null;
  let fileLoggingDisabled = false;

  function getStream(): fs.WriteStream {
    // 使用本地时间，避免 UTC 时区导致东八区 00:00~08:00 的日志归档到前一天
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (today === currentDate && stream) return stream;

    // 日期变更：先创建新 stream，再关闭旧 stream，避免跨天瞬间并发写入触发 write after end 错误
    const filePath = path.join(dir, `console.log.${today}`);
    const newStream = fs.createWriteStream(filePath, { flags: 'a', encoding: 'utf8' });
    // WriteStream errors arrive asynchronously, outside wrapWrite's try/catch.
    // Fall back to the terminal after an I/O failure instead of crashing the process.
    newStream.on('error', () => {
      fileLoggingDisabled = true;
    });
    const oldStream = stream;
    stream = newStream;
    currentDate = today;
    oldStream?.end();

    // 更新软链接 console.log -> console.log.YYYY-MM-DD
    const symlinkPath = path.join(dir, 'console.log');
    try {
      fs.unlinkSync(symlinkPath);
    } catch {
      /* 首次创建时不存在，忽略 */
    }
    try {
      fs.symlinkSync(`console.log.${today}`, symlinkPath);
    } catch {
      /* Windows 等场景忽略 */
    }

    // 每次跨天时触发一次清理（只清理 console.log.* 归档文件）
    cleanOldLogs(dir, retainDays);

    return stream;
  }

  function wrapWrite(original: typeof process.stdout.write): typeof process.stdout.write {
    return ((chunk: string | Uint8Array, ...rest: unknown[]) => {
      // 先调用原始 write，保持终端正常输出
      const result = (original as (...a: unknown[]) => boolean)(chunk, ...rest);
      if (fileLoggingDisabled) return result;
      // 再写入文件（去除 ANSI 颜色码，过滤空行）
      try {
        const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        const clean = stripAnsi(text);
        if (clean.trim()) getStream().write(clean);
      } catch {
        /* 文件写入失败时静默忽略，不影响服务运行 */
      }
      return result;
    }) as typeof process.stdout.write;
  }

  process.stdout.write = wrapWrite(process.stdout.write.bind(process.stdout));
  process.stderr.write = wrapWrite(process.stderr.write.bind(process.stderr));
}
