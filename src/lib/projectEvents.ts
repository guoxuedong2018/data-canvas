/**
 * 项目事件流（SSE）客户端 - 纯浏览器端模块
 *
 * EventSource 无法携带 Authorization header，因此先用登录态换取短期项目令牌
 * （POST /api/projects/[id]/realtime-token），再通过 ?token= 建立连接。
 */

'use client';

import { realtimeApi } from './api';

const RECONNECT_BASE_DELAY = 1000;
const RECONNECT_MAX_DELAY = 30000;

export interface ProjectEvent {
  type?: string;
  // 各事件的载荷结构不同，由调用方按 type 解析
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload?: any;
}

/**
 * 订阅项目事件流，返回关闭函数。
 *
 * 令牌有效期很短，而浏览器自带的自动重连会复用旧 URL（旧令牌）：
 * 网络抖动时交给浏览器重连；一旦服务端返回非 200（令牌过期等），EventSource
 * 会永久关闭（readyState === CLOSED），此时换新令牌重建连接。
 * 失去项目访问权（401/403）后不再重试。
 */
export function openProjectEventStream(projectId: string, onEvent: (event: ProjectEvent) => void): () => void {
  let source: EventSource | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let attempts = 0;
  let disposed = false;

  const scheduleReconnect = () => {
    if (disposed || retryTimer) return;
    const delay = Math.min(RECONNECT_BASE_DELAY * Math.pow(2, attempts), RECONNECT_MAX_DELAY);
    attempts++;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void connect();
    }, delay);
  };

  const connect = async () => {
    if (disposed) return;

    let token: string;
    try {
      token = (await realtimeApi.getToken(projectId)).token;
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (status === 401 || status === 403) {
        console.warn(`[SSE] 无权订阅项目 ${projectId} 的事件流 (${status})`);
        return;
      }
      scheduleReconnect();
      return;
    }
    if (disposed) return;

    const es = new EventSource(`/api/projects/${projectId}/events?token=${encodeURIComponent(token)}`);
    source = es;
    es.onopen = () => {
      attempts = 0;
    };
    es.onmessage = (e) => {
      try {
        onEvent(JSON.parse(e.data));
      } catch {}
    };
    es.onerror = () => {
      if (es.readyState !== EventSource.CLOSED) return; // 浏览器正在自动重连
      es.close();
      if (source === es) source = null;
      scheduleReconnect();
    };
  };

  void connect();

  return () => {
    disposed = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (source) {
      try {
        source.close();
      } catch {}
      source = null;
    }
  };
}
