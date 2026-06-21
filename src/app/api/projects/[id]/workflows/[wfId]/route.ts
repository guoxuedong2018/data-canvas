import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getLogger } from '@/lib/log/app-logger'
import { getAuthenticatedUserId, checkProjectAccess, checkEditPermission } from '@/lib/auth'

type Params = { params: Promise<{ id: string; wfId: string }> }

// GET /api/projects/[id]/workflows/[wfId] — 获取单个工作流
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: projectId, wfId } = await params
    const userId = getAuthenticatedUserId(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 鉴权：任意项目成员可读工作流
    const { hasAccess, role } = await checkProjectAccess(userId, projectId)
    if (!hasAccess) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const workflow = await prisma.workflow.findFirst({
      where: { id: wfId, projectId },
    })

    if (!workflow) {
      return NextResponse.json({ error: 'Workflow not found' }, { status: 404 })
    }

    // 仅 owner / admin 可见 config.code；editor / viewer 看不到代码实现
    const canSeeCode = role === 'owner' || role === 'admin'
    if (!canSeeCode) {
      const config = workflow.config as Record<string, unknown> | null
      if (config && 'code' in config) {
        const { code: _code, ...safeConfig } = config
        return NextResponse.json({ ...workflow, config: safeConfig })
      }
    }

    return NextResponse.json(workflow)
  } catch (error) {
    getLogger().error('[Workflow GET by id] Error:', error)
    return NextResponse.json({ error: 'Failed to fetch workflow' }, { status: 500 })
  }
}

// PATCH /api/projects/[id]/workflows/[wfId] — 更新工作流
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const { id: projectId, wfId } = await params
    const userId = getAuthenticatedUserId(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 鉴权：owner / admin / editor 可更新工作流
    const canEdit = await checkEditPermission(userId, projectId)
    if (!canEdit) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const { name, description, config, status } = body

    const existing = await prisma.workflow.findFirst({
      where: { id: wfId, projectId },
    })
    if (!existing) {
      return NextResponse.json({ error: 'Workflow not found' }, { status: 404 })
    }

    const updateData: Record<string, unknown> = { updatedBy: userId }
    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length === 0) {
        return NextResponse.json({ error: 'Name must be a non-empty string' }, { status: 400 })
      }
      updateData.name = name.trim()
    }
    if (description !== undefined) updateData.description = description || null
    if (config !== undefined) updateData.config = config
    if (status !== undefined) {
      if (!['draft', 'published'].includes(status)) {
        return NextResponse.json({ error: 'Invalid status value' }, { status: 400 })
      }
      updateData.status = status
    }

    const workflow = await prisma.workflow.update({
      where: { id: wfId },
      data: updateData,
    })

    return NextResponse.json(workflow)
  } catch (error) {
    getLogger().error('[Workflow PATCH] Error:', error)
    return NextResponse.json({ error: 'Failed to update workflow' }, { status: 500 })
  }
}

// DELETE /api/projects/[id]/workflows/[wfId] — 删除工作流
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const { id: projectId, wfId } = await params
    const userId = getAuthenticatedUserId(request)
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 鉴权：owner / admin / editor 可删除工作流
    const canEdit = await checkEditPermission(userId, projectId)
    if (!canEdit) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const existing = await prisma.workflow.findFirst({
      where: { id: wfId, projectId },
    })
    if (!existing) {
      return NextResponse.json({ error: 'Workflow not found' }, { status: 404 })
    }

    await prisma.workflow.delete({ where: { id: wfId } })

    return NextResponse.json({ success: true })
  } catch (error) {
    getLogger().error('[Workflow DELETE] Error:', error)
    return NextResponse.json({ error: 'Failed to delete workflow' }, { status: 500 })
  }
}
