// ─── Next.js instrumentation 入口（开源版）────────────────────────────────────
//
// 默认只初始化基于 console 的 logger。
// 若设置了 LOG_DIR 环境变量，则额外把 stdout/stderr 按天归档落盘，
// 便于自托管时排查问题。无需任何第三方观测依赖。

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  // 可选：将终端输出落盘到 {LOG_DIR}/app/console.log.YYYY-MM-DD
  const logDir = process.env.LOG_DIR;
  if (logDir) {
    const logMaxDays = parseInt(process.env.LOG_MAX_DAYS || '30', 10);
    // 动态 import 隔离 Node.js API，避免 Edge Runtime 静态分析报错
    const { patchStdioToFile } = await import('./src/lib/log/console-logger');
    patchStdioToFile(`${logDir}/app`, logMaxDays);
  }

  const { initLogger, getLogger } = await import('./src/lib/log/app-logger');
  initLogger();
  getLogger().info('Logger initialized', { runtime: process.env.NEXT_RUNTIME });

  // 从 Redis 载入存量令牌黑名单（未配置 REDIS_URL 时退回单机内存）
  try {
    const { initTokenBlacklist } = await import('./src/lib/tokenBlacklist');
    await initTokenBlacklist();
  } catch (err) {
    getLogger().error('Failed to initialize token blacklist', err as Error);
  }

  // 启动工作流队列 worker（进程内消费，广播经 projectEventBus → SSE 到达前端）。
  // 队列后端：设置 REDIS_URL 用 BullMQ，否则内存队列。
  try {
    const { startWorkflowWorker } = await import('./src/lib/workflow/bootstrap');
    await startWorkflowWorker();
  } catch (err) {
    getLogger().error('Failed to start workflow worker', err as Error);
  }
}
