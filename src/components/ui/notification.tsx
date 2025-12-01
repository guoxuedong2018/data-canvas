"use client";
import { useEffect, useState } from 'react';
import type { NotifyPayload } from '@/lib/notify';

export function NotificationContainer() {
  const [messages, setMessages] = useState<Array<NotifyPayload & { id: number }>>([]);

  useEffect(() => {
    const bc = new BroadcastChannel('notify');
    const handler = (ev: MessageEvent) => {
      const data = ev.data as NotifyPayload;
      const id = Date.now() + Math.random();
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
