// 千机 — 字段名 → 合法 Python 标识符
// 中文先转拼音，再走 ASCII 规整逻辑
import { pinyin } from 'pinyin-pro';

/**
 * DJB2 哈希 → 4位十六进制后缀，用于截断后保持唯一性。
 * 相同输入始终产生相同结果（确定性），极低碰撞概率（65536 种可能）。
 */
function djb2Suffix(str: string): string {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  }
  return ((h >>> 0) & 0xffff).toString(16).padStart(4, '0');
}

// 拼音展开后的最大字符数（超过则截断 + 追加 _XXXX 哈希后缀）
// 20个汉字 ≈ 80字符拼音，控制在 32 以内兼顾可读与简洁
const MAX_IDENTIFIER_LEN = 32;

/**
 * 把任意字段名转为合法、可读的 Python 变量名。
 * - 中文 → 拼音（不带声调，下划线分隔）
 * - 非 \w 字符 → 下划线
 * - 数字/下划线开头 → 去除
 * - 超长（> MAX_IDENTIFIER_LEN）→ 截断到最近下划线边界 + _XXXX 哈希后缀
 * - 全空 → 'var'
 * - 全部小写
 *
 * 不在此处处理唯一性冲突，由调用方维护 usedNames 集合。
 */
export function toSafeIdentifier(input: string): string {
  if (!input) return 'var';

  // 1. 中文 → 拼音（不带声调，下划线分隔）
  // pinyin-pro 对非中文字符默认透传
  let s: string;
  try {
    s = pinyin(input, { toneType: 'none', separator: '_', nonZh: 'consecutive' });
  } catch {
    s = input;
  }

  // 2. 非 \w 字符 → 下划线
  s = s.replace(/[^\w]/g, '_');

  // 3. 合并连续下划线
  s = s.replace(/_+/g, '_');

  // 4. 去掉数字/下划线开头
  s = s.replace(/^[0-9_]+/, '');

  // 5. 去掉首尾下划线
  s = s.replace(/^_+|_+$/g, '');

  // 6. 全部小写
  s = s.toLowerCase();

  // 7. 截断超长标识符：保留前缀 + 追加 _XXXX 哈希后缀
  //    例："二十个汉字字段名" → "er_shi_ge_han_zi_zi_duan_ming_..." → "er_shi_ge_han_zi_z_a3f1"
  if (s.length > MAX_IDENTIFIER_LEN) {
    const hash = djb2Suffix(input);
    const limit = MAX_IDENTIFIER_LEN - 5; // "_XXXX" 占 5 位
    let prefix = s.slice(0, limit);
    // 在下划线边界截断（若后半段存在下划线则更整洁）
    const lastUnder = prefix.lastIndexOf('_');
    if (lastUnder > Math.floor(limit / 2)) {
      prefix = prefix.slice(0, lastUnder);
    }
    s = `${prefix}_${hash}`;
  }

  return s || 'var';
}

/** 在 usedNames 集合中分配一个唯一变量名（冲突追加序号） */
export function uniqueIdentifier(base: string, used: Set<string>): string {
  if (!used.has(base)) return base;
  let i = 2;
  while (used.has(`${base}${i}`)) i++;
  return `${base}${i}`;
}
