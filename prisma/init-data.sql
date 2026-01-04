-- =====================================================
-- Data Canvas 初始化数据
-- 包含测试账号等初始数据
-- =====================================================

-- 测试账号: a@test.com, b@test.com, c@test.com (密码: 123456)
-- 管理员账号: admin@test.com (密码: admin123)

INSERT INTO "User" ("id", "email", "name", "password", "avatar", "isAdmin", "createdAt", "updatedAt")
VALUES 
  ('test-user-alice', 'a@test.com', 'Alice', '123456', 'https://api.dicebear.com/7.x/avataaars/svg?seed=alice', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('test-user-bob', 'b@test.com', 'Bob', '123456', 'https://api.dicebear.com/7.x/avataaars/svg?seed=bob', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('test-user-charlie', 'c@test.com', 'Charlie', '123456', 'https://api.dicebear.com/7.x/avataaars/svg?seed=charlie', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('test-user-admin', 'admin@test.com', 'Admin', 'admin123', 'https://api.dicebear.com/7.x/avataaars/svg?seed=admin', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
