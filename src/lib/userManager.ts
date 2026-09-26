import type { RegisteredUser, User } from '@/types';

const USERS_STORAGE_KEY = 'data-canvas-users';
const CURRENT_USER_KEY = 'data-canvas-current-user';

// 预置测试账号
const TEST_ACCOUNTS: RegisteredUser[] = [
  {
    id: 'user-test-1',
    email: 'a@test.com',
    name: 'Alice',
    password: '123456',
    avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=alice',
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'user-test-2',
    email: 'b@test.com',
    name: 'Bob',
    password: '123456',
    avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=bob',
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'user-test-3',
    email: 'c@test.com',
    name: 'Charlie',
    password: '123456',
    avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=charlie',
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'user-admin',
    email: 'admin@test.com',
    name: 'Admin',
    password: 'admin123',
    avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=admin',
    createdAt: '2024-01-01T00:00:00.000Z',
    isAdmin: true,
  },
];

export class UserManager {
  // 获取所有注册用户
  static getAllUsers(): RegisteredUser[] {
    try {
      const usersJson = localStorage.getItem(USERS_STORAGE_KEY);
      return usersJson ? JSON.parse(usersJson) : [];
    } catch (error) {
      console.error('Error loading users:', error);
      return [];
    }
  }

  // 保存所有用户
  static saveAllUsers(users: RegisteredUser[]): void {
    try {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    } catch (error) {
      console.error('Error saving users:', error);
    }
  }

  // 通过邮箱查找用户
  static findUserByEmail(email: string): RegisteredUser | null {
    const users = this.getAllUsers();
    return users.find((u) => u.email.toLowerCase() === email.toLowerCase()) || null;
  }

  // 注册新用户
  static register(email: string, password: string, name: string): { success: boolean; message: string; user?: User } {
    // 验证输入
    if (!email || !password || !name) {
      return { success: false, message: '所有字段都是必填的' };
    }

    if (password.length < 6) {
      return { success: false, message: '密码至少需要6个字符' };
    }

    // 检查邮箱是否已存在
    const existingUser = this.findUserByEmail(email);
    if (existingUser) {
      return { success: false, message: '该邮箱已被注册' };
    }

    // 创建新用户
    const newUser: RegisteredUser = {
      id: `user-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      email: email.trim(),
      name: name.trim(),
      password: password, // 注意：生产环境需要加密
      avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(email)}`,
      createdAt: new Date().toISOString(),
    };

    // 保存用户
    const users = this.getAllUsers();
    users.push(newUser);
    this.saveAllUsers(users);

    // 返回不包含密码的用户信息
    const { password: _, ...userWithoutPassword } = newUser;
    return {
      success: true,
      message: '注册成功',
      user: userWithoutPassword,
    };
  }

  // 用户登录
  static login(email: string, password: string): { success: boolean; message: string; user?: User } {
    // 验证输入
    if (!email || !password) {
      return { success: false, message: '请输入邮箱和密码' };
    }

    // 查找用户
    const user = this.findUserByEmail(email);
    if (!user) {
      return { success: false, message: '用户不存在' };
    }

    // 验证密码
    if (user.password !== password) {
      return { success: false, message: '密码错误' };
    }

    // 返回不包含密码的用户信息
    const { password: _, ...userWithoutPassword } = user;
    return {
      success: true,
      message: '登录成功',
      user: userWithoutPassword,
    };
  }

  // 获取用户数量
  static getUserCount(): number {
    return this.getAllUsers().length;
  }

  // 删除用户（仅用于测试/开发）
  static deleteUser(userId: string): boolean {
    const users = this.getAllUsers();
    const filteredUsers = users.filter((u) => u.id !== userId);
    if (filteredUsers.length < users.length) {
      this.saveAllUsers(filteredUsers);
      return true;
    }
    return false;
  }

  // 清除所有用户（仅用于测试/开发）
  static clearAllUsers(): void {
    localStorage.removeItem(USERS_STORAGE_KEY);
  }

  // 初始化测试账号（如果不存在）
  static initTestAccounts(): void {
    const users = this.getAllUsers();
    for (const testUser of TEST_ACCOUNTS) {
      const exists = users.find((u) => u.email === testUser.email);
      if (!exists) {
        users.push(testUser);
      }
    }
    this.saveAllUsers(users);
  }

  // 保存当前登录用户（持久化）
  static saveCurrentUser(user: User | null): void {
    try {
      if (user) {
        localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(user));
      } else {
        localStorage.removeItem(CURRENT_USER_KEY);
      }
    } catch (error) {
      console.error('Error saving current user:', error);
    }
  }

  // 获取当前登录用户（从持久化存储）
  static getCurrentUser(): User | null {
    try {
      const userJson = localStorage.getItem(CURRENT_USER_KEY);
      return userJson ? JSON.parse(userJson) : null;
    } catch (error) {
      console.error('Error loading current user:', error);
      return null;
    }
  }

  // 获取测试账号列表（用于显示）
  static getTestAccounts(): { email: string; password: string; name: string }[] {
    return TEST_ACCOUNTS.map((u) => ({
      email: u.email,
      password: u.password,
      name: u.name,
    }));
  }
}
