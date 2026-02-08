/**
 * 管理后台 - 系统监控 API
 * 提供数据库存储、业务统计、用户分析等监控数据
 * 
 * 仅限管理员访问 (isAdmin = true)
 */

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { authenticateRequest } from '@/lib/auth'

// 检查管理员权限
async function checkAdminAccess(request: NextRequest) {
  const auth = await authenticateRequest(request)
  
  if (!auth.authenticated || !auth.user) {
    return { authorized: false, error: '未登录', status: 401 }
  }
  
  if (!auth.user.isAdmin) {
    return { authorized: false, error: '无管理员权限', status: 403 }
  }
  
  return { authorized: true, user: auth.user }
}

// 获取监控数据
export async function GET(request: NextRequest) {
  // 权限检查
  const access = await checkAdminAccess(request)
  if (!access.authorized) {
    return NextResponse.json({ error: access.error }, { status: access.status })
  }

  try {
    // 时间范围计算
    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

    // 并行查询所有数据
    const [
      // 数据库存储信息（PostgreSQL 系统查询）
      dbSizeResult,
      tableSizesResult,
      
      // 业务统计
      userCount,
      projectCount,
      rowCount,
      cellCount,
      fieldCount,
      historyCount,
      
      // 今日新增
      todayUsers,
      todayProjects,
      
      // 最近注册用户
      recentUsers,
      
      // 所有用户列表
      allUsers,
      
      // 项目统计（按行数排序前10）
      topProjects,
      
      // ===== 用户分析新增 =====
      // 最近活跃项目（按更新时间）
      recentActiveProjects,
      
      // 本周活跃用户（有编辑记录）
      weeklyActiveUsers,
      
      // 按用户统计项目数量
      userProjectStats,
      
      // 最近7天的历史操作
      recentHistory,
      
      // 项目详细信息（含成员数）
      projectsWithMembers,
    ] = await Promise.all([
      // 数据库总大小
      prisma.$queryRaw<[{ db_size: string }]>`
        SELECT pg_size_pretty(pg_database_size(current_database())) as db_size
      `,
      
      // 各表大小
      prisma.$queryRaw<Array<{ tablename: string; total_size: string; row_count: string }>>`
        SELECT 
          t.tablename,
          pg_size_pretty(pg_total_relation_size('public.' || quote_ident(t.tablename))) as total_size,
          COALESCE(s.n_live_tup, 0)::text as row_count
        FROM pg_tables t
        LEFT JOIN pg_stat_user_tables s ON t.tablename = s.relname
        WHERE t.schemaname = 'public'
        ORDER BY pg_total_relation_size('public.' || quote_ident(t.tablename)) DESC
      `,
      
      // 业务统计
      prisma.user.count(),
      prisma.project.count(),
      prisma.row.count(),
      prisma.cellData.count(),
      prisma.field.count(),
      prisma.historyEntry.count(),
      
      // 今日新增用户
      prisma.user.count({
        where: { createdAt: { gte: todayStart } }
      }),
      
      // 今日新增项目
      prisma.project.count({
        where: { createdAt: { gte: todayStart } }
      }),
      
      // 最近注册的用户
      prisma.user.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          isAdmin: true,
          createdAt: true,
          _count: { select: { ownedProjects: true } }
        }
      }),
      
      // 所有用户列表（用于用户明细）
      prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          isAdmin: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { ownedProjects: true, projectMembers: true, historyEntries: true } }
        }
      }),
      
      // 数据量最大的项目
      prisma.project.findMany({
        take: 10,
        orderBy: { rows: { _count: 'desc' } },
        select: {
          id: true,
          name: true,
          createdAt: true,
          updatedAt: true,
          owner: { select: { id: true, name: true, email: true } },
          _count: { select: { rows: true, fields: true, members: true } }
        }
      }),
      
      // ===== 用户分析数据 =====
      
      // 最近活跃项目（按更新时间排序）
      prisma.project.findMany({
        take: 10,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          name: true,
          updatedAt: true,
          createdAt: true,
          owner: { select: { id: true, name: true, email: true } },
          _count: { select: { rows: true, fields: true, members: true, history: true } }
        }
      }),
      
      // 本周有编辑记录的活跃用户
      prisma.historyEntry.groupBy({
        by: ['userId'],
        where: { timestamp: { gte: weekAgo } },
        _count: { id: true },
        orderBy: { _count: { id: 'desc' } },
        take: 20
      }),
      
      // 每个用户的项目统计
      prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
          _count: { select: { ownedProjects: true, projectMembers: true, historyEntries: true } }
        },
        orderBy: { historyEntries: { _count: 'desc' } },
        take: 20
      }),
      
      // 最近7天操作历史（聚合统计）
      prisma.historyEntry.groupBy({
        by: ['actionType'],
        where: { timestamp: { gte: weekAgo } },
        _count: { id: true }
      }),
      
      // 所有项目详情
      prisma.project.findMany({
        select: {
          id: true,
          name: true,
          createdAt: true,
          updatedAt: true,
          owner: { select: { id: true, name: true, email: true } },
          members: { select: { userId: true, role: true, user: { select: { name: true } } } },
          _count: { select: { rows: true, fields: true, history: true } }
        },
        orderBy: { updatedAt: 'desc' }
      })
    ])

    // 获取活跃用户的详细信息
    const activeUserIds = weeklyActiveUsers.map(u => u.userId)
    const activeUsersDetails = await prisma.user.findMany({
      where: { id: { in: activeUserIds } },
      select: { id: true, name: true, email: true }
    })
    const activeUsersMap = new Map(activeUsersDetails.map(u => [u.id, u]))

    // 构建响应
    const monitorData = {
      // 数据库存储
      storage: {
        totalSize: dbSizeResult[0]?.db_size || 'N/A',
        tables: tableSizesResult.map(t => ({
          name: t.tablename,
          size: t.total_size,
          rows: parseInt(t.row_count) || 0
        }))
      },
      
      // 业务统计
      stats: {
        users: { total: userCount, todayNew: todayUsers },
        projects: { total: projectCount, todayNew: todayProjects },
        data: {
          rows: rowCount,
          cells: cellCount,
          fields: fieldCount,
          historyEntries: historyCount
        }
      },
      
      // 最近注册用户
      recentUsers: recentUsers.map(u => ({
        id: u.id,
        name: u.name,
        email: u.email,
        isAdmin: u.isAdmin,
        createdAt: u.createdAt,
        projectCount: u._count.ownedProjects
      })),
      
      // 所有用户列表
      allUsers: allUsers.map(u => ({
        id: u.id,
        name: u.name,
        email: u.email,
        isAdmin: u.isAdmin,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        ownedProjects: u._count.ownedProjects,
        joinedProjects: u._count.projectMembers,
        totalEdits: u._count.historyEntries
      })),
      
      // 数据量排行项目
      topProjects: topProjects.map(p => ({
        id: p.id,
        name: p.name,
        owner: p.owner?.name || p.owner?.email || '未知',
        ownerId: p.owner?.id,
        rows: p._count.rows,
        fields: p._count.fields,
        members: p._count.members,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt
      })),
      
      // ===== 用户分析数据 =====
      userAnalytics: {
        // 最近活跃项目
        recentActiveProjects: recentActiveProjects.map(p => ({
          id: p.id,
          name: p.name,
          owner: p.owner?.name || p.owner?.email || '未知',
          ownerId: p.owner?.id,
          rows: p._count.rows,
          fields: p._count.fields,
          members: p._count.members,
          historyCount: p._count.history,
          updatedAt: p.updatedAt,
          createdAt: p.createdAt
        })),
        
        // 本周活跃用户
        weeklyActiveUsers: weeklyActiveUsers.map(u => {
          const user = activeUsersMap.get(u.userId)
          return {
            userId: u.userId,
            name: user?.name || '未知',
            email: user?.email || '',
            editCount: u._count.id
          }
        }),
        
        // 用户贡献排行（按操作数）
        userContributions: userProjectStats.map(u => ({
          id: u.id,
          name: u.name,
          email: u.email,
          ownedProjects: u._count.ownedProjects,
          joinedProjects: u._count.projectMembers,
          totalEdits: u._count.historyEntries,
          createdAt: u.createdAt
        })),
        
        // 操作类型分布
        actionTypeDistribution: recentHistory.map(h => ({
          actionType: h.actionType,
          count: h._count.id
        })),
        
        // 重点关注项目（多人协作 + 活跃度高）
        focusProjects: projectsWithMembers
          .filter(p => p.members.length > 0 || p._count.history > 5)
          .slice(0, 10)
          .map(p => ({
            id: p.id,
            name: p.name,
            owner: p.owner?.name || p.owner?.email || '未知',
            ownerId: p.owner?.id,
            memberCount: p.members.length + 1, // +1 包括 owner
            members: p.members.map(m => ({ name: m.user.name, role: m.role })),
            rows: p._count.rows,
            fields: p._count.fields,
            historyCount: p._count.history,
            updatedAt: p.updatedAt,
            createdAt: p.createdAt,
            // 活跃度评分：成员数*10 + 操作数 + 行数/10
            activityScore: (p.members.length + 1) * 10 + p._count.history + Math.floor(p._count.rows / 10)
          }))
          .sort((a, b) => b.activityScore - a.activityScore)
      },
      
      // 时间戳
      timestamp: new Date().toISOString()
    }

    return NextResponse.json(monitorData)
    
  } catch (error) {
    console.error('[Admin Monitor] Error:', error)
    return NextResponse.json(
      { error: '获取监控数据失败', details: String(error) },
      { status: 500 }
    )
  }
}
