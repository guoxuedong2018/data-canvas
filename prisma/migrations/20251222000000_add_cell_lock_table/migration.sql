-- CreateTable: 创建 CellLock 表（单元格/行/列锁定记录）
-- 用于管理员锁定特定区域，防止非管理员用户编辑

CREATE TABLE "CellLock" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "lockType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "reason" TEXT,
    "batchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CellLock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: 防止重复锁定同一目标
CREATE UNIQUE INDEX "CellLock_projectId_lockType_targetId_key" ON "CellLock"("projectId", "lockType", "targetId");

-- CreateIndex: 按项目查询锁定记录
CREATE INDEX "CellLock_projectId_idx" ON "CellLock"("projectId");

-- CreateIndex: 按创建者查询
CREATE INDEX "CellLock_createdBy_idx" ON "CellLock"("createdBy");

-- CreateIndex: 按批次查询（用于批量解锁）
CREATE INDEX "CellLock_batchId_idx" ON "CellLock"("batchId");

-- AddForeignKey: 关联到项目表
ALTER TABLE "CellLock" ADD CONSTRAINT "CellLock_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
