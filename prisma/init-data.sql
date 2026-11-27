-- =====================================================
-- Data Canvas 开发与测试初始化数据（仅限本地开发 / 测试环境）
-- WARNING: DO NOT RUN IN PRODUCTION!
-- 这些测试账号的密码是公开的，切勿导入生产数据库。
-- =====================================================

-- 测试账号: a@test.com, b@test.com, c@test.com (密码: 123456, bcrypt-12)
-- 管理员账号: admin@test.com (密码: admin123, bcrypt-12)

INSERT INTO "User" ("id", "email", "name", "password", "avatar", "isAdmin", "createdAt", "updatedAt")
VALUES
  ('test-user-alice', 'a@test.com', 'Alice', '$2b$12$4.Xg/3tQcSoItSt/bJT96O7yAtmpvjp97JJZpzJezxJSOTsnLx482', 'https://api.dicebear.com/7.x/avataaars/svg?seed=alice', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('test-user-bob', 'b@test.com', 'Bob', '$2b$12$4.Xg/3tQcSoItSt/bJT96O7yAtmpvjp97JJZpzJezxJSOTsnLx482', 'https://api.dicebear.com/7.x/avataaars/svg?seed=bob', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('test-user-charlie', 'c@test.com', 'Charlie', '$2b$12$4.Xg/3tQcSoItSt/bJT96O7yAtmpvjp97JJZpzJezxJSOTsnLx482', 'https://api.dicebear.com/7.x/avataaars/svg?seed=charlie', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('test-user-admin', 'admin@test.com', 'Admin', '$2b$12$.JE9YOdSifCCJ/yyLVRCFOXcsk4bhioj3GvM56H/a5NwhV0FNJ6gm', 'https://api.dicebear.com/7.x/avataaars/svg?seed=admin', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
