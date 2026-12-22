/**
 * 单一状态源：所有控件只改这里，渲染函数只读这里。
 * 字段：view / t(连续年份索引 0..N-1) / playing / speed / topN / scaleMode / indicator
 */
const listeners = new Set();

const state = {
  view: 'race',
  t: 0,
  playing: false,
  speed: 550,
  topN: 12,
  scaleMode: 'auto'
};

export function getState() { return { ...state }; }

export function setState(patch) {
  let changed = false;
  for (const [k, v] of Object.entries(patch)) {
    if (state[k] !== v) { state[k] = v; changed = true; }
  }
  if (changed) listeners.forEach(fn => fn(getState()));
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
