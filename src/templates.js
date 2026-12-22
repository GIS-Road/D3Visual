/**
 * 模板库：按主题拆分的独立数据模板（GDP / 人口 / 城镇化率 / 互联网使用率）。
 * 静态 import 保证 Vite 与单文件版都能离线切换，不依赖运行时 fetch。
 * 每个模板自带完整契约（meta + series），选择即 setDataset 换整份数据。
 */
import manifest from '../templates/manifest.json';
import gdp from '../templates/gdp.json';
import population from '../templates/population.json';
import urbanization from '../templates/urbanization.json';
import internet from '../templates/internet.json';

const DATA = { gdp, population, urbanization, internet };

/** 模板列表（供页面渲染选择器） */
export const templateList = manifest.map(m => ({
  id: m.id, name: m.name, desc: m.desc, file: m.file
}));

/** 按 id 取模板数据（深拷贝，避免导入后污染内置模板） */
export function getTemplate(id) {
  const raw = DATA[id];
  if (!raw) throw new Error('未知模板：' + id);
  return JSON.parse(JSON.stringify(raw));
}

/** 按 id 取模板元信息 */
export function getTemplateInfo(id) {
  return templateList.find(t => t.id === id);
}
