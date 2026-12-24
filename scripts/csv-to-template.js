#!/usr/bin/env node
/**
 * 将 data/gdp-world-all-1970-2024.csv（世界银行 WDI 现价美元 GDP 全量数据）
 * 转换为 D3Visual 可直接导入的模板数据：templates/gdp-1970-2024.json
 *
 * - 现价 GDP 通道逐值来自该 CSV（唯一数据源，不改写数值）
 * - 保留全部独立国家（entity_type=country），排除地区聚合（WLD/EAS 等），避免与国家混排重复计数
 * - 气泡视图的 3 个配套通道（人均GDP PPP / 预期寿命 / 人口）取自同源 WDI 全量文件
 * - 严格满足 D3Visual 数据契约：years × series × channels，数组长度对齐，缺失填 null
 *
 * 用法：node scripts/csv-to-template.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const readJSON = p => JSON.parse(read(p));

/** RFC4180 CSV 解析：支持引号内逗号、双引号转义、CRLF、BOM */
function parseCSV(text) {
  const rows = [];
  let row = [], cur = '', q = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') { cur += '"'; i++; }
        else q = false;
      } else cur += c;
    } else {
      if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
  }
  if (cur || row.length) { row.push(cur.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

/** 主要国家/经济体中文显示名（其余保留 WDI 英文原名，不做臆测翻译） */
const NAME_ZH = {
  USA: '美国', CHN: '中国', JPN: '日本', DEU: '德国', IND: '印度', GBR: '英国', FRA: '法国',
  ITA: '意大利', RUS: '俄罗斯', CAN: '加拿大', BRA: '巴西', KOR: '韩国', AUS: '澳大利亚',
  ESP: '西班牙', MEX: '墨西哥', IDN: '印度尼西亚', TUR: '土耳其', SAU: '沙特阿拉伯',
  ZAF: '南非', EGY: '埃及', ARG: '阿根廷', THA: '泰国', VNM: '越南', POL: '波兰',
  NLD: '荷兰', BEL: '比利时', SWE: '瑞典', CHE: '瑞士', NOR: '挪威', DNK: '丹麦',
  FIN: '芬兰', AUT: '奥地利', PRT: '葡萄牙', IRL: '爱尔兰', GRC: '希腊', CZE: '捷克',
  HUN: '匈牙利', ROU: '罗马尼亚', BGR: '保加利亚', HRV: '克罗地亚', SVK: '斯洛伐克',
  SVN: '斯洛文尼亚', LTU: '立陶宛', LVA: '拉脱维亚', EST: '爱沙尼亚', LUX: '卢森堡',
  ISL: '冰岛', UKR: '乌克兰', BLR: '白俄罗斯', KAZ: '哈萨克斯坦', UZB: '乌兹别克斯坦',
  ISR: '以色列', ARE: '阿联酋', QAT: '卡塔尔', KWT: '科威特', IRN: '伊朗', IRQ: '伊拉克',
  MAR: '摩洛哥', DZA: '阿尔及利亚', TUN: '突尼斯', LBY: '利比亚', NGA: '尼日利亚',
  KEN: '肯尼亚', ETH: '埃塞俄比亚', GHA: '加纳', TZA: '坦桑尼亚', UGA: '乌干达',
  CIV: '科特迪瓦', SEN: '塞内加尔', CMR: '喀麦隆', COD: '刚果（金）', COG: '刚果（布）',
  AGO: '安哥拉', MLI: '马里', BFA: '布基纳法索', NER: '尼日尔', TCD: '乍得',
  PAK: '巴基斯坦', BGD: '孟加拉国', LKA: '斯里兰卡', NPL: '尼泊尔', AFG: '阿富汗',
  PHL: '菲律宾', MYS: '马来西亚', SGP: '新加坡', BRN: '文莱', KHM: '柬埔寨',
  LAO: '老挝', MMR: '缅甸', PNG: '巴布亚新几内亚', NZL: '新西兰',
  CHL: '智利', COL: '哥伦比亚', PER: '秘鲁', VEN: '委内瑞拉', ECU: '厄瓜多尔',
  BOL: '玻利维亚', PRY: '巴拉圭', URY: '乌拉圭', CRI: '哥斯达黎加', PAN: '巴拿马',
  CUB: '古巴', DOM: '多米尼加', GTM: '危地马拉', HND: '洪都拉斯', SLV: '萨尔瓦多',
  JAM: '牙买加', HTI: '海地', TTO: '特立尼达和多巴哥',
  TWN: '中国台湾', HKG: '中国香港', MAC: '中国澳门'
};

// 1) 解析 CSV
const rows = parseCSV(read('data/gdp-world-all-1970-2024.csv'));
const header = rows[0];
const idx = Object.fromEntries(header.map((h, i) => [h, i]));
const years = [...new Set(rows.slice(1).map(r => r[idx.year]))].sort();
const gdp = new Map();      // iso|year -> value
const countryMeta = new Map(); // iso -> { name, type }
for (const r of rows.slice(1)) {
  const iso = r[idx.iso3], type = r[idx.entity_type], year = r[idx.year];
  if (!iso || !year) continue;
  countryMeta.set(iso, { name: r[idx.country_name_en], type });
  const v = r[idx.gdp_current_usd];
  if (v !== '' && v !== null && v !== undefined) gdp.set(`${iso}|${year}`, Number(v));
}

// 2) 解析配套 WDI 全量通道
const helperFiles = {
  gdpPerCapitaPPP: '_wb_all_NY.GDP.PCAP.PP.KD.json',
  lifeExpectancy: '_wb_all_SP.DYN.LE00.IN.json',
  population: '_wb_all_SP.POP.TOTL.json'
};
const helpers = {};
let lastUpdated = '';
for (const [key, file] of Object.entries(helperFiles)) {
  const j = readJSON(`data/${file}`);
  if (j[0].lastupdated) lastUpdated = j[0].lastupdated;
  const m = new Map();
  for (const r of j[1]) {
    if (r.value === null || r.value === undefined || !r.countryiso3code) continue;
    m.set(`${r.countryiso3code}|${r.date}`, r.value);
  }
  helpers[key] = m;
}

// 3) 组装 series：仅保留独立国家（排除地区聚合），每个主体 4 通道长度 = years.length
const series = {};
let kept = 0, skippedAgg = 0;
for (const [iso, info] of countryMeta) {
  if (info.type !== 'country') { skippedAgg++; continue; }
  const chans = {
    gdpCurrentUSD: years.map(y => gdp.get(`${iso}|${y}`) ?? null),
    gdpPerCapitaPPP: years.map(y => helpers.gdpPerCapitaPPP.get(`${iso}|${y}`) ?? null),
    lifeExpectancy: years.map(y => helpers.lifeExpectancy.get(`${iso}|${y}`) ?? null),
    population: years.map(y => helpers.population.get(`${iso}|${y}`) ?? null)
  };
  // 剔除 4 个通道全空的主体
  if (!Object.values(chans).some(arr => arr.some(v => v !== null))) continue;
  series[iso] = { name: NAME_ZH[iso] || info.name, channels: chans };
  kept++;
}

const ch = (code, unit, label, format) => ({
  code, unit, label, format, sourceUrl: `https://data.worldbank.org/indicator/${code}`
});

const template = {
  meta: {
    title: '世界各国 GDP 排名变化 · 1970—2024 · D3Visual',
    subtitle: `世界银行 WDI · 现价美元 · ${kept} 个经济体 · ${years[0]}—${years.at(-1)}`,
    source: 'World Bank Open Data / World Development Indicators (WDI)',
    sourceUrl: 'https://data.worldbank.org/',
    api: 'https://api.worldbank.org/v2',
    note: '现价美元 GDP 总量含通胀与汇率变动；气泡 X=人均GDP(PPP,2017国际元不变价)、Y=预期寿命、大小=人口，四个指标口径各自独立，不可跨视图相减。颜色按末帧现价美元 GDP 排名锁定。',
    channels: {
      gdpCurrentUSD: ch('NY.GDP.MKTP.CD', '美元（现价）', '现价GDP', 'usd'),
      gdpPerCapitaPPP: ch('NY.GDP.PCAP.PP.KD', '国际元/人（不变价）', '人均GDP(PPP)', 'number'),
      lifeExpectancy: ch('SP.DYN.LE00.IN', '岁', '预期寿命', 'number'),
      population: ch('SP.POP.TOTL', '人', '人口', 'people')
    },
    views: {
      race: {
        channel: 'gdpCurrentUSD', title: '各国 GDP 排名变化（1970—2024）',
        subtitle: '世界银行 WDI · NY.GDP.MKTP.CD', axisLabel: 'GDP（现价美元）'
      },
      bubble: {
        x: 'gdpPerCapitaPPP', y: 'lifeExpectancy', size: 'population',
        title: '人均 GDP 与预期寿命 · 动态气泡', subtitle: '气泡大小 = 人口 · 世界银行 WDI'
      }
    },
    notes: [
      `数据来源：世界银行 WDI · 指标 NY.GDP.MKTP.CD（美元现价）· ${years[0]}—${years.at(-1)} · ${kept} 个独立经济体（已排除地区聚合）`,
      '注：帧间线性插值仅为动画过渡、非统计值；颜色按末帧排名锁定主体，不随名次变化'
    ],
    years,
    fetchedAt: new Date().toISOString(),
    lastUpdated
  },
  series
};

// 4) 契约自检
const problems = [];
for (const [iso, s] of Object.entries(series)) {
  for (const [k, arr] of Object.entries(s.channels)) {
    if (!Array.isArray(arr) || arr.length !== years.length) problems.push(`${iso}.${k} 长度不符`);
  }
}
if (problems.length) throw new Error('契约校验失败: ' + problems.slice(0, 5).join('; '));

const out = path.join(root, 'templates', 'gdp-1970-2024.json');
fs.writeFileSync(out, JSON.stringify(template, null, 2), 'utf8');
console.log(`生成 ${path.relative(root, out)}`);
console.log(`  ${kept} 个独立经济体 × ${years.length} 年 (${years[0]}—${years.at(-1)}) × 4 通道`);
console.log(`  排除地区聚合 ${skippedAgg} 个 | 文件大小 ${(fs.statSync(out).size / 1024).toFixed(1)} KB`);
console.log(`  WDI lastupdated: ${lastUpdated}`);
console.log('  核验 2024 现价GDP: 美国', (gdp.get('USA|2024') / 1e12).toFixed(3), '万亿 | 中国', (gdp.get('CHN|2024') / 1e12).toFixed(3), '万亿');
