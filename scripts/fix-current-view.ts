/**
 * 修复现有项目的 currentView 字段
 * 为所有 currentView 为 null 或无效的项目设置第一个视图作为当前视图
 *
 * 使用场景:
 *   1. 用户反馈"打开项目显示空白"或"视图加载失败"
 *   2. 数据库迁移后做数据校验
 *   3. 历史数据 currentView 为 null 需要批量修复
 *   4. 视图被删除后 currentView 指向无效 ID
 *
 * 运行方式:
 *   npx ts-node scripts/fix-current-view.ts
 *
 * 注意: 这是一次性修复脚本，正常情况下不需要使用
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('开始修复项目的 currentView...');

  // 查找所有项目并检查它们的 currentView
  const projects = await prisma.project.findMany({
    include: {
      views: true,
    },
  });

  console.log(`找到 ${projects.length} 个项目`);

  let fixed = 0;
  for (const project of projects) {
    if (project.views.length === 0) {
      console.log(`⚠ 项目 "${project.name}" 没有视图，跳过`);
      continue;
    }

    const firstViewId = project.views[0].id;
    const validViewIds = project.views.map((v) => v.id);

    // 检查 currentView 是否为 null 或者不是有效的视图ID
    const needsFix = !project.currentView || !validViewIds.includes(project.currentView);

    if (needsFix) {
      await prisma.project.update({
        where: { id: project.id },
        data: { currentView: firstViewId },
      });

      console.log(`✓ 项目 "${project.name}" 的 currentView 从 "${project.currentView}" 修复为 ${firstViewId}`);
      fixed++;
    } else {
      console.log(`✓ 项目 "${project.name}" 的 currentView 正常: ${project.currentView}`);
    }
  }

  console.log(`\n修复完成！共修复 ${fixed} 个项目`);
}

main()
  .catch((e) => {
    console.error('错误:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
