#!/usr/bin/env node
/**
 * 通用 WDI 数据抓取：读 dataset.config.json，按其中 channels 定义抓取任意指标，
 * 输出 data/dataset.json（通用数据契约）。改配置即可换指标/国家/年份，无需改代码。
 * 用法：node scripts/fetch-dataset.js [配置文件路径]
 */
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://api.worldbank.org/v2';
const configPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(__dirname, '..', 'dataset.config.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

function getJSON(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'D3Visual/2.0 (generic dataset fetch)' } }, res => {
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
  const { countries, countryNames = {}, years: yr, meta } = config;
  const channelEntries = Object.entries(meta.channels);
  const years = [];
  for (let y = yr.from; y <= yr.to; y++) years.push(String(y));

  console.log(`抓取 ${countries.length} 个主体 × ${years.length} 年 × ${channelEntries.length} 通道...`);
  const tasks = [];
  for (const iso of countries) for (const [, ch] of channelEntries) {
    tasks.push(() => fetchIndicator(iso, ch.code, yr.from, yr.to));
  }
  const results = await pool(tasks, 8);
  console.log(' 请求完成');

  const series = {};
  let lastUpdated = '';
  countries.forEach((iso, ci) => {
    const channels = {};
    channelEntries.forEach(([key], ki) => {
      const { rows, meta: m } = results[ci * channelEntries.length + ki];
      channels[key] = years.map(y => (y in rows ? rows[y] : null));
      if (m.lastupdated) lastUpdated = m.lastupdated;
    });
    series[iso] = { name: countryNames[iso] || iso, channels };
  });

  const outMeta = {
    ...meta,
    years,
    fetchedAt: new Date().toISOString(),
    lastUpdated,
    api: API
  };
  const dataset = { meta: outMeta, series };

  // 校验：每个主体至少有一个通道有非空值
  for (const [iso, s] of Object.entries(series)) {
    const ok = channelEntries.some(([key]) => s.channels[key].some(v => v !== null));
    if (!ok) throw new Error(`${iso} 所有通道均无有效数据`);
  }

  const outDir = path.join(__dirname, '..', 'data');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'dataset.json');
  fs.writeFileSync(outFile, JSON.stringify(dataset, null, 2), 'utf8');
  console.log(`\n已写入 ${outFile}`);
  console.log(`文件大小 ${(fs.statSync(outFile).size / 1024).toFixed(1)} KB`);
  const raceKey = meta.views.race.channel;
  console.log(`末帧 ${meta.channels[raceKey].label} 排名:`);
  Object.entries(series)
    .map(([iso, s]) => ({ name: s.name, v: s.channels[raceKey][s.channels[raceKey].length - 1] }))
    .filter(x => x.v !== null)
    .sort((a, b) => b.v - a.v)
    .forEach((x, i) => console.log(`  ${i + 1}. ${x.name} ${x.v.toFixed(2)}${meta.channels[raceKey].unit}`));
}

main().catch(e => { console.error(e); process.exit(1); });
