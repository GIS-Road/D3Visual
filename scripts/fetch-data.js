#!/usr/bin/env node
/**
 * 世界银行 WDI 数据抓取脚本
 * 用法:
 *   node scripts/fetch-data.js                      默认 Top 12 经济体 2000-2024
 *   node scripts/fetch-data.js --top 20 --from 2010 --to 2024
 *   node scripts/fetch-data.js --countries USA,CHN,JPN --from 2000 --to 2024
 *
 * 数据全部来自世界银行公开 API，落盘时写入来源、指标代码、单位与抓取时间。
 * 运行时项目只读 data/gdp.json，不访问网络。
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const API = 'https://api.worldbank.org/v2';
const INDICATORS = {
  gdpCurrentUSD: 'NY.GDP.MKTP.CD',
  gdpPerCapitaUSD: 'NY.GDP.PCAP.CD',
  gdpPerCapitaPPP: 'NY.GDP.PCAP.PP.KD',
  gdpGrowth: 'NY.GDP.MKTP.KD.ZG',
  lifeExpectancy: 'SP.DYN.LE00.IN',
  population: 'SP.POP.TOTL'
};
const INDICATOR_UNITS = {
  gdpCurrentUSD: '美元（现价）',
  gdpPerCapitaUSD: '美元/人（现价）',
  gdpPerCapitaPPP: '国际元/人（不变价）',
  gdpGrowth: '%（年增长率，不变价）',
  lifeExpectancy: '岁',
  population: '人'
};
// Top 12 经济体（2024 年现价美元 GDP 排名附近的代表性经济体）
const DEFAULT_COUNTRIES = [
  'USA', 'CHN', 'DEU', 'JPN', 'IND', 'GBR',
  'FRA', 'ITA', 'RUS', 'CAN', 'BRA', 'KOR'
];
const COUNTRY_NAMES = {
  USA: '美国', CHN: '中国', DEU: '德国', JPN: '日本', IND: '印度', GBR: '英国',
  FRA: '法国', ITA: '意大利', RUS: '俄罗斯', CAN: '加拿大', BRA: '巴西', KOR: '韩国'
};

function parseArgs(argv) {
  const args = { top: 12, from: 2000, to: 2024, countries: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--top') args.top = parseInt(argv[++i], 10);
    else if (a === '--from') args.from = parseInt(argv[++i], 10);
    else if (a === '--to') args.to = parseInt(argv[++i], 10);
    else if (a === '--countries') args.countries = argv[++i].split(',').map(s => s.trim().toUpperCase());
  }
  return args;
}

function getJSON(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'D3Visual/1.0 (data fetch)' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return getJSON(res.headers.location).then(resolve, reject);
      }
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(new Error('JSON 解析失败: ' + url + ' -> ' + body.slice(0, 200))); }
      });
    }).on('error', reject);
  });
}

async function fetchIndicator(iso3, indicator, from, to) {
  const url = `${API}/country/${iso3}/indicator/${indicator}?format=json&date=${from}:${to}&per_page=1000`;
  const json = await getJSON(url);
  if (!Array.isArray(json) || json.length < 2 || !Array.isArray(json[1])) {
    throw new Error('接口返回异常: ' + url);
  }
  const rows = {};
  for (const row of json[1]) {
    if (row.value !== null && row.value !== undefined) rows[row.date] = row.value;
  }
  return { rows, meta: json[0] };
}

async function discoverTop(top, year) {
  const url = `${API}/country/all/indicator/NY.GDP.MKTP.CD?format=json&date=${year}:${year}&per_page=400`;
  const json = await getJSON(url);
  const rows = (json[1] || []).filter(r => r.value !== null && r.countryiso3code);
  rows.sort((a, b) => b.value - a.value);
  return rows.slice(0, top).map(r => r.countryiso3code);
}

// 并发池：避免串行握手超时，同时限制并发数保护 API
async function pool(tasks, limit) {
  const results = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]();
      process.stdout.write('.');
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

async function main() {
  const args = parseArgs(process.argv);
  let countries = args.countries || (args.top !== 12 ? await discoverTop(args.top, args.to) : DEFAULT_COUNTRIES);
  const years = [];
  for (let y = args.from; y <= args.to; y++) years.push(String(y));

  console.log(`抓取 ${countries.length} 个经济体 × ${years.length} 年 × ${Object.keys(INDICATORS).length} 指标...`);
  const data = { meta: {}, series: {} };

  const indEntries = Object.entries(INDICATORS);
  const tasks = [];
  for (const iso of countries) for (const [key, code] of indEntries) {
    tasks.push(() => fetchIndicator(iso, code, args.from, args.to));
  }
  const results = await pool(tasks, 8);
  console.log(' 请求完成');

  countries.forEach((iso, ci) => {
    const name = COUNTRY_NAMES[iso] || iso;
    const series = { name, iso3: iso };
    let lastUpdated = '';
    indEntries.forEach(([key], ki) => {
      const { rows, meta } = results[ci * indEntries.length + ki];
      series[key] = years.map(y => (y in rows ? rows[y] : null));
      if (meta.lastupdated) lastUpdated = meta.lastupdated;
    });
    data.series[iso] = series;
    data.meta[iso] = { indicatorLastUpdated: lastUpdated };
  });

  // 元信息：来源、指标代码、单位、口径
  data.meta.source = 'World Bank Open Data / World Development Indicators (WDI)';
  data.meta.sourceUrl = 'https://data.worldbank.org/indicator/NY.GDP.MKTP.CD';
  data.meta.api = API;
  data.meta.fetchedAt = new Date().toISOString();
  data.meta.years = years;
  data.meta.indicators = {};
  for (const [key, code] of Object.entries(INDICATORS)) {
    data.meta.indicators[key] = { code, unit: INDICATOR_UNITS[key] };
  }
  data.meta.note = '现价美元(CD)与不变价/PPP指标口径不同，禁止混用在同一帧序列；切换视图而非拼接。空值为 WDI 未提供该年数据。';

  // 校验：每个主体至少有一个非空 GDP 值
  for (const [iso, s] of Object.entries(data.series)) {
    if (!s.gdpCurrentUSD.some(v => v !== null)) throw new Error(`${iso} 无有效 GDP 数据`);
  }

  const outDir = path.join(__dirname, '..', 'data');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'gdp.json');
  fs.writeFileSync(outFile, JSON.stringify(data, null, 2), 'utf8');
  console.log(`\n已写入 ${outFile}`);
  console.log(`文件大小 ${(fs.statSync(outFile).size / 1024).toFixed(1)} KB`);
  console.log('2024 现价美元 GDP Top 排名（十亿美元）:');
  Object.values(data.series)
    .map(s => ({ name: s.name, v: s.gdpCurrentUSD[s.gdpCurrentUSD.length - 1] }))
    .filter(x => x.v !== null)
    .sort((a, b) => b.v - a.v)
    .forEach((x, i) => console.log(`  ${i + 1}. ${x.name} ${(x.v / 1e9).toFixed(0)}`));
}

main().catch(e => { console.error(e); process.exit(1); });
