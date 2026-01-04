# 权限与单元格锁定功能 - 技术评估文档

## 0. 行业产品调研

### 0.1 主流产品锁定/权限机制对比

| 产品 | 锁定粒度 | 权限模型 | 实时同步 | 特色功能 |
|------|----------|----------|----------|----------|
| **Google Sheets** | 工作表/范围（矩形区域） | 基于用户/邮件域名的白名单 | OT 算法 | 可为不同用户组设置不同范围权限 |
| **Microsoft Excel** | 单元格/范围/工作表 | 密码保护 + 用户权限 | 文件级锁定 | Allow Edit Ranges：特定用户可编辑指定范围 |
| **Airtable** | 视图/字段级别 | Owner/Creator/Editor/Commenter/Read-Only | 最终一致性 | 视图锁定（Lock views）、字段权限 |
| **Notion** | 页面级 + Database 行级 | Full access/Can edit/Can edit content/Can comment/Can view | WebSocket | Database page-level access：按 Person 属性授权 |
| **Figma** | 对象属性级 | 基于 CRDT 启发的 Last-Writer-Wins | 自研协议 | 无显式锁定，冲突时取最后写入值 |

### 0.2 技术实现方式分析

#### Google Sheets - 范围保护（Protected Ranges）
```
核心机制：
1. 保护粒度：支持工作表级或任意矩形范围（如 A1:C10）
2. 权限控制：白名单模式，指定哪些用户可以编辑受保护范围
3. 冲突处理：OT（Operational Transformation）算法，服务端仲裁
4. 数据存储：保护规则与文档元数据一起存储，非单元格级别

设计启发：
✅ 范围选择比单行/单列更灵活
✅ 白名单模式（谁可以编辑）vs 黑名单模式（谁不能编辑）
⚠️ OT 实现复杂度高，对于非文本场景过度设计
```

#### Microsoft Excel - 单元格锁定 + 工作表保护
```
核心机制：
1. 两层保护：单元格有 Locked 属性 + 工作表有 Protect 开关
2. 默认行为：所有单元格默认 Locked=true，需先解锁再选择性锁定
3. 密码保护：可为工作表设置解除保护密码
4. 用户范围：Allow Users to Edit Ranges - 域用户级权限控制

设计启发：
✅ 分离"标记锁定"与"启用保护"两个动作
✅ 精细的操作权限控制（禁止排序/筛选/格式化等）
⚠️ 密码保护不适合多人实时协作场景
```

#### Airtable - 视图锁定 + 字段权限
```
核心机制：
1. 视图锁定：Lock views - 防止编辑者修改视图配置（筛选、排序、分组）
2. 字段权限：Creator 独占字段的增删改权限
3. 记录权限：Editor 可增删改记录，Commenter/Read-Only 不能修改
4. 角色层级：Owner > Creator > Editor > Commenter > Read-Only

设计启发：
✅ 视图配置锁定与数据锁定分离
✅ 字段结构由 Creator 管控，数据由 Editor 填充
⚠️ 无单元格级锁定，只有整表维度的角色控制
```

#### Notion - 页面级 + Database 行级权限
```
核心机制：
1. 页面继承：子页面默认继承父页面权限
2. Database 行级：通过 Person 属性实现行级权限
   - Page-level access：按 Assignee/Creator 等人员属性授权
   - 例：Assignee 拥有 Can edit 权限，只能编辑自己被分配的任务
3. 权限取大：同一用户多个权限来源时，取最宽松的权限

设计启发：
✅ 基于业务属性（如负责人）动态授权，无需手动锁定
✅ 权限取大原则简化冲突处理
⚠️ 无列级锁定，不适合需要保护特定字段的场景
```

#### Figma - CRDT 启发的 Last-Writer-Wins
```
核心机制：
1. 无显式锁定：不阻止并发编辑，冲突时服务端决定最终值
2. 属性级粒度：每个对象的每个属性独立同步
3. 乐观更新：客户端立即应用变更，服务端异步确认
4. 冲突解决：同一属性冲突时，最后到达服务端的值获胜

设计启发：
✅ 极简的冲突模型，实现复杂度低
✅ 适合设计工具（视觉反馈即时，小冲突可接受）
⚠️ 不适合数据精确性要求高的场景（如表格数据）
```

### 0.3 对我们方案的查漏补缺

基于以上调研，识别出当前技术方案的优化点：

| 问题点 | 当前方案 | 业界做法 | 建议优化 |
|--------|----------|----------|----------|
| **锁定粒度** | 行/列/单元格 | Google/Excel 支持任意范围 | 当前粒度足够，暂不扩展 |
| **锁定原因** | 无 | Excel 有保护提示 | ✅ 新增：添加锁定原因/备注字段 |
| **视图配置锁定** | 无 | Airtable 有 Lock views | ✅ 新增：视图配置保护（P2） |
| **动态行级权限** | 无 | Notion 按 Person 属性授权 | ⏳ 预留：按负责人字段授权（P3） |
| **锁定通知** | 无 | 无明显参考 | ✅ 新增：锁定变更通知用户 |
| **批量锁定** | 逐个操作 | Excel 支持范围选择 | ✅ 新增：支持批量选择行/列锁定 |
| **锁定审计** | 仅记录创建者 | 企业版常见 | ✅ 新增：锁定操作记录到历史 |
| **临时解锁** | 无 | 无明显参考 | ⏳ 预留：限时解锁（如 1 小时） |

### 0.4 协作冲突处理策略选型

| 策略 | 适用场景 | 复杂度 | 我们的选择 |
|------|----------|--------|------------|
| **OT (Operational Transformation)** | 文本协作编辑 | 极高 | ❌ 过度设计 |
| **CRDT (Conflict-free Replicated Data Types)** | 去中心化系统 | 高 | ❌ 我们有中心服务器 |
| **Last-Writer-Wins + 锁定** | 结构化数据协作 | 中 | ✅ 当前方案 |
| **悲观锁（正在编辑提示）** | 低冲突场景 | 低 | ✅ 现有实现 |

**结论**：当前的 Last-Writer-Wins + 显式锁定方案适合我们的场景：
- 表格数据是结构化的，非长文本
- 有中心服务器，不需要去中心化算法
- 锁定机制可以主动避免高冲突场景
- 现有的 WebSocket 广播 + 乐观更新已经工作良好

---

## 1. 需求概述

### 1.1 需求目标

实现作业场景下的精细化权限管理：

1. **成员角色管理**：Owner 可以管理项目成员角色（owner/editor/viewer）
2. **单元格锁定**：Owner 可以锁定行/列，锁定后非 Owner 仅可只读

### 1.2 用户角色定义

| 角色 | 范围 | 权限描述 |
|------|------|----------|
| **admin** | 全局 | 系统管理员，可进入任意项目，具备所有项目的 owner 权限 |
| **owner** | 项目级 | 完全控制：编辑所有数据、管理成员、锁定/解锁单元格 |
| **editor** | 项目级 | 有限编辑：只能编辑未锁定的单元格 |
| **viewer** | 项目级 | 只读：不能编辑任何数据 |

> **注意**：`admin` 是 User 表的 `isAdmin` 字段，而 `owner/editor/viewer` 是 ProjectMember 表的 `role` 字段。

### 1.3 锁定类型

| 类型 | 说明 | 数据存储 |
|------|------|----------|
| **row** | 锁定整行 | targetId = rowId |
| **column** | 锁定整列 | targetId = fieldId |
| **cell** | 锁定单个单元格（预留） | targetId = `${rowId}:${fieldId}` |

---

## 2. 现有系统分析

### 2.1 相关数据模型

```prisma
// 现有：项目成员（已有 role 字段）
model ProjectMember {
  id        String   @id @default(cuid())
  role      String   @default("editor")  // owner | editor | viewer
  projectId String
  userId    String
  // ...
}

// 现有：行数据
model Row {
  id        String   @id @default(cuid())
  projectId String
  // ...
}

// 现有：字段定义
model Field {
  id        String   @id @default(cuid())
  projectId String
  // ...
}
```

### 2.2 现有权限检查点

| 位置 | 文件 | 当前逻辑 |
|------|------|----------|
| 单元格更新 API | `api/projects/[id]/cells/route.ts` | 仅检查 `checkProjectAccess` |
| Store 更新 | `lib/store.ts` → `updateRowData` | 无权限检查 |
| TableView | `components/TableView.tsx` | 无权限检查 |
| CanvasView | `components/CanvasView.tsx` | 无权限检查 |
| 成员管理 | `api/projects/[id]/members/route.ts` | 仅检查登录状态 |

### 2.3 受影响的功能模块

| 模块 | 影响点 | 兼容策略 |
|------|--------|----------|
| **Build 视图** | 单元格编辑、行操作、字段操作 | 根据锁定状态禁用编辑 |
| **Review 视图** | Widget 编辑、字段值修改 | 锁定行的组件显示只读 |
| **批量执行** | AI/Python 批量填充 | 跳过锁定的单元格 |
| **导入数据** | 覆盖已有数据 | 锁定单元格不被覆盖 |
| **历史回滚** | 恢复数据 | Owner 操作，无视锁定 |
| **WebSocket 同步** | 实时协作 | 广播锁定状态变更 |

---

## 3. 数据模型设计

### 3.1 新增 CellLock 表

```prisma
model CellLock {
  id        String   @id @default(cuid())
  projectId String
  lockType  String   // "row" | "column" | "cell"（预留）
  targetId  String   // rowId | fieldId | "rowId:fieldId"
  createdBy String   // 创建者用户ID
  createdAt DateTime @default(now())
  reason    String?  // [新增] 锁定原因/备注（参考调研：提升用户理解）
  
  project   Project  @relation(fields: [projectId], references: [id], onDelete: Cascade)
  
  @@unique([projectId, lockType, targetId])  // 防止重复锁定
  @@index([projectId])
  @@index([createdBy])
}
```

### 3.2 类型定义扩展

```typescript
// src/types/index.ts

// 锁定类型
export type LockType = 'row' | 'column' | 'cell';

// 锁定记录
export interface CellLock {
  id: string;
  lockType: LockType;
  targetId: string;
  createdBy: string;
  createdByName?: string;  // 用于前端显示
  createdAt: string;
  reason?: string;         // [新增] 锁定原因
}

// 扩展 Project 类型
export interface Project {
  // ... 现有字段
  cellLocks?: CellLock[];
}
```

---

## 4. 交叉冲突逻辑

### 4.1 锁定判定规则

```typescript
/**
 * 判断单元格是否被锁定（对非 Owner 用户）
 */
function isCellLocked(
  rowId: string,
  fieldId: string,
  locks: CellLock[]
): boolean {
  return locks.some(lock => {
    switch (lock.lockType) {
      case 'row':
        return lock.targetId === rowId;
      case 'column':
        return lock.targetId === fieldId;
      case 'cell':
        return lock.targetId === `${rowId}:${fieldId}`;
      default:
        return false;
    }
  });
}
```

### 4.2 冲突处理原则

| 场景 | 处理方式 |
|------|----------|
| 已锁定 A 列，再锁定第 3 行 | **允许**：A3 单元格被双重锁定，两个锁定记录独立 |
| 删除第 3 行锁定 | **仅删除行锁定**：A3 仍被 A 列锁定保护 |
| 删除 A 列锁定 | **仅删除列锁定**：A3 仍被第 3 行锁定保护 |
| 删除被锁定的行/列（数据层面） | **级联清理**：自动删除相关锁定记录 |

### 4.3 锁定 vs 角色 权限矩阵

| 角色 | 未锁定单元格 | 锁定单元格 | 管理锁定 | 管理成员 |
|------|-------------|-----------|---------|---------|
| **admin** | ✅ 可编辑 | ✅ 可编辑 | ✅ 可以 | ✅ 可以 |
| **owner** | ✅ 可编辑 | ✅ 可编辑 | ✅ 可以 | ✅ 可以 |
| **editor** | ✅ 可编辑 | ❌ 只读 | ❌ 不可 | ❌ 不可 |
| **viewer** | ❌ 只读 | ❌ 只读 | ❌ 不可 | ❌ 不可 |

### 4.4 批量执行与锁定冲突处理

当批量执行（AI/Python）的目标列存在被锁定的单元格时：

```
┌─────────────────────────────────────────────────┐
│  ⚠️ 检测到锁定冲突                               │
│                                                 │
│  目标列 "AI结果" 中有 5 个单元格被锁定，         │
│  请选择处理方式：                                │
│                                                 │
│  ┌─────────────────────────────────────────┐   │
│  │ ○ 跳过锁定单元格，执行其余 95 行        │   │
│  │ ○ 先解锁再执行全部 100 行（需要权限）   │   │
│  └─────────────────────────────────────────┘   │
│                                                 │
│                    [取消]  [确认执行]            │
└─────────────────────────────────────────────────┘
```

**处理逻辑**：
1. 执行前检测目标列是否有锁定单元格
2. 如有锁定，弹出选择对话框
3. 用户选择"跳过"：过滤掉锁定行，执行剩余行
4. 用户选择"解锁"：
   - 非 Owner/Admin：提示无权限，禁用该选项
   - Owner/Admin：先批量解锁，再执行全部行

---

## 5. API 设计

### 5.1 锁定管理 API

```
# 获取项目所有锁定记录
GET /api/projects/[id]/locks
Response: CellLock[]

# 创建单个锁定（仅 Owner/Admin）
POST /api/projects/[id]/locks
Body: { lockType: 'row' | 'column', targetId: string, reason?: string }
Response: CellLock

# [新增] 批量创建锁定（仅 Owner/Admin）- 参考调研优化
POST /api/projects/[id]/locks/batch
Body: { 
  locks: Array<{ lockType: 'row' | 'column', targetId: string }>,
  reason?: string  // 共享锁定原因
}
Response: CellLock[]

# 删除锁定（仅锁定创建者或 Owner/Admin）
DELETE /api/projects/[id]/locks/[lockId]
Response: { success: true }

# [新增] 批量删除锁定（仅 Owner/Admin）
DELETE /api/projects/[id]/locks/batch
Body: { lockIds: string[] }
Response: { success: true, deletedCount: number }
```

### 5.2 成员角色管理 API

```
# 更新成员角色（仅 Owner）
PATCH /api/projects/[id]/members/[memberId]
Body: { role: 'owner' | 'editor' | 'viewer' }
Response: ProjectMember
```

---

## 6. 前端组件设计

### 6.1 新增组件

| 组件 | 功能 | 位置 |
|------|------|------|
| `LockRegionPanel` | 锁定区域管理面板 | Build 视图右侧抽屉 |
| `MemberRoleEditor` | 成员角色编辑下拉框 | CollaboratorsPanel 内 |
| `LockReasonDialog` | [新增] 锁定原因输入弹窗 | 锁定时可选输入 |

### 6.2 现有组件修改

| 组件 | 修改内容 |
|------|----------|
| `TableView.tsx` | 锁定单元格显示斜纹背景 + 禁用编辑 + **[新增] 支持多选行/列批量锁定** |
| `TableViewV2/index.tsx` | 传入 locks，单元格渲染时检查锁定状态 |
| `CanvasView.tsx` | 锁定行的 Widget 显示只读模式 + **[新增] 显示锁定原因提示** |
| `CollaboratorsPanel.tsx` | 添加角色编辑功能 |
| `TopBar.tsx` | 添加锁定面板入口按钮 |

### 6.3 锁定视觉样式

```css
/* 锁定单元格样式 */
.cell-locked {
  background: repeating-linear-gradient(
    45deg,
    transparent,
    transparent 5px,
    rgba(0, 0, 0, 0.03) 5px,
    rgba(0, 0, 0, 0.03) 10px
  );
  cursor: not-allowed;
}

/* 锁定行/列标题样式 */
.header-locked {
  position: relative;
}
.header-locked::after {
  content: '🔒';
  position: absolute;
  right: 4px;
  font-size: 10px;
}
```

---

## 7. Store 扩展

### 7.1 新增状态

```typescript
interface AppState {
  // ... 现有状态
  
  // 锁定相关
  cellLocks: CellLock[];
  loadCellLocks: () => Promise<void>;
  addCellLock: (lockType: LockType, targetId: string) => Promise<boolean>;
  removeCellLock: (lockId: string) => Promise<boolean>;
  
  // 权限判断辅助
  canEditCell: (rowId: string, fieldId: string) => boolean;
  isOwner: () => boolean;
  getUserRole: () => 'owner' | 'editor' | 'viewer';
}
```

### 7.2 权限检查集成

```typescript
// updateRowData 修改
updateRowData: async (rowId, fieldId, value) => {
  const state = get();
  
  // 新增：权限检查
  if (!state.canEditCell(rowId, fieldId)) {
    const { notify } = await import('./notify');
    notify.warning('此单元格已被锁定，无法编辑');
    return;
  }
  
  // ... 原有逻辑
}
```

---

## 8. WebSocket 事件扩展

### 8.1 新增事件类型

```typescript
// server/websocket-server.ts
type ServerEventType = 
  | 'cell-updated'
  | 'row-added'
  | 'row-deleted'
  // 新增
  | 'lock-added'      // 添加锁定
  | 'lock-removed'    // 移除锁定
  | 'member-role-changed'  // 成员角色变更
```

### 8.2 客户端同步

```typescript
// 监听锁定变更，实时更新本地状态
serverEvents.on('lock-added', (data) => {
  set(state => ({
    cellLocks: [...state.cellLocks, data.lock]
  }));
});

serverEvents.on('lock-removed', (data) => {
  set(state => ({
    cellLocks: state.cellLocks.filter(l => l.id !== data.lockId)
  }));
});
```

---

## 9. 兼容性保障

### 9.1 向后兼容

| 场景 | 处理方式 |
|------|----------|
| 旧项目无锁定数据 | `cellLocks` 默认为空数组，所有单元格可编辑 |
| 旧版客户端 | API 返回格式不变，新字段可选 |
| 数据库迁移 | 仅新增表，不修改现有表结构 |

### 9.2 功能降级

| 异常场景 | 降级策略 |
|----------|----------|
| 锁定 API 调用失败 | 提示用户，不阻断编辑流程 |
| WebSocket 断连 | 本地锁定状态保持，重连后同步 |
| 锁定数据加载失败 | 按无锁定处理，允许编辑 |

---

## 10. 安全考量

### 10.1 API 权限校验

```typescript
// 判断用户是否具有 Owner 级别权限（Admin 或项目 Owner）
async function checkOwnerPermission(userId: string, projectId: string) {
  // 1. 检查是否为系统 Admin
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (user?.isAdmin) {
    return true; // Admin 拥有所有项目的 owner 权限
  }
  
  // 2. 检查项目级权限
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { members: true }
  });
  
  // 项目创建者或 owner 角色成员
  const isOwner = project?.ownerId === userId ||
    project?.members.some(m => m.userId === userId && m.role === 'owner');
  
  if (!isOwner) {
    throw new Error('Only owners can manage locks');
  }
  
  return true;
}

// 判断用户是否可以编辑单元格
function canEditCell(
  userId: string,
  userRole: 'owner' | 'editor' | 'viewer',
  isAdmin: boolean,
  rowId: string,
  fieldId: string,
  locks: CellLock[]
): boolean {
  // Admin 和 Owner 无视锁定
  if (isAdmin || userRole === 'owner') return true;
  
  // Viewer 无法编辑任何单元格
  if (userRole === 'viewer') return false;
  
  // Editor 检查锁定状态
  return !isCellLocked(rowId, fieldId, locks);
}
```

### 10.2 前端防御

```typescript
// 即使绕过前端，API 层仍会校验
// 前端仅作为 UX 优化，隐藏不可用的操作
const showLockButton = isOwner();
const cellEditable = canEditCell(rowId, fieldId);
```

---

## 11. 实现计划

### 阶段 1：数据层（预计 1 小时）
- [ ] Prisma schema 添加 CellLock 模型
- [ ] 生成迁移文件
- [ ] 扩展 TypeScript 类型定义

### 阶段 2：API 层（预计 1.5 小时）
- [ ] 创建 `/api/projects/[id]/locks` CRUD API
- [ ] 扩展 `/api/projects/[id]/members` 角色更新 API
- [ ] 添加权限校验中间件

### 阶段 3：Store 层（预计 1 小时）
- [ ] 添加 cellLocks 状态和操作方法
- [ ] 实现 canEditCell 权限判断
- [ ] 修改 updateRowData 添加权限检查

### 阶段 4：Build 视图集成（预计 2 小时）
- [ ] LockRegionPanel 锁定管理面板
- [ ] TableView/TableViewV2 锁定样式和禁用编辑
- [ ] TopBar 添加锁定入口

### 阶段 5：Review 视图集成（预计 1 小时）
- [ ] CanvasView 锁定行组件只读模式
- [ ] 锁定提示 UI

### 阶段 6：成员管理 UI（预计 1 小时）
- [ ] CollaboratorsPanel 角色编辑功能
- [ ] MemberRoleEditor 组件

### 阶段 7：WebSocket 同步（预计 0.5 小时）
- [ ] 添加锁定相关事件
- [ ] 客户端实时同步

### 阶段 8：测试与文档（预计 1 小时）
- [ ] 多用户协作测试
- [ ] 边界情况测试
- [ ] 更新 CHANGELOG

**总预计时间**：约 9 小时

---

## 12. 风险评估

| 风险 | 概率 | 影响 | 缓解措施 |
|------|------|------|----------|
| 锁定状态不同步 | 低 | 中 | WebSocket 广播 + 定期刷新 |
| 性能影响（大量锁定） | 低 | 低 | 锁定数据随项目加载，内存缓存 |
| 误锁定导致数据无法编辑 | 中 | 中 | Owner 可以删除任意锁定 |
| 现有功能回归 | 低 | 高 | 权限检查仅在编辑入口，不影响读取 |

---

## 13. 待确认事项

1. ✅ 交叉冲突逻辑：锁定是并集关系，删除互不影响
2. ✅ Owner 无视锁定限制
3. ✅ 单元格级锁定预留数据结构，功能暂不实现
4. ✅ 批量执行遇到锁定：弹窗让用户选择"跳过锁定"或"先解锁再执行"
5. ✅ 全局 Admin 角色：基于 User.isAdmin 字段，具备所有项目的 owner 权限

---

## 14. 调研结论与未来扩展

### 14.1 本次调研核心结论

1. **技术路线正确**：Last-Writer-Wins + 显式锁定的方案适合我们的场景
   - Google Docs 使用 OT 是因为文本编辑需要字符级合并，我们不需要
   - Figma 不做锁定是因为设计工具允许视觉冲突，表格数据不行
   - 我们的中心化服务器架构不需要 CRDT 的去中心化能力

2. **借鉴优化点已纳入方案**：
   - ✅ 锁定原因字段（参考 Excel 的保护说明）
   - ✅ 批量锁定 API（参考 Google Sheets 的范围选择）
   - ✅ 锁定审计（记录到历史）

3. **暂不实现但预留扩展点**：
   - 视图配置锁定（Airtable Lock views）
   - 动态行级权限（Notion Page-level access by Person property）
   - 限时解锁（临时授权）

### 14.2 未来扩展路线图（P2/P3）

| 优先级 | 功能 | 参考产品 | 预计复杂度 |
|--------|------|----------|------------|
| P2 | 视图配置锁定 | Airtable | 低 - 仅限制视图设置修改 |
| P2 | 锁定操作审计日志 | 企业协作工具 | 低 - 复用历史记录机制 |
| P3 | 基于负责人字段的动态行权限 | Notion | 中 - 需要权限计算逻辑 |
| P3 | 限时解锁（如 1 小时后自动锁定） | 自研 | 中 - 需要定时任务 |
| P3 | 范围锁定（任意矩形区域） | Google Sheets | 高 - 数据模型需扩展 |

### 14.3 与竞品的差异化定位

```
我们的定位：轻量级协作数据管理
                    ↓
┌─────────────────────────────────────────────────────┐
│  Google Sheets    Airtable    Notion    我们        │
│  ────────────────────────────────────────────────── │
│  OT 算法          最终一致    WebSocket  WebSocket   │
│  范围保护         视图锁定    页面继承   行/列锁定   │
│  复杂公式         关系数据库  块编辑器   三视图      │
│  企业级权限       字段权限    工作区     项目级      │
└─────────────────────────────────────────────────────┘
                    ↓
差异化优势：
✅ 简单直观的行/列锁定（vs Google Sheets 的复杂范围）
✅ 三视图统一的锁定体验（TableView/CanvasView/VisualizeView）
✅ 批量执行的锁定冲突处理（AI/Python 场景独有）
```

---

**文档版本**：v1.2  
**更新时间**：2025-12-22  
**作者**：AI Assistant

---

## 附录 A：调研参考资料

1. [Google Sheets - 保护工作表和范围](https://support.google.com/docs/answer/144687)
2. [Microsoft Excel - Lock or unlock specific areas of a protected worksheet](https://support.microsoft.com/en-us/office/lock-or-unlock-specific-areas-of-a-protected-sheet-75481b72-db8a-4267-8c43-042a5f2cd93a)
3. [Airtable - Permissions Overview](https://support.airtable.com/docs/permissions-overview)
4. [Notion - Sharing & Permissions](https://www.notion.com/help/sharing-and-permissions)
5. [Figma - How Figma's multiplayer technology works](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/)
6. [Martin Kleppmann - CRDTs: The Hard Parts](https://martin.kleppmann.com/2020/07/06/crdt-hard-parts-hydra.html)
