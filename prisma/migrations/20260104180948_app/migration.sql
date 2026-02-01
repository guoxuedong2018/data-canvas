-- AlterTable
ALTER TABLE "CellData" ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isAdmin" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SharedLayout" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userName" TEXT NOT NULL,
    "layoutData" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SharedLayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SharedLayout_projectId_idx" ON "SharedLayout"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "SharedLayout_projectId_userId_key" ON "SharedLayout"("projectId", "userId");
