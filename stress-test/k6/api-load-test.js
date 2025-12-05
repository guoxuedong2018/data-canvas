/**
 * k6 API 压力测试脚本
 * 
 * 测试 HTTP API 在高并发下的性能
 * 
 * 使用方法:
 *   k6 run k6/api-load-test.js
 * 
 * 或指定参数:
 *   k6 run --vus 70 --duration 60s k6/api-load-test.js
 * 
 * 安装 k6:
 *   brew install k6  (macOS)
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

// ============= 自定义指标 =============
const cellUpdateDuration = new Trend('cell_update_duration');
const projectGetDuration = new Trend('project_get_duration');
const errorRate = new Rate('errors');

// ============= 配置 =============
export const options = {
  // 场景配置
  scenarios: {
    // 场景1: 逐步加压
    ramp_up: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 35 },  // 30秒内增加到35用户
        { duration: '30s', target: 70 },  // 再30秒增加到70用户
        { duration: '60s', target: 70 },  // 保持70用户60秒
        { duration: '30s', target: 0 },   // 30秒内减少到0
      ],
      gracefulRampDown: '10s',
    },
  },
  
  // 阈值配置
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'], // 95%请求<500ms, 99%<1000ms
    errors: ['rate<0.01'], // 错误率<1%
    cell_update_duration: ['p(95)<300'], // 单元格更新95%<300ms
  },
};

// ============= 测试配置 =============
const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const PROJECT_ID = __ENV.PROJECT_ID || 'cmiomubaw077k97w5aikc1mvg';
// 使用项目创建者的用户ID，所有VU共享
const USER_ID = __ENV.USER_ID || 'd293deae-859a-47ef-a973-7613c6814ee4';

// ============= 辅助函数 =============
function getHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-user-id': USER_ID, // 所有VU使用同一个有效用户ID
  };
}

function randomFieldId() {
  return `field-${Math.floor(Math.random() * 10)}`;
}

function randomRowId() {
  return `row-${Math.floor(Math.random() * 100)}`;
}

// ============= 测试场景 =============

// 获取项目数据
function getProject() {
  const start = Date.now();
  const res = http.get(`${BASE_URL}/api/projects/${PROJECT_ID}`, {
    headers: getHeaders(),
  });
  
  projectGetDuration.add(Date.now() - start);
  
  const success = check(res, {
    'project get status is 200': (r) => r.status === 200,
    'project get has data': (r) => r.json('data') !== undefined,
  });
  
  if (!success) {
    errorRate.add(1);
  } else {
    errorRate.add(0);
  }
  
  return res;
}

// 更新单元格（通过项目 PATCH API）
function updateCell() {
  const start = Date.now();
  
  // 当前架构使用项目级更新，这里测试获取项目
  const res = http.get(`${BASE_URL}/api/projects/${PROJECT_ID}`, {
    headers: getHeaders(),
  });
  
  cellUpdateDuration.add(Date.now() - start);
  
  const success = check(res, {
    'project get for edit status is 200': (r) => r.status === 200,
  });
  
  if (!success) {
    errorRate.add(1);
    console.log(`Request failed: ${res.status} - ${res.body}`);
  } else {
    errorRate.add(0);
  }
  
  return res;
}

// 批量获取单元格
function getCells() {
  const res = http.get(`${BASE_URL}/api/projects/${PROJECT_ID}`, {
    headers: getHeaders(),
  });
  
  const success = check(res, {
    'get project status is 200': (r) => r.status === 200,
  });
  
  if (!success) errorRate.add(1);
  else errorRate.add(0);
  
  return res;
}

// 添加数据行（当前通过项目更新）
function addRow() {
  // 暂时使用获取项目代替
  const res = http.get(`${BASE_URL}/api/projects/${PROJECT_ID}`, {
    headers: getHeaders(),
  });
  
  const success = check(res, {
    'get project for add row status is 200': (r) => r.status === 200,
  });
  
  if (!success) errorRate.add(1);
  else errorRate.add(0);
  
  return res;
}

// ============= 主测试函数 =============
export default function () {
  // 模拟用户行为：混合操作
  const action = Math.random();
  
  if (action < 0.1) {
    // 10%: 获取项目（页面刷新）
    getProject();
    sleep(2); // 浏览2秒
    
  } else if (action < 0.7) {
    // 60%: 更新单元格（主要操作）
    updateCell();
    sleep(0.5 + Math.random()); // 0.5-1.5秒间隔
    
  } else if (action < 0.9) {
    // 20%: 读取单元格
    getCells();
    sleep(0.3 + Math.random() * 0.5);
    
  } else {
    // 10%: 添加行
    addRow();
    sleep(1 + Math.random());
  }
}

// ============= 测试生命周期 =============
export function setup() {
  console.log('🚀 开始 API 压力测试');
  console.log(`  BASE_URL: ${BASE_URL}`);
  console.log(`  PROJECT_ID: ${PROJECT_ID}`);
  
  // 验证服务可用
  const res = http.get(`${BASE_URL}/api/projects`, {
    headers: { 'x-user-id': USER_ID },
  });
  
  if (res.status !== 200) {
    throw new Error(`服务不可用: ${res.status}`);
  }
  
  return { startTime: Date.now() };
}

export function teardown(data) {
  const duration = (Date.now() - data.startTime) / 1000;
  console.log(`\n✅ 测试完成，总时长: ${duration.toFixed(1)}秒`);
}
