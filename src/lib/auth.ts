/**
 * 认证与授权工具库
 * 提供 JWT token 生成/验证、密码加密、权限校验等功能
 */

import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type Algorithm } from 'jsonwebtoken';
import { prisma } from './prisma';
import { isTokenRevoked, revokeValidatedToken } from './tokenBlacklist';

// ============== JWT 安全配置 ==============

// 检查函数（运行时读取环境变量，避免构建时缓存问题）
function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') {
    throw new Error('[Security] JWT_SECRET environment variable is required in production');
  }
  // 开发环境使用默认值（仅限开发）
  return secret || 'dev-only-secret-do-not-use-in-prod';
}

// JWT 配置常量
const JWT_CONFIG = {
  algorithm: 'HS256' as Algorithm, // 显式指定算法，防止 alg:none 攻击
  issuer: 'data-canvas', // 签发者
  audience: 'data-canvas-client', // 受众
  accessTokenExpiry: '24h', // Access Token 有效期 24 小时
  refreshTokenExpiry: '7d', // Refresh Token 有效期 7 天
};

// 密码加密轮数
const BCRYPT_ROUNDS = 12;

// ============== 密码处理 ==============

/**
 * 加密密码
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/**
 * 验证密码（仅接受 bcrypt 哈希，不再允许明文比较）
 */
export async function verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
  if (!hashedPassword || !hashedPassword.startsWith('$2')) {
    return false;
  }
  return bcrypt.compare(password, hashedPassword);
}

// ============== JWT Token ==============

// Token payload 接口（不包含敏感信息）
export interface TokenPayload {
  userId: string;
  type: 'access' | 'refresh'; // Token 类型
  // 注意：不在 payload 中存储 isAdmin，从数据库实时获取
}

// 内部使用的完整 payload
interface InternalTokenPayload extends TokenPayload {
  iat: number;
  exp: number;
  iss: string;
  aud: string;
}

/**
 * 生成 Access Token（短期，用于 API 请求）
 */
export function generateAccessToken(userId: string): string {
  const payload: TokenPayload = { userId, type: 'access' };
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: JWT_CONFIG.algorithm,
    expiresIn: JWT_CONFIG.accessTokenExpiry as jwt.SignOptions['expiresIn'],
    issuer: JWT_CONFIG.issuer,
    audience: JWT_CONFIG.audience,
    jwtid: randomUUID(),
  });
}

/**
 * 生成 Refresh Token（长期，用于刷新 Access Token）
 */
export function generateRefreshToken(userId: string): string {
  const payload: TokenPayload = { userId, type: 'refresh' };
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: JWT_CONFIG.algorithm,
    expiresIn: JWT_CONFIG.refreshTokenExpiry as jwt.SignOptions['expiresIn'],
    issuer: JWT_CONFIG.issuer,
    audience: JWT_CONFIG.audience,
    jwtid: randomUUID(),
  });
}

/**
 * 生成 Token 对（兼容旧接口）
 */
export function generateToken(payload: { userId: string; email: string; isAdmin?: boolean }): string {
  // 兼容旧接口，但只使用 userId
  return generateAccessToken(payload.userId);
}

/**
 * 生成 Token 对（Access + Refresh）
 */
export function generateTokenPair(userId: string): { accessToken: string; refreshToken: string } {
  return {
    accessToken: generateAccessToken(userId),
    refreshToken: generateRefreshToken(userId),
  };
}

/**
 * 验证 JWT Token
 */
export function verifyToken(token: string): TokenPayload | null {
  try {
    // 检查黑名单
    if (isTokenRevoked(token)) {
      return null;
    }

    // 验证 token，显式指定允许的算法
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: [JWT_CONFIG.algorithm], // 只允许 HS256，防止算法混淆攻击
      issuer: JWT_CONFIG.issuer,
      audience: JWT_CONFIG.audience,
    }) as InternalTokenPayload;

    return {
      userId: decoded.userId,
      type: decoded.type || 'access', // 兼容旧 token
    };
  } catch {
    return null;
  }
}

// ============== 项目实时通道令牌 ==============
// SSE（EventSource 无法携带 Authorization header）与 WebSocket join 使用的短期项目级令牌，
// 由 /api/projects/[id]/realtime-token 在校验登录态与项目成员关系后签发。
// audience 与登录令牌不同：它不能被 verifyToken 当作 access token 接受，登录令牌也不能冒充它。
// 注意：server/websocket-server.ts 中有一份对应的校验逻辑，修改时必须保持一致。
const REALTIME_TOKEN_CONFIG = {
  audience: 'data-canvas-realtime',
  expirySeconds: 120, // 只用于建立连接，出现在 URL 中，有效期必须短
};

export interface RealtimeTokenPayload {
  userId: string;
  projectId: string;
  role: string; // 签发时用户在该项目中的角色
  type: 'realtime';
}

/**
 * 生成项目实时通道令牌。调用方必须先确认 userId 对 projectId 有访问权限。
 */
export function generateRealtimeToken(
  userId: string,
  projectId: string,
  role: string,
): { token: string; expiresIn: number } {
  const payload: RealtimeTokenPayload = { userId, projectId, role, type: 'realtime' };
  const token = jwt.sign(payload, getJwtSecret(), {
    algorithm: JWT_CONFIG.algorithm,
    expiresIn: REALTIME_TOKEN_CONFIG.expirySeconds,
    issuer: JWT_CONFIG.issuer,
    audience: REALTIME_TOKEN_CONFIG.audience,
  });
  return { token, expiresIn: REALTIME_TOKEN_CONFIG.expirySeconds };
}

/**
 * 验证项目实时通道令牌，并要求它就是为 projectId 签发的
 */
export function verifyRealtimeToken(token: string, projectId: string): RealtimeTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: [JWT_CONFIG.algorithm],
      issuer: JWT_CONFIG.issuer,
      audience: REALTIME_TOKEN_CONFIG.audience,
    }) as Partial<RealtimeTokenPayload>;

    if (decoded.type !== 'realtime' || !decoded.userId || decoded.projectId !== projectId) {
      return null;
    }

    return {
      userId: decoded.userId,
      projectId: decoded.projectId,
      role: decoded.role || '',
      type: 'realtime',
    };
  } catch {
    return null;
  }
}

/**
 * 吊销 Token（校验签名与有效期后加入黑名单；非法字符串直接忽略）
 */
export async function revokeToken(token: string): Promise<boolean> {
  if (!token || typeof token !== 'string') return false;
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: [JWT_CONFIG.algorithm],
      issuer: JWT_CONFIG.issuer,
      audience: JWT_CONFIG.audience,
    }) as InternalTokenPayload;
    if (typeof decoded.exp !== 'number') return false;
    await revokeValidatedToken(token, decoded.exp);
    return true;
  } catch {
    return false;
  }
}

/**
 * 刷新 Access Token
 */
export async function refreshAccessToken(refreshToken: string): Promise<{
  success: boolean;
  accessToken?: string;
  error?: string;
}> {
  const payload = verifyToken(refreshToken);

  if (!payload) {
    return { success: false, error: 'Invalid or expired refresh token' };
  }

  if (payload.type !== 'refresh') {
    return { success: false, error: 'Invalid token type' };
  }

  // 验证用户仍然存在
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true },
  });

  if (!user) {
    return { success: false, error: 'User not found' };
  }

  return {
    success: true,
    accessToken: generateAccessToken(payload.userId),
  };
}

/**
 * 从请求中提取并验证用户身份
 * 1. Authorization: Bearer <token> (推荐)
 */
export async function authenticateRequest(request: Request): Promise<{
  authenticated: boolean;
  userId?: string;
  user?: { id: string; email: string; name: string; isAdmin: boolean };
  error?: string;
}> {
  // 方式1: JWT Token (优先)
  const authHeader = request.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const payload = verifyToken(token);

    if (!payload) {
      return { authenticated: false, error: 'Invalid or expired token' };
    }

    // 从数据库获取完整用户信息（包括实时的 isAdmin 状态）
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true, name: true, isAdmin: true },
    });

    if (!user) {
      return { authenticated: false, error: 'User not found' };
    }

    return { authenticated: true, userId: user.id, user };
  }

  // 方式2: x-user-id header (旧版兼容模式，默认禁用)
  // 仅当显式设置 ENABLE_LEGACY_AUTH=true 时才启用（如内部测试环境）
  // 生产环境绝不应启用此模式——任何客户端可伪造 x-user-id 绕过认证
  const enableLegacyAuth = process.env.ENABLE_LEGACY_AUTH === 'true';
  const userId = request.headers.get('x-user-id');
  if (userId) {
    if (!enableLegacyAuth) {
      console.warn('[Security] x-user-id header rejected — ENABLE_LEGACY_AUTH is not set');
      return { authenticated: false, error: 'x-user-id authentication is disabled. Use Bearer token.' };
    }

    // 旧版模式：验证用户是否存在
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, isAdmin: true },
    });

    if (!user) {
      return { authenticated: false, error: 'User not found' };
    }

    return { authenticated: true, userId: user.id, user };
  }

  return { authenticated: false, error: 'No authentication provided' };
}

// ============== 权限校验 ==============

/**
 * 检查用户是否有权访问项目
 * 注意：系统管理员(isAdmin=true)和以 monitor-user- 开头的测试用户拥有所有项目的访问权限
 */
export async function checkProjectAccess(
  userId: string,
  projectId: string,
): Promise<{ hasAccess: boolean; role?: string }> {
  // 检查用户是否是系统管理员
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isAdmin: true },
  });

  if (user?.isAdmin) {
    return { hasAccess: true, role: 'admin' };
  }

  // 测试用户（monitor-user-*）在开发/测试环境拥有 admin 权限
  if (userId.startsWith('monitor-user-') && process.env.NODE_ENV !== 'production') {
    return { hasAccess: true, role: 'admin' };
  }

  // 检查是否是项目成员
  const member = await prisma.projectMember.findUnique({
    where: {
      projectId_userId: { projectId, userId },
    },
    select: { role: true },
  });

  if (member) {
    return { hasAccess: true, role: member.role };
  }

  // 检查是否是项目所有者
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { ownerId: true },
  });

  if (project?.ownerId === userId) {
    return { hasAccess: true, role: 'owner' };
  }

  return { hasAccess: false };
}

/**
 * 检查用户是否有编辑权限（owner, admin, editor）
 */
export async function checkEditPermission(userId: string, projectId: string): Promise<boolean> {
  const { hasAccess, role } = await checkProjectAccess(userId, projectId);
  if (!hasAccess) return false;
  return ['owner', 'admin', 'editor'].includes(role || '');
}

// ============== 输入验证 ==============

/**
 * 清理 HTML 标签，防止 XSS
 */
export function sanitizeHtml(input: string): string {
  if (typeof input !== 'string') return String(input);
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

/**
 * 验证邮箱格式
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * 验证密码强度
 */
export function isStrongPassword(password: string): { valid: boolean; message?: string } {
  if (password.length < 8) {
    return { valid: false, message: '密码长度至少 8 位' };
  }
  // 可以添加更多规则：数字、大小写、特殊字符等
  return { valid: true };
}

// ============== API 认证辅助函数 ==============

/**
 * 从 API 请求中提取并验证用户身份
 * 支持 JWT Bearer token
 *
 * @param request NextRequest 对象
 * @returns 用户ID 或 null（未认证）
 */
export function getAuthenticatedUserId(request: { headers: { get(name: string): string | null } }): string | null {
  // 优先检查 JWT Authorization header
  const authHeader = request.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const payload = verifyToken(token);
    if (payload?.userId) {
      return payload.userId;
    }
  }

  // 兼容旧版 x-user-id header（默认禁用，需显式 ENABLE_LEGACY_AUTH=true）
  // 生产环境绝不应启用——任何客户端可伪造 x-user-id 绕过认证
  const enableLegacyAuth = process.env.ENABLE_LEGACY_AUTH === 'true';
  if (enableLegacyAuth) {
    const userId = request.headers.get('x-user-id');
    if (userId) {
      return userId;
    }
  }

  return null;
}
