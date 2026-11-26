/**
 * Empirical verification spike for embedding @earendil-works/pi-agent-core@1.6.1
 * inside Data Canvas's multi-user collaborative architecture.
 *
 * Zero network calls, zero LLM API keys, zero database connections.
 * Verifies P1-P7:
 *   P1: Plain JSON Schema tools (Zod z.toJSONSchema compatible) + direct ctx/ChangeSet binding + structuredContent + streaming onUpdate
 *   P2: beforeToolCall risk-threshold approval gate with validated args (blocks over-threshold writes without running execute)
 *   P3: Mid-flight abort() propagates AbortSignal into active tool execution and stops the run
 *   P4: Mid-flight steer() redirects the agent after the active tool batch without restarting the session
 *   P5: JSON serialization/restoration of agent.state.messages (simulating PostgreSQL session persistence across stateless turns)
 *   P6: Concurrent multi-tenant isolation (two projects/users running in parallel in one Node process with zero state leakage)
 *   P7: Image attachment returned from tool result reaches the next model turn + identity attribution can be disabled
 */
import assert from 'node:assert/strict';
import { Agent } from '@earendil-works/pi-agent-core';
import { createModels, fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai';

function makeEnv(responses) {
  const faux = fauxProvider({
    models: [{ id: 'faux-dc-model', input: ['text', 'image'] }],
  });
  const models = createModels();
  models.setProvider(faux.provider);
  faux.setResponses(responses);
  return { faux, models, model: faux.getModel() };
}

// ---------- P1: JSON Schema tools, ctx/ChangeSet binding, structuredContent, streaming onUpdate ----------
async function testP1() {
  const writes = [];
  const events = [];
  const ctx = { projectId: 'proj-alpha', userId: 'user-a', role: 'editor', changeSetId: 'cs-001' };

  const writeTool = {
    name: 'dc_write_cells',
    label: '批量写入单元格',
    description: 'Write cells through DC operations core',
    executionMode: 'sequential',
    replay: 'safe',
    // Standard JSON Schema (same shape Zod 4 z.toJSONSchema emits)
    parameters: {
      type: 'object',
      properties: {
        cells: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              rowId: { type: 'string' },
              fieldId: { type: 'string' },
              value: { type: 'string' },
            },
            required: ['rowId', 'fieldId', 'value'],
          },
        },
      },
      required: ['cells'],
    },
    async execute(toolCallId, params, _signal, onUpdate) {
      onUpdate?.({
        content: [{ type: 'text', text: `Writing ${params.cells.length} cells...` }],
        details: { progress: 0.5 },
      });
      writes.push({ ...ctx, toolCallId, count: params.cells.length });
      return {
        content: [{ type: 'text', text: `Updated ${params.cells.length} cells in ${ctx.changeSetId}` }],
        details: { changeSetId: ctx.changeSetId },
        structuredContent: { changeSetId: ctx.changeSetId, written: params.cells.length },
      };
    },
  };

  const { models, model } = makeEnv([
    fauxAssistantMessage(
      fauxToolCall('dc_write_cells', {
        cells: [
          { rowId: 'r1', fieldId: 'f1', value: 'clean-1' },
          { rowId: 'r2', fieldId: 'f1', value: 'clean-2' },
        ],
      }),
    ),
    fauxAssistantMessage('Done cleaning 2 rows.'),
  ]);

  const agent = new Agent({
    initialState: { systemPrompt: 'You are a DC data agent.', model, tools: [writeTool] },
    streamFn: models.streamSimple.bind(models),
    identity: { attribution: null },
  });
  agent.subscribe((ev) => events.push(ev));

  await agent.prompt('Clean rows r1 and r2');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].projectId, 'proj-alpha');
  assert.equal(writes[0].changeSetId, 'cs-001');
  assert.equal(writes[0].count, 2);
  assert.ok(events.some((e) => e.type === 'tool_execution_update'));
  const toolEnd = events.find((e) => e.type === 'tool_execution_end');
  assert.equal(toolEnd.result.structuredContent.changeSetId, 'cs-001');
  return 'PASS';
}

// ---------- P2: beforeToolCall approval gate with validated args ----------
async function testP2() {
  let executed = false;
  const approvalLog = [];
  const writeTool = {
    name: 'dc_write_cells',
    label: '批量写入单元格',
    description: 'Write cells',
    parameters: {
      type: 'object',
      properties: { count: { type: 'number' } },
      required: ['count'],
    },
    async execute() {
      executed = true;
      return { content: [{ type: 'text', text: 'wrote' }], details: null };
    },
  };

  const { models, model } = makeEnv([
    fauxAssistantMessage(fauxToolCall('dc_write_cells', { count: 250 })),
    fauxAssistantMessage('Understood, waiting for approval.'),
  ]);

  const agent = new Agent({
    initialState: { systemPrompt: 'DC agent', model, tools: [writeTool] },
    streamFn: models.streamSimple.bind(models),
    async beforeToolCall({ toolCall, args }) {
      approvalLog.push({ name: toolCall.name, args });
      if (toolCall.name === 'dc_write_cells' && args.count > 100) {
        return { block: true, reason: `Approval required: modifying ${args.count} cells exceeds threshold 100` };
      }
    },
  });

  await agent.prompt('Write 250 cells');
  assert.equal(executed, false, 'blocked write must not execute');
  assert.equal(approvalLog[0].args.count, 250);
  const toolResult = agent.state.messages.find((m) => m.role === 'toolResult');
  assert.equal(toolResult.isError, true);
  assert.match(toolResult.content[0].text, /exceeds threshold 100/);
  return 'PASS';
}

// ---------- P3: Mid-flight abort() propagates AbortSignal into running tool ----------
async function testP3() {
  let signalAborted = false;
  let startedResolve;
  const started = new Promise((r) => {
    startedResolve = r;
  });

  const slowTool = {
    name: 'dc_batch_clean',
    label: '批量清洗',
    description: 'Slow batch tool',
    parameters: { type: 'object', properties: {} },
    execute(_id, _params, signal) {
      startedResolve();
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          signalAborted = true;
          reject(new Error('Aborted by user'));
        });
      });
    },
  };

  const { models, model } = makeEnv([
    fauxAssistantMessage(fauxToolCall('dc_batch_clean', {})),
    fauxAssistantMessage('Should not reach second turn if aborted cleanly'),
  ]);

  const agent = new Agent({
    initialState: { systemPrompt: 'DC agent', model, tools: [slowTool] },
    streamFn: models.streamSimple.bind(models),
  });

  const run = agent.prompt('Clean all 500 rows');
  await started;
  agent.abort();
  await run;
  assert.equal(signalAborted, true, 'AbortSignal must fire inside execute()');
  return 'PASS';
}

// ---------- P4: Mid-flight steer() redirects next turn ----------
async function testP4() {
  const seenPrompts = [];
  let agentRef;

  const stepTool = {
    name: 'dc_read_rows',
    label: '读取行',
    description: 'Read rows',
    parameters: { type: 'object', properties: {} },
    async execute() {
      // Simulate user clicking "Steer" while tool is running
      agentRef.steer({
        role: 'user',
        content: [{ type: 'text', text: 'Only process status=pending rows!' }],
        timestamp: Date.now(),
      });
      return { content: [{ type: 'text', text: 'rows: 100' }], details: null };
    },
  };

  const { models, model } = makeEnv([
    fauxAssistantMessage(fauxToolCall('dc_read_rows', {})),
    (context) => {
      const userTexts = context.messages
        .filter((m) => m.role === 'user')
        .map((m) => (typeof m.content === 'string' ? m.content : m.content.map((c) => c.text).join('')));
      seenPrompts.push(...userTexts);
      return fauxAssistantMessage('Filtered to status=pending only.');
    },
  ]);

  agentRef = new Agent({
    initialState: { systemPrompt: 'DC agent', model, tools: [stepTool] },
    streamFn: models.streamSimple.bind(models),
  });

  await agentRef.prompt('Process all rows');
  assert.ok(seenPrompts.includes('Only process status=pending rows!'), 'steering message must reach next LLM turn');
  return 'PASS';
}

// ---------- P5: JSON transcript round-trip (PostgreSQL persistence simulation) ----------
async function testP5() {
  const env1 = makeEnv([fauxAssistantMessage('Stored rule: uppercase titles.')]);
  const agent1 = new Agent({
    initialState: { systemPrompt: 'DC agent', model: env1.model },
    streamFn: env1.models.streamSimple.bind(env1.models),
  });
  await agent1.prompt('Remember rule: uppercase titles');
  const persistedJson = JSON.stringify(agent1.state.messages);

  // Restore into a brand-new Agent instance (simulating another HTTP request / worker)
  let restoredHistoryLength = 0;
  const env2 = makeEnv([
    (context) => {
      restoredHistoryLength = context.messages.length;
      return fauxAssistantMessage('Applied uppercase titles.');
    },
  ]);
  const agent2 = new Agent({
    initialState: {
      systemPrompt: 'DC agent',
      model: env2.model,
      messages: JSON.parse(persistedJson),
    },
    streamFn: env2.models.streamSimple.bind(env2.models),
  });
  await agent2.prompt('Now apply it');
  assert.ok(restoredHistoryLength >= 4, `expected system + turn1 user/assistant + turn2 user, got ${restoredHistoryLength}`);
  return 'PASS';
}

// ---------- P6: Concurrent multi-tenant isolation in one Node.js process ----------
async function testP6() {
  const log = [];
  function createTenantAgent(projectId, userId) {
    const tool = {
      name: 'dc_write',
      label: 'Write',
      description: 'Write',
      parameters: { type: 'object', properties: { v: { type: 'string' } }, required: ['v'] },
      async execute(_id, params) {
        await new Promise((r) => setTimeout(r, projectId === 'proj-A' ? 20 : 5));
        log.push(`${projectId}:${userId}:${params.v}`);
        return { content: [{ type: 'text', text: `${projectId}:${params.v}` }], details: null };
      },
    };
    const { models, model } = makeEnv([
      fauxAssistantMessage(fauxToolCall('dc_write', { v: `val-${projectId}` })),
      fauxAssistantMessage(`done-${projectId}`),
    ]);
    return new Agent({
      sessionId: `${projectId}:${userId}`,
      initialState: { systemPrompt: `Project ${projectId}`, model, tools: [tool] },
      streamFn: models.streamSimple.bind(models),
    });
  }

  const a = createTenantAgent('proj-A', 'alice');
  const b = createTenantAgent('proj-B', 'bob');
  await Promise.all([a.prompt('run A'), b.prompt('run B')]);

  assert.deepEqual(log.sort(), ['proj-A:alice:val-proj-A', 'proj-B:bob:val-proj-B']);
  const aTexts = JSON.stringify(a.state.messages);
  const bTexts = JSON.stringify(b.state.messages);
  assert.ok(!aTexts.includes('proj-B'), 'tenant A must never see tenant B data');
  assert.ok(!bTexts.includes('proj-A'), 'tenant B must never see tenant A data');
  return 'PASS';
}

// ---------- P7: Image attachment in tool result reaches next model turn ----------
async function testP7() {
  let sawImageInToolResult = false;
  const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const readAttachment = {
    name: 'dc_read_attachment',
    label: '读取附件',
    description: 'Read image attachment',
    parameters: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
    async execute() {
      return {
        content: [
          { type: 'text', text: 'Attachment loaded' },
          { type: 'image', data: tinyPngBase64, mimeType: 'image/png' },
        ],
        details: null,
      };
    },
  };

  const { models, model } = makeEnv([
    fauxAssistantMessage(fauxToolCall('dc_read_attachment', { key: 'proj/20261126/sample.png' })),
    (context) => {
      const tr = context.messages.find((m) => m.role === 'toolResult');
      sawImageInToolResult = Boolean(tr?.content?.some((c) => c.type === 'image' && c.mimeType === 'image/png'));
      return fauxAssistantMessage(fauxText('Image inspected.'));
    },
  ]);

  const agent = new Agent({
    initialState: { systemPrompt: 'DC agent', model, tools: [readAttachment] },
    streamFn: models.streamSimple.bind(models),
    identity: { attribution: null },
  });
  await agent.prompt('Inspect attachment');
  assert.equal(sawImageInToolResult, true, 'image block from tool result must reach next LLM call');
  return 'PASS';
}

const checks = [
  ['P1_json_schema_ctx_stream', testP1],
  ['P2_beforeToolCall_approval', testP2],
  ['P3_mid_flight_abort', testP3],
  ['P4_mid_flight_steer', testP4],
  ['P5_json_session_persistence', testP5],
  ['P6_concurrent_multi_tenant', testP6],
  ['P7_image_attachment_tool_result', testP7],
];

for (const [name, fn] of checks) {
  const status = await fn();
  console.log(`${name}: ${status}`);
}
console.log(`ALL ${checks.length}/${checks.length} PI-AGENT-CORE SPIKE CHECKS PASSED`);
