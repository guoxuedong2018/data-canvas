export function canEdit(role: string) {
  return role === 'owner' || role === 'admin' || role === 'editor';
}

const id = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const ids = (value: unknown): value is string[] => Array.isArray(value) && value.every(id);

export function validCell(payload: Record<string, unknown>) {
  return id(payload.rowId) && id(payload.fieldId);
}

/** Only known event fields are relayed; callers cannot spoof project or actor IDs. */
export function relayPayload(
  type: string,
  payload: Record<string, unknown>,
  client: { projectId: string; userId: string; userName: string },
): Record<string, unknown> | null {
  let result: Record<string, unknown>;
  if (type === 'cell-update') {
    if (!validCell(payload)) return null;
    result = { rowId: payload.rowId, fieldId: payload.fieldId, value: payload.value };
  } else if (type === 'row-update') {
    if (typeof payload.action !== 'string') return null;
    result = { action: payload.action };
    if (payload.rowId !== undefined) {
      if (!id(payload.rowId)) return null;
      result.rowId = payload.rowId;
    }
    if (payload.rowIds !== undefined) {
      if (!ids(payload.rowIds)) return null;
      result.rowIds = payload.rowIds;
    }
  } else if (type === 'project-update') {
    if (typeof payload.action !== 'string') return null;
    result = { action: payload.action };
    if (payload.viewId !== undefined) {
      if (!id(payload.viewId)) return null;
      result.viewId = payload.viewId;
    }
    for (const key of ['visibleFields', 'fieldIds']) {
      if (payload[key] !== undefined) {
        if (!ids(payload[key])) return null;
        result[key] = payload[key];
      }
    }
  } else return null;
  return { ...result, projectId: client.projectId, userId: client.userId, userName: client.userName };
}
