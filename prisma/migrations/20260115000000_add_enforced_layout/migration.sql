-- AlterTable
-- 新增强制布局配置字段（Owner 设置，所有成员强制应用）
ALTER TABLE "Project" ADD COLUMN     "enforcedLayout" JSONB,
ADD COLUMN     "enforcedLayoutEnabled" BOOLEAN NOT NULL DEFAULT false;
