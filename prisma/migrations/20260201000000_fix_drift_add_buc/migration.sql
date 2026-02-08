-- 修复数据库漂移 + 添加 BUC 登录字段
-- 此迁移合并了之前未记录的变更和 BUC 登录功能所需的字段

-- ============== 修复漂移：User.isAdmin ==============
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isAdmin" BOOLEAN NOT NULL DEFAULT false;

-- ============== 修复漂移：CellData 新增字段 ==============
ALTER TABLE "CellData" ADD COLUMN IF NOT EXISTS "metadata" JSONB;
ALTER TABLE "CellData" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);
ALTER TABLE "CellData" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- ============== 修复漂移：SharedLayout 表 ==============
CREATE TABLE IF NOT EXISTS "SharedLayout" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "layout" JSONB,
    "containers" JSONB,
    "fields" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SharedLayout_pkey" PRIMARY KEY ("id")
);

-- SharedLayout 索引
CREATE INDEX IF NOT EXISTS "SharedLayout_projectId_idx" ON "SharedLayout"("projectId");
CREATE UNIQUE INDEX IF NOT EXISTS "SharedLayout_projectId_userId_key" ON "SharedLayout"("projectId", "userId");

-- SharedLayout 外键
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'SharedLayout_projectId_fkey'
    ) THEN
        ALTER TABLE "SharedLayout" ADD CONSTRAINT "SharedLayout_projectId_fkey" 
        FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'SharedLayout_userId_fkey'
    ) THEN
        ALTER TABLE "SharedLayout" ADD CONSTRAINT "SharedLayout_userId_fkey" 
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- ============== 新增：BUC 账号关联字段 ==============
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bucEmpId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bucAccountId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bucAccount" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bucNickname" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bucUserType" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "authProvider" TEXT NOT NULL DEFAULT 'local';

-- BUC 工号唯一索引
CREATE UNIQUE INDEX IF NOT EXISTS "User_bucEmpId_key" ON "User"("bucEmpId");
