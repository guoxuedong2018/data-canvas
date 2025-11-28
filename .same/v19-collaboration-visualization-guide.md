# Version 19 协作与可视化功能指南

## 🎊 欢迎使用 v19 版本！

这是一个重大更新，我们实现了实时协作编辑指示器和完整的数据可视化系统！

---

## ✨ 核心新功能

### 1. 实时单元格编辑指示器 👁️

**功能描述：**
- 实时显示其他用户正在编辑的单元格
- 黄色高亮标记被编辑的单元格
- 显示编辑者姓名
- 防止编辑冲突

**如何使用：**

1. **多用户编辑场景**
   ```
   标签页 1 (Alice):
   - 点击任意单元格开始编辑
   - 该单元格会被标记为 Alice 正在编辑

   标签页 2 (Bob):
   - 会看到 Alice 正在编辑的单元格显示黄色背景
   - 右上角显示 "⚠️ Alice" 标记
   - 鼠标悬停可看到完整提示信息
   ```

2. **编辑状态追踪**
   - 聚焦单元格：自动通知其他用户
   - 失焦单元格：自动清除编辑状态
   - 实时同步：3秒心跳更新

**视觉标识：**
- 🟨 **黄色背景**：有其他用户正在编辑
- ⚠️ **警告图标**：编辑冲突提示
- 👤 **用户名称**：显示编辑者

### 2. 编辑冲突检测 ⚠️

**功能描述：**
- 检测多用户编辑同一单元格
- 显示冲突警告对话框
- 允许用户选择是否继续

**冲突场景：**

```
场景 1：同时编辑
- Alice 正在编辑单元格 A1
- Bob 尝试编辑同一单元格
- 系统检测到冲突
- 显示警告对话框

警告内容：
"⚠️ 编辑冲突警告

用户 'Alice' 正在编辑此单元格。

继续切换到 Review 模式可能会导致数据冲突。

是否继续？"
```

**用户选择：**
- **确定**：继续切换到 Review 模式（可能覆盖其他用户的编辑）
- **取消**：留在 Build 模式，等待其他用户完成编辑

**最佳实践：**
1. 看到黄色标记时，避免编辑该单元格
2. 等待其他用户完成编辑（黄色消失）
3. 如需紧急编辑，先通过协作者面板联系对方

### 3. Visualize 模式（数据可视化）📊

**功能概览：**
- 支持 4 种图表类型
- 自动数据统计
- 灵活的轴配置
- 响应式图表布局

#### 3.1 图表类型

**柱状图（Bar Chart）**
- 适用场景：比较不同类别的数值
- 特点：直观展示数据差异
- 用例：销售额对比、用户数量统计

**折线图（Line Chart）**
- 适用场景：展示趋势变化
- 特点：连续数据可视化
- 用例：时间序列数据、增长曲线

**饼图（Pie Chart）**
- 适用场景：展示占比关系
- 特点：自动聚合相同名称的值
- 用例：市场份额、分类占比
- 注意：会自动合并相同名称的数据

**数据表（Data Table）**
- 适用场景：查看原始数据
- 特点：表格形式展示
- 用例：数据验证、详细查看

#### 3.2 统计卡片

自动计算并显示：

| 统计项 | 说明 | 计算方式 |
|--------|------|----------|
| 总计 | 所有数值之和 | Sum |
| 平均值 | 数值平均数 | Average |
| 最大值 | 最大数值 | Max |
| 最小值 | 最小数值 | Min |

#### 3.3 轴配置

**X 轴（横轴）：**
- 默认：第一个文本类型字段
- 可选：任意字段
- 用途：分类标签

**Y 轴（纵轴）：**
- 默认：第一个数字类型字段
- 可选：任意字段
- 用途：数值数据
- 自动转换：尝试将文本转换为数字

**配置步骤：**
```
1. 切换到 Visualize 模式
2. 点击顶部工具栏的 X 轴/Y 轴下拉框
3. 选择要显示的字段
4. 图表自动更新
```

---

## 🚀 完整使用流程

### 场景 1：多人协作编辑与冲突处理

**准备工作：**
```
1. 打开两个浏览器标签页
2. 标签页 1：注册并登录账号 alice@example.com
3. 标签页 2：注册并登录账号 bob@example.com
4. 两个标签页都进入同一项目的 Build 模式
```

**步骤 1：查看在线用户**
```
在任意标签页：
1. 点击顶部协作者图标
2. 应看到 2 个在线用户
3. 确认双方都在线
```

**步骤 2：Alice 开始编辑**
```
标签页 1 (Alice):
1. 点击第一行第一列的单元格
2. 开始输入文字（不要提交）
3. 保持聚焦状态
```

**步骤 3：Bob 观察编辑状态**
```
标签页 2 (Bob):
1. 观察表格
2. 应该看到 Alice 编辑的单元格：
   - 黄色背景高亮
   - 右上角显示 "⚠️ Alice"
   - 鼠标悬停显示提示："Alice 正在编辑此单元格"
```

**步骤 4：触发冲突检测**
```
标签页 2 (Bob):
1. 点击同一个正在被 Alice 编辑的单元格
2. 系统弹出警告对话框：
   "⚠️ 编辑冲突警告
    用户 'Alice' 正在编辑此单元格。
    继续切换到 Review 模式可能会导致数据冲突。
    是否继续？"
3. 选择：
   - 确定：继续编辑（可能覆盖 Alice 的更改）
   - 取消：等待 Alice 完成
```

**步骤 5：避免冲突**
```
最佳实践：
- Bob 选择 "取消"
- 等待 Alice 完成编辑
- 当黄色标记消失后再编辑
- 或编辑其他单元格
```

### 场景 2：数据可视化分析

**准备数据：**
```
在 Build 模式下，创建以下数据：

| 产品名称 | 销售额 |
|----------|--------|
| 产品A    | 1500   |
| 产品B    | 2300   |
| 产品C    | 1800   |
| 产品D    | 2100   |
| 产品E    | 1600   |
```

**步骤 1：切换到 Visualize 模式**
```
1. 点击顶部导航栏的 "Visualize" 按钮
2. 系统自动加载图表
3. 默认显示柱状图
```

**步骤 2：查看统计数据**
```
顶部统计卡片显示：
- 总计：9,300
- 平均值：1,860
- 最大值：2,300
- 最小值：1,500
```

**步骤 3：切换图表类型**
```
点击工具栏按钮：

柱状图：
- 直观比较各产品销售额
- 产品B最高，产品A最低

折线图：
- 查看销售额趋势
- 观察波动情况

饼图：
- 查看各产品占总销售额的比例
- 产品B占约 24.7%

数据表：
- 查看原始数据
- 验证数值准确性
```

**步骤 4：自定义轴配置**
```
1. 点击 X 轴下拉框
2. 选择 "产品名称" 字段
3. 点击 Y 轴下拉框
4. 选择 "销售额" 字段
5. 图表自动更新
```

---

## 💡 高级技巧

### 技巧 1：快速识别编辑冲突

```
视觉识别顺序：
1. 快速扫描表格
2. 查找黄色高亮单元格
3. 注意右上角的用户名标记
4. 避免编辑这些单元格

键盘技巧：
- Tab 键：跳到下一个单元格
- 避开黄色标记的单元格
- 提高编辑效率
```

### 技巧 2：协作编辑最佳实践

```
分工策略：
- Alice：编辑第 1-5 行
- Bob：编辑第 6-10 行
- 避免编辑同一区域

列编辑：
- Alice：编辑 A 列和 B 列
- Bob：编辑 C 列和 D 列
- 最小化冲突可能

时间分配：
- 9:00-10:00：Alice 编辑时段
- 10:00-11:00：Bob 编辑时段
- 避免同时编辑
```

### 技巧 3：数据可视化优化

```
数据准备：
1. 确保有明确的分类字段（文本）
2. 确保有数值字段（数字或可转换为数字的文本）
3. 数据清洗：移除空值和异常值

图表选择：
- 类别比较 → 柱状图
- 时间趋势 → 折线图
- 占比分析 → 饼图
- 详细查看 → 数据表

颜色说明：
- 柱状图：蓝色
- 折线图：蓝色线条
- 饼图：8种颜色循环
```

### 技巧 4：多用户数据分析

```
协作分析流程：
1. Alice 在 Build 模式下输入数据
2. Bob 在 Visualize 模式下查看图表
3. Bob 发现异常数据
4. 通过协作者面板确认 Alice 在线
5. Bob 切回 Build 模式协助修正
6. 再次切换到 Visualize 模式验证
```

---

## 🔧 技术实现细节

### 编辑状态追踪

**数据结构：**
```typescript
interface ActiveUser {
  userId: string;
  userName: string;
  userAvatar?: string;
  lastActive: number;
  currentCell?: {
    rowId: string;
    fieldId: string;
  };
}
```

**状态更新机制：**
```javascript
// 聚焦时
onFocus(rowId, fieldId) {
  collaborationManager.updateCurrentCell(rowId, fieldId);
  // 通知其他用户
}

// 失焦时
onBlur() {
  collaborationManager.updateCurrentCell(null, null);
  // 清除编辑状态
}
```

### 冲突检测逻辑

```javascript
// 检查单元格是否被编辑
function isCellBeingEdited(rowId, fieldId) {
  const activeUsers = getActiveUsers();
  const otherUser = activeUsers.find(
    u => u.userId !== currentUser.id &&
    u.currentCell?.rowId === rowId &&
    u.currentCell?.fieldId === fieldId
  );
  return { isEditing: !!otherUser, user: otherUser };
}

// 点击单元格时
function handleCellClick(rowId, fieldId) {
  const { isEditing, user } = isCellBeingEdited(rowId, fieldId);

  if (isEditing && user) {
    // 显示冲突警告
    const confirmed = confirm(`⚠️ 编辑冲突警告\n\n用户 "${user.userName}" 正在编辑此单元格。\n\n是否继续？`);
    if (!confirmed) return;
  }

  // 继续操作
}
```

### 图表数据转换

```javascript
// 准备图表数据
const chartData = data.map((row, index) => {
  const xValue = String(row[xField] || `Item ${index + 1}`);
  const yValue = row[yField];

  // 自动转换为数字
  let numericValue = 0;
  if (typeof yValue === 'number') {
    numericValue = yValue;
  } else if (typeof yValue === 'string') {
    const parsed = parseFloat(yValue);
    numericValue = isNaN(parsed) ? 0 : parsed;
  }

  return { name: xValue, value: numericValue };
});

// 饼图数据聚合
const pieData = chartData.reduce((acc, item) => {
  const existing = acc.find(a => a.name === item.name);
  if (existing) {
    existing.value += item.value;
  } else {
    acc.push({ name: item.name, value: item.value });
  }
  return acc;
}, []);
```

---

## 📊 图表配置参考

### Recharts 组件使用

```jsx
// 柱状图
<BarChart data={chartData}>
  <CartesianGrid strokeDasharray="3 3" />
  <XAxis dataKey="name" />
  <YAxis />
  <Tooltip />
  <Legend />
  <Bar dataKey="value" fill="#3b82f6" />
</BarChart>

// 折线图
<LineChart data={chartData}>
  <CartesianGrid strokeDasharray="3 3" />
  <XAxis dataKey="name" />
  <YAxis />
  <Tooltip />
  <Legend />
  <Line type="monotone" dataKey="value" stroke="#3b82f6" strokeWidth={2} />
</LineChart>

// 饼图
<PieChart>
  <Pie
    data={pieData}
    cx="50%"
    cy="50%"
    labelLine={false}
    label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
    outerRadius={120}
    dataKey="value"
  >
    {pieData.map((entry, index) => (
      <Cell key={index} fill={COLORS[index % COLORS.length]} />
    ))}
  </Pie>
  <Tooltip />
  <Legend />
</PieChart>
```

---

## 🐛 已知限制与注意事项

### 编辑冲突

1. **覆盖风险**
   - 当前实现为简单覆盖策略
   - 后保存的数据会覆盖先保存的
   - 未来版本将实现更智能的合并策略

2. **编辑锁定**
   - 当前未实现单元格锁定
   - 多用户仍可同时编辑同一单元格
   - 仅提供警告，不强制阻止

3. **状态延迟**
   - 3秒心跳间隔可能导致轻微延迟
   - 用户离开后 10 秒才显示离线
   - 可能看到短暂的"幽灵"编辑状态

### 数据可视化

1. **数据类型**
   - Y 轴数据会尝试转换为数字
   - 无法转换的文本显示为 0
   - 建议使用数字类型字段作为 Y 轴

2. **图表性能**
   - 大数据集（>1000 行）可能影响性能
   - 饼图会聚合相同名称，可能影响数据准确性
   - 建议先筛选数据再可视化

3. **响应式**
   - 图表在小屏幕上可能显示不全
   - 统计卡片在移动设备上会重新布局
   - 建议在桌面设备上使用

---

## 🔮 未来计划（v20）

### 编辑冲突增强
- [ ] 单元格编辑锁定
- [ ] 智能数据合并
- [ ] 编辑历史记录
- [ ] 版本对比功能

### 可视化增强
- [ ] 图表导出（PNG/SVG）
- [ ] 更多图表类型（散点图、雷达图、热力图）
- [ ] 交互式筛选
- [ ] 图表主题自定义

### 协作增强
- [ ] 实时光标位置显示
- [ ] 用户操作历史
- [ ] 评论和标注
- [ ] 权限管理

---

## 📞 需要帮助？

**常见问题：**

Q: 为什么看不到其他用户的编辑状态？
A: 确保两个用户都已登录，且都在同一个项目中。检查协作者面板是否显示两个在线用户。

Q: 编辑冲突警告总是出现怎么办？
A: 这可能是因为其他用户正在编辑该单元格。等待其他用户完成编辑，或选择编辑其他单元格。

Q: Visualize 模式显示空白怎么办？
A: 确保至少有一行数据。切换到 Build 模式添加数据后再查看。

Q: 图表数据不准确？
A: 检查 X 轴和 Y 轴的字段选择是否正确。饼图会聚合相同名称的数据，可能影响显示。

**清除故障：**
```javascript
// 在浏览器控制台执行
localStorage.clear();
location.reload();
```

---

**版本**：v19
**发布日期**：2025-11-24
**部署地址**：https://same-htmoli3x7l3-latest.netlify.app

祝您使用愉快！ 🎉
