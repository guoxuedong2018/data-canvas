#!/usr/bin/env node
/**
 * UAE 平台统一启动脚本
 * 根据 SERVICE_TYPE 环境变量决定启动哪个服务
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const serviceType = process.env.SERVICE_TYPE || 'app';
const nodeEnv = process.env.NODE_ENV || 'development';

// 确定应用根目录（UAE 平台是 /home/admin/app）
const appRoot = process.env.UAE_APP_ROOT || '/home/admin/app';
const scriptDir = __dirname;
const workDir = path.dirname(scriptDir); // scripts 的父目录

console.log('=== Data Canvas 启动 ===');
console.log(`SERVICE_TYPE: ${serviceType}`);
console.log(`NODE_ENV: ${nodeEnv}`);
console.log(`脚本目录: ${scriptDir}`);
console.log(`工作目录: ${workDir}`);
console.log(`当前目录: ${process.cwd()}`);

// 切换到应用根目录
if (fs.existsSync(workDir) && workDir !== process.cwd()) {
  console.log(`切换工作目录到: ${workDir}`);
  process.chdir(workDir);
  console.log(`切换后当前目录: ${process.cwd()}`);
}

let command, args;

if (serviceType === 'ws' || serviceType === 'websocket') {
  console.log('启动 WebSocket 服务...');
  console.log(`端口: ${process.env.WS_PORT || 3001}`);
  command = 'npx';
  args = ['tsx', 'server/websocket-server.ts'];
} else if (serviceType === 'combined') {
  // 合并模式：Next.js + WebSocket 在同一端口
  // 适用于 HTTPS 环境，WSS 需要通过同一域名/端口访问
  console.log('启动 Combined 服务 (Next.js + WebSocket)...');
  console.log(`端口: ${process.env.PORT || 3000}`);
  console.log(`WebSocket 路径: /ws`);
  command = 'npx';
  args = ['tsx', 'server/custom-server.ts'];
} else {
  console.log('启动 Next.js 主应用...');
  console.log(`端口: ${process.env.PORT || 3000}`);
  console.log(`工作目录: ${process.cwd()}`);
  
  // 调试：列出当前目录结构
  console.log('=== 当前目录文件 ===');
  try {
    const files = fs.readdirSync(process.cwd());
    files.forEach(f => console.log(`  ${f}`));
  } catch (e) {
    console.log('无法读取目录:', e.message);
  }
  
  // 调试：检查 .next 目录
  const nextDir = path.join(process.cwd(), '.next');
  console.log(`=== .next 目录 (${nextDir}) ===`);
  if (fs.existsSync(nextDir)) {
    try {
      const nextFiles = fs.readdirSync(nextDir);
      nextFiles.forEach(f => console.log(`  ${f}`));
    } catch (e) {
      console.log('无法读取 .next 目录:', e.message);
    }
  } else {
    console.log('  .next 目录不存在！');
  }
  
  // 检查是否有 standalone 构建产物（生产环境）
  const serverJsPath = path.join(process.cwd(), 'server.js');
  if (fs.existsSync(serverJsPath)) {
    // standalone 模式需要 .next 目录
    if (!fs.existsSync(nextDir)) {
      console.error('');
      console.error('========== 错误 ==========');
      console.error('检测到 standalone 构建 (server.js)，但 .next 目录不存在！');
      console.error('');
      console.error('这是 UAE 编译脚本的问题。请修改编译脚本，添加以下命令：');
      console.error('');
      console.error('  # 复制 standalone 内部的 .next 目录（隐藏目录需要显式复制）');
      console.error('  cp -r .next/standalone/.next /tmp/build_output/');
      console.error('  ');
      console.error('  # 复制 static 资源');
      console.error('  cp -r .next/static /tmp/build_output/.next/');
      console.error('');
      console.error('注意: cp -r dir/* 不会复制隐藏目录(以.开头)！');
      console.error('=============================');
      console.error('');
      
      // 保持容器运行以便查看日志
      console.log('脚本将保持运行 300 秒以便查看日志...');
      setTimeout(() => {
        process.exit(1);
      }, 300000);
      return;
    }
    console.log('检测到 standalone 构建，使用 server.js');
    command = 'node';
    args = ['server.js'];
  } else {
    // 检查是否有生产构建（.next/BUILD_ID 文件存在表示已构建）
    const buildIdPath = path.join(process.cwd(), '.next', 'BUILD_ID');
    if (fs.existsSync(buildIdPath)) {
      console.log('检测到生产构建，使用 next start');
      command = 'npx';
      args = ['next', 'start'];
    } else {
      console.log('未检测到生产构建，先执行 npm run build...');
      command = 'npm';
      args = ['run', 'build'];
      
      // 构建完成后再启动
      const buildChild = spawn(command, args, { stdio: 'inherit', env: process.env });
      buildChild.on('exit', (code) => {
        if (code === 0) {
          console.log('构建完成，启动服务...');
          const startChild = spawn('npx', ['next', 'start'], { stdio: 'inherit', env: process.env });
          startChild.on('exit', (c) => process.exit(c || 0));
        } else {
          console.error('构建失败');
          process.exit(code);
        }
      });
      return;
    }
  }
}

console.log(`执行命令: ${command} ${args.join(' ')}`);

const child = spawn(command, args, {
  stdio: 'inherit',
  env: process.env
});

child.on('error', (err) => {
  console.error('启动失败:', err);
  process.exit(1);
});

child.on('exit', (code) => {
  process.exit(code || 0);
});
