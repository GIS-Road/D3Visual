/**
 * 导出模块：PNG（SVG 序列化→Canvas→toBlob）、GIF（离屏 Canvas 逐帧 + gif.js）、CSV（数据元信息 + 原始值）。
 * gif.js 及其 worker 均为本地依赖（public/gif.worker.js），运行时不访问 CDN。
 */
import GIF from 'gif.js';
import { years, isos, series, meta } from './data.js';
import { computeRaceFrame, drawRaceCanvas, resetRaceMotion } from './render-race.js';
import { computeBubbleFrame, drawBubbleCanvas } from './render-bubble.js';

function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** SVG → PNG（内联字体样式，避免导出丢字） */
export function exportPNG(svg, state, frameFn, statusFn) {
  statusFn?.('正在生成 PNG…');
  try {
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const xml = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1800; canvas.height = 1240; // 2× 高清
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(b => { saveBlob(b, `D3Visual_${state.view}_${frameFn().year}.png`); statusFn?.('PNG 已下载'); });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => { statusFn?.('PNG 生成失败'); URL.revokeObjectURL(url); };
    img.src = url;
  } catch (e) {
    statusFn?.('PNG 生成失败：' + e.message);
  }
}

/** GIF：按整数年逐帧绘制到离屏 Canvas，帧间用细分插值 + 位置平滑 */
export function exportGIF(state, statusFn) {
  statusFn?.('准备 GIF 编码器…');
  try {
    // 单文件版：worker 源码由构建脚本注入，走 Blob URL，file:// 下也能用；
    // Vite 版：沿用 public/gif.worker.js。
    const workerUrl = (typeof __GIF_WORKER_SRC__ !== 'undefined')
      ? URL.createObjectURL(new Blob([__GIF_WORKER_SRC__], { type: 'application/javascript' }))
      : new URL('gif.worker.js', document.baseURI).href;
    const gif = new GIF({ workers: 2, quality: 10, width: 900, height: 620, workerScript: workerUrl });
    const canvas = document.createElement('canvas');
    canvas.width = 900; canvas.height = 620;
    const ctx = canvas.getContext('2d');

    const frameFn = state.view === 'race' ? computeRaceFrame : computeBubbleFrame;
    const drawFn = state.view === 'race' ? drawRaceCanvas : drawBubbleCanvas;
    const substeps = 3; // 每年 3 帧过渡
    let count = 0;
    if (state.view === 'race') resetRaceMotion();

    for (let k = 0; k < years.length; k++) {
      for (let s = 0; s < substeps; s++) {
        const t = Math.min(k + s / substeps, years.length - 1);
        const frame = frameFn(t, state, true);
        drawFn(ctx, frame);
        gif.addFrame(canvas, { copy: true, delay: 120 });
        count++;
      }
    }
    statusFn?.(`编码中，共 ${count} 帧…`);
    gif.on('progress', p => statusFn?.(`GIF 编码 ${Math.round(p * 100)}%`));
    gif.on('finished', blob => { saveBlob(blob, `D3Visual_${state.view}_GIF.gif`); statusFn?.('GIF 已下载'); });
    gif.render();
    if (state.view === 'race') resetRaceMotion();
  } catch (e) {
    statusFn?.('GIF 导出失败：' + e.message);
  }
}

/** CSV：元信息注释 + 全部主体 × 年份 × 全部通道原始值（通道由数据契约定义） */
export function exportCSV(statusFn) {
  statusFn?.('正在生成 CSV…');
  try {
    const keys = Object.keys(meta.channels);
    const header = ['id', 'name'].concat(years.flatMap(y => keys.map(k => `${k}_${y}`)));
    const lines = [];
    lines.push('# 标题: ' + meta.title);
    lines.push('# 数据来源: ' + meta.source + ' ' + meta.sourceUrl);
    lines.push('# 通道: ' + keys.map(k => `${k}=${meta.channels[k].code}(${meta.channels[k].unit})`).join('; '));
    lines.push('# 抓取时间: ' + meta.fetchedAt + ' 最后更新: ' + meta.lastUpdated);
    lines.push('# 口径提示: 各通道口径独立，不可跨视图相减；空值为数据源未提供');
    lines.push('');
    lines.push(header.join(','));
    isos.forEach(iso => {
      const s = series[iso];
      lines.push([iso, s.name].concat(years.flatMap((_, i) => keys.map(k => {
        const v = s.channels[k][i];
        return v === null ? '' : v;
      }))).join(','));
    });
    const safeName = (meta.title || 'D3Visual').replace(/[\\/:*?"<>|]/g, '').slice(0, 24);
    saveBlob(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${safeName}.csv`);
    statusFn?.('CSV 已下载');
  } catch (e) { statusFn?.('CSV 导出失败：' + e.message); }
}
