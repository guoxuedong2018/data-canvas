/**
 * 看板模板库 API
 * GET - 获取模板列表
 * POST - 发布新模板
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/auth';

// 获取模板列表（需要认证）
export async function GET(request: NextRequest) {
  try {
    // 验证请求者身份
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const search = searchParams.get('search');
    const authorId = searchParams.get('authorId');
    const limit = parseInt(searchParams.get('limit') || '50');
    const offset = parseInt(searchParams.get('offset') || '0');

    // 构建查询条件
    const where: Record<string, unknown> = {};
    
    if (category && category !== 'all') {
      where.category = category;
    }
    
    if (authorId) {
      where.authorId = authorId;
    }
    
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    // 查询模板
    const [templates, total] = await Promise.all([
      prisma.dashboardTemplate.findMany({
        where,
        orderBy: [
          { useCount: 'desc' },
          { createdAt: 'desc' },
        ],
        take: limit,
        skip: offset,
        select: {
          id: true,
          name: true,
          description: true,
          category: true,
          version: true,
          authorId: true,
          authorName: true,
          sourceProjectName: true,
          useCount: true,
          createdAt: true,
          fieldRequirements: true,
        },
      }),
      prisma.dashboardTemplate.count({ where }),
    ]);

    return NextResponse.json({
      templates,
      total,
      hasMore: offset + templates.length < total,
    });
  } catch (error) {
    console.error('Failed to fetch templates:', error);
    return NextResponse.json(
      { error: 'Failed to fetch templates' },
      { status: 500 }
    );
  }
}

// 发布新模板
export async function POST(request: NextRequest) {
  try {
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const {
      name,
      description,
      category = 'custom',
      config,
      fieldRequirements,
      sourceProjectId,
      sourceProjectName,
    } = body;

    // 验证必需字段
    if (!name || !config) {
      return NextResponse.json(
        { error: 'Missing required fields: name, config' },
        { status: 400 }
      );
    }

    // 获取用户信息
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // 创建模板
    const template = await prisma.dashboardTemplate.create({
      data: {
        name,
        description,
        category,
        config,
        fieldRequirements: fieldRequirements || [],
        authorId: user.id,
        authorName: user.name,
        sourceProjectId,
        sourceProjectName,
      },
    });

    return NextResponse.json({ template }, { status: 201 });
  } catch (error) {
    console.error('Failed to create template:', error);
    return NextResponse.json(
      { error: 'Failed to create template' },
      { status: 500 }
    );
  }
}
