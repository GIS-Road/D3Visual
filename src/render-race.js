/**
 * 通用排名竞速视图：任意通道随时间换位的条形动画。
 * 通道、标题、单位、格式、来源、年份范围全部来自数据契约 meta，渲染层不含指标名。
 * SVG 渲染与 Canvas 渲染共用 computeRaceFrame 布局，保证 GIF 导出与屏幕一致。
 * 排名位置用指数平滑，避免数值交叉时条形瞬间跳位。
 */
import * as d3 from 'd3';
import { frameAt, extentOf, fmt, fmtYear, meta, years, isos } from './data.js';

const W = 900, H = 620;
const BAR_X = 174, BAR_W = 520;
const CHART_TOP = 104, CHART_H = 452;
const NOTE1_Y = 586, NOTE2_Y = 608;

let displayRank = {};
let displayValue = {};
let previousRank = {};
const flagImages = new Map();
const cityBackground = new Image();
cityBackground.src = '/images/global-cityscape.png';
function flagImage(iso) {
  if (!/^[A-Z]{3}$/.test(iso || '')) return null;
  if (!flagImages.has(iso)) { const img = new Image(); img.src = `/flags/${iso}.svg`; flagImages.set(iso, img); }
  return flagImages.get(iso);
}
export function resetRaceMotion() { displayRank = {}; displayValue = {}; previousRank = {}; }

function raceChannel() { return meta.views.race.channel; }
function raceFormat() { return meta.channels[raceChannel()].format; }
function yearSpan() { return `${years[0]}—${years[years.length - 1]}`; }

export function noteLines(state) {
  const ch = meta.channels[raceChannel()];
  const scaleTxt = state.scaleMode === 'fixed'
    ? '固定尺度（全期最大值）' : '自适应尺度（当前帧最大值）';
  const first = meta.notes?.[0] || `数据来源：${meta.source} · 指标 ${ch.code}（${ch.unit}） · ${yearSpan()} · ${isos.length} 个主体`;
  const second = meta.notes?.[1] || `注：帧间线性插值仅为动画过渡、非统计值；颜色按末帧排名锁定主体；${scaleTxt}`;
  // 末条固定附尺度模式，保证两种模式都可核验
  return [first, second.endsWith('。') ? second + scaleTxt : second + '；' + scaleTxt];
}

export function computeRaceFrame(t, state, smooth = true) {
  const key = raceChannel();
  const rows = frameAt(t, key).slice().sort((a, b) => b.value - a.value);
  const scale = state.scaleMode === 'fixed' ? extentOf(key)[1] : (rows[0]?.value || 1);
  const rowH = CHART_H / state.topN;
  const barH = Math.min(28, rowH - 6);

  const view = rows.slice(0, state.topN);
  const target = {};
  view.forEach((d, i) => { target[d.iso] = i; });

  const rankChanges = {};
  if (smooth) {
    view.forEach(d => {
      const cur = displayRank[d.iso];
      displayRank[d.iso] = cur === undefined ? target[d.iso] : cur + (target[d.iso] - cur) * 0.18;
      const oldValue = displayValue[d.iso];
      displayValue[d.iso] = oldValue === undefined ? d.value : oldValue + (d.value - oldValue) * 0.22;
    });
    Object.keys(displayRank).forEach(iso => { if (!(iso in target)) { delete displayRank[iso]; delete displayValue[iso]; } });
  } else {
    view.forEach(d => { displayRank[d.iso] = target[d.iso]; displayValue[d.iso] = d.value; });
  }
  view.forEach(d => {
    const delta = Math.round(displayRank[d.iso] ?? target[d.iso]) - target[d.iso];
    rankChanges[d.iso] = delta > 0 ? `↑${delta}` : delta < 0 ? `↓${Math.abs(delta)}` : '';
  });
  previousRank = { ...target };

  return {
    year: fmtYear(t), scale, rowH, barH,
    title: meta.views.race.title, subtitle: meta.views.race.subtitle,
    axisLabel: meta.views.race.axisLabel || meta.channels[key].label,
    fmtv: v => fmt(v, raceFormat()),
    notes: noteLines(state),
    rows: view.map(d => ({
      ...d,
      rank: target[d.iso], rankChange: rankChanges[d.iso],
      value: displayValue[d.iso] ?? d.value,
      y: CHART_TOP + (displayRank[d.iso] ?? target[d.iso]) * rowH + rowH / 2,
      barW: Math.max(2, (displayValue[d.iso] ?? d.value) / scale * BAR_W)
    }))
  };
}

function applyText(sel, str, x, y, size, color, weight = 400, anchor = 'start') {
  sel.attr('x', x).attr('y', y)
    .attr('font-size', size).attr('fill', color)
    .attr('font-weight', weight).attr('text-anchor', anchor)
    .attr('font-family', '"Microsoft YaHei", "PingFang SC", sans-serif')
    .attr('dominant-baseline', 'central')
    .text(str);
}

export function renderRace(svg, frame) {
  const root = d3.select(svg);
  root.selectAll('g.bubble-chrome, g.bubble-grid, g.bubble-layer').remove();

  let chrome = root.select('g.race-chrome');
  if (chrome.empty()) chrome = root.append('g').attr('class', 'race-chrome');
  chrome.lower();
  chrome.selectAll('*').remove();

  let layer = root.select('g.race-layer');
  if (layer.empty()) layer = root.append('g').attr('class', 'race-layer');
  chrome.append('image').attr('href', '/images/global-cityscape.png').attr('width', W).attr('height', H).attr('preserveAspectRatio', 'xMidYMid slice');
  chrome.append('rect').attr('width', W).attr('height', H).attr('fill', '#061323').attr('opacity', 0.68);
  applyText(chrome.append('text'), frame.title, 40, 44, 24, '#E5F4FF', 500);
  applyText(chrome.append('text'), frame.subtitle, 40, 74, 13, '#79B9D7');
  applyText(chrome.append('text').attr('class', 'year-display'), String(frame.year), 860, 58, 62, '#D7F7FF', 700, 'end');
  chrome.append('text').attr('x', 860).attr('y', 82).attr('text-anchor', 'end').attr('font-size', 9).attr('letter-spacing', 3).attr('fill', '#5C91B2').text('GLOBAL YEAR');
  chrome.append('line').attr('x1', 40).attr('x2', 860).attr('y1', 92).attr('y2', 92)
    .attr('stroke', '#244963').attr('stroke-width', 1);
  applyText(chrome.append('text'), frame.notes[0], 40, NOTE1_Y, 12, '#7898B4');
  applyText(chrome.append('text'), frame.notes[1], 40, NOTE2_Y, 12, '#7898B4');

  const bar = layer.selectAll('g.bar').data(frame.rows, d => d.iso);
  bar.exit().remove();
  const enter = bar.enter().append('g').attr('class', 'bar');
  enter.append('text').attr('class', 'rank');
  enter.append('text').attr('class', 'rank-change');
  enter.append('image').attr('class', 'flag-icon').attr('width', 34).attr('height', 23).attr('preserveAspectRatio', 'none').attr('href', d => `/flags/${d.iso}.svg`);
  enter.append('text').attr('class', 'name');
  enter.append('rect').attr('class', 'bar-rect').attr('rx', 4);
  enter.append('text').attr('class', 'value');

  const all = enter.merge(bar);
  all.each(function(d) {
    const g = d3.select(this);
    const fs = Math.min(15, Math.max(11, frame.rowH * 0.5));
    applyText(g.select('.rank'), String(d.rank + 1).padStart(2, '0'), 27, d.y, 12, '#9BDDF5', 700);
    const trend = d.rankChange || '';
    applyText(g.select('.rank-change'), trend, 27, d.y + 13, 9, trend.startsWith('↑') ? '#39E6C1' : trend.startsWith('↓') ? '#FFB56B' : '#7EA5BF', 600);
    g.select('.flag-icon').attr('x', 49).attr('y', d.y - 11.5);
    applyText(g.select('.name'), d.name, 94, d.y, fs, '#F1F8FF', 550);
    g.select('.bar-rect')
      .attr('x', BAR_X).attr('y', d.y - frame.barH / 2)
      .attr('width', d.barW).attr('height', frame.barH).attr('fill', d.color);
    applyText(g.select('.value'), frame.fmtv(d.value), BAR_X + d.barW + 10, d.y, fs, '#9BC8E5', 400);
  });
}

export function drawRaceCanvas(ctx, frame) {
  ctx.fillStyle = '#081a2d'; ctx.fillRect(0, 0, W, H);
  if (cityBackground.complete && cityBackground.naturalWidth) { ctx.drawImage(cityBackground, 0, 0, W, H); ctx.fillStyle = 'rgba(3, 15, 29, .70)'; ctx.fillRect(0, 0, W, H); }
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const font = (s, w = 400) => `${w} ${s}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  ctx.fillStyle = '#E5F4FF'; ctx.font = font(24, 500); ctx.fillText(frame.title, 40, 44);
  ctx.fillStyle = '#79B9D7'; ctx.font = font(13); ctx.fillText(frame.subtitle, 40, 74);
  ctx.fillStyle = '#D7F7FF'; ctx.font = font(62, 700); ctx.textAlign = 'right';
  ctx.fillText(String(frame.year), 860, 58); ctx.fillStyle = '#5C91B2'; ctx.font = font(9, 500); ctx.fillText('GLOBAL YEAR', 860, 82); ctx.textAlign = 'left';
  ctx.strokeStyle = '#244963'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(40, 92.5); ctx.lineTo(860, 92.5); ctx.stroke();

  frame.rows.forEach(d => {
    const fs = Math.min(15, Math.max(11, frame.rowH * 0.5));
    ctx.fillStyle = '#9BDDF5'; ctx.font = font(13, 700);
    ctx.fillText(String(d.rank + 1).padStart(2, '0'), 27, d.y);
    const trend = d.rankChange || ''; ctx.font = font(9, 600);
    ctx.fillStyle = trend.startsWith('↑') ? '#39E6C1' : trend.startsWith('↓') ? '#FFB56B' : '#7EA5BF';
    ctx.fillText(trend, 27, d.y + 13);
    const flag = flagImage(d.iso); if (flag?.complete && flag.naturalWidth) ctx.drawImage(flag, 49, d.y - 11.5, 34, 23);
    ctx.fillStyle = '#F1F8FF'; ctx.font = font(fs, 500); ctx.fillText(d.name, 94, d.y);
    ctx.fillStyle = d.color;
    ctx.beginPath();
    const r = 4, yy = d.y - frame.barH / 2;
    ctx.moveTo(BAR_X + r, yy);
    ctx.lineTo(BAR_X + d.barW - r, yy);
    ctx.quadraticCurveTo(BAR_X + d.barW, yy, BAR_X + d.barW, yy + r);
    ctx.lineTo(BAR_X + d.barW, yy + frame.barH - r);
    ctx.quadraticCurveTo(BAR_X + d.barW, yy + frame.barH, BAR_X + d.barW - r, yy + frame.barH);
    ctx.lineTo(BAR_X + r, yy + frame.barH);
    ctx.quadraticCurveTo(BAR_X, yy + frame.barH, BAR_X, yy + frame.barH - r);
    ctx.lineTo(BAR_X, yy + r);
    ctx.quadraticCurveTo(BAR_X, yy, BAR_X + r, yy);
    ctx.fill();
    ctx.fillStyle = '#9BC8E5'; ctx.font = font(fs);
    ctx.fillText(frame.fmtv(d.value), BAR_X + d.barW + 10, d.y);
  });

  ctx.fillStyle = '#7898B4'; ctx.font = font(12);
  ctx.fillText(frame.notes[0], 40, NOTE1_Y);
  ctx.fillText(frame.notes[1], 40, NOTE2_Y);
}
