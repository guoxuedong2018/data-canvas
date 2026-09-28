/**
 * 从 Python 代码自动解析工作流接口（输入/输出变量名）。
 *
 * - 输入：匹配 input.get("xxx") / input.get('xxx')
 * - 输出 A：匹配 "outputs": { ... } 块内的顶层 key
 * - 输出 B：匹配 _out(key=value, ...) 辅助调用的顶层 keyword 参数名
 *
 * 与按钮字段配置解耦：工作流只声明接口，变量到字段的映射在按钮字段属性里完成。
 */
export function parseWorkflowInterface(code: string): { inputs: string[]; outputs: string[] } {
  const inputs: string[] = [];
  const outputs: string[] = [];

  const inputPattern = /input\.get\(\s*["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = inputPattern.exec(code)) !== null) {
    if (!inputs.includes(m[1])) inputs.push(m[1]);
  }

  // 策略 A："outputs": { ... } 块内顶层 key
  const outputsBlockPattern = /"outputs"\s*:\s*\{([^}]+)\}/g;
  let ob: RegExpExecArray | null;
  while ((ob = outputsBlockPattern.exec(code)) !== null) {
    const keyPattern = /["']([^"']+)["']\s*:/g;
    while ((m = keyPattern.exec(ob[1])) !== null) {
      if (!outputs.includes(m[1])) outputs.push(m[1]);
    }
  }

  // 策略 B：_out(key=value, ...) 顶层 keyword 参数名
  const outCallRegex = /\b_out\(/g;
  let outMatch: RegExpExecArray | null;
  while ((outMatch = outCallRegex.exec(code)) !== null) {
    const lineStart = code.lastIndexOf('\n', outMatch.index) + 1;
    if (code.slice(lineStart, outMatch.index).trimStart().startsWith('def ')) continue;

    let depth = 1;
    let pos = outMatch.index + outMatch[0].length;
    while (pos < code.length && depth > 0) {
      if (code[pos] === '(') depth++;
      else if (code[pos] === ')') depth--;
      pos++;
    }
    const argsStr = code.slice(outMatch.index + outMatch[0].length, pos - 1);

    let flat = '';
    let d = 0;
    for (const ch of argsStr) {
      if (ch === '(' || ch === '[' || ch === '{') {
        d++;
        flat += ' ';
        continue;
      }
      if (ch === ')' || ch === ']' || ch === '}') {
        d--;
        flat += ' ';
        continue;
      }
      flat += d > 0 ? ' ' : ch;
    }

    const kwPat = /\b(\w+)\s*=(?!=)/g;
    let kw: RegExpExecArray | null;
    while ((kw = kwPat.exec(flat)) !== null) {
      if (!outputs.includes(kw[1])) outputs.push(kw[1]);
    }
  }

  return { inputs, outputs };
}
