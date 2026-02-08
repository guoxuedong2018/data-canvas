-- CreateTable
CREATE TABLE "ProjectInviteLink" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "maxUses" INTEGER,
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectInviteLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectInviteLink_token_key" ON "ProjectInviteLink"("token");

-- CreateIndex
CREATE INDEX "ProjectInviteLink_projectId_idx" ON "ProjectInviteLink"("projectId");

-- CreateIndex
CREATE INDEX "ProjectInviteLink_token_idx" ON "ProjectInviteLink"("token");

-- AddForeignKey
ALTER TABLE "ProjectInviteLink" ADD CONSTRAINT "ProjectInviteLink_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
