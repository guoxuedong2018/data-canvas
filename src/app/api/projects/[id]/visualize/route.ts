/**
 * Visualize 看板配置 API
 * GET: 获取看板配置
 * PUT: 保存看板配置
 */

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'

// 获取看板配置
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

    const project = await prisma.project.findUnique({
      where: { id },
      select: {
        id: true,
        visualizeConfig: true,
        ownerId: true,
        members: { select: { userId: true } }
      }
    })

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    // 检查权限
    const hasAccess = project.ownerId === userId || 
                      project.members.some(m => m.userId === userId)
    
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 })
    }

    const config = project.visualizeConfig 
      ? JSON.parse(project.visualizeConfig)
      : { widgets: [], layout: [] }

    return NextResponse.json({ config })
  } catch (error) {
    console.error('Failed to get visualize config:', error)
    return NextResponse.json({ error: 'Failed to get config' }, { status: 500 })
  }
}

// 保存看板配置
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    const { userId, config } = body

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 检查项目是否存在及权限
    const project = await prisma.project.findUnique({
      where: { id },
      select: {
        id: true,
        ownerId: true,
        members: { select: { userId: true, role: true } }
      }
    })

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    // 检查权限（owner 或 editor 可以编辑）
    const isOwner = project.ownerId === userId
    const member = project.members.find(m => m.userId === userId)
    const canEdit = isOwner || (member && member.role !== 'viewer')
    
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 })
    }

    // 保存配置
    await prisma.project.update({
      where: { id },
      data: {
        visualizeConfig: JSON.stringify(config),
        updatedAt: new Date()
      }
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to save visualize config:', error)
    return NextResponse.json({ error: 'Failed to save config' }, { status: 500 })
  }
}
