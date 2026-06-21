/**
 * 应用日志器（开源版）。
 *
 * 这是一个零依赖、基于 console 的实现，作为后端路由统一的日志入口。
 * 对外暴露与内部版本一致的 `getLogger()` / `initLogger()` 接口，
 * 因此业务代码无需改动即可在开源环境运行。
 *
 * 如需接入文件落盘 / 结构化日志 / OpenTelemetry 等能力，
 * 可在此处替换实现，调用方接口保持不变。
 */

export interface AppLogger {
  debug: (...args: unknown[]) => void;
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

const LEVELS = ['debug', 'info', 'warn', 'error'] as const;
type Level = (typeof LEVELS)[number];

/** 读取最低输出级别：优先 LOG_LEVEL，生产默认 info、其余默认 debug。 */
function getMinLevel(): Level {
  const fromEnv = (process.env.LOG_LEVEL || '').toLowerCase();
  if ((LEVELS as readonly string[]).includes(fromEnv)) return fromEnv as Level;
  return process.env.NODE_ENV === 'production' ? 'info' : 'debug';
}

function createConsoleLogger(): AppLogger {
  const min = LEVELS.indexOf(getMinLevel());
  const enabled = (level: Level) => LEVELS.indexOf(level) >= min;
  return {
    debug: (...args) => enabled('debug') && console.debug(...args),
    info: (...args) => enabled('info') && console.info(...args),
    warn: (...args) => enabled('warn') && console.warn(...args),
    error: (...args) => enabled('error') && console.error(...args),
  };
}

let logger: AppLogger | null = null;

/**
 * 初始化全局 logger 单例。
 * 可在 instrumentation.ts 的 register() 中调用；不调用也不影响使用，
 * getLogger() 会在首次访问时惰性初始化。
 */
export function initLogger(): void {
  logger = createConsoleLogger();
}

/** 获取全局 logger 单例，保证永不返回 null。 */
export function getLogger(): AppLogger {
  if (!logger) logger = createConsoleLogger();
  return logger;
}
