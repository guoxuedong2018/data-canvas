// 千机 AI 编程助手 — 公共类型定义
// 设计文档：docs/features/CODE_EDITOR_UPGRADE_DESIGN.md §Phase 2.14

/** AI 助手使用场景 */
export type AiScene = 'field' | 'workflow';

/** 上下文中的"已绑定变量"——前端编辑器中的输入变量 */
export interface AiContextVariable {
  name: string;
  fieldId: string;
  fieldName: string;
  fieldType: string;
  /** 读取方式：'value' 读 cell 值（默认）；'highlights' 读 cell.metadata.highlights */
  accessor?: 'value' | 'highlights';
}

/** 上下文中的"可被 #mention 的字段"——用户可引用的全部字段 */
export interface AiContextMentionableField {
  id: string;
  name: string;
  type: string;
}

/** 输出契约：字段场景输出单值，工作流场景输出多个 outputs */
export type AiOutputContract =
  | {
      kind: 'field';
      fieldType: string;
      /** 输出去向：'value'（默认）/ 'highlights' / 'both'；仅 markdown 字段可选 highlights/both */
      outputAccessor?: 'value' | 'highlights' | 'both';
    }
  | { kind: 'workflow'; outputNames: string[] };

/** 前端发给 /api/ai/code-assist 的统一上下文负载 */
export interface AiContextPayload {
  scene: AiScene;
  /** 当前编辑对象的展示名（字段名 / 工作流名），用于 prompt 中"当前编辑对象" */
  subjectName: string;
  /** 已绑定的输入变量 */
  inputVars: AiContextVariable[];
  /** 输出契约 */
  output: AiOutputContract;
  /** 当前代码（可选，关联开关关闭时为空） */
  currentCode?: string;
}

/** API 请求体 */
export interface AiCodeAssistRequest {
  context: AiContextPayload;
  /** 用户输入的需求描述（已替换 #字段名 → 变量名后） */
  userIntent: string;
  /** 同一会话内的多轮上下文 key（前端 ephemeral） */
  sessionId: string;
}
