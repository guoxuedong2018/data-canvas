/**
 * Visualize 看板配置 API
 * GET: 获取看板配置
 * PUT: 保存看板配置
 */

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAuthenticatedUserId } from '@/lib/auth'

// 获取看板配置
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const userId = getAuthenticatedUserId(request)
    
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

    // 检查权限（admin 用户可访问所有项目）
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isAdmin: true }
    })
    
    const hasAccess = user?.isAdmin ||
                      project.ownerId === userId || 
                      project.members.some(m => m.userId === userId)
    
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 })
    }

    const config = project.visualizeConfig || { widgets: [], layout: [] } // PostgreSQL Json 类型已是对象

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
    const userId = getAuthenticatedUserId(request)

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { config } = body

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

    // 检查权限（admin 用户可编辑所有项目，owner 或 editor 可以编辑）
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isAdmin: true }
    })
    
    const isOwner = project.ownerId === userId
    const member = project.members.find(m => m.userId === userId)
    const canEdit = user?.isAdmin || isOwner || (member && member.role !== 'viewer')
    
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 })
    }

    // 保存配置
    await prisma.project.update({
      where: { id },
      data: {
        visualizeConfig: config, // PostgreSQL Json 类型直接存储对象
        updatedAt: new Date()
      }
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to save visualize config:', error)
    return NextResponse.json({ error: 'Failed to save config' }, { status: 500 })
  }
}
