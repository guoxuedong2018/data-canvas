import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAuthenticatedUserId, checkEditPermission } from '@/lib/auth'
import { projectEventBus } from '@/lib/serverEvents'

// 更新视图配置（仅更新 visibleFields，不触发完整项目重载）
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = getAuthenticatedUserId(request)
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // IDOR 防护：验证用户是否有编辑此项目的权限
    const canEdit = await checkEditPermission(userId, projectId)
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 })
    }

    const { viewId, visibleFields } = await request.json()

    if (!viewId || !Array.isArray(visibleFields)) {
      return NextResponse.json(
        { error: 'viewId and visibleFields are required' },
        { status: 400 }
      )
    }

    // 验证视图存在并属于该项目
    const existingView = await prisma.view.findFirst({
      where: { id: viewId, projectId }
    })

    if (!existingView) {
      return NextResponse.json(
        { error: 'View not found' },
        { status: 404 }
      )
    }

    // 更新视图配置
    const updatedView = await prisma.view.update({
      where: { id: viewId },
      data: { visibleFields }
    })

    // 发送 SSE 事件通知其他客户端（使用相同的事件类型以保持兼容）
    projectEventBus.emit(projectId, 'view-updated', { 
      viewId, 
      added: visibleFields.filter((f: string) => !(existingView.visibleFields as string[] || []).includes(f)),
      removed: (existingView.visibleFields as string[] || []).filter((f: string) => !visibleFields.includes(f))
    })

    return NextResponse.json({ 
      success: true, 
      view: updatedView 
    })
  } catch (error) {
    console.error('Failed to update view:', error)
    return NextResponse.json(
      { error: 'Failed to update view' },
      { status: 500 }
    )
  }
}
