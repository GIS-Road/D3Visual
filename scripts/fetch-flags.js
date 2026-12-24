#!/usr/bin/env node
/**
 * 补齐 D3Visual 模板数据中缺失的国旗 SVG。
 * - 数据源：lipis/flag-icons（CC0 公共领域），经 jsDelivr CDN 分发
 * - ISO3 → ISO2 映射来自世界银行 WDI 国家元数据（data/_wb_countries.json）
 * - 命名与项目一致：public/flags/{ISO3}.svg，渲染端按 preserveAspectRatio="none" 拉伸显示
 * - 已存在的旗帜不覆盖
 *
 * 用法：node scripts/fetch-flags.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const flagDir = path.join(root, 'public', 'flags');
const SOURCES = [
  iso2 => `https://cdn.jsdelivr.net/npm/flag-icons@7.2.3/flags/4x3/${iso2}.svg`,
  iso2 => `https://raw.githubusercontent.com/lipis/flag-icons/main/flags/4x3/${iso2}.svg`
];

// 无统一官方旗 / 权威库无条目的实体：手工绘制代表旗（60x40，与项目原有旗帜规格一致）
const CUSTOM = {
  // CHI = Channel Islands（海峡群岛，泽西+根西，WDI ISO2=JG），无统一官方旗，以根西旗「白底红十字+金十字」代示
  CHI: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40"><g transform="scale(.09375 .0833333)"><path fill="#fff" d="M0 0h640v480H0z"/><path fill="#e8112d" d="M256 0h128v480H256z"/><path fill="#e8112d" d="M0 176h640v128H0z"/><path id="chi-a" fill="#f9dd16" d="m110 286.7 23.3-23.4h210v-46.6h-210L110 193.3z"/><use href="#chi-a" transform="rotate(90 320 240)"/><use href="#chi-a" transform="rotate(-90 320 240)"/><use href="#chi-a" transform="rotate(180 320 240)"/></g></svg>'
};

const countries = JSON.parse(fs.readFileSync(path.join(root, 'data/_wb_countries.json'), 'utf8'))[1];
const iso3to2 = {};
for (const c of countries) if (c.id && c.iso2Code) iso3to2[c.id] = c.iso2Code.toLowerCase();

const template = JSON.parse(fs.readFileSync(path.join(root, 'templates/gdp-1970-2024.json'), 'utf8'));
const isos = Object.keys(template.series);
const existing = new Set(fs.readdirSync(flagDir).filter(f => f.endsWith('.svg')).map(f => f.replace(/\.svg$/, '')));
const missing = isos.filter(i => !existing.has(i));

async function fetchOne(iso3) {
  if (CUSTOM[iso3]) {
    fs.writeFileSync(path.join(flagDir, `${iso3}.svg`), CUSTOM[iso3], 'utf8');
    return { iso3, ok: true, bytes: Buffer.byteLength(CUSTOM[iso3]), custom: true };
  }
  const iso2 = iso3to2[iso3];
  if (!iso2) return { iso3, ok: false, err: '无 ISO2 映射' };
  for (const urlOf of SOURCES) {
    try {
      const res = await fetch(urlOf(iso2), { signal: AbortSignal.timeout(15000) });
      if (!res.ok) continue;
      const text = await res.text();
      if (!/^<svg[\s>]/i.test(text.trim())) continue;
      fs.writeFileSync(path.join(flagDir, `${iso3}.svg`), text, 'utf8');
      return { iso3, ok: true, bytes: Buffer.byteLength(text) };
    } catch (e) { /* 尝试下一个源 */ }
  }
  return { iso3, ok: false, err: `下载失败 (${iso2})` };
}

async function pool(tasks, limit) {
  const out = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < tasks.length) {
      const i = next++;
      out[i] = await tasks[i]();
      process.stdout.write(out[i].ok ? '.' : 'x');
    }
  }));
  return out;
}

console.log(`需补齐 ${missing.length} 面国旗（现有 ${existing.size} 面）...`);
const results = await pool(missing.map(iso => () => fetchOne(iso)), 10);
const ok = results.filter(r => r.ok);
const fail = results.filter(r => !r.ok);
console.log(`\n成功 ${ok.length}，失败 ${fail.length}`);
if (fail.length) {
  console.log('失败清单:', fail.map(r => `${r.iso3}(${r.err})`).join(', '));
  process.exitCode = 1;
}
console.log(`flags 目录合计: ${fs.readdirSync(flagDir).filter(f => f.endsWith('.svg')).length} 面`);
