import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// 连接池配置（通过 DATABASE_URL 参数）
// 生产环境建议: connection_limit=30&pool_timeout=10
//
// 70 用户并发场景:
// - connection_limit: 30 (留余量给其他服务)
// - pool_timeout: 10 秒 (等待连接超时)
//
// 在 .env 中配置:
// DATABASE_URL="postgresql://...?connection_limit=30&pool_timeout=10"

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export default prisma;

// ============= 权限检查辅助函数 =============

/**
 * 检查用户是否有权访问项目
 * @param userId 用户 ID
 * @param projectId 项目 ID
 * @param requireEdit 是否需要编辑权限（默认 false，仅需查看权限）
 * @returns { hasAccess: boolean, isAdmin: boolean, isOwner: boolean, role?: string }
 */
export async function checkProjectAccess(
  userId: string,
  projectId: string,
  requireEdit = false,
): Promise<{ hasAccess: boolean; isAdmin: boolean; isOwner: boolean; role?: string }> {
  // 并行查询用户和项目信息
  const [user, project] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { isAdmin: true },
    }),
    prisma.project.findUnique({
      where: { id: projectId },
      select: {
        ownerId: true,
        members: { select: { userId: true, role: true } },
      },
    }),
  ]);

  if (!project) {
    return { hasAccess: false, isAdmin: false, isOwner: false };
  }

  const isAdmin = user?.isAdmin || false;
  const isOwner = project.ownerId === userId;
  const member = project.members.find((m) => m.userId === userId);
  const role = member?.role;

  // Admin 用户拥有所有权限
  if (isAdmin) {
    return { hasAccess: true, isAdmin: true, isOwner, role };
  }

  // Owner 拥有所有权限
  if (isOwner) {
    return { hasAccess: true, isAdmin: false, isOwner: true, role: 'owner' };
  }

  // Member 权限检查
  if (member) {
    if (requireEdit && role === 'viewer') {
      return { hasAccess: false, isAdmin: false, isOwner: false, role };
    }
    return { hasAccess: true, isAdmin: false, isOwner: false, role };
  }

  return { hasAccess: false, isAdmin: false, isOwner: false };
}
