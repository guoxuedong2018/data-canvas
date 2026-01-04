# 多人协作编辑优化方案

## 参考资料

在设计本方案前，我们研究了业界主流的协同编辑技术：

| 项目 | 技术方案 | 核心特点 | 参考价值 |
|------|---------|---------|---------|
| [Univer OT](https://docs.univer.ai/blog/ot) | OT（操作变换） | 协调服务器分配版本号、状态机管理、意图保持 | 架构设计、冲突处理 |
| [Luckysheet-CRDT](https://gitee.com/wfeng0/luckysheet-crdt) | CRDT | 完整电子表格协同、图表协同 | 功能实现参考 |
| [Yjs](https://github.com/yjs/yjs) | CRDT | 无服务器、离线优先、自动合并 | 富文本/复杂结构 |
| [ShareDB](https://github.com/share/sharedb) | OT | 服务端中心化、成熟稳定 | JSON 协同 |

### 关键决策：OT vs CRDT

参考 Univer 团队的分析，我们选择 **OT + 单元格锁** 的渐进式方案：

1. **服务端协调的优势**：便于权限控制、历史记录管理、审计追踪
2. **意图保持可控**：OT 允许针对不同操作类型定制转换逻辑
3. **存储简洁**：无需 CRDT 的额外元数据开销
4. **渐进式迁移**：可在现有 WebSocket 架构上逐步优化

### Univer 状态机参考

```
┌─────────┐  本地操作   ┌─────────┐  发送完成   ┌──────────┐
│ Synced  │───────────►│ Pending │───────────►│ Awaiting │
└────┬────┘            └────┬────┘            └────┬─────┘
     │                      │                      │
     │◄─────────────────────┴──────────────────────┤
     │            收到 ACK / 无待发操作             │
     │                                             │
     │  网络错误     ┌─────────┐                   │
     └─────────────►│ Offline │◄──────────────────┤
                    └─────────┘    网络恢复
```

---

## 一、问题分析

### 1.1 当前架构

```
┌─────────────────┐     WebSocket      ┌───────────────────┐
│  Client A       │◄──────────────────►│                   │
│  (TableViewV2)  │    cell-update     │  WebSocket Server │
├─────────────────┤                    │  (websocket-      │
│  Client B       │◄──────────────────►│   server.ts)      │
│  (TableViewV2)  │                    └─────────┬─────────┘
└─────────────────┘                              │
       │                                         │
       ▼                                         ▼
┌─────────────────┐                    ┌─────────────────┐
│  Zustand Store  │                    │   PostgreSQL    │
│  (store.ts)     │                    │   (Prisma)      │
└─────────────────┘                    └─────────────────┘
```

### 1.2 已识别问题

| # | 问题描述 | 根本原因 | 严重程度 |
|---|---------|---------|---------|
| 1 | 同时编辑单元格时，一人回车后其他人修改内容丢失 | 缺少乐观锁/冲突检测，后到的 cell-update 覆盖前值 | 🔴 高 |
| 2 | 下拉选择后数据被重置为修改前内容 | 远程更新在本地提交前到达，触发状态覆盖 | 🔴 高 |
| 3 | 多选字段短暂生效后恢复原始状态 | 乐观更新与服务端响应时序冲突 | 🔴 高 |
| 4 | 单元格内不支持 Cmd+Enter 换行 | TextEditor 未处理 Cmd+Enter 组合键 | 🟡 中 |
| 5 | 同一单元格被他人编辑时无法阻止进入 | cell-focus 广播延迟 + 缺少编辑锁检查 | 🟠 中高 |

---

## 二、开源社区成熟方案对比

### 2.1 主流协作技术栈

| 方案 | 算法 | 特点 | 适用场景 | 复杂度 |
|------|-----|------|---------|--------|
| **Yjs** | CRDT | 无需中心服务器、自动合并、支持离线 | 富文本/白板 | ⭐⭐⭐ |
| **Automerge** | CRDT | JSON 结构原生支持、本地优先 | 结构化数据 | ⭐⭐⭐ |
| **ShareDB** | OT | 服务端中心化、成熟稳定 | 实时协作 | ⭐⭐ |
| **Liveblocks** | 商业 SaaS | 开箱即用、托管服务 | 快速集成 | ⭐ |

### 2.2 推荐方案：渐进式优化

考虑到项目已有 WebSocket 架构和数据库持久化，**不建议**完全迁移到 CRDT（Yjs/Automerge），而是采用**渐进式优化**：

1. **短期**：引入单元格编辑锁 + 冲突检测
2. **中期**：实现 OT 操作变换（参考 ShareDB）
3. **长期**（如有需要）：考虑混合 CRDT 用于复杂字段类型

---

## 三、优化方案详解

### 3.1 Phase 1：单元格编辑锁（Cell Locking）

#### 核心思路

- 用户进入编辑状态时获取锁
- 其他用户看到锁标记，禁止进入编辑
- 锁有超时机制，防止死锁

#### 数据结构

```typescript
// 单元格锁状态
interface CellLock {
  rowId: string;
  fieldId: string;
  userId: string;
  userName: string;
  lockedAt: number;
  expiresAt: number; // 30秒超时
}

// 服务端维护的锁表
const cellLocks = new Map<string, CellLock>(); // key: `${projectId}:${rowId}:${fieldId}`
```

#### 新增 WebSocket 消息

```typescript
// 请求锁
{ type: 'cell-lock-request', payload: { rowId, fieldId } }

// 锁响应
{ type: 'cell-lock-response', payload: { 
  granted: boolean, 
  lock?: CellLock,
  reason?: 'already_locked' | 'expired' 
}}

// 释放锁
{ type: 'cell-lock-release', payload: { rowId, fieldId } }

// 广播锁状态变更
{ type: 'cell-lock-change', payload: { lock: CellLock | null } }
```

#### 客户端流程

```
用户点击单元格
    │
    ├─► 检查本地锁缓存
    │       │
    │       ├─► 已被他人锁定 → 显示 "用户X正在编辑" 提示，阻止进入
    │       │
    │       └─► 未锁定 → 发送 cell-lock-request
    │                       │
    │                       ├─► granted: true → 进入编辑模式
    │                       │
    │                       └─► granted: false → 显示冲突提示
    │
用户完成编辑 (Enter/Blur)
    │
    ├─► 提交 cell-update
    │
    └─► 发送 cell-lock-release
```

---

### 3.2 Phase 2：乐观并发控制（Optimistic Concurrency）

#### 核心思路

为每个单元格值增加版本号（version），更新时携带版本号进行校验。

#### 数据结构变更

```typescript
// API 请求
PATCH /api/projects/{id}/rows/{rowId}/cells/{fieldId}
Body: {
  value: any,
  expectedVersion: number  // 客户端持有的版本号
}

// API 响应
{
  success: boolean,
  newVersion: number,
  conflict?: {
    serverValue: any,
    serverVersion: number
  }
}
```

#### 冲突处理策略

| 策略 | 描述 | 适用场景 |
|------|-----|---------|
| **Last Write Wins** | 最后提交者胜出 | 简单字段 |
| **Server Wins** | 服务端值优先 | 关键字段 |
| **User Choice** | 弹窗让用户选择 | 重要数据 |
| **Auto Merge** | 自动合并（如追加文本） | 文本字段 |

#### 推荐默认策略

```typescript
function resolveConflict(
  fieldType: FieldType,
  localValue: any,
  serverValue: any,
  serverVersion: number
): ConflictResolution {
  // 单选/多选：保留服务端值
  if (fieldType === 'single-select' || fieldType === 'multi-select') {
    return { action: 'accept-server', value: serverValue };
  }
  
  // 文本：提示用户
  if (fieldType === 'text' || fieldType === 'markdown') {
    return { action: 'prompt-user', localValue, serverValue };
  }
  
  // 数字：保留服务端值
  if (fieldType === 'number') {
    return { action: 'accept-server', value: serverValue };
  }
  
  // 默认：最后写入胜出
  return { action: 'accept-local', value: localValue };
}
```

---

### 3.3 Phase 3：实时状态同步优化

#### 3.3.1 编辑状态防抖（Debounce）✅ 已创建 Hook

```typescript
// src/lib/useDebounce.ts - 防抖 Hook
// 使用示例：
const debouncedUpdate = useDebouncedCallback(
  (rowId: string, fieldId: string, value: any) => {
    updateRowData(rowId, fieldId, value);
  },
  300 // 300ms 防抖
);

// 应用到编辑器：在 onChange 时调用 debouncedUpdate
```

#### 3.3.2 输入中状态广播 ✅ 已实现

```typescript
// 服务端：server/websocket-server.ts
// 新增消息类型：cell-typing

// 客户端：src/lib/collaborationManager.ts
broadcastTyping(rowId: string, fieldId: string, isTyping: boolean)
onTypingChange(callback)
getCellTypingState(rowId, fieldId)

// Hook：src/lib/useTypingIndicator.ts
const { isOtherTyping, typingUserName, startTyping, stopTyping } = useTypingIndicator(rowId, fieldId);

// UI 组件：src/components/TableViewV2/cells/CellTypingWrapper.tsx
// - CellTypingWrapper: 显示输入状态 badge
// - TypingIndicator: 跳动点动画

// 集成到编辑器 HOC：src/components/TableViewV2/editors/withCellLock.tsx
// - 编辑器打开时广播 typing 状态
// - 提供 onTyping/onTypingStop 回调
```

#### 3.3.3 状态机管理

```typescript
enum CellEditState {
  IDLE = 'idle',           // 未编辑
  FOCUSING = 'focusing',   // 获取锁中
  EDITING = 'editing',     // 编辑中
  SUBMITTING = 'submitting', // 提交中
  CONFLICT = 'conflict',   // 冲突待解决
  ERROR = 'error'          // 错误状态
}
```

---

### 3.4 功能增强：Cmd+Enter 换行支持

#### TextEditor 改进

```typescript
// src/components/TableViewV2/editors/TextEditor.tsx
const handleKeyDown = (e: React.KeyboardEvent) => {
  // Cmd/Ctrl + Enter: 插入换行
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    const input = inputRef.current;
    if (input) {
      const { selectionStart, selectionEnd } = input;
      const newValue = 
        value.slice(0, selectionStart) + '\n' + value.slice(selectionEnd);
      onRowChange({ ...row, [column.key]: newValue });
      // 移动光标到换行后
      setTimeout(() => {
        input.selectionStart = input.selectionEnd = selectionStart + 1;
      }, 0);
    }
    return;
  }
  
  // 普通 Enter: 提交
  if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
    onClose(true);
    return;
  }
  
  // Escape: 取消
  if (e.key === 'Escape') {
    onClose(false);
  }
};

// 改用 textarea 支持多行
return (
  <textarea
    ref={inputRef}
    className="w-full h-full px-2 py-1 border-2 border-blue-500 outline-none bg-white resize-none"
    value={value != null ? String(value) : ''}
    onChange={handleChange}
    onKeyDown={handleKeyDown}
    onBlur={() => onClose(true)}
    rows={1}
    style={{ minHeight: '32px' }}
  />
);
```

---

## 四、实施计划

### Phase 1（1-2天）：紧急修复 ✅ 已完成

- [x] 实现单元格编辑锁（Build + Review 视图）
- [x] 修复 TextEditor 支持 Cmd+Enter
- [x] 添加编辑中用户指示器（锁定状态）

### Phase 2（2-3天）：Typing Indicator ✅ 已完成

- [x] WebSocket `cell-typing` 消息类型
- [x] `useTypingIndicator` Hook
- [x] `CellTypingWrapper` UI 组件
- [x] `useDebounce` Hook
- [x] API 层添加版本号校验（乐观并发控制）
- [x] 客户端冲突自动处理（回滚 + 提示）
- [x] 冲突解决 UI（让用户选择保留哪个版本）

### Phase 3（3-5天）：体验优化 ✅ 基本完成

- [x] 将 debounce 集成到编辑器（TextEditor, NumberEditor）
- [x] 离线编辑队列 + 自动恢复
- [x] 离线状态指示器
- [x] 锁续期机制（防止长时间编辑锁过期）
- [ ] 实时输入预览（可选，低优先级）
- [ ] 完整状态机实现（可选，低优先级）

---

## 五、代码实现参考

### 5.1 服务端锁管理器

```typescript
// server/cellLockManager.ts
const LOCK_TIMEOUT = 30000; // 30秒

class CellLockManager {
  private locks = new Map<string, CellLock>();
  
  private getKey(projectId: string, rowId: string, fieldId: string): string {
    return `${projectId}:${rowId}:${fieldId}`;
  }
  
  requestLock(
    projectId: string, 
    rowId: string, 
    fieldId: string, 
    userId: string, 
    userName: string
  ): { granted: boolean; lock?: CellLock; reason?: string } {
    const key = this.getKey(projectId, rowId, fieldId);
    const existing = this.locks.get(key);
    const now = Date.now();
    
    // 检查现有锁
    if (existing) {
      // 同一用户持有锁
      if (existing.userId === userId) {
        // 续期
        existing.expiresAt = now + LOCK_TIMEOUT;
        return { granted: true, lock: existing };
      }
      // 锁未过期
      if (existing.expiresAt > now) {
        return { granted: false, lock: existing, reason: 'already_locked' };
      }
      // 锁已过期，释放
      this.locks.delete(key);
    }
    
    // 创建新锁
    const lock: CellLock = {
      rowId,
      fieldId,
      userId,
      userName,
      lockedAt: now,
      expiresAt: now + LOCK_TIMEOUT,
    };
    this.locks.set(key, lock);
    
    return { granted: true, lock };
  }
  
  releaseLock(projectId: string, rowId: string, fieldId: string, userId: string): boolean {
    const key = this.getKey(projectId, rowId, fieldId);
    const existing = this.locks.get(key);
    
    if (existing && existing.userId === userId) {
      this.locks.delete(key);
      return true;
    }
    return false;
  }
  
  releaseAllUserLocks(projectId: string, userId: string): string[] {
    const released: string[] = [];
    for (const [key, lock] of this.locks) {
      if (key.startsWith(projectId + ':') && lock.userId === userId) {
        this.locks.delete(key);
        released.push(key);
      }
    }
    return released;
  }
  
  getLock(projectId: string, rowId: string, fieldId: string): CellLock | null {
    const key = this.getKey(projectId, rowId, fieldId);
    const lock = this.locks.get(key);
    if (lock && lock.expiresAt > Date.now()) {
      return lock;
    }
    if (lock) {
      this.locks.delete(key);
    }
    return null;
  }
  
  getProjectLocks(projectId: string): CellLock[] {
    const result: CellLock[] = [];
    const now = Date.now();
    for (const [key, lock] of this.locks) {
      if (key.startsWith(projectId + ':') && lock.expiresAt > now) {
        result.push(lock);
      }
    }
    return result;
  }
}

export const cellLockManager = new CellLockManager();
```

### 5.2 客户端锁 Hook

```typescript
// src/components/TableViewV2/hooks/useCellLock.ts
import { useState, useCallback, useRef, useEffect } from 'react';
import { collaborationManager } from '@/lib/collaborationManager';

interface UseCellLockOptions {
  rowId: string;
  fieldId: string;
  onLockAcquired?: () => void;
  onLockDenied?: (holder: string) => void;
  onLockReleased?: () => void;
}

export function useCellLock({
  rowId,
  fieldId,
  onLockAcquired,
  onLockDenied,
  onLockReleased,
}: UseCellLockOptions) {
  const [isLocked, setIsLocked] = useState(false);
  const [lockHolder, setLockHolder] = useState<string | null>(null);
  const [isMyLock, setIsMyLock] = useState(false);
  const lockTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  // 请求锁
  const requestLock = useCallback(async (): Promise<boolean> => {
    const result = await collaborationManager.requestCellLock(rowId, fieldId);
    
    if (result.granted) {
      setIsLocked(true);
      setIsMyLock(true);
      setLockHolder(null);
      onLockAcquired?.();
      
      // 设置自动续期
      lockTimeoutRef.current = setInterval(() => {
        collaborationManager.renewCellLock(rowId, fieldId);
      }, 20000); // 每20秒续期
      
      return true;
    } else {
      setIsLocked(true);
      setIsMyLock(false);
      setLockHolder(result.lock?.userName || '其他用户');
      onLockDenied?.(result.lock?.userName || '其他用户');
      return false;
    }
  }, [rowId, fieldId, onLockAcquired, onLockDenied]);
  
  // 释放锁
  const releaseLock = useCallback(() => {
    if (isMyLock) {
      collaborationManager.releaseCellLock(rowId, fieldId);
      setIsLocked(false);
      setIsMyLock(false);
      onLockReleased?.();
      
      if (lockTimeoutRef.current) {
        clearInterval(lockTimeoutRef.current);
        lockTimeoutRef.current = null;
      }
    }
  }, [rowId, fieldId, isMyLock, onLockReleased]);
  
  // 组件卸载时释放锁
  useEffect(() => {
    return () => {
      if (lockTimeoutRef.current) {
        clearInterval(lockTimeoutRef.current);
      }
      if (isMyLock) {
        collaborationManager.releaseCellLock(rowId, fieldId);
      }
    };
  }, [rowId, fieldId, isMyLock]);
  
  return {
    isLocked,
    lockHolder,
    isMyLock,
    requestLock,
    releaseLock,
  };
}
```

---

## 六、补充场景

基于开源协作最佳实践，以下是额外需要考虑的场景：

### 6.1 离线/网络断开

- 本地队列存储未提交的更改
- 重连后自动重试，带冲突检测
- 显示"离线模式"指示器

### 6.2 批量操作

- 批量粘贴时合并为单次事务
- 批量删除行时广播行级事件

### 6.3 字段结构变更

- 删除字段时通知其他正在编辑该字段的用户
- 重命名字段时同步更新所有客户端视图

### 6.4 撤销/重做

- 跨用户撤销边界清晰
- 防止撤销他人操作

### 6.5 大表格性能

- 虚拟滚动配合协作高亮
- 只订阅可见区域的锁状态

---

## 七、测试清单

### 功能测试
- [ ] 模拟多用户登录同一个项目，用户数量 大于10
- [ ] 2人同时编辑同一单元格，先完成者数据保留
- [ ] 下拉选择后不被远程更新覆盖
- [ ] 多选字段状态稳定
- [ ] Cmd+Enter 正常插入换行
- [ ] 他人编辑中的单元格显示锁定状态

### 边界测试

- [ ] 网络断开时的本地编辑
- [ ] 锁超时后其他用户可获取
- [ ] 快速切换单元格不产生死锁
- [ ] 关闭浏览器标签时释放所有锁

### 性能测试

- [ ] 10+ 用户同时在线
- [ ] 1000+ 行表格滚动流畅
- [ ] 批量粘贴 100 个单元格

---

## 八、参考资料

- [Yjs CRDT Algorithm](https://github.com/yjs/yjs#yjs-crdt-algorithm)
- [ShareDB OT Types](https://share.github.io/sharedb/types/)
- [Google Docs 实时协作技术](https://www.youtube.com/watch?v=0sNT0K0B0SY)
- [Figma 多人协作架构](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/)
