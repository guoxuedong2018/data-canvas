'use client';
import type { NotifyPayload } from '@/lib/notify';
import { useEffect, useState } from 'react';

// 全局递增计数器，确保每个消息 id 唯一
let notificationIdCounter = 0;

export function NotificationContainer() {
  const [messages, setMessages] = useState<Array<NotifyPayload & { id: string }>>([]);

  useEffect(() => {
    const bc = new BroadcastChannel('notify');
    const handler = (ev: MessageEvent) => {
      const data = ev.data as NotifyPayload;
      // 使用递增计数器 + 时间戳确保唯一性
      const id = `notify-${++notificationIdCounter}-${Date.now()}`;

      setMessages((prev) => [...prev, { ...data, id }]);

      setTimeout(() => {
        setMessages((prev) => prev.filter((m) => m.id !== id));
      }, 3000);
    };
    bc.addEventListener('message', handler);
    return () => bc.removeEventListener('message', handler);
  }, []);

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2">
      {messages.map((m) => (
        <div
          key={m.id}
          className={`rounded-md px-3 py-2 shadow-lg text-sm min-w-[220px] ${
            m.type === 'success'
              ? 'bg-green-50 border border-green-200 text-green-700'
              : m.type === 'error'
                ? 'bg-red-50 border border-red-200 text-red-700'
                : m.type === 'warning'
                  ? 'bg-yellow-50 border border-yellow-200 text-yellow-700'
                  : 'bg-slate-50 border border-slate-200 text-slate-700'
          }`}
        >
          {m.message}
        </div>
      ))}
    </div>
  );
}
