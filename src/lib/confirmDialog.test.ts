import { describe, expect, it } from 'vitest';
import { requestConfirm, settleConfirm, subscribeConfirm } from './confirmDialog';

describe('confirmDialog queue', () => {
  it('queues non-blocking confirmations sequentially and settles promises in FIFO order', async () => {
    const seen: Array<string | null> = [];
    const unsubscribe = subscribeConfirm((current) => {
      seen.push(current?.title ?? null);
    });

    const first = requestConfirm({ title: '删除字段', description: '确认删除？', destructive: true });
    const second = requestConfirm({ title: '移除成员', description: '确认移除？' });

    expect(seen).toEqual([null, '删除字段']);

    settleConfirm(true);
    await expect(first).resolves.toBe(true);
    expect(seen).toEqual([null, '删除字段', '移除成员']);

    settleConfirm(false);
    await expect(second).resolves.toBe(false);
    expect(seen).toEqual([null, '删除字段', '移除成员', null]);

    unsubscribe();
  });
});
