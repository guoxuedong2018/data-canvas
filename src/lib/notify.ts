type NotifyPayload = { type: 'success' | 'error' | 'info' | 'warning'; message: string };

const channel = typeof window !== 'undefined' ? new BroadcastChannel('notify') : null;

export const notify = {
  success(message: string) {
    channel?.postMessage({ type: 'success', message } as NotifyPayload);
  },
  error(message: string) {
    channel?.postMessage({ type: 'error', message } as NotifyPayload);
  },
  info(message: string) {
    channel?.postMessage({ type: 'info', message } as NotifyPayload);
  },
  warning(message: string) {
    channel?.postMessage({ type: 'warning', message } as NotifyPayload);
  },
};

export type { NotifyPayload };
