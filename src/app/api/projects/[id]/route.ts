import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import type { FieldDefinition, DataRow, ViewConfig, ProjectMember, HistoryEntry } from '@/types'
import { projectEventBus } from '@/lib/serverEvents'
import { Prisma } from '@prisma/client'
import { getCachedProjectMeta, setCachedProjectMeta, invalidateProjectCache } from '@/lib/projectCache'

// 获取单个项目
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const userId = request.headers.get('x-user-id')
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 尝试从缓存获取
    const cacheKey = `project:${id}:${userId}`
    const cached = getCachedProjectMeta(cacheKey)
    if (cached) {
      return NextResponse.json(cached)
    }

    // 优化：不加载 rows，由分页 API 单独处理
    // 使用并行查询减少延迟
    const [project, rowCount] = await Promise.all([
      prisma.project.findUnique({
        where: { id },
        include: {
          owner: { select: { id: true, name: true, email: true, avatar: true } },
          members: {
            include: {
              user: { select: { id: true, name: true, email: true, avatar: true } }
            }
          },
          fields: { orderBy: { order: 'asc' } },
          // 不再加载 rows，由分页 API 处理
          views: true,
          history: {
            orderBy: { timestamp: 'desc' },
            take: 20,
            include: { user: { select: { id: true, name: true } } }
          }
        }
      }),
      prisma.row.count({ where: { projectId: id } })
    ])

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    // 检查用户是否有权访问
    const hasAccess = project.ownerId === userId || 
                      project.members.some(m => m.userId === userId)
    
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 })
    }

    const result = formatProjectWithoutRows(project, rowCount)
    
    // 缓存结果
    setCachedProjectMeta(cacheKey, result)

    return NextResponse.json(result)
  } catch (error) {
    console.error('Failed to fetch project:', error)
    return NextResponse.json({ error: 'Failed to fetch project' }, { status: 500 })
  }
}

// 更新项目
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const userId = request.headers.get('x-user-id')
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { name, fields, data, views, currentView } = body

    // 读取原始快照用于计算差异
    const before = await prisma.project.findUnique({
      where: { id },
      include: { fields: true, rows: { include: { cells: true } }, views: true }
    })

    // 开始事务,增加超时时间
    const result = await prisma.$transaction(async (tx) => {
      // 更新项目基本信息
      const updateData: any = { updatedAt: new Date() }
      if (name) updateData.name = name
      if (currentView) updateData.currentView = currentView

      await tx.project.update({
        where: { id },
        data: updateData
      })

      // 更新字段
      if (fields) {
        // 删除旧字段
        await tx.field.deleteMany({ where: { projectId: id } })
        
        // 批量创建新字段
        const fieldData = fields.map((f: FieldDefinition, i: number) => ({
          id: f.id,
          projectId: id,
          name: f.name,
          type: f.type,
          componentType: f.componentType,
          width: f.width || 200,
          config: f.config || null, // PostgreSQL Json 类型直接存储对象
          layoutX: f.layout?.x || 0,
          layoutY: f.layout?.y || 0,
          layoutW: f.layout?.w || 4,
          layoutH: f.layout?.h || 4,
          order: i,
          isPinned: Boolean(f.isPinned)
        }))
        
        // 使用 createMany 批量插入
        await tx.field.createMany({
          data: fieldData
        })
      }

      // 更新数据行
      if (data) {
        // 删除旧数据
        await tx.row.deleteMany({ where: { projectId: id } })
        
        // 批量创建行
        const rowData = data.map((row: DataRow, i: number) => ({
          id: row.id,
          projectId: id,
          order: i
        }))
        
        await tx.row.createMany({
          data: rowData
        })

        // 批量创建单元格数据
        const cellData = []
        for (let i = 0; i < data.length; i++) {
          const row = data[i] as DataRow
          const fieldIds = fields ? fields.map((f: FieldDefinition) => f.id) : 
                           Object.keys(row).filter(k => k !== 'id')
          
          for (const fieldId of fieldIds) {
            if (row[fieldId] !== undefined) {
              // 对数组值使用 JSON.stringify，其他值转为字符串
              const cellValue = row[fieldId];
              let valueStr: string;
              if (Array.isArray(cellValue)) {
                valueStr = JSON.stringify(cellValue);
              } else if (cellValue === null || cellValue === undefined) {
                valueStr = '';
              } else {
                valueStr = String(cellValue);
              }
              cellData.push({
                rowId: row.id,
                fieldId,
                value: valueStr
              })
            }
          }
        }
        
        if (cellData.length > 0) {
          await tx.cellData.createMany({
            data: cellData
          })
        }
      }

      // 更新视图
      if (views) {
        await tx.view.deleteMany({ where: { projectId: id } })
        
        const viewData = (views as ViewConfig[]).map(v => ({
          id: v.id,
          projectId: id,
          name: v.name,
          icon: v.icon,
          visibleFields: v.visibleFields || [], // PostgreSQL Json 类型直接存储数组
          sortBy: v.sortBy,
          filterBy: (v.filterBy || Prisma.JsonNull) as any
        }))
        
        await tx.view.createMany({
          data: viewData
        })
      }

      // 获取更新后的项目
      return tx.project.findUnique({
        where: { id },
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
          history: { orderBy: { timestamp: 'desc' }, take: 20 }
        }
      })
    }, {
      maxWait: 10000, // 等待获取连接的最大时间(10秒)
      timeout: 30000, // 事务超时时间(30秒)
    })

    // 计算差异并广播最小粒度事件
    try {
      const after = result!
      const beforeFieldIds = new Set((before?.fields || []).map((f: any) => f.id))
      const afterFieldIds = new Set((after?.fields || []).map((f: any) => f.id))
      const fieldsAdded = [...afterFieldIds].filter(id => !beforeFieldIds.has(id))
      const fieldsRemoved = [...beforeFieldIds].filter(id => !afterFieldIds.has(id))
      if (fieldsAdded.length) projectEventBus.emit(id, 'fields-added', { ids: fieldsAdded })
      if (fieldsRemoved.length) projectEventBus.emit(id, 'fields-removed', { ids: fieldsRemoved })

      const beforeRowIds = new Set((before?.rows || []).map((r: any) => r.id))
      const afterRowIds = new Set((after?.rows || []).map((r: any) => r.id))
      const rowsAdded = [...afterRowIds].filter(rid => !beforeRowIds.has(rid))
      const rowsRemoved = [...beforeRowIds].filter(rid => !afterRowIds.has(rid))
      if (rowsAdded.length) projectEventBus.emit(id, 'rows-added', { ids: rowsAdded })
      if (rowsRemoved.length) projectEventBus.emit(id, 'rows-removed', { ids: rowsRemoved })

      // 数据层面：逐行比较单元格变化，广播批量cell变更
      try {
        const beforeRowsById = new Map((before?.rows || []).map((r: any) => [r.id, r]))
        const afterRowsById = new Map((after?.rows || []).map((r: any) => [r.id, r]))
        const changedCells: Array<{ rowId: string; fieldId: string; value: string }> = []

        for (const rowId of afterRowIds) {
          const br = beforeRowsById.get(rowId)
          const ar = afterRowsById.get(rowId)
          if (!ar) continue
          const beforeMap = new Map<string, string>((br?.cells || []).map((c: any) => [String(c.fieldId), String(c.value ?? '')]))
          const afterMap = new Map<string, string>((ar?.cells || []).map((c: any) => [String(c.fieldId), String(c.value ?? '')]))

          for (const [fieldId, afterVal] of afterMap.entries()) {
            const beforeVal = beforeMap.get(fieldId)
            if (beforeVal === undefined) {
              changedCells.push({ rowId: String(rowId), fieldId: String(fieldId), value: String(afterVal) })
            } else if (String(beforeVal) !== String(afterVal)) {
              changedCells.push({ rowId: String(rowId), fieldId: String(fieldId), value: String(afterVal) })
            }
          }
        }

        if (changedCells.length) {
          projectEventBus.emit(id, 'cells-batch-updated', { changes: changedCells })
        }
      } catch {}

      // 视图变更（可见字段）粗略检测
      const beforeViews = new Map((before?.views || []).map((v: any) => [v.id, v]))
      for (const v of (after?.views || [])) {
        const bv = beforeViews.get(v.id)
        const beforeVisible = (bv?.visibleFields || []) as string[] // PostgreSQL Json 类型已是数组
        const afterVisible = (v.visibleFields || []) as string[]
        const beforeSet = new Set(beforeVisible)
        const afterSet = new Set(afterVisible)
        const added = afterVisible.filter((fid: string) => !beforeSet.has(fid))
        const removed = beforeVisible.filter((fid: string) => !afterSet.has(fid))
        if (added.length || removed.length) {
          projectEventBus.emit(id, 'view-updated', { viewId: v.id, added, removed })
        }
      }

      // 当前视图变化
      if (before?.currentView !== after?.currentView) {
        projectEventBus.emit(id, 'current-view-changed', { currentView: after?.currentView })
      }
    } catch {}

    // 使缓存失效
    invalidateProjectCache(id)

    return NextResponse.json(formatProject(result!))
  } catch (error) {
    console.error('Failed to update project:', error)
    return NextResponse.json({ error: 'Failed to update project' }, { status: 500 })
  }
}

// 删除项目
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const userId = request.headers.get('x-user-id')
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 检查用户是否是项目所有者
    const project = await prisma.project.findUnique({
      where: { id },
      select: { ownerId: true }
    })

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    if (project.ownerId !== userId) {
      return NextResponse.json({ error: 'Only owner can delete project' }, { status: 403 })
    }

    await prisma.project.delete({ where: { id } })

    // 使缓存失效
    invalidateProjectCache(id)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to delete project:', error)
    return NextResponse.json({ error: 'Failed to delete project' }, { status: 500 })
  }
}

// 辅助函数：格式化项目数据
function formatProject(project: any) {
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

  const data: DataRow[] = (project.rows || []).map((row: any) => {
    const rowData: DataRow = { id: row.id }
    row.cells.forEach((cell: any) => {
      // 尝试解析 JSON 数组（用于多选字段）
      let value = cell.value;
      if (typeof value === 'string' && value.startsWith('[') && value.endsWith(']')) {
        try {
          value = JSON.parse(value);
        } catch {
          // 保持原始字符串
        }
      }
      rowData[cell.fieldId] = value;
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
    visualizeConfig: project.visualizeConfig || null, // PostgreSQL Json 类型已是对象
    fields,
    data,
    views,
    members,
    history
  }
}

// 辅助函数：格式化项目数据（不含行数据，用于优化后的 GET）
function formatProjectWithoutRows(project: any, rowCount: number) {
  const fields: FieldDefinition[] = project.fields.map((f: any) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    componentType: f.componentType,
    width: f.width,
    isPinned: Boolean(f.isPinned),
    config: f.config || undefined,
    layout: {
      x: f.layoutX,
      y: f.layoutY,
      w: f.layoutW,
      h: f.layoutH
    }
  }))

  const views: ViewConfig[] = project.views.map((v: any) => ({
    id: v.id,
    name: v.name,
    icon: v.icon,
    visibleFields: v.visibleFields || [],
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
    snapshot: h.snapshot || { fields: [], data: [] }
  }))

  return {
    id: project.id,
    name: project.name,
    owner: project.ownerId,
    isCollaborative: project.isCollaborative,
    currentView: project.currentView,
    visualizeConfig: project.visualizeConfig || null,
    fields,
    data: [], // 空数组，行数据通过分页 API 加载
    views,
    members,
    history,
    // 额外元数据
    _rowCount: rowCount,
    _usePagination: true
  }
}