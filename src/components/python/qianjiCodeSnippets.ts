// 千机 Python 代码片段（Snippets）库
// 当前仅服务于工作流场景（返回 {outputs: {...}}）。字段级 Python 返回 {result}，结构差异较大，不混用。
// 设计文档：docs/features/CODE_EDITOR_UPGRADE_DESIGN.md §Phase 2.10

export type SnippetScene = 'workflow';
export type SnippetCategory = '基础模板' | 'EvaChat' | 'AI 调用' | '数据处理';

export interface CodeSnippet {
  id: string;
  label: string;
  description: string;
  category: SnippetCategory;
  scenes: SnippetScene[];
  code: string;
}

export const QIANJI_CODE_SNIPPETS: CodeSnippet[] = [
  // ─── 基础模板 ────────────────────────────────────
  {
    id: 'workflow-basic',
    label: '工作流多输出',
    description: '返回 outputs 字典',
    category: '基础模板',
    scenes: ['workflow'],
    code: `from typing import Dict, Any

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    a = input.get("a", "")
    b = input.get("b", "")
    return {
        "outputs": {
            "merged": f"{a}-{b}",
        }
    }
`,
  },

  // ─── 数据处理 ────────────────────────────────────
  {
    id: 'data-merge',
    label: '多字段合并',
    description: '将姓名/年龄/城市合并为摘要',
    category: '数据处理',
    scenes: ['workflow'],
    code: `from typing import Dict, Any

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    name = str(input.get("name", "")).strip()
    age  = str(input.get("age",  "")).strip()
    city = str(input.get("city", "")).strip()

    summary    = f"{name}，{age}岁，来自{city}" if name else "（未填写）"
    char_count = str(len(summary))
    greeting   = f"你好，{name}！欢迎来自{city}的您。" if name else "你好，陌生人！"

    return {
        "outputs": {
            "summary":    summary,
            "char_count": char_count,
            "greeting":   greeting,
        }
    }
`,
  },
  {
    id: 'data-clean',
    label: '数据清洗',
    description: '去空格、统一大小写、规范化标签',
    category: '数据处理',
    scenes: ['workflow'],
    code: `from typing import Dict, Any
import re

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    raw_title = str(input.get("raw_title", ""))
    raw_tags  = str(input.get("raw_tags",  ""))

    clean_title = raw_title.strip().title()
    tags = [t.strip().lower() for t in re.split(r"[,，\\s]+", raw_tags) if t.strip()]
    clean_tags = " ".join(f"#{t}" for t in sorted(set(tags)))

    return {
        "outputs": {
            "clean_title": clean_title,
            "clean_tags":  clean_tags,
        }
    }
`,
  },
  {
    id: 'data-calc',
    label: '数值计算',
    description: '四则运算 + 大小比较',
    category: '数据处理',
    scenes: ['workflow'],
    code: `from typing import Dict, Any

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    try:
        a = float(str(input.get("num_a", "0")).strip() or "0")
        b = float(str(input.get("num_b", "0")).strip() or "0")
    except ValueError:
        return {"outputs": {"sum_result": "输入非数值"}}

    return {
        "outputs": {
            "sum_result": str(a + b),
            "product":    str(a * b),
        }
    }
`,
  },

  // ─── EvaChat ─────────────────────────────────────
  {
    id: 'evachat-basic',
    label: 'EvaChat 基础角色',
    description: '返回 user / assistant / session_id',
    category: 'EvaChat',
    scenes: ['workflow'],
    code: `from typing import Dict, Any
import json
import uuid

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    user_msg = str(input.get("user_input", "")).strip()
    session_id = input.get("session_id") or str(uuid.uuid4())

    return {
        "outputs": {
            "user":          user_msg,
            "assistant":     f"已收到：{user_msg}",
            "session_id":    session_id,
        }
    }
`,
  },
  {
    id: 'evachat-history',
    label: 'EvaChat 多轮历史',
    description: '使用 session_history 拼接上下文',
    category: 'EvaChat',
    scenes: ['workflow'],
    code: `from typing import Dict, Any
import json

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    user_msg = str(input.get("user_input", "")).strip()
    history  = input.get("session_history") or []

    # history 是 [{"role": "user"|"assistant", "content": "..."}, ...]
    ctx = "\\n".join(f"{m['role']}: {m['content']}" for m in history[-10:])
    reply = f"基于历史 {len(history)} 条回复：{user_msg}"

    return {
        "outputs": {
            "user":      user_msg,
            "assistant": reply,
        }
    }
`,
  },

  // ─── AI 调用 ─────────────────────────────────────
  {
    id: 'ai-deepseek',
    label: 'DeepSeek 调用',
    description: '通过 OpenAI 兼容接口调用 DeepSeek',
    category: 'AI 调用',
    scenes: ['workflow'],
    code: `from typing import Dict, Any
import json
import urllib.request

_timeout = 120  # 长任务超时（秒）

def main(input: Dict[str, Any]) -> Dict[str, Any]:
    prompt = str(input.get("prompt", "")).strip()
    api_key = str(input.get("api_key", "")).strip()
    if not prompt or not api_key:
        return {"outputs": {"answer": "缺少 prompt 或 api_key"}}

    body = json.dumps({
        "model": "deepseek-chat",
        "messages": [{"role": "user", "content": prompt}],
        "stream": False,
    }).encode("utf-8")

    req = urllib.request.Request(
        "https://api.deepseek.com/chat/completions",
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
    )
    with urllib.request.urlopen(req, timeout=_timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    answer = data["choices"][0]["message"]["content"]
    return {"outputs": {"answer": answer}}
`,
  },
];

export function getSnippetsByScene(scene: SnippetScene): CodeSnippet[] {
  return QIANJI_CODE_SNIPPETS.filter((s) => s.scenes.includes(scene));
}

export function groupSnippetsByCategory(snippets: CodeSnippet[]): Record<SnippetCategory, CodeSnippet[]> {
  const out: Partial<Record<SnippetCategory, CodeSnippet[]>> = {};
  for (const s of snippets) {
    if (!out[s.category]) out[s.category] = [];
    out[s.category]!.push(s);
  }
  return out as Record<SnippetCategory, CodeSnippet[]>;
}
