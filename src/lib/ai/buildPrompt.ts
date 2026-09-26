// 千机 AI 编程助手 — Prompt 组装器（服务端）
// 设计：分块 Markdown 结构，userIntent 放最后（Lost-in-the-middle）
import type { AiContextPayload } from './types';

const FIELD_TYPE_LABELS: Record<string, string> = {
  text: '文本字段',
  markdown: 'Markdown文本字段',
  number: '数字字段',
  'single-select': '单选字段',
  'multi-select': '多选字段',
  url: 'URL链接字段',
  image: '图片字段',
  images: '多图字段',
  attachment: '附件字段',
  json: 'JSON字段',
  date: '日期字段',
};

function labelOf(t: string): string {
  return FIELD_TYPE_LABELS[t] || t;
}

/**
 * 将上下文 + 用户意图组装成最终送给 LLM 的提问文本。
 * 系统提示词由后端（/api/ai/code-assist）统一注入，这里仅提供"上下文 + 用户意图"。
 */
export function buildAiPrompt(context: AiContextPayload, userIntent: string): string {
  const sections: string[] = [];

  // 场景说明
  if (context.scene === 'workflow') {
    sections.push(`## 场景\n工作流脚本（return {"outputs": {...}}），当前工作流：${context.subjectName}`);
  } else {
    sections.push(`## 场景\n字段计算脚本（return {"result": ...}），当前字段：${context.subjectName}`);
  }

  // 输入变量
  if (context.inputVars.length > 0) {
    const lines = context.inputVars.map((v) => {
      const acc =
        v.accessor === 'highlights'
          ? `（**读 highlights**：input["${v.name}"] 是 highlights 数组，元素形如 {id,startOffset,endOffset,exact,type?,style?}）`
          : '';
      return `- \`${v.name}\` ← ${v.fieldName}（${labelOf(v.fieldType)}）${acc}`;
    });
    sections.push(`## 输入变量\n${lines.join('\n')}`);

    // 同名旁路 metadata：建议 main(input, meta) 双参签名读取（如 highlights）
    sections.push(
      `## 元数据通道（可选）\n` +
        `若需读取上述变量的高亮等元数据，请将 main 签名写为 \`def main(input, meta)\`，` +
        `通过 \`meta.get("变量名", {}).get("highlights", [])\` 取用；` +
        `meta 的每个变量值是该字段 cell.metadata 的完整 dict。` +
        `老签名 \`def main(input)\` 仍兼容（不消费 meta 即可）。`,
    );
  }

  // 兜底提示：无变量 + 无代码 = 0-1 写脚本模式，告知模型自行设计入参
  if (context.inputVars.length === 0 && !context.currentCode?.trim()) {
    sections.push(
      `## 提示\n用户未关联任何现有代码或输入变量。请根据用户意图自行设计输入变量（通过 \`input.get("变量名")\` 读取），无需参考任何现有约束，从零实现完整的 main(input) 函数。`,
    );
  }

  // 输出契约
  if (context.output.kind === 'field') {
    const acc = context.output.outputAccessor ?? 'value';
    if (acc === 'highlights') {
      sections.push(
        `## 输出\n返回 \`{"result": null, "metadata": {"highlights": [...]}}\`，highlights 数组每项必含 \`{id, startOffset, endOffset, exact}\`，可选 \`type: "highlight"|"textColor"\` 与 \`style: {backgroundColor?, color?}\`。\n目标字段类型：${labelOf(context.output.fieldType)}（仅写高亮，不修改 cell 值）`,
      );
    } else if (acc === 'both') {
      sections.push(
        `## 输出\n返回 \`{"result": <value>, "metadata": {"highlights": [...]}}\`，同时写 cell 值与 highlights 元数据。highlights 元素 \`{id, startOffset, endOffset, exact, type?, style?}\`。\n目标字段类型：${labelOf(context.output.fieldType)}`,
      );
    } else {
      sections.push(`## 输出\n返回 \`{"result": <value>}\`，目标字段类型：${labelOf(context.output.fieldType)}`);
    }
  } else {
    if (context.output.outputNames.length > 0) {
      const lines = context.output.outputNames.map((n) => `- \`${n}\``);
      sections.push(`## 输出\n返回 \`{"outputs": {...}}\`，必须包含以下输出键：\n${lines.join('\n')}`);
    } else {
      sections.push(`## 输出\n返回 \`{"outputs": {...}}\`，输出键由你根据用户意图自行设计`);
    }
  }

  // 当前代码
  if (context.currentCode?.trim()) {
    sections.push(`## 当前代码\n\`\`\`python\n${context.currentCode.trim()}\n\`\`\``);
  }

  // 用户意图（最后）
  sections.push(`## 用户意图\n${userIntent.trim()}`);

  return sections.join('\n\n');
}
