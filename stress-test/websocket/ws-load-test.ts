/**
 * WebSocket 并发压测脚本
 * 
 * 模拟 70 个用户同时在线协作编辑
 * 
 * 使用方法:
 *   cd stress-test
 *   npm install
 *   npm run test:ws
 * 
 * 配置环境变量:
 *   WS_URL=ws://localhost:3001  WebSocket服务器地址
 *   USER_COUNT=70               模拟用户数
 *   PROJECT_ID=xxx              测试项目ID
 *   DURATION_SEC=60             测试持续时间(秒)
 */

import WebSocket from 'ws';
import { v4 as uuidv4 } from 'uuid';

// ============= 配置 =============
const CONFIG = {
  WS_URL: process.env.WS_URL || 'ws://localhost:3001',
  USER_COUNT: parseInt(process.env.USER_COUNT || '70'),
  PROJECT_ID: process.env.PROJECT_ID || 'test-project-' + Date.now(),
  DURATION_SEC: parseInt(process.env.DURATION_SEC || '60'),
  
  // 操作频率配置
  CELL_UPDATE_INTERVAL_MS: 2000,    // 每用户每2秒更新一次单元格
  CELL_FOCUS_INTERVAL_MS: 5000,     // 每用户每5秒切换一次焦点
  HEARTBEAT_INTERVAL_MS: 15000,     // 心跳间隔
  
  // 测试数据
  FIELD_COUNT: 10,  // 模拟字段数
  ROW_COUNT: 100,   // 模拟行数
};

// ============= 统计指标 =============
const metrics = {
  connectionsOpened: 0,
  connectionsFailed: 0,
  connectionsActive: 0,
  messagesSent: 0,
  messagesReceived: 0,
  errors: 0,
  latencies: [] as number[],
  startTime: 0,
};

// ============= 虚拟用户类 =============
class VirtualUser {
  private ws: WebSocket | null = null;
  private userId: string;
  private userName: string;
  private isConnected = false;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private actionTimer: NodeJS.Timeout | null = null;
  private currentCell: { rowId: string; fieldId: string } | null = null;
  private pendingMessages: Map<string, number> = new Map(); // messageId -> sendTime

  constructor(index: number) {
    this.userId = `stress-user-${index}-${uuidv4().slice(0, 8)}`;
    this.userName = `测试用户${index + 1}`;
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(CONFIG.WS_URL);

        this.ws.on('open', () => {
          this.isConnected = true;
          metrics.connectionsOpened++;
          metrics.connectionsActive++;
          
          // 发送 join 消息
          this.send('join', {
            userId: this.userId,
            userName: this.userName,
            projectId: CONFIG.PROJECT_ID,
          });
          
          // 启动心跳和操作
          this.startHeartbeat();
          this.startActions();
          
          resolve();
        });

        this.ws.on('message', (data) => {
          metrics.messagesReceived++;
          this.handleMessage(JSON.parse(data.toString()));
        });

        this.ws.on('error', (err) => {
          metrics.errors++;
          if (!this.isConnected) {
            metrics.connectionsFailed++;
            reject(err);
          }
        });

        this.ws.on('close', () => {
          if (this.isConnected) {
            metrics.connectionsActive--;
          }
          this.isConnected = false;
          this.cleanup();
        });

      } catch (err) {
        metrics.connectionsFailed++;
        reject(err);
      }
    });
  }

  private send(type: string, payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    
    const messageId = uuidv4();
    const message = { type, payload: { ...payload, _messageId: messageId } };
    
    this.pendingMessages.set(messageId, Date.now());
    this.ws.send(JSON.stringify(message));
    metrics.messagesSent++;
  }

  private handleMessage(message: { type: string; payload: Record<string, unknown> }): void {
    // 处理消息确认，计算延迟
    if (message.type === 'message-ack') {
      const messageId = message.payload._messageId as string;
      const sendTime = this.pendingMessages.get(messageId);
      if (sendTime) {
        const latency = Date.now() - sendTime;
        metrics.latencies.push(latency);
        this.pendingMessages.delete(messageId);
      }
    }
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      this.send('heartbeat', {});
    }, CONFIG.HEARTBEAT_INTERVAL_MS);
  }

  private startActions(): void {
    // 随机延迟启动，避免同时操作
    const startDelay = Math.random() * 2000;
    
    setTimeout(() => {
      // 定期更新单元格
      this.actionTimer = setInterval(() => {
        this.performRandomAction();
      }, CONFIG.CELL_UPDATE_INTERVAL_MS + Math.random() * 1000);
    }, startDelay);
  }

  private performRandomAction(): void {
    const action = Math.random();
    
    if (action < 0.6) {
      // 60% 概率：更新单元格
      const rowId = `row-${Math.floor(Math.random() * CONFIG.ROW_COUNT)}`;
      const fieldId = `field-${Math.floor(Math.random() * CONFIG.FIELD_COUNT)}`;
      const value = `测试值-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      
      this.send('cell-update', { rowId, fieldId, value });
      
    } else if (action < 0.85) {
      // 25% 概率：切换单元格焦点
      const rowId = `row-${Math.floor(Math.random() * CONFIG.ROW_COUNT)}`;
      const fieldId = `field-${Math.floor(Math.random() * CONFIG.FIELD_COUNT)}`;
      
      if (this.currentCell) {
        this.send('cell-blur', {});
      }
      
      this.currentCell = { rowId, fieldId };
      this.send('cell-focus', { rowId, fieldId });
      
    } else {
      // 15% 概率：项目结构更新（如字段配置）
      this.send('project-update', {
        type: 'field-config',
        fieldId: `field-${Math.floor(Math.random() * CONFIG.FIELD_COUNT)}`,
        config: { width: 100 + Math.floor(Math.random() * 200) }
      });
    }
  }

  async disconnect(): Promise<void> {
    this.cleanup();
    if (this.ws) {
      this.send('leave', {});
      this.ws.close();
    }
  }

  private cleanup(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.actionTimer) {
      clearInterval(this.actionTimer);
      this.actionTimer = null;
    }
  }
}

// ============= 压测执行器 =============
class LoadTest {
  private users: VirtualUser[] = [];

  async run(): Promise<void> {
    console.log('='.repeat(60));
    console.log('🚀 Data Canvas WebSocket 压力测试');
    console.log('='.repeat(60));
    console.log(`配置:`);
    console.log(`  - WebSocket URL: ${CONFIG.WS_URL}`);
    console.log(`  - 用户数: ${CONFIG.USER_COUNT}`);
    console.log(`  - 项目ID: ${CONFIG.PROJECT_ID}`);
    console.log(`  - 持续时间: ${CONFIG.DURATION_SEC}秒`);
    console.log('='.repeat(60));
    
    metrics.startTime = Date.now();
    
    // 阶段1: 建立连接（梯度加压）
    console.log('\n📡 阶段1: 建立连接...');
    await this.connectUsers();
    
    // 阶段2: 持续运行
    console.log(`\n⏳ 阶段2: 运行 ${CONFIG.DURATION_SEC} 秒...`);
    await this.runDuration();
    
    // 阶段3: 断开连接
    console.log('\n🔌 阶段3: 断开连接...');
    await this.disconnectUsers();
    
    // 输出报告
    this.printReport();
  }

  private async connectUsers(): Promise<void> {
    const batchSize = 10; // 每批连接10个用户
    const batchDelay = 500; // 批次间隔500ms
    
    for (let i = 0; i < CONFIG.USER_COUNT; i += batchSize) {
      const batch = [];
      for (let j = i; j < Math.min(i + batchSize, CONFIG.USER_COUNT); j++) {
        const user = new VirtualUser(j);
        this.users.push(user);
        batch.push(user.connect().catch(err => {
          console.error(`用户 ${j} 连接失败:`, err.message);
        }));
      }
      
      await Promise.all(batch);
      console.log(`  已连接: ${metrics.connectionsActive}/${CONFIG.USER_COUNT}`);
      
      if (i + batchSize < CONFIG.USER_COUNT) {
        await this.sleep(batchDelay);
      }
    }
  }

  private async runDuration(): Promise<void> {
    const intervalId = setInterval(() => {
      const elapsed = Math.floor((Date.now() - metrics.startTime) / 1000);
      const remaining = CONFIG.DURATION_SEC - elapsed;
      process.stdout.write(`\r  剩余时间: ${remaining}s | 活跃连接: ${metrics.connectionsActive} | 消息: 发${metrics.messagesSent}/收${metrics.messagesReceived}`);
    }, 1000);

    await this.sleep(CONFIG.DURATION_SEC * 1000);
    clearInterval(intervalId);
    console.log('\n');
  }

  private async disconnectUsers(): Promise<void> {
    await Promise.all(this.users.map(u => u.disconnect()));
  }

  private printReport(): void {
    const duration = (Date.now() - metrics.startTime) / 1000;
    const avgLatency = metrics.latencies.length > 0 
      ? metrics.latencies.reduce((a, b) => a + b, 0) / metrics.latencies.length 
      : 0;
    const p95Latency = this.percentile(metrics.latencies, 95);
    const p99Latency = this.percentile(metrics.latencies, 99);
    const msgPerSec = metrics.messagesSent / duration;

    console.log('\n' + '='.repeat(60));
    console.log('📊 压测报告');
    console.log('='.repeat(60));
    console.log(`
连接统计:
  - 成功连接: ${metrics.connectionsOpened}
  - 失败连接: ${metrics.connectionsFailed}
  - 峰值活跃: ${CONFIG.USER_COUNT}

消息统计:
  - 发送总数: ${metrics.messagesSent}
  - 接收总数: ${metrics.messagesReceived}
  - 吞吐量: ${msgPerSec.toFixed(2)} msg/s

延迟统计:
  - 平均延迟: ${avgLatency.toFixed(2)} ms
  - P95 延迟: ${p95Latency.toFixed(2)} ms
  - P99 延迟: ${p99Latency.toFixed(2)} ms

错误统计:
  - 错误总数: ${metrics.errors}

测试时长: ${duration.toFixed(1)} 秒
`);
    console.log('='.repeat(60));
    
    // 评估结果
    const passed = 
      metrics.connectionsFailed === 0 && 
      metrics.errors === 0 && 
      avgLatency < 500 &&
      p99Latency < 2000;
    
    if (passed) {
      console.log('✅ 压测通过! 系统可支撑 70 人并发');
    } else {
      console.log('❌ 压测未通过，请检查以下问题:');
      if (metrics.connectionsFailed > 0) console.log('  - 存在连接失败');
      if (metrics.errors > 0) console.log('  - 存在运行时错误');
      if (avgLatency >= 500) console.log('  - 平均延迟过高 (>500ms)');
      if (p99Latency >= 2000) console.log('  - P99 延迟过高 (>2000ms)');
    }
  }

  private percentile(arr: number[], p: number): number {
    if (arr.length === 0) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const idx = Math.ceil((p / 100) * sorted.length) - 1;
    return sorted[idx];
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// ============= 主入口 =============
const test = new LoadTest();
test.run().catch(console.error);
