/**
 * 通用动态气泡视图：x / y / 气泡大小三个通道由 meta.views.bubble 指定。
 * 轴范围按通道全期数据自动计算，不写死任何数值区间；颜色按竞速通道末帧排名锁定主体。
 * SVG 与 Canvas 共用 computeBubbleFrame 布局，保证 GIF 导出一致。
 */
import * as d3 from 'd3';
import { valueAt, extentOf, fmt, fmtYear, colorOf, meta, years, isos, series } from './data.js';

const W = 900, H = 620;
const M = { l: 90, r: 50, t: 70, b: 106 };
const NOTE1_Y = 588, NOTE2_Y = 608;

function cfg() { return meta.views.bubble; }
function yearSpan() { return `${years[0]}—${years[years.length - 1]}`; }

function noteLines() {
  const b = cfg();
  const desc = [b.x, b.y, b.size].map(k => {
    const ch = meta.channels[k];
    return `${ch.label} ${ch.code}（${ch.unit}）`;
  }).join(' · ');
  const first = meta.notes?.[0] || `数据来源：${meta.source} · ${desc} · ${yearSpan()}`;
  const second = meta.notes?.[1] || '注：帧间线性插值仅为动画过渡、非统计值；颜色按末帧排名锁定主体';
  return [first, second];
}

/** 轴刻度文字：按通道 format 决定显示方式 */
function tickFmt(v, format) {
  if (format === 'percent') return v.toFixed(0) + '%';
  if (format === 'people') return v >= 1e8 ? (v / 1e8).toFixed(0) + '亿' : v >= 1e4 ? (v / 1e4).toFixed(0) + '万' : String(v);
  if (format === 'usd') return v >= 1e12 ? (v / 1e12).toFixed(0) + '万亿' : String(v);
  return v.toLocaleString('zh-CN', { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 });
}

/** 计算气泡帧布局 */
export function computeBubbleFrame(t) {
  const b = cfg();
  const rows = isos.map(iso => ({
    iso,
    name: seriesName(iso),
    x: valueAt(iso, b.x, t),
    y: valueAt(iso, b.y, t),
    size: valueAt(iso, b.size, t)
  })).filter(d => d.x !== null && d.y !== null && d.size !== null);

  // 轴范围按全期数据自动计算（含少量留白），不用硬编码区间
  const [xMin, xMax] = extentOf(b.x);
  const [yMin, yMax] = extentOf(b.y);
  const xPad = (xMax - xMin) * 0.06 || 1;
  const yPad = (yMax - yMin) * 0.06 || 1;
  const xExtent = [Math.max(0, xMin - xPad), xMax + xPad];
  const yExtent = [yMin - yPad, yMax + yPad];
  const [, sizeMax] = extentOf(b.size);

  const xScale = d3.scaleLinear().domain(xExtent).range([M.l, W - M.r]).nice(5);
  const yScale = d3.scaleLinear().domain(yExtent).range([H - M.b, M.t]).nice(5);
  const rScale = d3.scaleSqrt().domain([0, sizeMax || 1]).range([3, 34]);

  return {
    year: fmtYear(t),
    notes: noteLines(),
    xLabel: `${meta.channels[b.x].label}（${meta.channels[b.x].unit}）`,
    yLabel: `${meta.channels[b.y].label}（${meta.channels[b.y].unit}）`,
    xTickFmt: v => tickFmt(v, meta.channels[b.x].format),
    yTickFmt: v => tickFmt(v, meta.channels[b.y].format),
    title: b.title, subtitle: b.subtitle,
    xScale, yScale,
    xTicks: xScale.ticks(5), yTicks: yScale.ticks(5),
    bubbles: rows.map(d => ({
      ...d, label: d.name,
      cx: xScale(d.x), cy: yScale(d.y), r: rScale(d.size)
    }))
  };
}

// 主体名从数据取，不再硬编码国家名表
function seriesName(iso) { return series?.[iso]?.name || iso; }

function applyText(sel, str, x, y, size, color, weight = 400, anchor = 'start') {
  sel.attr('x', x).attr('y', y)
    .attr('font-size', size).attr('fill', color)
    .attr('font-weight', weight).attr('text-anchor', anchor)
    .attr('font-family', '"Microsoft YaHei", "PingFang SC", sans-serif')
    .attr('dominant-baseline', 'central').text(str);
}

export function renderBubble(svg, frame) {
  const root = d3.select(svg);
  root.selectAll('g.race-chrome, g.race-layer').remove();
  let chrome = root.select('g.bubble-chrome');
  if (chrome.empty()) chrome = root.append('g').attr('class', 'bubble-chrome');
  chrome.selectAll('*').remove();
  chrome.append('rect').attr('width', W).attr('height', H).attr('fill', '#fff');
  applyText(chrome.append('text'), frame.title, 40, 42, 24, '#0C447C', 500);
  applyText(chrome.append('text'), frame.subtitle, 40, 70, 13, '#185FA5');
  applyText(chrome.append('text'), String(frame.year), 860, 54, 46, '#0C447C', 500, 'end');

  let g = root.select('g.bubble-grid');
  if (g.empty()) g = root.append('g').attr('class', 'bubble-grid');
  g.selectAll('*').remove();
  frame.yTicks.forEach(v => {
    const y = frame.yScale(v);
    g.append('line').attr('x1', M.l).attr('x2', W - M.r).attr('y1', y).attr('y2', y)
      .attr('stroke', '#E6F1FB').attr('stroke-width', 1);
    applyText(g.append('text'), frame.yTickFmt(v), M.l - 12, y, 12, '#888780', 400, 'end');
  });
  frame.xTicks.forEach(v => {
    const x = frame.xScale(v);
    g.append('line').attr('x1', x).attr('x2', x).attr('y1', M.t).attr('y2', H - M.b)
      .attr('stroke', '#F4F8FD').attr('stroke-width', 1);
    applyText(g.append('text'), frame.xTickFmt(v), x, H - M.b + 18, 12, '#888780', 400, 'middle');
  });
  applyText(g.append('text'), frame.xLabel, (M.l + W - M.r) / 2, H - M.b + 44, 13, '#185FA5', 400, 'middle');

  let layer = root.select('g.bubble-layer');
  if (layer.empty()) layer = root.append('g').attr('class', 'bubble-layer');
  g.raise(); layer.raise();

  const bubble = layer.selectAll('g.bub').data(frame.bubbles, d => d.iso);
  bubble.exit().remove();
  const enter = bubble.enter().append('g').attr('class', 'bub');
  enter.append('circle'); enter.append('text').attr('class', 'blabel');
  const all = enter.merge(bubble);
  all.each(function(d) {
    const gg = d3.select(this);
    gg.select('circle').attr('cx', d.cx).attr('cy', d.cy).attr('r', d.r)
      .attr('fill', colorOf[d.iso] || '#185FA5').attr('fill-opacity', 0.78)
      .attr('stroke', '#fff').attr('stroke-width', 1.5);
    applyText(gg.select('.blabel'), d.label, d.cx, d.cy - d.r - 9, 12, '#0C447C', 500, 'middle');
  });
  applyText(chrome.append('text'), frame.notes[0], 40, NOTE1_Y, 12, '#5F5E5A');
  applyText(chrome.append('text'), frame.notes[1], 40, NOTE2_Y, 12, '#5F5E5A');
}

export function drawBubbleCanvas(ctx, frame) {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const font = (s, w = 400) => `${w} ${s}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  ctx.fillStyle = '#0C447C'; ctx.font = font(24, 500); ctx.fillText(frame.title, 40, 42);
  ctx.fillStyle = '#185FA5'; ctx.font = font(13); ctx.fillText(frame.subtitle, 40, 70);
  ctx.fillStyle = '#0C447C'; ctx.font = font(46, 500); ctx.textAlign = 'right';
  ctx.fillText(String(frame.year), 860, 54); ctx.textAlign = 'left';
  frame.yTicks.forEach(v => {
    const y = frame.yScale(v);
    ctx.strokeStyle = '#E6F1FB'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(M.l, y); ctx.lineTo(W - M.r, y); ctx.stroke();
    ctx.fillStyle = '#888780'; ctx.font = font(12); ctx.textAlign = 'right';
    ctx.fillText(frame.yTickFmt(v), M.l - 12, y); ctx.textAlign = 'left';
  });
  frame.xTicks.forEach(v => {
    const x = frame.xScale(v);
    ctx.fillStyle = '#888780'; ctx.font = font(12); ctx.textAlign = 'middle';
    ctx.fillText(frame.xTickFmt(v), x, H - M.b + 18); ctx.textAlign = 'left';
  });
  ctx.fillStyle = '#185FA5'; ctx.font = font(13); ctx.textAlign = 'middle';
  ctx.fillText(frame.xLabel, (M.l + W - M.r)/2, H - M.b + 44); ctx.textAlign = 'left';
  frame.bubbles.forEach(d => {
    ctx.fillStyle = colorOf[d.iso] || '#185FA5'; ctx.globalAlpha = 0.78;
    ctx.beginPath(); ctx.arc(d.cx, d.cy, d.r, 0, Math.PI*2); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#0C447C'; ctx.font = font(12, 500); ctx.textAlign = 'middle';
    ctx.fillText(d.label, d.cx, d.cy - d.r - 9); ctx.textAlign = 'left';
  });
  ctx.fillStyle = '#5F5E5A'; ctx.font = font(12);
  ctx.fillText(frame.notes[0], 40, NOTE1_Y);
  ctx.fillText(frame.notes[1], 40, NOTE2_Y);
}
