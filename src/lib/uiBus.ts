type UiEvent = { type: 'close-history-drawer' };

const channel = typeof window !== 'undefined' ? new BroadcastChannel('ui') : null;

export const uiBus = {
  closeHistoryDrawer() {
    channel?.postMessage({ type: 'close-history-drawer' } satisfies UiEvent);
  },
};

export type { UiEvent };
