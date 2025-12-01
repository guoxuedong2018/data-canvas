import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import type { FieldDefinition, DataRow, ViewConfig, ProjectMember, HistoryEntry } from '@/types'

const projectCreateReturnArgs = Prisma.validator<Prisma.ProjectDefaultArgs>()({
  include: {
    fields: true,
    views: true,
    members: {
      include: {
        user: { select: { id: true, name: true, email: true, avatar: true } }
      }
    }
  }
})

const projectFullArgs = Prisma.validator<Prisma.ProjectDefaultArgs>()({
  include: {
    owner: { select: { id: true, name: true, email: true, avatar: true } },
    members: {
      include: {
        user: { select: { id: true, name: true, email: true, avatar: true } }
      }
    },
    fields: { orderBy: { order: 'asc' } },
    rows: { orderBy: { order: 'asc' }, include: { cells: true } },
    views: true,
    history: {
      orderBy: { timestamp: 'desc' },
      take: 20,
      include: {
        user: { select: { id: true, name: true } }
      }
    }
  }
})

type ProjectWithCreateRelations = Prisma.ProjectGetPayload<typeof projectCreateReturnArgs>
type ProjectWithFullRelations = Prisma.ProjectGetPayload<typeof projectFullArgs>

// 获取用户可访问的所有项目
export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id')
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 获取用户拥有的项目和参与的项目
    const projects: ProjectWithFullRelations[] = await prisma.project.findMany({
      where: {
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } }
        ]
      },
      include: projectFullArgs.include
    })

    // 转换为前端期望的格式
    const formattedProjects = projects.map(project => formatProject(project))

    return NextResponse.json(formattedProjects)
  } catch (error) {
    console.error('Failed to fetch projects:', error)
    return NextResponse.json({ error: 'Failed to fetch projects' }, { status: 500 })
  }
}

// 创建项目
export async function POST(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id')
    
    console.log('Creating project with userId:', userId)
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 检查用户是否存在
    const userExists = await prisma.user.findUnique({
      where: { id: userId }
    })
    
    console.log('User exists:', userExists ? 'YES' : 'NO')
    
    if (!userExists) {
      return NextResponse.json({ 
        error: 'User not found. Please logout and login again.',
        details: `User ID ${userId} does not exist in database`
      }, { status: 400 })
    }

    const body = await request.json()
    const { name } = body

    const project: ProjectWithCreateRelations = await prisma.project.create({
      data: {
        name: name || 'New Project',
        ownerId: userId,
        members: {
          create: {
            userId,
            role: 'owner'
          }
        },
        fields: {
          create: {
            name: 'Field 1',
            type: 'text',
            componentType: 'input',
            order: 0,
            isPinned: false,
            config: { // PostgreSQL Json 类型直接存储对象
              tool: 'user-input',
              reasoningEffort: 'Low',
              aiCitations: false,
              prompt: ''
            }
          }
        },
        views: {
          create: {
            name: 'Main',
            visibleFields: [] // PostgreSQL Json 类型直接存储数组
          }
        }
      },
      include: projectCreateReturnArgs.include
    })

    // 更新视图的 visibleFields 并设置为当前视图
    if (project.fields.length > 0 && project.views.length > 0) {
      await prisma.view.update({
        where: { id: project.views[0].id },
        data: {
          visibleFields: project.fields.map(f => f.id) // PostgreSQL Json 类型直接存储数组
        }
      })
      
      // 设置项目的当前视图
      await prisma.project.update({
        where: { id: project.id },
        data: {
          currentView: project.views[0].id
        }
      })
    }

    // 重新获取完整项目
    const fullProject: ProjectWithFullRelations | null = await prisma.project.findUnique({
      where: { id: project.id },
      include: projectFullArgs.include
    })

    return NextResponse.json(formatProject(fullProject!), { status: 201 })
  } catch (error) {
    console.error('Failed to create project:', error)
    // 返回详细错误信息
    return NextResponse.json({ 
      error: 'Failed to create project',
      details: error instanceof Error ? error.message : String(error)
    }, { status: 500 })
  }
}

// 辅助函数：格式化项目数据为前端格式
function formatProject(project: ProjectWithFullRelations) {
  const fields: FieldDefinition[] = project.fields.map((f: any) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    componentType: f.componentType,
    width: f.width,
    isPinned: Boolean(f.isPinned),
    config: f.config || undefined, // PostgreSQL Json 类型已是对象
    layout: {
      x: f.layoutX,
      y: f.layoutY,
      w: f.layoutW,
      h: f.layoutH
    }
  }))

  // 构建数据行
  const data: DataRow[] = project.rows.map((row: any) => {
    const rowData: DataRow = { id: row.id }
    row.cells.forEach((cell: any) => {
      rowData[cell.fieldId] = cell.value
    })
    return rowData
  })

  const views: ViewConfig[] = project.views.map((v: any) => ({
    id: v.id,
    name: v.name,
    icon: v.icon,
    visibleFields: v.visibleFields || [], // PostgreSQL Json 类型已是数组
    sortBy: v.sortBy,
    filterBy: v.filterBy || undefined
  }))

  const members: ProjectMember[] = project.members.map((m: any) => ({
    userId: m.userId,
    role: m.role,
    joinedAt: m.joinedAt.toISOString(),
    userName: m.user?.name,
    userEmail: m.user?.email,
    avatar: m.user?.avatar
  }))

  const history: HistoryEntry[] = (project.history || []).map((h: any) => ({
    id: h.id,
    timestamp: h.timestamp.toISOString(),
    actionType: h.actionType,
    actionLabel: h.actionLabel,
    userId: h.userId,
    userName: h.user?.name || 'Unknown',
    snapshot: h.snapshot || { fields: [], data: [] } // PostgreSQL Json 类型已是对象
  }))

  return {
    id: project.id,
    name: project.name,
    owner: project.ownerId,
    isCollaborative: project.isCollaborative,
    currentView: project.currentView,
    fields,
    data,
    views,
    members,
    history
  }
}
