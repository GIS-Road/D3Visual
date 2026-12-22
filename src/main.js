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


// ---- 16:9 视频录制工作室 ----
const videoCanvas = document.getElementById('video-preview');
const videoCtx = videoCanvas.getContext('2d');
const recordPanel = document.getElementById('record-panel');
const recordStatus = document.getElementById('record-status');
const recordStart = document.getElementById('record-start');
const recordStop = document.getElementById('record-stop');
let mediaRecorder = null, recordStream = null, recordRaf = null, recordStartedAt = 0;
let chartImage = null, chartImageUrl = null, recordChunks = [];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function drawVideoFrame(phase, elapsed, total, introSec, outroSec, title) {
  const w = videoCanvas.width, h = videoCanvas.height;
  const g = videoCtx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#061629'); g.addColorStop(.55, '#0a2944'); g.addColorStop(1, '#03101f');
  videoCtx.fillStyle = g; videoCtx.fillRect(0, 0, w, h);
  // 轻量数字网格与光点
  videoCtx.strokeStyle = 'rgba(73,167,220,.10)'; videoCtx.lineWidth = 1;
  for (let x=0;x<w;x+=80) { videoCtx.beginPath(); videoCtx.moveTo(x,0); videoCtx.lineTo(x,h); videoCtx.stroke(); }
  for (let y=0;y<h;y+=80) { videoCtx.beginPath(); videoCtx.moveTo(0,y); videoCtx.lineTo(w,y); videoCtx.stroke(); }
  videoCtx.fillStyle = '#eaf7ff'; videoCtx.textAlign = 'left';
  if (phase === 'intro') {
    videoCtx.textAlign = 'center';
    videoCtx.fillStyle = '#53d8f4'; videoCtx.font = '600 25px Arial, sans-serif'; videoCtx.fillText('D3VISUAL  /  GLOBAL DATA STORY', w/2, 300);
    videoCtx.fillStyle = '#f1f8ff'; videoCtx.font = '700 64px "Microsoft YaHei", sans-serif'; videoCtx.fillText(title, w/2, 405);
    videoCtx.fillStyle = '#9fc2df'; videoCtx.font = '28px "Microsoft YaHei", sans-serif'; videoCtx.fillText(`${yearsNow()[0]} — ${yearsNow().at(-1)}  ·  全球发展数据动态叙事`, w/2, 470);
    videoCtx.strokeStyle = 'rgba(0,217,255,.65)'; videoCtx.beginPath(); videoCtx.moveTo(440,520); videoCtx.lineTo(1160,520); videoCtx.stroke();
    videoCtx.fillStyle = '#7fa6c5'; videoCtx.font = '20px Arial'; videoCtx.fillText('POWERED BY D3.JS', w/2, 570);
  } else {
    if (chartImage) {
      const maxW = 1450, maxH = 735, scale = Math.min(maxW/chartImage.width, maxH/chartImage.height);
      const dw = chartImage.width*scale, dh=chartImage.height*scale;
      videoCtx.drawImage(chartImage, (w-dw)/2, 82+(maxH-dh)/2, dw, dh);
    }
    // 顶部标题与年度数字
    videoCtx.textAlign = 'left'; videoCtx.fillStyle = '#8edcf2'; videoCtx.font = '600 19px Arial'; videoCtx.fillText('D3VISUAL  /  GLOBAL DEVELOPMENT', 74, 48);
    videoCtx.textAlign = 'right'; videoCtx.fillStyle = '#eafaff'; videoCtx.font = '700 76px Arial, sans-serif';
    const f = currentFrame(getState()); videoCtx.shadowColor='rgba(0,217,255,.45)'; videoCtx.shadowBlur=18; videoCtx.fillText(String(f.year), 1525, 145); videoCtx.shadowBlur=0;
    // 底部来源与时间进度字幕
    const meta = Data.meta;
    videoCtx.fillStyle='rgba(3,15,28,.88)'; videoCtx.fillRect(0,830,w,70);
    videoCtx.textAlign='left'; videoCtx.fillStyle='#d5eafa'; videoCtx.font='20px "Microsoft YaHei", sans-serif';
    videoCtx.fillText(`数据来源：${meta.source || '数据集来源说明'}`, 70, 870);
    videoCtx.textAlign='right'; videoCtx.fillStyle='#7fa9c7'; videoCtx.font='17px Arial'; videoCtx.fillText(`SOURCE · ${meta.lastUpdated || meta.fetchedAt || '数据口径见说明'}`, 1530, 870);
    videoCtx.fillStyle='rgba(0,217,255,.18)'; videoCtx.fillRect(0,895,w,5);
    videoCtx.fillStyle='#00d9ff'; videoCtx.fillRect(0,895,w*Math.min(1,elapsed/total),5);
    if (phase === 'outro') {
      videoCtx.fillStyle='rgba(2,12,24,.82)'; videoCtx.fillRect(0,0,w,h);
      videoCtx.textAlign='center'; videoCtx.fillStyle='#f0f9ff'; videoCtx.font='700 58px "Microsoft YaHei", sans-serif'; videoCtx.fillText('数据映照世界 · 洞察发展未来',w/2,420);
      videoCtx.fillStyle='#7fdcf0'; videoCtx.font='24px Arial'; videoCtx.fillText('D3VISUAL  ·  GLOBAL DATA STORIES',w/2,485);
      videoCtx.fillStyle='#b5cce0'; videoCtx.font='19px "Microsoft YaHei", sans-serif'; videoCtx.fillText(`数据来源：${meta.source || '详见数据说明'}  |  指标口径以原始数据为准`,w/2,555);
    }
  }
}

async function captureSvgImage() {
  if (chartImageUrl) URL.revokeObjectURL(chartImageUrl);
  const clone = svg.cloneNode(true); clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
  const xml = new XMLSerializer().serializeToString(clone);
  chartImageUrl = URL.createObjectURL(new Blob([xml],{type:'image/svg+xml;charset=utf-8'}));
  const img = new Image();
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=chartImageUrl;});
  chartImage = img;
}

function stopVideoRecording() {
  if (recordRaf) cancelAnimationFrame(recordRaf); recordRaf=null;
  if (getState().playing) setState({playing:false}); stopLoop(); playBtn.textContent='播放';
  if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
  recordStart.disabled=false; recordStop.disabled=true;
}

recordStart.onclick = async () => {
  if (!('MediaRecorder' in window) || !videoCanvas.captureStream) {
    recordStatus.textContent='当前浏览器不支持网页视频录制，请使用最新版 Chrome 或 Edge。'; return;
  }
  const total = Number(document.getElementById('record-duration').value);
  const introSec = Number(document.getElementById('intro-duration').value);
  const outroSec = Number(document.getElementById('outro-duration').value);
  if (introSec + outroSec >= total - 3) { recordStatus.textContent='片头和片尾总时长需至少比视频总时长少 3 秒。'; return; }
  try {
    setState({playing:false,t:0,view:'race'}); stopLoop(); resetRaceMotion();
    document.getElementById('view-race').click();
    const speed = Math.max(50, (total-introSec-outroSec)*1000/Math.max(1,yearsNow().length-1));
    setState({t:0,speed,playing:false}); draw(getState());
    await captureSvgImage();
    recordChunks=[]; recordStream=videoCanvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    mediaRecorder = new MediaRecorder(recordStream,{mimeType:mime,videoBitsPerSecond:8000000});
    mediaRecorder.ondataavailable=e=>{if(e.data && e.data.size)recordChunks.push(e.data);};
    mediaRecorder.onstop=()=>{
      const blob=new Blob(recordChunks,{type:'video/webm'}); const url=URL.createObjectURL(blob);
      const a=document.createElement('a'); a.href=url; a.download=`D3Visual_${Data.meta.title || '全球数据'}_${total}s.webm`; document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),10000); recordStream?.getTracks().forEach(t=>t.stop());
      recordStatus.textContent=`录制完成，视频大小 ${(blob.size/1024/1024).toFixed(1)} MB。已下载 WebM 文件；如需公众号常用 MP4，可用剪辑软件转换。`;
      recordPanel.classList.remove('recording'); document.body.classList.remove('video-recording');
    };
    recordPanel.classList.add('recording'); document.body.classList.add('video-recording'); recordStart.disabled=true; recordStop.disabled=false;
    recordStatus.textContent='正在录制…请保持页面在前台，录制期间不要切换标签页。';
    mediaRecorder.start(250); recordStartedAt=performance.now();
    const title=document.getElementById('record-title').value || Data.meta.title;
    const durationMs=total*1000, introMs=introSec*1000, outroMs=outroSec*1000, playMs=durationMs-introMs-outroMs;
    function renderCapture(now) {
      const elapsed=now-recordStartedAt;
      if(elapsed<introMs){drawVideoFrame('intro',elapsed/1000,total,introSec,outroSec,title);}
      else if(elapsed<durationMs-outroMs){
        const progress=(elapsed-introMs)/playMs;
        const t=progress*(yearsNow().length-1); setState({t}); draw(getState());
        // 同步更新 SVG 快照，供 Canvas 合成
        if (Math.floor(elapsed/100)%2===0) captureSvgImage().then(()=>drawVideoFrame('chart',elapsed/1000,total,introSec,outroSec,title)).catch(()=>{});
        drawVideoFrame('chart',elapsed/1000,total,introSec,outroSec,title);
      } else { drawVideoFrame('outro',elapsed/1000,total,introSec,outroSec,title); }
      if(elapsed>=durationMs){stopVideoRecording();return;}
      recordRaf=requestAnimationFrame(renderCapture);
    }
    recordRaf=requestAnimationFrame(renderCapture);
  } catch(err) { recordStatus.textContent='启动录制失败：'+err.message; recordStart.disabled=false; recordStop.disabled=true; recordPanel.classList.remove('recording'); document.body.classList.remove('video-recording'); }
};
recordStop.onclick=stopVideoRecording;

// 首帧
buildTemplateButtons();
refreshStatic();
const problems = Data.validate();
if (problems.length) status('数据校验警告：' + problems.slice(0, 3).join('；'));
draw(getState());
