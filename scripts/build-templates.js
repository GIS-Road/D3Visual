#!/usr/bin/env node
/**
 * 按主题拆分模板：从两份真实数据源（旧 GDP JSON + 新契约 dataset.json）转换出
 * 4 份独立可导入模板——GDP / 人口 / 城镇化率 / 互联网使用率。
 * 数值全部来自已核验的落盘数据，不手写。生成 templates/*.json + templates/manifest.json。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const read = p => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

const gdpOld = read('examples/gdp_wdi_参考样例.json');   // 旧格式：series[iso][channelKey]
const ds = read('data/dataset.json');                    // 新契约：series[iso].channels[key]

const WDI = 'World Bank Open Data / World Development Indicators (WDI)';
const WDI_URL = 'https://data.worldbank.org/';
const YEARS_GDP = gdpOld.meta.years.map(String);
const YEARS_DS = ds.meta.years.map(String);
const isosGdp = Object.keys(gdpOld.series);
const isosDs = Object.keys(ds.series);

const ch = (code, unit, label, format) => ({ code, unit, label, format, sourceUrl: `https://data.worldbank.org/indicator/${code}` });

/** 旧格式 → 新契约 series */
function seriesOld(keys) {
  const out = {};
  for (const iso of isosGdp) {
    const s = gdpOld.series[iso];
    out[iso] = { name: s.name, channels: Object.fromEntries(keys.map(k => [k, s[k].slice()])) };
  }
  return out;
}
/** 新契约 series → 挑通道 */
function seriesDs(keys) {
  const out = {};
  for (const iso of isosDs) {
    const s = ds.series[iso];
    out[iso] = { name: s.name, channels: Object.fromEntries(keys.map(k => [k, s.channels[k].slice()])) };
  }
  return out;
}

const notes2 = (line1) => [line1, '注：帧间线性插值仅为动画过渡、非统计值；颜色按末帧排名锁定主体，不随名次变化'];

const templates = [];

// 1) GDP 主题（现价美元总量 + 人均PPP + 预期寿命 + 人口）
templates.push({
  id: 'gdp',
  name: 'GDP',
  desc: '现价美元总量 · 12 经济体 · 2000—2024',
  data: {
    meta: {
      title: 'GDP 随时间变化 · D3Visual',
      subtitle: '世界银行 WDI · 现价美元 · 2000—2024 · 12 个主要经济体',
      source: WDI, sourceUrl: WDI_URL, api: gdpOld.meta.api,
      note: '现价美元 GDP 总量与人均 PPP 不变价口径不同，只做视图切换、不可相减。颜色按末帧现价美元 GDP 排名锁定。',
      channels: {
        gdpCurrentUSD: ch('NY.GDP.MKTP.CD', '美元（现价）', '现价GDP', 'usd'),
        gdpPerCapitaPPP: ch('NY.GDP.PCAP.PP.KD', '国际元/人（不变价）', '人均GDP(PPP)', 'number'),
        lifeExpectancy: ch('SP.DYN.LE00.IN', '岁', '预期寿命', 'number'),
        population: ch('SP.POP.TOTL', '人', '人口', 'people')
      },
      views: {
        race: { channel: 'gdpCurrentUSD', title: '各国 GDP 排名变化', subtitle: '世界银行 WDI · NY.GDP.MKTP.CD', axisLabel: 'GDP（现价美元）' },
        bubble: { x: 'gdpPerCapitaPPP', y: 'lifeExpectancy', size: 'population', title: '人均 GDP 与预期寿命 · 动态气泡', subtitle: '气泡大小 = 人口 · 世界银行 WDI' }
      },
      notes: notes2('数据来源：世界银行 WDI · 指标 NY.GDP.MKTP.CD（美元现价）· 2000—2024 · 12 个主要经济体'),
      years: YEARS_GDP, fetchedAt: gdpOld.meta.fetchedAt, lastUpdated: ''
    },
    series: seriesOld(['gdpCurrentUSD', 'gdpPerCapitaPPP', 'lifeExpectancy', 'population'])
  }
});

// 2) 人口主题
templates.push({
  id: 'population',
  name: '人口',
  desc: '年末人口 · 12 经济体 · 2000—2024',
  data: {
    meta: {
      title: '人口随时间变化 · D3Visual',
      subtitle: '世界银行 WDI · 总人口 · 2000—2024 · 12 个主要经济体',
      source: WDI, sourceUrl: WDI_URL, api: ds.meta.api,
      note: '人口总量为时点存量；气泡 X=城镇化率、Y=预期寿命，仅用于结构对照，不与人口相减。',
      channels: {
        population: ch('SP.POP.TOTL', '人', '总人口', 'people'),
        urbanRate: ch('SP.URB.TOTL.IN.ZS', '%', '城镇化率', 'percent'),
        lifeExpectancy: ch('SP.DYN.LE00.IN', '岁', '预期寿命', 'number')
      },
      views: {
        race: { channel: 'population', title: '各国人口排名变化', subtitle: '世界银行 WDI · SP.POP.TOTL', axisLabel: '总人口（人）' },
        bubble: { x: 'urbanRate', y: 'lifeExpectancy', size: 'population', title: '城镇化率 与 预期寿命 · 动态气泡', subtitle: '气泡大小 = 人口 · 世界银行 WDI' }
      },
      notes: notes2('数据来源：世界银行 WDI · 指标 SP.POP.TOTL（人）· 2000—2024 · 12 个主要经济体'),
      years: YEARS_DS, fetchedAt: ds.meta.fetchedAt, lastUpdated: ds.meta.lastUpdated
    },
    series: seriesDs(['population', 'urbanRate', 'lifeExpectancy'])
  }
});

// 3) 城镇化率主题（当前默认数据集，转成模板）
templates.push({
  id: 'urbanization',
  name: '城镇化率',
  desc: '城镇人口占比 · 12 经济体 · 2000—2024',
  data: ds
});

// 4) 互联网使用率主题
templates.push({
  id: 'internet',
  name: '互联网使用率',
  desc: '互联网用户占比 · 12 经济体 · 2000—2024',
  data: {
    meta: {
      title: '互联网使用率随时间变化 · D3Visual',
      subtitle: '世界银行 WDI · 互联网用户占比 · 2000—2024 · 12 个主要经济体',
      source: WDI, sourceUrl: WDI_URL, api: ds.meta.api,
      note: '互联网使用率为占总人口百分比；气泡 X=城镇化率、Y=预期寿命，仅作结构对照。',
      channels: {
        internetUse: ch('IT.NET.USER.ZS', '%', '互联网使用率', 'percent'),
        urbanRate: ch('SP.URB.TOTL.IN.ZS', '%', '城镇化率', 'percent'),
        lifeExpectancy: ch('SP.DYN.LE00.IN', '岁', '预期寿命', 'number'),
        population: ch('SP.POP.TOTL', '人', '人口', 'people')
      },
      views: {
        race: { channel: 'internetUse', title: '各国互联网使用率排名变化', subtitle: '世界银行 WDI · IT.NET.USER.ZS', axisLabel: '互联网使用率（%）' },
        bubble: { x: 'urbanRate', y: 'lifeExpectancy', size: 'population', title: '城镇化率 与 预期寿命 · 动态气泡', subtitle: '气泡大小 = 人口 · 世界银行 WDI' }
      },
      notes: notes2('数据来源：世界银行 WDI · 指标 IT.NET.USER.ZS（%）· 2000—2024 · 12 个主要经济体'),
      years: YEARS_DS, fetchedAt: ds.meta.fetchedAt, lastUpdated: ds.meta.lastUpdated
    },
    series: seriesDs(['internetUse', 'urbanRate', 'lifeExpectancy', 'population'])
  }
});

const outDir = path.join(root, 'templates');
fs.mkdirSync(outDir, { recursive: true });
const manifest = [];
for (const t of templates) {
  const file = `${t.id}.json`;
  fs.writeFileSync(path.join(outDir, file), JSON.stringify(t.data, null, 2), 'utf8');
  manifest.push({ id: t.id, name: t.name, desc: t.desc, file });
  console.log(`生成 templates/${file}  (${Object.keys(t.data.series).length} 主体 × ${t.data.meta.years.length} 年 × ${Object.keys(t.data.meta.channels).length} 通道)`);
}
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
console.log(`生成 templates/manifest.json  (${manifest.length} 个主题模板)`);
