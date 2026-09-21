// Prototype Data Canvas plugin for deepseek-harness (DC_P2_00 co-deploy spike, not product code).
//
// It registers two read-only tools. Both call the Data Canvas API through the address in
// `apiBase` with the scoped token found in `tokenFile`. The token is re-read on every call, so
// the gateway can rotate it without restarting the runtime. The plugin never touches the
// database or upload directories and contains no hard-coded host names.
//
// Resolution: '@deepseek-ai/dsh-tools' comes from the dsh installation the runtime image pins
// (0.1.5-rc.2). The package manifest is plugin.package.json, copied to package.json in the image.
import { readFile } from 'node:fs/promises';
import { defineTool } from '@deepseek-ai/dsh-tools';

export const name = 'datacanvas-spike';
export const inject = ['tools'];

const render = (_args, value) => [{ type: 'text', text: JSON.stringify(value) }];

export function apply(ctx, config = {}) {
  const apiBase = typeof config.apiBase === 'string' ? config.apiBase.replace(/\/+$/, '') : '';
  const tokenFile = typeof config.tokenFile === 'string' ? config.tokenFile : '';
  if (!apiBase || !tokenFile) throw new Error('datacanvas-spike: config.apiBase and config.tokenFile are required');

  async function get(path, signal) {
    let token;
    try {
      token = (await readFile(tokenFile, 'utf8')).trim();
    } catch {
      throw new Error('Data Canvas scoped token is not provisioned; the user has to sign in through the agent gateway first');
    }
    const res = await fetch(`${apiBase}${path}`, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, signal });
    const text = await res.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 2000) }; }
    if (!res.ok) {
      const code = body?.error?.code || body?.error || 'request_failed';
      throw new Error(`Data Canvas API ${res.status} ${typeof code === 'string' ? code : JSON.stringify(code)}`);
    }
    return body;
  }

  ctx.tools.register(defineTool({
    name: 'dc_get_project',
    description: 'Read one Data Canvas project, including its field definitions, through the scoped Data Canvas API.',
    parameters: {
      projectId: { type: 'string', required: true, description: 'Data Canvas project id' },
    },
    output: { schema: { type: 'json' }, render },
    async execute(args, exec) {
      return get(`/v1/projects/${encodeURIComponent(args.projectId)}`, exec.signal);
    },
  }));

  ctx.tools.register(defineTool({
    name: 'dc_query_rows',
    description: 'Read the fields and rows of one Data Canvas project through the scoped Data Canvas API. The token decides which projects and how many rows are readable.',
    parameters: {
      projectId: { type: 'string', required: true, description: 'Data Canvas project id' },
    },
    output: { schema: { type: 'json' }, render },
    async execute(args, exec) {
      return get(`/v1/projects/${encodeURIComponent(args.projectId)}/data`, exec.signal);
    },
  }));
}
