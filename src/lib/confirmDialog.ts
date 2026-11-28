export interface ConfirmDialogOptions {
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}

interface PendingConfirm extends ConfirmDialogOptions {
  resolve: (confirmed: boolean) => void;
}

type ConfirmListener = (current: PendingConfirm | null) => void;

const queue: PendingConfirm[] = [];
const listeners = new Set<ConfirmListener>();

function emit() {
  const current = queue[0] ?? null;
  for (const listener of listeners) listener(current);
}

export function requestConfirm(options: ConfirmDialogOptions): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    queue.push({ ...options, resolve });
    if (queue.length === 1) emit();
  });
}

export function settleConfirm(confirmed: boolean) {
  const item = queue.shift();
  if (!item) return;
  item.resolve(confirmed);
  emit();
}

export function subscribeConfirm(listener: ConfirmListener): () => void {
  listeners.add(listener);
  listener(queue[0] ?? null);
  return () => {
    listeners.delete(listener);
  };
}
