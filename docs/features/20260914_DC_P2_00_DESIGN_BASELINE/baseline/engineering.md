# 工程基线

> 归属：DC_P2_00_DESIGN_BASELINE · 验收项 F1
> 由 `.doveloop/scripts/collect-engineering-baseline.mjs` 生成；commit 012802a20f7c76427a43d26e0a350e5e9b7c721c；分支 phase2/00-design-baseline
> 产品代码是否有未提交改动：否

## 环境

| 项 | 值 |
| --- | --- |
| os | darwin 25.5.0 arm64 |
| cpu | Apple M4 |
| cpuCount | 10 |
| memoryGB | 32 |
| node | v24.6.0 |
| npm | 11.5.1 |
| chrome | Google Chrome 153.0.8010.36 |

## 静态指标

重跑脚本时本节数值必须完全一致，可用 `--compare` 校验。

| 指标 | 数值 | 命令 |
| --- | --- | --- |
| tsc 错误数 | 0，退出码 0 | `./node_modules/.bin/tsc --noEmit` |
| Biome 错误数 | 1239，警告 0，检查 317 个文件 | `./node_modules/.bin/biome check src server scripts --reporter=json --max-diagnostics=100000` |
| src 下 TS/TSX 文件 | 317 个，共 68364 行 | 脚本内统计 |
| 构建 | 退出码 0，turbopack，跳过类型校验：是 | `npm run build` |
| 客户端 chunk | 30 个，原始 5765.1 KB，gzip 1734.5 KB | 构建产物统计 |

### 巨型文件行数

| 文件 | 行数 |
| --- | --- |
| src/components/CanvasView.tsx | 3005 |
| src/lib/store.ts | 2978 |
| src/components/widgets/MarkdownWidget.tsx | 1977 |
| src/components/visualize/WidgetConfigPanel.tsx | 1676 |
| src/components/FieldConfigPanel.tsx | 1623 |
| src/lib/collaborationManager.ts | 1122 |

### 各页面路由首屏 JS

按 .next/server/app/**/page_client-reference-manifest.js 的 entryJSFiles 与 build-manifest.json 的 rootMainFiles 去重求和；不含仅供旧浏览器加载的 polyfill；gzip 为 level 9。

| 路由 | 文件数 | 原始 | gzip |
| --- | --- | --- | --- |
| / | 16 | 4549.6 KB | 1371.8 KB |
| /_global-error | 6 | 432.8 KB | 125.7 KB |
| /_not-found | 11 | 554.2 KB | 162.2 KB |
| /[projectId] | 16 | 4532.9 KB | 1367.9 KB |
| /admin | 14 | 640.0 KB | 187.4 KB |
| /invite/[token] | 13 | 621.5 KB | 183.6 KB |
| /share/[token] | 14 | 1475.8 KB | 428.1 KB |

### 最大的客户端 chunk

| 文件 | 原始 | gzip |
| --- | --- | --- |
| static/chunks/6d0ac8fba61a2330.js | 3043.5 KB | 932.6 KB |
| static/chunks/3424b148f8c21e88.js | 845.5 KB | 241.7 KB |
| static/chunks/9ea9ec6ff211b32a.js | 845.5 KB | 244.1 KB |
| static/chunks/fa4959a4ad57ce91.js | 292.4 KB | 86.9 KB |
| static/chunks/a6dad97d9634a72d.js | 110.0 KB | 38.6 KB |

### Biome 按规则计数

| 规则 | 错误 | 警告 |
| --- | --- | --- |
| format | 314 | 0 |
| lint/a11y/useIframeTitle | 1 | 0 |
| lint/a11y/useMediaCaption | 4 | 0 |
| lint/a11y/useSemanticElements | 1 | 0 |
| lint/complexity/noForEach | 99 | 0 |
| lint/complexity/noStaticOnlyClass | 1 | 0 |
| lint/complexity/noThisInStatic | 10 | 0 |
| lint/complexity/noUselessFragments | 1 | 0 |
| lint/complexity/noUselessSwitchCase | 7 | 0 |
| lint/complexity/useLiteralKeys | 4 | 0 |
| lint/complexity/useOptionalChain | 5 | 0 |
| lint/correctness/noSwitchDeclarations | 9 | 0 |
| lint/correctness/useExhaustiveDependencies | 48 | 0 |
| lint/performance/noDelete | 1 | 0 |
| lint/security/noDangerouslySetInnerHtml | 3 | 0 |
| lint/style/noInferrableTypes | 11 | 0 |
| lint/style/noNonNullAssertion | 51 | 0 |
| lint/style/noParameterAssign | 4 | 0 |
| lint/style/noUnusedTemplateLiteral | 19 | 0 |
| lint/style/noUselessElse | 12 | 0 |
| lint/style/useConst | 1 | 0 |
| lint/style/useExponentiationOperator | 5 | 0 |
| lint/style/useImportType | 74 | 0 |
| lint/style/useNodejsImportProtocol | 12 | 0 |
| lint/style/useNumberNamespace | 47 | 0 |
| lint/style/useSelfClosingElements | 3 | 0 |
| lint/style/useSingleVarDeclarator | 1 | 0 |
| lint/style/useTemplate | 44 | 0 |
| lint/suspicious/noArrayIndexKey | 41 | 0 |
| lint/suspicious/noAssignInExpressions | 21 | 0 |
| lint/suspicious/noControlCharactersInRegex | 4 | 0 |
| lint/suspicious/noExplicitAny | 106 | 0 |
| lint/suspicious/noGlobalIsFinite | 1 | 0 |
| lint/suspicious/noGlobalIsNan | 22 | 0 |
| lint/suspicious/noImplicitAnyLet | 6 | 0 |
| lint/suspicious/noShadowRestrictedNames | 1 | 0 |
| organizeImports | 245 | 0 |

## 性能指标

| 指标 | 样本数 | p50 | p95 | 最小 | 最大 |
| --- | --- | --- | --- | --- | --- |
| Build 首屏可交互 | 12 | 324.3 ms | 358.4 ms | 301.7 ms | 358.4 ms |
| 进入单元格编辑，含锁往返 | 12 | 34.2 ms | 50.3 ms | 30.7 ms | 50.3 ms |
| 单格输入反馈 | 12 | 10.5 ms | 16.3 ms | 9.3 ms | 16.3 ms |

### 同页连续编辑稳定性

结论：同一标签内第 3 次编辑循环时页面失去响应。

| 循环 | 单元格 | 耗时 | 是否响应 | 错误 |
| --- | --- | --- | --- | --- |
| 1 | R003-F02 | 1001 ms | 是 |  |
| 2 | R004-F02 | 994 ms | 是 |  |
| 3 |  | 23032 ms | 否 | Runtime.evaluate: CDP timeout after 15000ms |

这是产品缺陷，不是测量误差：每个新标签内的单次编辑循环从未复现失去响应，所以上表的进入编辑与输入反馈样本每次都重新加载页面。根因不在 00 的范围内定位，需要单独排查修复。

### 测量口径

- **warmups**：2
- **samples**：12
- **buildFirstInteractive**：每次清空 HTTP 缓存并禁用缓存后导航到 /{projectId}?mode=build；从导航开始计时，到表格至少渲染 10 行、出现首行 F01 的数据、且该单元格已由 React 管理为止。每次同时记录 Navigation Timing 与脚本传输量作对照。
- **server**：next start 启动生产构建；next.config 为 standalone 输出，next start 会打印兼容性警告但正常提供服务，与容器内 standalone 服务的差异未测量。
- **target**：单元格按屏幕位置选取：第 n 次运行取视口内第 n+1 个完整可见、且含行列标签的 F02 单元格（超出数量时回绕），实际选中的单元格记录在 targets。只有完整可见的单元格才能保证点击落在目标上。
- **datasetIntegrity**：测量前导出项目数据与生成数据逐格比对，不一致时以 replace 模式重新导入，并在 dataset.integrity 中记录比对结果。
- **cellEditOpen**：选中 F02 列的单元格后按 Enter，从 keydown 事件到编辑器获得焦点后的下一帧。包含向 WebSocket 服务申请单元格锁的往返。
- **cellTypingFeedback**：编辑器获得焦点后按下 x，从 keydown 事件到输入框的值出现该字符后的下一帧。纯本地反馈，不含保存。每次测量后按 Escape 退出编辑。进入编辑与输入反馈的每个样本都先重新加载页面。
- **consecutiveEditStability**：在同一页面上连续做 5 次“单击、Enter、输入 x、Escape”，每次之后检查页面能否在 10 秒内响应一次求值；失去响应即记录并关闭该标签。
- **percentile**：nearest-rank

### 环境与数据集

- chrome：Chrome/153.0.8010.36
- mode：无头模式，开启焦点模拟
- viewport：1440x900
- deviceScaleFactor：1
- network：本机回环，未节流
- cpuThrottling：无
- 数据集：300 行 × 60 列，seed 20260915，项目 phase2-baseline-300x60
- 数据集核对：测量前逐格比对 18000 个单元格，与生成数据不一致 2 个，已用 replace 导入恢复并复核一致

失败或超时的运行：0 次。原始样本与实际选中的单元格见 engineering.json。

## 执行过的命令

| 命令 | 用途 | 退出码 |
| --- | --- | --- |
| `./node_modules/.bin/tsc --noEmit` | TypeScript 类型检查 | 0 |
| `./node_modules/.bin/biome check src server scripts --reporter=json --max-diagnostics=100000` | Biome 静态检查按规则计数（JSON 报告逐条统计） | 1 |
| `npm run build` | Next.js 生产构建 | 0 |
| `tsx server/websocket-server.ts (WS_PORT=3001)` | 性能测量用 WebSocket 服务 |  |
| `next start -p 3100` | 性能测量用生产服务 |  |
