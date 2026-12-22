/**
 * 构建「双击即用」的单文件版：把 d3、样式、数据集、GIF worker 全部内嵌进一个 HTML。
 * 产物：D3Visual_standalone.html —— 可直接 file:// 打开，不依赖 npm / 本地服务器 / CDN。
 * 用法：node scripts/build-standalone.mjs
 *
 * 注意：String.replace 的第二参数必须是函数！minify 后的代码里含 $& / $' / $` 等，
 * 若用字符串作替换值会被当作特殊替换模式展开，把 HTML 注进 JS（曾导致白屏）。
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const replacer = str => () => str; // 函数式替换，禁用 $ 特殊模式

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'public/gif.worker.js'), 'utf8');

const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  write: false,
  logLevel: 'warning',
  legalComments: 'none',
  define: { __GIF_WORKER_SRC__: JSON.stringify(worker) },
  loader: { '.json': 'json' }
});

// </script 必须转义，否则会提前闭合 HTML 里的 script 标签
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const out = html
  .replace('<link rel="stylesheet" href="/src/styles.css">', replacer(`<style>\n${css}\n</style>`))
  .replace('<script type="module" src="/src/main.js"></script>', replacer(`<script>\n${js}\n</script>`))
  .replace('<title>D3Visual · 动态数据可视化</title>', replacer(
    '<title>D3Visual · 动态数据可视化（单文件版）</title>\n  <!-- 单文件版：由 scripts/build-standalone.mjs 生成，可直接双击打开 -->'));

if (out.includes('/src/styles.css') || out.includes('/src/main.js')) {
  throw new Error('替换失败：产物仍引用外部资源');
}

const dest = path.join(root, 'D3Visual_standalone.html');
fs.writeFileSync(dest, out, 'utf8');
console.log(`已生成 ${path.relative(root, dest)}  (${(Buffer.byteLength(out) / 1024).toFixed(1)} KB)`);
console.log('内嵌：d3 + 4 套主题模板 + styles.css + gif.worker.js，无外部依赖');
