-- CreateTable
CREATE TABLE "DashboardTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'custom',
    "config" JSONB NOT NULL,
    "fieldRequirements" JSONB NOT NULL,
    "version" TEXT NOT NULL DEFAULT '1.0.0',
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "sourceProjectId" TEXT,
    "sourceProjectName" TEXT,
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DashboardTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DashboardTemplate_category_idx" ON "DashboardTemplate"("category");

-- CreateIndex
CREATE INDEX "DashboardTemplate_authorId_idx" ON "DashboardTemplate"("authorId");

-- CreateIndex
CREATE INDEX "DashboardTemplate_useCount_idx" ON "DashboardTemplate"("useCount");
