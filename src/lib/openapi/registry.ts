/**
 * OpenAPI Platform — OpenAPI 3.1 Registry（单例）
 *
 * 基于 @asteasolutions/zod-to-openapi。
 * 所有端点 schema 在 schemas/** 中定义并显式 import 到此文件注册；
 * /v1/openapi.json 路由直接调用 generateSpec() 生成最终文档。
 *
 * 禁止依赖 "route 被 Next.js 自动加载" 的副作用注册，避免漏端点。
 */
import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';

// ============== 单例 Registry ==============

export const registry = new OpenAPIRegistry();

// 注册 ApiKeyAuth 安全方案
registry.registerComponent('securitySchemes', 'ApiKeyAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'API Key (qj_...)',
  description: '在「设置 → API Keys」生成的个人访问令牌（PAT）',
});

// ============== Spec 生成 ==============

export function generateSpec() {
  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Data Canvas Open API',
      version: '1.0.0',
      description: `
Data Canvas Open API

**认证**：所有业务端点需在 Header 中携带 \`Authorization: Bearer qj_<key>\`。
API Key 在「设置 → API Keys」页面自助生成。

**在线调试**：在 Swagger UI 右上角点击 \`Authorize\`，粘贴 API Key 后即可 Try-It-Out。

**幂等**：写端点使用 \`Idempotency-Key\` 防止客户端超时/断连后重试导致重复写入。同 Key 在首次请求处理中会返回 409 \`IDEMPOTENCY_CONFLICT\`，\`error.details.reason = "in_progress"\`，客户端应稍后用同一个 Key 重试。

**错误格式**：所有错误响应均遵循统一信封 \`{ success: false, error: { code, message, doc_url } }\`。
      `.trim(),
      contact: {
        name: 'Data Canvas',
      },
    },
    servers: [
      {
        url: '/api/v1',
        description: '当前服务',
      },
    ],
    security: [{ ApiKeyAuth: [] }],
    tags: [
      { name: 'API Keys', description: '管理 API Key（需 Web 登录态，不能用 API Key 调用）' },
      { name: 'Projects', description: '项目管理' },
      { name: 'Data', description: '数据查询、导入、导出' },
      { name: 'Visualize', description: '看板配置与聚合数据（只读）' },
    ],
  });
}
