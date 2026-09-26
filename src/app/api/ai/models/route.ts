import { NextResponse } from 'next/server';

export interface AIModelOption {
  value: string;
  label: string;
  description: string;
}

export interface AIConfig {
  default: string;
  models: AIModelOption[];
}

/**
 * 解析 AI 模型配置
 * 读取环境变量：
 *   AI_MODELS=id1:Label1:Description1,id2:Label2:Description2
 * 列表中第一个模型为默认模型
 */
export function parseAIConfig(): AIConfig {
  const raw = process.env.AI_MODELS || '';

  const models: AIModelOption[] = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [value = '', label = '', description = ''] = s.split(':');
      return { value: value.trim(), label: label.trim(), description: description.trim() };
    })
    .filter((m) => m.value);

  return { default: models[0]?.value || '', models };
}

export async function GET() {
  const config = parseAIConfig();
  return NextResponse.json(config);
}
