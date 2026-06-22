-- 工作流基础设施：Workflow + WorkflowJob
-- 幂等迁移，可安全重复执行

CREATE TABLE IF NOT EXISTS "Workflow" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "config" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Workflow_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Workflow_projectId_idx" ON "Workflow"("projectId");
CREATE INDEX IF NOT EXISTS "Workflow_status_idx" ON "Workflow"("status");

CREATE TABLE IF NOT EXISTS "WorkflowJob" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "rowId" TEXT NOT NULL,
    "buttonFieldId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 2,
    "error" TEXT,
    "result" JSONB,
    "duration" INTEGER,
    "inputData" JSONB NOT NULL,
    "codeSnapshot" TEXT NOT NULL,
    "timeout" INTEGER NOT NULL DEFAULT 120,
    "outputMapping" JSONB NOT NULL,
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "batchId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "triggeredBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorkflowJob_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "WorkflowJob_status_scheduledAt_idx" ON "WorkflowJob"("status", "scheduledAt");
CREATE INDEX IF NOT EXISTS "WorkflowJob_projectId_idx" ON "WorkflowJob"("projectId");
CREATE INDEX IF NOT EXISTS "WorkflowJob_batchId_idx" ON "WorkflowJob"("batchId");
CREATE INDEX IF NOT EXISTS "WorkflowJob_projectId_batchId_idx" ON "WorkflowJob"("projectId", "batchId");

-- 去重：同一 row + workflow 不可同时有 pending/running job（partial unique index）
-- Prisma schema 无法表达条件唯一索引，手写于此。
CREATE UNIQUE INDEX IF NOT EXISTS "unique_active_job"
  ON "WorkflowJob" ("rowId", "workflowId")
  WHERE status IN ('pending', 'running');

DO $$ BEGIN
  ALTER TABLE "Workflow" ADD CONSTRAINT "Workflow_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "WorkflowJob" ADD CONSTRAINT "WorkflowJob_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "WorkflowJob" ADD CONSTRAINT "WorkflowJob_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "WorkflowJob" ADD CONSTRAINT "WorkflowJob_rowId_fkey" FOREIGN KEY ("rowId") REFERENCES "Row"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
