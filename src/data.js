/**
 * 通用数据层：数据 = 时间(years) × 主体(series) × 任意通道(channels)。
 * 渲染层不认识任何具体指标名，只读 meta.views 指定的通道；换一份数据即换一套动画。
 * 支持运行时 setDataset() 替换数据（页面「导入 JSON」按钮调用），ESM live binding 自动生效。
 */
import raw from '../data/dataset.json';

/** 科技蓝六色（末帧排名由深到浅）——公众号长期配色规范 */
export const BLUE = ['#0C447C', '#185FA5', '#378ADD', '#5BA3E8', '#85B7EB', '#B5D4F4'];

// live binding：导入新数据时整体替换
export let meta, years, isos, series, channelKeys;
export let colorOf = {};
let dataset = null;

function hex2rgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
}
export function rampColor(t) {
  const x = Math.max(0, Math.min(1, t)) * (BLUE.length - 1);
  const i = Math.min(Math.floor(x), BLUE.length - 2);
  const f = x - i;
  const a = hex2rgb(BLUE[i]), b = hex2rgb(BLUE[i+1]);
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * f)).join(',')})`;
}

/** 载入/替换数据集，重算所有派生量 */
export function setDataset(rawData) {
  dataset = rawData;
  meta = rawData.meta;
  years = (rawData.meta.years || []).map(Number);
  series = rawData.series;
  isos = Object.keys(series);
  channelKeys = Object.keys(meta.channels || {});
  // 颜色按「竞速视图通道」末帧排名锁定主体，不随名次变
  const raceKey = meta.views.race.channel;
  const last = years.length - 1;
  const ranked = isos.slice().sort((a, b) =>
    (valueAt(b, raceKey, last) || 0) - (valueAt(a, raceKey, last) || 0));
  colorOf = {};
  ranked.forEach((iso, i) => { colorOf[iso] = rampColor(i / Math.max(1, ranked.length - 1)); });
  return dataset;
}
setDataset(raw);

/** 取某主体某通道在连续年份索引 t 的值（线性插值，仅用于动画过渡） */
export function valueAt(iso, key, t) {
  const arr = series[iso]?.channels?.[key];
  if (!arr) return null;
  const lo = Math.min(Math.floor(t), years.length - 1);
  const hi = Math.min(lo + 1, years.length - 1);
  const f = Math.max(0, Math.min(1, t - lo));
  const a = arr[lo], b = arr[hi];
  if (a === null) return b;
  if (b === null) return a;
  return a + (b - a) * f;
}

/** 某通道全期极值（固定尺度 / 气泡轴范围用） */
export function extentOf(key) {
  let min = Infinity, max = -Infinity;
  isos.forEach(iso => series[iso].channels[key]?.forEach(v => {
    if (v !== null) { if (v < min) min = v; if (v > max) max = v; }
  }));
  return [min === Infinity ? 0 : min, max === -Infinity ? 1 : max];
}

/** 生成某通道在某帧的全部主体值 */
export function frameAt(t, key) {
  return isos.map(iso => ({
    iso, name: series[iso].name,
    value: valueAt(iso, key, t), color: colorOf[iso]
  })).filter(d => d.value !== null);
}

/** 按 format 类型格式化任意通道数值 */
export function fmt(v, format = 'number') {
  if (v === null || v === undefined) return '—';
  switch (format) {
    case 'percent': return v.toFixed(1) + '%';
    case 'years': return v.toFixed(1) + ' 岁';
    case 'people':
      if (v >= 1e8) return (v / 1e8).toFixed(2) + ' 亿';
      if (v >= 1e4) return (v / 1e4).toFixed(0) + ' 万';
      return Math.round(v).toLocaleString('zh-CN');
    case 'usd':
      if (v >= 1e12) return (v / 1e12).toFixed(2) + ' 万亿';
      if (v >= 1e8) return (v / 1e8).toFixed(0) + ' 亿';
      return Math.round(v).toLocaleString('zh-CN');
    default:
      return v.toLocaleString('zh-CN', { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 1 });
  }
}

export function fmtYear(t) { return years[Math.min(Math.round(t), years.length - 1)]; }

/** 返回当前数据集（供「下载数据模板」用） */
export function exportable() { return dataset; }

/** 校验数据完整性：通道存在、长度对齐 years、每通道至少一个非空值 */
export function validate() {
  const problems = [];
  if (!meta?.views?.race?.channel || !meta?.views?.bubble) problems.push('缺少 views 配置');
  if (!years.length) problems.push('years 为空');
  for (const key of channelKeys) {
    if (!meta.channels[key]) problems.push(`通道 ${key} 无元信息`);
  }
  for (const iso of isos) {
    for (const key of channelKeys) {
      const arr = series[iso].channels[key];
      if (!Array.isArray(arr)) problems.push(`${iso}.${key} 不是数组`);
      else if (arr.length !== years.length) problems.push(`${iso}.${key} 长度 ${arr.length} ≠ 年份 ${years.length}`);
    }
  }
  const raceKey = meta?.views?.race?.channel;
  const b = meta?.views?.bubble || {};
  for (const key of [raceKey, b.x, b.y, b.size].filter(Boolean)) {
    if (!isos.some(iso => series[iso].channels[key]?.some(v => v !== null))) {
      problems.push(`通道 ${key} 全为空`);
    }
  }
  return problems;
}
