import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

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
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

export default prisma
