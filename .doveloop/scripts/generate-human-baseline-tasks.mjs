#!/usr/bin/env node
// Generates the human-work baseline task kits (DC_P2_00_DESIGN_BASELINE, acceptance F2).
// Output: <FRS package of DC_P2_00_DESIGN_BASELINE>/baseline/tasks/{extraction,cleaning,classification}/
// Everything is deterministic (fixed seeds). Images are rendered from HTML with local Chrome
// through the DevTools protocol; pass --skip-images to generate only the text files.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { prng } from './lib/stats.mjs';
import { launchChrome, openPage, sleep } from './lib/cdp.mjs';
import { resolveFeatureDir } from './lib/feature-dir.mjs';

const ROOT = process.cwd();
const OUT = join(ROOT, resolveFeatureDir('DC_P2_00_DESIGN_BASELINE', ROOT), 'baseline/tasks');
const skipImages = process.argv.includes('--skip-images');
const pick = (rand, list) => list[Math.floor(rand() * list.length)];
const csv = (rows) => `${rows.map((r) => r.map((v) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n')}\n`;
const id = (prefix, n) => `${prefix}-${String(n).padStart(3, '0')}`;

// ------------------------------------------------------------ extraction ---
function extraction() {
  const rand = prng(101);
  const brands = ['山川食品', '青禾农场', '北岸乳业', '南溪茶业', '远山调味', '晨光烘焙'];
  const products = ['原味酸奶', '高山绿茶', '手工挂面', '低糖饼干', '有机大米', '香辣酱'];
  const units = [['g', '克'], ['kg', '千克'], ['ml', '毫升'], ['L', '升']];
  const provinces = ['浙江', '四川', '云南', '黑龙江', '山东', '福建'];
  const rows = [];
  for (let i = 1; i <= 30; i++) {
    const brand = pick(rand, brands);
    const product = pick(rand, products);
    const [unitCode, unitCn] = pick(rand, units);
    const amount = unitCode === 'kg' || unitCode === 'L' ? pick(rand, [1, 2, 2.5, 5]) : pick(rand, [100, 250, 380, 500, 750]);
    const y = 2026; const m = 1 + Math.floor(rand() * 8); const d = 1 + Math.floor(rand() * 28);
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dateStyle = Math.floor(rand() * 3);
    const dateText = dateStyle === 0 ? iso : dateStyle === 1 ? `${y}年${m}月${d}日` : `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    const shelfDays = pick(rand, [30, 90, 180, 365, 540]);
    const shelfText = shelfDays % 30 === 0 && shelfDays < 365 ? `${shelfDays / 30}个月` : shelfDays === 365 ? '12个月' : `${shelfDays}天`;
    const price = Math.round((5 + rand() * 95) * 10) / 10;
    const priceText = rand() < 0.5 ? `¥${price.toFixed(2)}` : `${price}元`;
    const province = pick(rand, provinces);
    const missingDate = rand() < 0.1;
    const layout = Math.floor(rand() * 3);
    rows.push({
      id: id('EX', i), brand, product, amount, unitCode, unitCn, iso: missingDate ? '' : iso, dateText: missingDate ? '' : dateText,
      shelfDays, shelfText, price: price.toFixed(2), priceText, province, layout,
      note: missingDate ? '标签上没有生产日期' : '',
    });
  }
  return rows;
}

function labelHtml(r) {
  const palettes = [['#f4efe6', '#3d2b1f'], ['#e9f2ec', '#1f3d2b'], ['#eef0f7', '#1f2a3d']];
  const [bg, fg] = palettes[r.layout];
  const lines = [
    ['品名', `${r.brand}·${r.product}`],
    ['净含量', `${r.amount}${r.layout === 1 ? r.unitCn : r.unitCode}`],
    ['生产日期', r.dateText || null],
    ['保质期', r.shelfText],
    ['产地', `${r.province}省`],
  ].filter(([, v]) => v !== null);
  const body = r.layout === 2
    ? `<table>${lines.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`
    : lines.map(([k, v]) => `<div class="l"><b>${k}：</b>${v}</div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;width:640px;height:400px;display:flex;align-items:center;justify-content:center;background:#d9d9d9;font-family:"PingFang SC","Hiragino Sans GB",sans-serif}
    .card{width:560px;height:320px;box-sizing:border-box;padding:28px 34px;background:${bg};color:${fg};border-radius:${r.layout === 1 ? 4 : 18}px;transform:rotate(${r.layout === 0 ? -1.5 : r.layout === 1 ? 1 : 0}deg)}
    h1{margin:0 0 14px;font-size:30px;letter-spacing:2px}.l{font-size:20px;line-height:1.7}
    table{font-size:20px;border-collapse:collapse}td{padding:4px 18px 4px 0;border-bottom:1px solid rgba(0,0,0,.15)}
    .price{position:absolute;right:70px;bottom:78px;font-size:34px;font-weight:700}.code{position:absolute;left:70px;bottom:52px;font-size:13px;opacity:.55}
  </style></head><body><div class="card"><h1>${r.brand}</h1>${body}</div><div class="price">${r.priceText}</div><div class="code">${r.id} · 批号 ${r.id.slice(-3)}${r.layout}7</div></body></html>`;
}

// -------------------------------------------------------------- cleaning ---
function cleaning() {
  const rand = prng(202);
  const names = ['星河科技', '蓝鲸物流', '禾丰农业', '远航贸易', '明德教育', '瑞康医疗', '云帆软件', '德信建材'];
  const suffixRaw = ['有限公司', '有限责任公司', '（有限公司）', ' Co., Ltd.', '有限公司 ', '股份有限公司'];
  const cities = [['浙江', '杭州'], ['广东', '深圳'], ['四川', '成都'], ['江苏', '南京'], ['湖北', '武汉'], ['北京', '北京']];
  const streets = ['文三路', '深南大道', '天府大道', '中山路', '珞喻路', '长安街'];
  const cnDigits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const rows = [];
  for (let i = 1; i <= 100; i++) {
    const base = pick(rand, names);
    const suffix = pick(rand, suffixRaw);
    const isStock = suffix.includes('股份');
    const cleanName = `${base}${isStock ? '股份有限公司' : '有限公司'}`;
    const rawName = (rand() < 0.3 ? ` ${base} ` : base).replace(/科技/, rand() < 0.2 ? '科 技' : '科技') + suffix;
    const mobile = `1${pick(rand, ['38', '39', '58', '86'])}${String(Math.floor(rand() * 1e8)).padStart(8, '0')}`;
    const phoneStyle = Math.floor(rand() * 4);
    const rawPhone = phoneStyle === 0 ? mobile : phoneStyle === 1 ? `${mobile.slice(0, 3)} ${mobile.slice(3, 7)} ${mobile.slice(7)}` : phoneStyle === 2 ? `+86-${mobile}` : `（+86）${mobile.slice(0, 3)}-${mobile.slice(3, 7)}-${mobile.slice(7)}`;
    const [province, city] = pick(rand, cities);
    const no = 1 + Math.floor(rand() * 999);
    const addrStyle = Math.floor(rand() * 3);
    const street = pick(rand, streets);
    const rawAddr = addrStyle === 0 ? `${province}${province === city ? '' : '省'}${city}市${street}${no}号` : addrStyle === 1 ? `${city}${street}${no}号` : `${city}市  ${street} ${no} 号`;
    const yuan = Math.floor(rand() * 9000) + 100; const jiao = Math.floor(rand() * 10);
    const amount = `${yuan}.${jiao}0`;
    const amountStyle = Math.floor(rand() * 4);
    const cnYuan = (() => {
      const units = ['千', '百', '十', ''];
      const digits = String(yuan).padStart(4, '0').split('').map(Number);
      let outStr = ''; let pendingZero = false;
      digits.forEach((dg, idx) => {
        if (dg === 0) { if (outStr) pendingZero = true; return; }
        if (pendingZero) { outStr += '零'; pendingZero = false; }
        outStr += `${dg === 1 && units[idx] === '十' && !outStr ? '' : cnDigits[dg]}${units[idx]}`;
      });
      return outStr;
    })();
    const rawAmount = amountStyle === 0 ? `${yuan.toLocaleString('en-US')}.${jiao}元` : amountStyle === 1 ? `¥${yuan}.${jiao}0` : amountStyle === 2 ? `${yuan}.${jiao} RMB` : `人民币${cnYuan}元${jiao ? `${cnDigits[jiao]}角` : '整'}`;
    rows.push({ id: id('CL', i), rawName, rawPhone, rawAddr, rawAmount, cleanName, cleanPhone: `+86-${mobile}`, province, city, amount, amountStyle });
  }
  return rows;
}

// -------------------------------------------------------- classification ---
function classification() {
  const rand = prng(303);
  const templates = [
    { cat: '物流', mood: '负面', tags: ['延迟'], texts: ['下单一周了还没发货，物流信息一直不更新', '快递比承诺时间晚到了三天，很影响使用', '配送员没打电话就放在门口了，差点丢了'] },
    { cat: '质量', mood: '负面', tags: ['破损', '退款'], texts: ['收到的时候外包装破了，里面也有裂痕，申请退款', '用了两天就坏了，要求退货退款', '瓶子漏液，整个箱子都湿了'] },
    { cat: '价格', mood: '中性', tags: [], texts: ['和上个月比贵了不少，想问问是不是调价了', '同样的东西别家便宜五块钱', '优惠券用不了，价格没有显示折扣'] },
    { cat: '客服', mood: '负面', tags: ['账号问题'], texts: ['账号被锁了，找客服半天没人回复', '客服一直让我重复描述问题，效率太低', '改绑手机号收不到验证码，客服也解决不了'] },
    { cat: '功能建议', mood: '中性', tags: ['功能缺失'], texts: ['希望能支持批量导出订单', '建议增加按日期筛选的功能', '要是能保存常用地址就好了'] },
    { cat: '质量', mood: '正面', tags: ['好评'], texts: ['质量很好，和描述的一样，会回购', '做工很扎实，包装也很用心', '味道不错，家里人都喜欢'] },
    { cat: '物流', mood: '正面', tags: ['好评'], texts: ['第二天就到了，速度很快', '快递小哥很负责，送货上门', '包装严实，一点没压坏'] },
    { cat: '其他', mood: '中性', tags: [], texts: ['请问发票怎么开', '想咨询一下企业采购的流程', '这个活动什么时候结束'] },
  ];
  const tails = ['', '。', '！', '，谢谢', '，麻烦尽快处理', ''];
  const rows = [];
  for (let i = 1; i <= 100; i++) {
    const t = pick(rand, templates);
    const text = `${pick(rand, t.texts)}${pick(rand, tails)}`;
    const extraRefund = t.cat === '物流' && t.mood === '负面' && rand() < 0.25;
    rows.push({ id: id('CF', i), text: extraRefund ? `${text}，不行就退款吧` : text, cat: t.cat, mood: t.mood, tags: extraRefund ? [...t.tags, '退款'] : t.tags });
  }
  return rows;
}

// ---------------------------------------------------------------- write ---
const RULES = {
  extraction: `# 抽取规则：商品标签

从“标签图片”中读取信息，填写以下字段。无法从图片确认的内容留空，并在“备注”写明原因，不要猜测。

| 字段 | 规则 | 示例 |
| --- | --- | --- |
| 品牌 | 标签标题中的品牌名，不含商品名 | 山川食品 |
| 净含量数值 | 只填数字 | 500 |
| 净含量单位 | 统一为 g、kg、ml、L 之一；“克”写 g，“千克”写 kg，“毫升”写 ml，“升”写 L | g |
| 生产日期 | 统一为 YYYY-MM-DD；日/月/年格式要换算 | 2026-03-05 |
| 保质期天数 | 统一换算为天；1 个月按 30 天，12 个月按 365 天 | 180 |
| 价格元 | 两位小数，不带货币符号 | 12.50 |
| 产地省份 | 省份名称，不带“省”字 | 浙江 |
`,
  cleaning: `# 清洗规则：客户资料

根据原始列填写规范列。

| 字段 | 规则 | 示例 |
| --- | --- | --- |
| 公司名称规范 | 去掉首尾与中间多余空格；“有限责任公司”“（有限公司）”“Co., Ltd.”统一为“有限公司”；“股份有限公司”保持不变 | 星河科技有限公司 |
| 联系电话规范 | 手机号统一为 +86- 加 11 位数字，去掉空格、括号与连字符 | +86-13800138000 |
| 省份 | 地址中的省份；直辖市填城市名；地址未写省份时按城市补全 | 浙江 |
| 城市 | 城市名，不带“市”字 | 杭州 |
| 金额元 | 两位小数，不带千分位与货币单位；中文大写与“角”需换算 | 1234.50 |
`,
  classification: `# 打标规则：用户反馈

阅读“反馈内容”，填写以下字段。

| 字段 | 取值 | 规则 |
| --- | --- | --- |
| 主类别 | 物流、质量、价格、客服、功能建议、其他 | 选反馈主要针对的一项 |
| 情绪 | 正面、中性、负面 | 抱怨或要求补救为负面；咨询与建议为中性 |
| 标签 | 退款、破损、延迟、好评、功能缺失、账号问题 | 可多选，也可为空；只在内容明确提到时打标 |
`,
};

function writeTask(name, files) {
  const dir = join(OUT, name);
  mkdirSync(dir, { recursive: true });
  for (const [file, content] of Object.entries(files)) writeFileSync(join(dir, file), content);
  return dir;
}

const ex = extraction();
const exFields = [['编号', 'text'], ['标签图片', 'image'], ['品牌', 'text'], ['净含量数值', 'number'], ['净含量单位', 'single-select'], ['生产日期', 'text'], ['保质期天数', 'number'], ['价格元', 'number'], ['产地省份', 'single-select'], ['备注', 'text']];
writeTask('extraction', {
  'rule.md': RULES.extraction,
  'fields.json': `${JSON.stringify({ fields: exFields.map(([name, type]) => ({ name, type })), imageColumn: '标签图片', imageFilePattern: 'images/{编号}.png' }, null, 2)}\n`,
  'dataset.csv': csv([exFields.map((f) => f[0]), ...ex.map((r) => [r.id, `images/${r.id}.png`, '', '', '', '', '', '', '', ''])]),
  'golden.csv': csv([exFields.map((f) => f[0]), ...ex.map((r) => [r.id, `images/${r.id}.png`, r.brand, r.amount, r.unitCode, r.iso, r.shelfDays, r.price, r.province, r.note])]),
});
const cl = cleaning();
const clHead = ['编号', '公司名称原始', '联系电话原始', '地址原始', '金额原始', '公司名称规范', '联系电话规范', '省份', '城市', '金额元'];
writeTask('cleaning', {
  'rule.md': RULES.cleaning,
  'fields.json': `${JSON.stringify({ fields: clHead.map((name) => ({ name, type: name === '金额元' ? 'number' : 'text' })) }, null, 2)}\n`,
  'dataset.csv': csv([clHead, ...cl.map((r) => [r.id, r.rawName, r.rawPhone, r.rawAddr, r.rawAmount, '', '', '', '', ''])]),
  'golden.csv': csv([clHead, ...cl.map((r) => [r.id, r.rawName, r.rawPhone, r.rawAddr, r.rawAmount, r.cleanName, r.cleanPhone, r.province, r.city, r.amount])]),
});
const cf = classification();
const cfHead = ['编号', '反馈内容', '主类别', '情绪', '标签'];
writeTask('classification', {
  'rule.md': RULES.classification,
  'fields.json': `${JSON.stringify({ fields: [{ name: '编号', type: 'text' }, { name: '反馈内容', type: 'text' }, { name: '主类别', type: 'single-select', options: ['物流', '质量', '价格', '客服', '功能建议', '其他'] }, { name: '情绪', type: 'single-select', options: ['正面', '中性', '负面'] }, { name: '标签', type: 'multi-select', options: ['退款', '破损', '延迟', '好评', '功能缺失', '账号问题'] }] }, null, 2)}\n`,
  'dataset.csv': csv([cfHead, ...cf.map((r) => [r.id, r.text, '', '', ''])]),
  'golden.csv': csv([cfHead, ...cf.map((r) => [r.id, r.text, r.cat, r.mood, r.tags.join('|')])]),
});
writeFileSync(join(OUT, 'timing-template.csv'), csv([['参与者', '任务', '批次', '计时行数', '开始时间', '结束时间', '暂停秒数', '复核发现的错误数', '查看非结构化内容秒数（可选）', '操作步数（可选，按录屏统计）', '备注'], ['P1', 'extraction', '1', '25', '2026-09-20T10:00:00+08:00', '2026-09-20T10:31:00+08:00', '120', '2', '', '', '示例行，正式记录前删除']]));

let imageCount = 0;
if (!skipImages) {
  const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!existsSync(chromePath)) throw new Error(`Chrome not found: ${chromePath}`);
  const chrome = await launchChrome({ chromePath, port: 9444, width: 640, height: 400 });
  try {
    const page = await openPage(chrome.port);
    await page.send('Page.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 400, deviceScaleFactor: 1, mobile: false });
    mkdirSync(join(OUT, 'extraction/images'), { recursive: true });
    for (const r of ex) {
      await page.send('Page.navigate', { url: `data:text/html;charset=utf-8,${encodeURIComponent(labelHtml(r))}` });
      await sleep(250);
      const shot = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 640, height: 400, scale: 1 } });
      writeFileSync(join(OUT, 'extraction/images', `${r.id}.png`), Buffer.from(shot.data, 'base64'));
      imageCount++;
    }
    page.close();
  } finally { await chrome.close(); }
}
console.log(JSON.stringify({ extraction: ex.length, cleaning: cl.length, classification: cf.length, images: imageCount, out: OUT }));
