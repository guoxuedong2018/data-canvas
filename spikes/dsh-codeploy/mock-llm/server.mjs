// Offline stand-in for the DeepSeek chat completions endpoint (DC_P2_00 co-deploy spike).
// It never calls a real model. A user message of the form
//   SPIKE <tool_name> <json arguments>
// makes it answer with exactly one call to that tool; once the tool result is in the
// conversation it answers with plain text. Requests without tools (for example session
// titles) get a short text answer. Every request is summarised in memory and served at
// GET /__log so the check script can read what the runtime sent, including tool results.
import http from 'node:http';

const PORT = Number(process.env.MOCK_LLM_PORT || 9000);
const log = [];
let seq = 0;

const textOf = (content) => {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((p) => (typeof p === 'string' ? p : p?.text ?? '')).join('');
  return '';
};

function plan(body) {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const toolNames = (body.tools || []).map((t) => t?.function?.name).filter(Boolean);
  let directiveIndex = -1;
  let directive = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'user') continue;
    const m = /SPIKE\s+([a-z_][a-z0-9_]*)\s+(\{[^\n]*\})/.exec(textOf(messages[i].content));
    if (m) { directiveIndex = i; directive = { tool: m[1], args: m[2] }; break; }
  }
  const after = directiveIndex >= 0 ? messages.slice(directiveIndex + 1) : [];
  const toolResults = after.filter((m) => m.role === 'tool').map((m) => textOf(m.content).slice(0, 8000));
  if (!toolNames.length || !directive) return { kind: 'text', text: 'spike', toolNames, directive, toolResults };
  if (toolResults.length) return { kind: 'text', text: `spike-done ${directive.tool}`, toolNames, directive, toolResults };
  if (!toolNames.includes(directive.tool)) return { kind: 'text', text: `spike-tool-not-visible ${directive.tool}`, toolNames, directive, toolResults };
  return { kind: 'tool', toolNames, directive, toolResults };
}

function sse(res, chunks) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-request-id': `mock-${seq}` });
  for (const c of chunks) res.write(`data: ${JSON.stringify(c)}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
}

function respond(res, body, p) {
  const id = `mock-${seq}`;
  const created = Math.floor(Date.now() / 1000);
  const model = body.model || 'mock';
  const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 };
  const base = { id, object: 'chat.completion.chunk', created, model };
  if (p.kind === 'tool') {
    const call = { index: 0, id: `call_${seq}`, type: 'function', function: { name: p.directive.tool, arguments: p.directive.args } };
    if (body.stream === false) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id, object: 'chat.completion', created, model, choices: [{ index: 0, message: { role: 'assistant', content: null, tool_calls: [call] }, finish_reason: 'tool_calls' }], usage }));
      return;
    }
    sse(res, [
      { ...base, choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [call] }, finish_reason: null }] },
      { ...base, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], usage },
    ]);
    return;
  }
  if (body.stream === false) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id, object: 'chat.completion', created, model, choices: [{ index: 0, message: { role: 'assistant', content: p.text }, finish_reason: 'stop' }], usage }));
    return;
  }
  sse(res, [
    { ...base, choices: [{ index: 0, delta: { role: 'assistant', content: p.text }, finish_reason: null }] },
    { ...base, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage },
  ]);
}

http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/__log') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(log));
    return;
  }
  if (req.method === 'GET' && req.url === '/__health') { res.writeHead(200); res.end('ok'); return; }
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    seq += 1;
    if (req.method !== 'POST' || !req.url.endsWith('/chat/completions')) {
      log.push({ seq, at: new Date().toISOString(), method: req.method, path: req.url, unsupported: true });
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'mock-llm only implements POST /chat/completions' } }));
      return;
    }
    let body = {};
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* keep empty */ }
    const p = plan(body);
    log.push({
      seq,
      at: new Date().toISOString(),
      path: req.url,
      model: body.model,
      stream: body.stream !== false,
      authorizationPresent: Boolean(req.headers.authorization),
      messageRoles: (body.messages || []).map((m) => m.role),
      toolCount: p.toolNames.length,
      dataCanvasTools: p.toolNames.filter((n) => n.startsWith('dc_')),
      directive: p.directive,
      toolResults: p.toolResults,
      answered: p.kind === 'tool' ? `tool:${p.directive.tool}` : `text:${p.text}`,
    });
    respond(res, body, p);
  });
}).listen(PORT, '0.0.0.0', () => console.log(JSON.stringify({ event: 'mock-llm-listening', port: PORT })));
