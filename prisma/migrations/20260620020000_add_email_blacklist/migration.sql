-- 邮箱黑名单：阻止邮箱接收验证码与注册
-- 幂等迁移，可安全重复执行

CREATE TABLE IF NOT EXISTS "EmailBlacklist" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "reason" TEXT,
    "blockedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailBlacklist_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "EmailBlacklist_email_key" ON "EmailBlacklist"("email");
