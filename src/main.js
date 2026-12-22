/**
 * 入口：串联状态、渲染、播放、控件、导入与导出。
 * 关键：渲染层不认识具体指标；标题/文案/数据表全部从当前 meta 动态生成。
 * 「导入 JSON」调用 setDataset 后重绘，无需改代码即可换任意随时间变化的二元变量数据。
 * data.js 的导出为 ESM live binding，setDataset 重新赋值后所有 import 处自动指向新数据。
 */
import { getState, setState, subscribe } from './state.js';
import * as Data from './data.js';
import { computeRaceFrame, renderRace, resetRaceMotion } from './render-race.js';
import { computeBubbleFrame, renderBubble } from './render-bubble.js';
import { exportPNG, exportGIF, exportCSV } from './export.js';
import { templateList, getTemplate, getTemplateInfo } from './templates.js';

const svg = document.getElementById('chart');
const statusEl = document.getElementById('status');
const slider = document.getElementById('year-slider');
const yearLabel = document.getElementById('year-label');
const playBtn = document.getElementById('play');

const status = msg => { statusEl.textContent = msg || ''; };
const yearsNow = () => Data.years;
const isosNow = () => Data.isos;

function currentFrame(s) {
  return s.view === 'race' ? computeRaceFrame(s.t, s, true) : computeBubbleFrame(s.t);
}
function draw(s) {
  if (!yearsNow().length) return;
  const f = currentFrame(s);
  if (s.view === 'race') renderRace(svg, f); else renderBubble(svg, f);
  yearLabel.textContent = f.year;
  slider.value = Math.round(s.t);
  return f;
}
subscribe(s => draw(s));

// ---- 播放循环 ----
let raf = null, lastTs = 0;
function tick(ts) {
  const s = getState();
  if (!lastTs) lastTs = ts;
  const dt = ts - lastTs; lastTs = ts;
  if (s.playing) {
    let nt = s.t + dt / s.speed;
    if (nt >= yearsNow().length - 1) {
      setState({ t: yearsNow().length - 1, playing: false });
      draw(getState()); stopLoop(); playBtn.textContent = '播放'; return;
    }
    setState({ t: nt });
  }
  raf = requestAnimationFrame(tick);
}
function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = null; lastTs = 0; }
function startLoop() { if (!raf) { lastTs = 0; raf = requestAnimationFrame(tick); } }

playBtn.onclick = () => {
  const s = getState();
  if (s.playing) { setState({ playing: false }); stopLoop(); playBtn.textContent = '播放'; }
  else {
    if (s.t >= yearsNow().length - 1) { resetRaceMotion(); setState({ t: 0 }); }
    setState({ playing: true }); playBtn.textContent = '暂停'; startLoop();
  }
};
slider.oninput = e => {
  if (getState().playing) { setState({ playing: false }); stopLoop(); playBtn.textContent = '播放'; }
  setState({ t: +e.target.value });
};
document.getElementById('reset').onclick = () => {
  setState({ playing: false, t: 0 }); stopLoop(); playBtn.textContent = '播放'; resetRaceMotion();
};
document.getElementById('speed').onchange = e => setState({ speed: +e.target.value });
document.getElementById('topn').onchange = e => setState({ topN: +e.target.value });
document.getElementById('scale-mode').onchange = e => setState({ scaleMode: e.target.value });

function setView(view) {
  setState({ view, playing: false }); stopLoop(); playBtn.textContent = '播放';
  resetRaceMotion();
  document.querySelectorAll('.tab').forEach(b => {
    const on = b.id === ('view-' + view);
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  draw(getState());
}
document.getElementById('view-race').onclick = () => setView('race');
document.getElementById('view-bubble').onclick = () => setView('bubble');

document.getElementById('export-png').onclick = () => {
  const s = getState();
  exportPNG(svg, s, () => currentFrame(s), status);
};
document.getElementById('export-gif').onclick = () => exportGIF(getState(), status);
document.getElementById('export-csv').onclick = () => exportCSV(status);

// ---- 从 meta 动态生成静态信息 ----
function buildHeaderAndNotes() {
  const m = Data.meta;
  document.getElementById('app-title').textContent = m.title;
  document.getElementById('app-subtitle').textContent = m.subtitle;
  const chList = Object.entries(m.channels)
    .map(([k, c]) => `${k}=${c.code}（${c.label}，${c.unit}）`).join('；');
  document.getElementById('notes-content').innerHTML = `
    <p><b>数据来源：</b>${m.source}（<a href="${m.sourceUrl}" target="_blank">指标主页</a>），接口 ${m.api || '—'}。抓取时间 ${m.fetchedAt}，数据源最后更新 ${m.lastUpdated || '—'}。</p>
    <p><b>通道：</b>${chList}</p>
    <p><b>说明：</b>${m.note || '—'}</p>
    <p><b>动画：</b>年度断面间线性插值生成过渡帧，插值数值仅为动画过渡、不是统计值。颜色按末帧「${m.channels[m.views.race.channel].label}」排名在科技蓝六色间插值后锁定主体，不随名次变化。</p>
    <p><b>尺度：</b>「自适应」随当前帧最大值重标定，「固定尺度」用全期最大值；图注会标明当前模式。自适应会放大落后主体的条形视觉，解读以数值为准。</p>
    <p><b>导入数据：</b>点「导入数据 JSON」选择符合模板结构的 json 即可换整份数据；也可点「下载数据模板」获取当前结构。所有文案、通道、单位、视图均从数据文件读取，无需改代码。</p>`;
}

function buildTable() {
  const m = Data.meta, ys = Data.years;
  const raceKey = m.views.race.channel;
  const raceCh = m.channels[raceKey];
  document.getElementById('data-table-summary').textContent =
    `原始数据表（${isosNow().length} 主体 × ${ys.length} 年 · 竞速通道「${raceCh.label}」，${raceCh.unit}）`;
  let html = '<table><thead><tr><th>主体</th>' + ys.map(y => `<th>${y}</th>`).join('') + '</tr></thead><tbody>';
  isosNow().forEach(iso => {
    const arr = Data.series[iso].channels[raceKey];
    html += `<tr><td>${Data.series[iso].name}</td>` + arr.map(v => `<td>${v === null ? '—' : Data.fmt(v, raceCh.format)}</td>`).join('') + '</tr>';
  });
  document.getElementById('data-table').innerHTML = html + '</tbody></table>';
}

function refreshStatic() {
  buildHeaderAndNotes(); buildTable();
  slider.max = String(Math.max(0, Data.years.length - 1));
}

// ---- 应用一份新数据（模板切换 / 自定义导入共用）----
let activeTemplateId = 'urbanization'; // 当前内置模板 id；自定义导入后置空
function markActiveTemplate(id) {
  activeTemplateId = id;
  document.querySelectorAll('.tpl-btn').forEach(b => b.classList.toggle('active', b.dataset.id === id));
}
function applyDataset(raw, okMsg) {
  Data.setDataset(raw);
  const problems = Data.validate();
  if (problems.length) { status('数据校验失败：' + problems.slice(0, 3).join('；')); return false; }
  resetRaceMotion();
  setState({ t: 0, playing: false }); stopLoop(); playBtn.textContent = '播放';
  refreshStatic(); draw(getState());
  status(okMsg || `已载入 ${isosNow().length} 主体 × ${Data.years.length} 年 × ${Object.keys(Data.meta.channels).length} 通道`);
  return true;
}

// ---- 模板库：按主题拆分的独立模板 ----
function buildTemplateButtons() {
  const box = document.getElementById('template-buttons');
  box.innerHTML = '';
  templateList.forEach(t => {
    const b = document.createElement('button');
    b.className = 'tpl-btn'; b.dataset.id = t.id;
    b.textContent = t.name; b.title = t.desc;
    b.onclick = () => {
      const raw = getTemplate(t.id);
      if (applyDataset(raw, `已载入模板「${t.name}」：${t.desc}`)) markActiveTemplate(t.id);
    };
    box.appendChild(b);
  });
  markActiveTemplate(activeTemplateId);
}

// ---- 自定义导入 JSON ----
document.getElementById('import-json').onchange = async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    status('正在读取 ' + file.name + '…');
    const raw = JSON.parse(await file.text());
    if (applyDataset(raw)) markActiveTemplate(null);
  } catch (err) {
    status('导入失败：' + err.message);
  }
  e.target.value = '';
};

// 下载当前数据作为模板（用户据此制作自己的数据）
document.getElementById('download-template').onclick = () => {
  const blob = new Blob([JSON.stringify(Data.exportable(), null, 2)], { type: 'application/json;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const info = activeTemplateId ? getTemplateInfo(activeTemplateId) : null;
  a.download = `D3Visual_${info ? info.name : '自定义'}_模板.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  status('当前模板已下载：按同结构填 series.channels 数值即可导入');
};

// 首帧
buildTemplateButtons();
refreshStatic();
const problems = Data.validate();
if (problems.length) status('数据校验警告：' + problems.slice(0, 3).join('；'));
draw(getState());
