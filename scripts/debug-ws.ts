/**
 * WebSocket 协作调试脚本
 * 用于诊断多用户协作问题
 * 
 * 使用方法:
 * npx ts-node scripts/debug-ws.ts
 */

import WebSocket from 'ws';

const WS_URL = 'ws://localhost:3001';
const TEST_PROJECT_ID = 'test-project-123';

interface WSMessage {
  type: string;
  payload?: Record<string, unknown>;
}

// 创建测试用户
function createTestUser(userId: string, userName: string) {
  console.log(`\n[${userName}] 正在连接...`);
  
  const ws = new WebSocket(WS_URL);
  let connected = false;
  let joinSent = false;
  
  ws.on('open', () => {
    connected = true;
    console.log(`[${userName}] ✅ WebSocket 已连接`);
    
    // 发送 join 消息
    const joinMsg: WSMessage = {
      type: 'join',
      payload: {
        userId,
        userName,
        projectId: TEST_PROJECT_ID,
      }
    };
    ws.send(JSON.stringify(joinMsg));
    joinSent = true;
    console.log(`[${userName}] 📤 发送 join 消息`);
  });
  
  ws.on('message', (data) => {
    const message = JSON.parse(data.toString()) as WSMessage;
    const timestamp = new Date().toISOString().split('T')[1].slice(0, 12);
    
    if (message.type === 'users-update') {
      const users = (message.payload?.users as Array<{userId: string; userName: string; currentCell?: unknown}>) || [];
      console.log(`[${userName}] 📥 [${timestamp}] users-update: ${users.length} 用户在线`);
      users.forEach(u => {
        const cellInfo = u.currentCell ? ` (正在编辑: ${JSON.stringify(u.currentCell)})` : '';
        console.log(`    - ${u.userName} (${u.userId})${cellInfo}`);
      });
    } else if (message.type === 'cell-update') {
      console.log(`[${userName}] 📥 [${timestamp}] cell-update:`, message.payload);
    } else if (message.type === 'project-update') {
      console.log(`[${userName}] 📥 [${timestamp}] project-update:`, message.payload);
    } else {
      console.log(`[${userName}] 📥 [${timestamp}] ${message.type}`);
    }
  });
  
  ws.on('close', () => {
    console.log(`[${userName}] ❌ WebSocket 已断开`);
  });
  
  ws.on('error', (err) => {
    console.log(`[${userName}] ❌ WebSocket 错误:`, err.message);
  });
  
  return {
    ws,
    // 模拟单元格聚焦
    focusCell: (rowId: string, fieldId: string) => {
      if (!connected) {
        console.log(`[${userName}] ⚠️ 未连接，无法发送 cell-focus`);
        return;
      }
      const msg: WSMessage = {
        type: 'cell-focus',
        payload: { rowId, fieldId }
      };
      ws.send(JSON.stringify(msg));
      console.log(`[${userName}] 📤 cell-focus: row=${rowId}, field=${fieldId}`);
    },
    // 模拟单元格更新
    updateCell: (rowId: string, fieldId: string, value: string) => {
      if (!connected) {
        console.log(`[${userName}] ⚠️ 未连接，无法发送 cell-update`);
        return;
      }
      const msg: WSMessage = {
        type: 'cell-update',
        payload: { rowId, fieldId, value }
      };
      ws.send(JSON.stringify(msg));
      console.log(`[${userName}] 📤 cell-update: row=${rowId}, field=${fieldId}, value="${value}"`);
    },
    // 关闭连接
    close: () => {
      ws.close();
    }
  };
}

// 主测试流程
async function runTest() {
  console.log('='.repeat(60));
  console.log('WebSocket 协作调试测试');
  console.log('='.repeat(60));
  console.log(`WebSocket 服务器: ${WS_URL}`);
  console.log(`测试项目 ID: ${TEST_PROJECT_ID}`);
  console.log('='.repeat(60));
  
  // 创建两个测试用户
  const userA = createTestUser('user-a', 'Alice');
  
  // 等待 A 连接
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  const userB = createTestUser('user-b', 'Bob');
  
  // 等待 B 连接
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  console.log('\n' + '='.repeat(60));
  console.log('测试 1: Alice 聚焦单元格');
  console.log('='.repeat(60));
  userA.focusCell('row-1', 'field-name');
  
  // 等待广播
  await new Promise(resolve => setTimeout(resolve, 500));
  
  console.log('\n' + '='.repeat(60));
  console.log('测试 2: Alice 更新单元格');
  console.log('='.repeat(60));
  userA.updateCell('row-1', 'field-name', 'Hello from Alice');
  
  // 等待广播
  await new Promise(resolve => setTimeout(resolve, 500));
  
  console.log('\n' + '='.repeat(60));
  console.log('测试 3: Bob 聚焦另一个单元格');
  console.log('='.repeat(60));
  userB.focusCell('row-2', 'field-email');
  
  // 等待广播
  await new Promise(resolve => setTimeout(resolve, 500));
  
  console.log('\n' + '='.repeat(60));
  console.log('测试完成，3秒后关闭连接...');
  console.log('='.repeat(60));
  
  await new Promise(resolve => setTimeout(resolve, 3000));
  
  userA.close();
  userB.close();
  
  // 等待关闭
  await new Promise(resolve => setTimeout(resolve, 500));
  
  console.log('\n✅ 调试测试结束');
  process.exit(0);
}

runTest().catch(console.error);
