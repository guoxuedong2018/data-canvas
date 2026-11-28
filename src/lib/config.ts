/**
 * 统一配置加载模块
 *
 * 作用：
 *   1. 兼容多部署平台（AONE、SAE、本地开发）
 *   2. 自动检测并加载配置文件（alimake 生成的 .env.production）
 *   3. 提供类型安全的配置访问接口
 *
 * 配置加载优先级：
 *   1. process.env 环境变量（最高优先级，SAE 等平台直接注入）
 *   2. .env.production 文件（AONE alimake 构建时生成）
 *   3. .env.local 文件（本地开发）
 *   4. .env 文件（通用默认配置）
 *
 * 使用方式：
 *   import { config } from '@/lib/config';
 *   console.log(config.databaseUrl);
 */

import fs from 'node:fs';
import path from 'node:path';

interface AppConfig {
  databaseUrl: string;
  jwtSecret: string;
  env: string;
}

/**
 * 配置文件搜索路径（按优先级排序）
 * 支持 AONE、SAE、本地开发等多种部署场景
 */
const CONFIG_PATHS = [
  // AONE alimake 生成的文件
  path.join(process.cwd(), '.env.production'),
  // 本地开发
  path.join(process.cwd(), '.env.local'),
  path.join(process.cwd(), '.env'),
  // 容器内可能的路径
  '/app/.env.production',
  '/app/.env',
];

/**
 * 解析 .env 格式文件
 * 支持 KEY=VALUE 格式，忽略注释和空行
 */
function parseEnvFile(content: string): Record<string, string> {
  const result: Record<string, string> = {};

  content.split('\n').forEach((line) => {
    const trimmed = line.trim();
    // 跳过空行和注释
    if (!trimmed || trimmed.startsWith('#')) {
      return;
    }

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex > 0) {
      const key = trimmed.slice(0, eqIndex).trim();
      const value = trimmed.slice(eqIndex + 1).trim();
      if (key) {
        result[key] = value;
      }
    }
  });

  return result;
}

/**
 * 从配置文件加载环境变量
 * 自动检测多个可能的配置文件路径
 */
function loadConfigFromFile(): Record<string, string> | null {
  for (const configPath of CONFIG_PATHS) {
    try {
      if (fs.existsSync(configPath)) {
        const content = fs.readFileSync(configPath, 'utf-8');
        const parsed = parseEnvFile(content);

        if (Object.keys(parsed).length > 0) {
          console.log(`[Config] Loaded from: ${configPath}`);
          return parsed;
        }
      }
    } catch {
      // 忽略读取错误，尝试下一个路径
    }
  }

  console.log('[Config] No config file found, using environment variables only');
  return null;
}

/**
 * 获取当前运行环境标识
 * 支持 AONE、SAE 等平台的环境标识
 */
function getEnvironment(): string {
  return (
    process.env.ali_env_sign || // AONE 环境标识
    process.env.AONE_ENV_SIGN || // AONE 环境标识（大写）
    process.env.NODE_ENV || // 标准 Node.js 环境
    'development'
  );
}

/**
 * 加载并合并配置
 * 环境变量优先级高于配置文件
 */
function loadConfig(): AppConfig {
  const env = getEnvironment();

  // 尝试从文件加载（alimake 生成的 .env.production）
  const fileConfig = loadConfigFromFile();

  // 合并配置：环境变量 > 文件配置
  const databaseUrl = process.env.DATABASE_URL || fileConfig?.DATABASE_URL || '';
  const jwtSecret = process.env.JWT_SECRET || fileConfig?.JWT_SECRET || '';

  // 开发环境允许使用默认值
  if (env === 'development' || env === 'local') {
    return {
      databaseUrl: databaseUrl || 'postgresql://localhost:5432/dev',
      jwtSecret: jwtSecret || 'dev-secret-key',
      env,
    };
  }

  // 生产/测试环境检查必要配置
  if (!databaseUrl) {
    console.error('[Config] ⚠️ DATABASE_URL not found!');
    console.error('[Config] Searched paths:', CONFIG_PATHS);
  }

  return {
    databaseUrl,
    jwtSecret,
    env,
  };
}

// 单例缓存，避免重复加载
let cachedConfig: AppConfig | null = null;

/**
 * 获取应用配置（带缓存）
 */
export function getConfig(): AppConfig {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}

// 便捷导出
export const config = getConfig();
