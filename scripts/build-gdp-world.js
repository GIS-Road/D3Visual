#!/usr/bin/env node
/**
 * 由世界银行 WDI 官方 API 原始响应生成两份真实数据交付物：
 *   1. data/gdp-world-all-1970-2024.csv —— 全部经济体 1970—2024 现价美元 GDP（含地区聚合标记）
 *   2. data/gdp-1970-2024.json          —— 符合 D3Visual 契约的 20 个主要经济体可视化数据（4 通道）
 *
 * 原始响应由 scripts/fetch-gdp-world.sh 从 https://api.worldbank.org/v2 下载到 data/_wb_*.json
 * 数据来源：World Bank Open Data / World Development Indicators (WDI)
 * 运行：node scripts/build-gdp-world.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
const readJSON = f => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
const write = (f, s) => fs.writeFileSync(path.join(dataDir, f), s, 'utf8');

const YEARS = Array.from({ length: 2024 - 1970 + 1 }, (_, i) => String(1970 + i));

const NAME_ZH = {
  USA: '美国', CHN: '中国', JPN: '日本', DEU: '德国', IND: '印度', GBR: '英国',
  FRA: '法国', ITA: '意大利', RUS: '俄罗斯', CAN: '加拿大', BRA: '巴西', KOR: '韩国',
  AUS: '澳大利亚', ESP: '西班牙', MEX: '墨西哥', IDN: '印度尼西亚', TUR: '土耳其',
  SAU: '沙特阿拉伯', ZAF: '南非', EGY: '埃及', WLD: '世界'
};
const MAJOR = Object.keys(NAME_ZH).filter(k => k !== 'WLD');

const cd = readJSON('_wb_gdp_cd.json');
const countries = readJSON('_wb_countries.json');
const meta = cd[0];
const lastUpdated = meta.lastupdated;
const fetchedAt = new Date().toISOString();

// 国家/地区元数据
const countryInfo = {};
for (const c of countries[1]) {
  countryInfo[c.id] = {
    name: c.name,
    isAggregate: c.region.id === 'NA',
    region: c.region.value
  };
}

// 1) 构建全量 CSV：iso3, 英文名, 类型, 年份, GDP(现价美元)
const byCountryYear = new Map();
for (const r of cd[1]) {
  if (r.value === null || r.value === undefined) continue;
  const code = r.countryiso3code;
  if (!code) continue;
  byCountryYear.set(`${code}|${r.date}`, r.value);
}

const csvLines = ['iso3,country_name_en,entity_type,year,gdp_current_usd'];
const allCodes = [...new Set(cd[1].filter(r => r.countryiso3code).map(r => r.countryiso3code))].sort();
for (const code of allCodes) {
  const info = countryInfo[code] || { name: code, isAggregate: false };
  const type = info.isAggregate ? 'aggregate' : 'country';
  const en = `"${String(info.name).replace(/"/g, '""')}"`;
  for (const y of YEARS) {
    const v = byCountryYear.get(`${code}|${y}`);
    if (v !== undefined) csvLines.push(`${code},${en},${type},${y},${v}`);
  }
}
write('gdp-world-all-1970-2024.csv', '\uFEFF' + csvLines.join('\n') + '\n');

// 2) 构建 D3Visual 契约 JSON（20 个主要经济体 × 4 通道）
const helperFiles = {
  gdpPerCapitaPPP: '_wb_NY.GDP.PCAP.PP.KD.json',
  lifeExpectancy: '_wb_SP.DYN.LE00.IN.json',
  population: '_wb_SP.POP.TOTL.json'
};
const helperRows = {};
for (const [key, file] of Object.entries(helperFiles)) {
  const j = readJSON(file);
  const map = {};
  for (const r of j[1]) {
    if (r.value === null || r.value === undefined) continue;
    const key2 = `${r.countryiso3code}|${r.date}`;
    map[key2] = r.value;
  }
  helperRows[key] = map;
}

const series = {};
for (const iso of MAJOR) {
  series[iso] = {
    name: NAME_ZH[iso],
    channels: {
      gdpCurrentUSD: YEARS.map(y => byCountryYear.get(`${iso}|${y}`) ?? null),
      gdpPerCapitaPPP: YEARS.map(y => helperRows.gdpPerCapitaPPP[`${iso}|${y}`] ?? null),
      lifeExpectancy: YEARS.map(y => helperRows.lifeExpectancy[`${iso}|${y}`] ?? null),
      population: YEARS.map(y => helperRows.population[`${iso}|${y}`] ?? null)
    }
  };
}

const dataset = {
  meta: {
    title: '世界各国 GDP 排名变化 · 1970—2024',
    subtitle: `世界银行 WDI · 现价美元 · 20 个主要经济体 · 数据更新 ${lastUpdated}`,
    source: 'World Bank Open Data / World Development Indicators (WDI)',
    sourceUrl: 'https://data.worldbank.org/',
    api: 'https://api.worldbank.org/v2',
    note: 'GDP 为现价美元（未剔除通胀，跨年比较含价格与汇率变动）；气泡 X=人均GDP(PPP,2017国际元不变价)、Y=预期寿命、大小=人口。四个指标口径独立，不可跨视图相减。',
    channels: {
      gdpCurrentUSD: {
        code: 'NY.GDP.MKTP.CD', unit: '美元（现价）', label: '现价GDP', format: 'usd',
        sourceUrl: 'https://data.worldbank.org/indicator/NY.GDP.MKTP.CD'
      },
      gdpPerCapitaPPP: {
        code: 'NY.GDP.PCAP.PP.KD', unit: '国际元/人（2017不变价）', label: '人均GDP(PPP)', format: 'number',
        sourceUrl: 'https://data.worldbank.org/indicator/NY.GDP.PCAP.PP.KD'
      },
      lifeExpectancy: {
        code: 'SP.DYN.LE00.IN', unit: '岁', label: '预期寿命', format: 'number',
        sourceUrl: 'https://data.worldbank.org/indicator/SP.DYN.LE00.IN'
      },
      population: {
        code: 'SP.POP.TOTL', unit: '人', label: '人口', format: 'people',
        sourceUrl: 'https://data.worldbank.org/indicator/SP.POP.TOTL'
      }
    },
    views: {
      race: {
        channel: 'gdpCurrentUSD', title: '各国 GDP 排名变化（1970—2024）',
        subtitle: '世界银行 WDI · NY.GDP.MKTP.CD', axisLabel: 'GDP（现价美元）'
      },
      bubble: {
        x: 'gdpPerCapitaPPP', y: 'lifeExpectancy', size: 'population',
        title: '人均 GDP(PPP) 与预期寿命 · 动态气泡',
        subtitle: '气泡大小 = 人口 · 世界银行 WDI'
      }
    },
    notes: [
      '数据来源：世界银行 WDI 官方 API（api.worldbank.org/v2），lastupdated=' + lastUpdated + '；全量 259 个经济体见 gdp-world-all-1970-2024.csv。',
      '现价美元 GDP 未剔除通胀与汇率波动；帧间线性插值仅为动画过渡、非统计值；颜色按末帧排名锁定主体。'
    ],
    years: YEARS,
    fetchedAt,
    lastUpdated
  },
  series
};
write('gdp-1970-2024.json', JSON.stringify(dataset, null, 2));

// 3) 输出核验摘要
const fmt = v => (v / 1e12).toFixed(3) + ' 万亿';
console.log('=== 数据核验摘要 ===');
console.log('CSV 行数（含表头）:', csvLines.length, '| 经济体数:', allCodes.length, '| 年份:', YEARS[0], '-', YEARS.at(-1));
console.log('WDI lastupdated:', lastUpdated, '| fetchedAt:', fetchedAt);
for (const iso of ['WLD', 'USA', 'CHN', 'JPN', 'DEU', 'IND']) {
  const v70 = byCountryYear.get(`${iso}|1970`);
  const v24 = byCountryYear.get(`${iso}|2024`);
  console.log(`${iso} ${NAME_ZH[iso] || ''}: 1970=${v70 ? fmt(v70) : 'N/A'} | 2024=${v24 ? fmt(v24) : 'N/A'}`);
}
console.log('\n2024 年现价 GDP 前 10（全量经济体中，排除聚合地区）:');
allCodes
  .filter(c => !(countryInfo[c] && countryInfo[c].isAggregate))
  .map(c => ({ c, name: countryInfo[c]?.name || c, v: byCountryYear.get(`${c}|2024`) }))
  .filter(x => x.v !== undefined)
  .sort((a, b) => b.v - a.v)
  .slice(0, 10)
  .forEach((x, i) => console.log(`  ${i + 1}. ${x.name} (${x.c}) ${fmt(x.v)}`));
