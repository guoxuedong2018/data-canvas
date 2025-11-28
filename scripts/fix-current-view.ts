/**
 * 修复现有项目的 currentView 字段
 * 为所有 currentView 为 null 的项目设置第一个视图作为当前视图
 */

import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('开始修复项目的 currentView...')

  // 查找所有项目并检查它们的 currentView
  const projects = await prisma.project.findMany({
    include: {
      views: true
    }
  })

  console.log(`找到 ${projects.length} 个项目`)

  let fixed = 0
  for (const project of projects) {
    if (project.views.length === 0) {
      console.log(`⚠ 项目 "${project.name}" 没有视图，跳过`)
      continue
    }

    const firstViewId = project.views[0].id
    const validViewIds = project.views.map(v => v.id)
    
    // 检查 currentView 是否为 null 或者不是有效的视图ID
    const needsFix = !project.currentView || !validViewIds.includes(project.currentView)
    
    if (needsFix) {
      await prisma.project.update({
        where: { id: project.id },
        data: { currentView: firstViewId }
      })
      
      console.log(`✓ 项目 "${project.name}" 的 currentView 从 "${project.currentView}" 修复为 ${firstViewId}`)
      fixed++
    } else {
      console.log(`✓ 项目 "${project.name}" 的 currentView 正常: ${project.currentView}`)
    }
  }

  console.log(`\n修复完成！共修复 ${fixed} 个项目`)
}

main()
  .catch((e) => {
    console.error('错误:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
