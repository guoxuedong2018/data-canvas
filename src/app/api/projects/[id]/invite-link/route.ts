import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAuthenticatedUserId } from '@/lib/auth'

// 构建完整的基础 URL
function getBaseUrl(request: NextRequest): string {
  // 优先使用环境变量（推荐在生产环境中配置）
  if (process.env.NEXT_PUBLIC_BASE_URL) {
    return process.env.NEXT_PUBLIC_BASE_URL
  }
  
  // 其次使用 origin header（浏览器请求会自动带上）
  const origin = request.headers.get('origin')
  if (origin) {
    return origin
  }
  
  // 最后根据 headers 构建
  const host = request.headers.get('host') || 'localhost:3000'
  // x-forwarded-proto 由反向代理设置（如 nginx）
  const forwardedProto = request.headers.get('x-forwarded-proto')
  
  let protocol: string
  if (forwardedProto) {
    // 反向代理告诉我们实际的协议
    protocol = forwardedProto.split(',')[0].trim()
  } else if (
    host.includes('localhost') || 
    host.startsWith('127.') || 
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    /^\d+\.\d+\.\d+\.\d+/.test(host)  // 任何 IP 地址默认使用 HTTP
  ) {
    // 本地开发环境或 IP 地址访问
    protocol = 'http'
  } else {
    // 域名访问的生产环境默认 https
    protocol = 'https'
  }
  
  return `${protocol}://${host}`
}

// 获取当前有效的邀请链接
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = getAuthenticatedUserId(request)
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 检查用户是否是项目成员（owner 或 editor）
    const member = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } }
    })
    
    if (!member || member.role === 'viewer') {
      return NextResponse.json({ error: 'Permission denied' }, { status: 403 })
    }

    // 获取当前有效的邀请链接
    const inviteLink = await prisma.projectInviteLink.findFirst({
      where: {
        projectId,
        isActive: true,
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: new Date() } }
        ]
      },
      orderBy: { createdAt: 'desc' }
    })

    if (!inviteLink) {
      return NextResponse.json({ 
        success: true, 
        data: null 
      })
    }

    // 构建完整 URL
    const baseUrl = getBaseUrl(request)
    const url = `${baseUrl}/invite/${inviteLink.token}`

    return NextResponse.json({
      success: true,
      data: {
        id: inviteLink.id,
        token: inviteLink.token,
        url,
        expiresAt: inviteLink.expiresAt,
        useCount: inviteLink.useCount,
        maxUses: inviteLink.maxUses,
        isActive: inviteLink.isActive,
        createdAt: inviteLink.createdAt
      }
    })
  } catch (error) {
    console.error('Failed to get invite link:', error)
    return NextResponse.json({ error: 'Failed to get invite link' }, { status: 500 })
  }
}

// 生成新的邀请链接
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = getAuthenticatedUserId(request)
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 检查用户是否是项目成员（owner 或 editor）
    const member = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } }
    })
    
    if (!member || member.role === 'viewer') {
      return NextResponse.json({ error: 'Permission denied' }, { status: 403 })
    }

    // 解析请求体
    const body = await request.json().catch(() => ({}))
    const maxUses = body.maxUses ?? null

    // 禁用该项目的所有旧链接
    await prisma.projectInviteLink.updateMany({
      where: { projectId, isActive: true },
      data: { isActive: false }
    })

    // 创建新链接（不设置过期时间，永久有效）
    const inviteLink = await prisma.projectInviteLink.create({
      data: {
        projectId,
        createdBy: userId,
        expiresAt: null,
        maxUses
      }
    })

    // 构建完整 URL
    const baseUrl = getBaseUrl(request)
    const url = `${baseUrl}/invite/${inviteLink.token}`

    return NextResponse.json({
      success: true,
      data: {
        id: inviteLink.id,
        token: inviteLink.token,
        url,
        expiresAt: inviteLink.expiresAt,
        useCount: inviteLink.useCount,
        maxUses: inviteLink.maxUses,
        isActive: inviteLink.isActive,
        createdAt: inviteLink.createdAt
      }
    })
  } catch (error) {
    console.error('Failed to create invite link:', error)
    return NextResponse.json({ error: 'Failed to create invite link' }, { status: 500 })
  }
}

// 禁用邀请链接
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = getAuthenticatedUserId(request)
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 检查用户是否是项目成员（owner 或 editor）
    const member = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } }
    })
    
    if (!member || member.role === 'viewer') {
      return NextResponse.json({ error: 'Permission denied' }, { status: 403 })
    }

    // 禁用所有邀请链接
    await prisma.projectInviteLink.updateMany({
      where: { projectId, isActive: true },
      data: { isActive: false }
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to disable invite link:', error)
    return NextResponse.json({ error: 'Failed to disable invite link' }, { status: 500 })
  }
}
