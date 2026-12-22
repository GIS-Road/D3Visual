# D3Visual · 通用动态数据可视化引擎

基于 D3.js v7 的**通用**动态可视化：只要数据是「多个主体 × 连续时间 × 若干数值指标」，就能生成动画。**不绑定 GDP**——指标名称、单位、口径、视图配置全部由数据文件描述，渲染层不认识任何具体指标。

两个视图：**排名竞速**（Bar Chart Race）与**动态气泡**（Gapminder 式）。适配微信公众号 900px 排版，带 PNG/GIF/CSV 导出。

> **双击即用**：`D3Visual_standalone.html` 是完整单文件（内嵌 d3 + 数据 + 样式 + GIF 编码器），无需 npm、无需服务器、无需联网，直接双击打开即可。

## 一、两种用法

### 用法 A：单文件（推荐给公众号排版）
直接双击 `D3Visual_standalone.html`。点「导入数据 JSON」换自己的数据，点「下载数据模板」拿结构。改数据不用改代码。

### 用法 B：Vite 工程（开发/改源码）
```bash
cd D3Visual
npm install
npm run dev        # http://127.0.0.1:5173
npm run build
npm run standalone # 重新生成单文件版（npm script 或 node scripts/build-standalone.mjs）
```

## 二、模板库：按主题分开（GDP / 人口 / …）

数据不挤在一个文件里，**每个主题一份独立模板**。页面顶部「数据模板」栏可一键切换：

| 模板 | 数据文件 | 竞速通道 | 气泡 x / y / size |
|---|---|---|---|
| GDP | `templates/gdp.json` | 现价GDP | 人均GDP(PPP) / 预期寿命 / 人口 |
| 人口 | `templates/population.json` | 总人口 | 城镇化率 / 预期寿命 / 人口 |
| 城镇化率 | `templates/urbanization.json` | 城镇化率 | 互联网使用率 / 预期寿命 / 人口 |
| 互联网使用率 | `templates/internet.json` | 互联网使用率 | 城镇化率 / 预期寿命 / 人口 |

- 切换即换整份数据：标题、图注、数据表、导出文件名全部跟着变。
- 「＋导入自定义」导入任何符合契约的 JSON；「下载当前模板」把当前主题存成文件供你制作。
- 模板全内嵌进单文件版，离线可切换。生成脚本 `npm run build-templates`；更新后 `npm run standalone` 重新打包。

## 三、用自己的数据（核心）

**3 步**：选一个内置模板或下载当前模板 → 按同结构填 `series.channels` → 导入 JSON。详细契约与示例见 **`数据模板说明.md`**。

数据本质是一个契约：
- `meta.channels`：定义任意数值通道（code / unit / label / format）
- `meta.views.race.channel`：竞速用哪个通道
- `meta.views.bubble.x/y/size`：气泡的 X、Y、半径用哪三个通道
- `years[]` + `series[].channels[].数组`：主体在各时间断面的数值

默认示例刻意**不用 GDP**：竞速=城镇化率，气泡 X=互联网使用率、Y=预期寿命、大小=人口（世界银行 WDI，12 主体 2000—2024）。GDP 版原始数据作为参考样例留在 `examples/gdp_wdi_参考样例.json`。

| 数据形态 | 竞速通道 | 气泡 x / y / size |
|---|---|---|
| 各省 GDP | gdpCurrentUSD | 人均GDP / 预期寿命 / 人口 |
| 连锁店经营 | 门店数 | 单店营收 / 评分 / 门店数 |
| 城市交通 | 地铁里程 | 常住人口 / 站点数 / 里程 |
| 气象 | 年均温 | 降水量 / 湿度 / 日照 |

## 四、目录结构

```
D3Visual/
├── D3Visual_standalone.html     ★ 双击即用的单文件成品
├── index.html / styles.css      Vite 页面（标题/图注由 JS 从 meta 注入）
├── src/
│   ├── main.js                  入口：状态/渲染/控件/导入/导出串联，动态生成文案
│   ├── state.js                 单一状态源
│   ├── data.js                  通道抽象 + 插值 + 颜色锁定 + 通用格式化 + setDataset
│   ├── render-race.js           排名竞速（SVG + Canvas 共用布局）
│   ├── render-bubble.js         动态气泡（SVG + Canvas 共用布局，轴范围自动计算）
│   ├── templates.js             模板库入口（静态 import，离线可切换）
│   └── export.js                PNG / GIF / CSV 导出（文件名/表头随数据）
├── templates/                   ★ 按主题拆分的独立模板
│   ├── manifest.json            模板清单（id/名称/描述/文件）
│   ├── gdp.json / population.json / urbanization.json / internet.json
├── dataset.config.json          WDI 抓取配置（channels 指标代码/国家/年份）
├── data/dataset.json            当前离线数据（通用契约，= urbanization 模板）
├── examples/                    GDP 版旧格式参考样例
├── scripts/
│   ├── fetch-dataset.js          通用抓取（读 config，抓任意 WDI 指标）
│   ├── fetch-data.js             旧版 GDP 专用抓取（保留）
│   ├── build-templates.js        从落盘数据拆出 4 份主题模板
│   └── build-standalone.mjs      打包单文件（函数式替换，避免 $& 注入 bug）
├── public/gif.worker.js         本地 GIF worker（单文件版内嵌为 Blob URL）
└── 数据模板说明.md                ★ 制作数据/导入的完整指南
```

## 五、从 WDI 自动生成数据

改 `dataset.config.json` 的 `channels`（指标代码）、`countries`、`years`，运行：
```bash
node scripts/fetch-dataset.js
```
重新抓取并写入 `data/dataset.json`。其他数据源只要输出符合契约的 JSON 即可直接导入。

## 六、交互与导出

- **播放/暂停**：连续时间推进，0.5×/1×/2×；**年份滑块**跳转；**前 8/前 12** 切换；**自适应/固定尺度**切换。
- **导入数据 JSON**：换整份数据，标题/bar/气泡/年份/数据表/CSV 全部跟着变。
- **导出**：当前帧 PNG（2× 高清 1800×1240）、GIF（本地 worker 逐帧编码，120ms/帧）、CSV（含元信息注释 + 全部通道原始值，文件名随数据标题）。

## 七、口径与限制

- 每个通道口径独立，**不可跨视图相减**；帧间数值为线性插值，仅为动画过渡、**非统计值**。
- 颜色按竞速通道末帧排名在科技蓝六色间插值后锁定主体，**不随名次变化**。
- 导入时校验：views 配置、years 非空、通道数组长度对齐 years、关键通道至少一个非空值；不通过会在状态栏提示，不渲染错误数据。
- 气泡轴范围按通道全期数据自动计算（含 6% 留白），适配任意量级。
- 未做地图视图（涉及中国地图合规底图与审图号），列为 v1.1。

## 八、浏览器验证（2026-12-21）

用 `puppeteer-core` + 系统 Chrome 真实跑通两条线：

| 场景 | 结果 |
|---|---|
| 单文件 file:// 直接打开 | 12 条竞速 + 标题 + 图注 + 12 行数据表 ✓ |
| 播放 2.2s | 2000 → 2004 ✓ |
| 切气泡视图 | 12 气泡 + 网格刻度 ✓ |
| 导入无关数据（门店数×营收，3 主体 5 年） | 标题/条形/气泡/年份/CSV 文件名全跟着变 ✓ |
| **模板库切换 4 个主题** | GDP/人口/城镇化率/互联网一键切换，标题/激活态/气泡/CSV 名全变 ✓ |
| PNG / GIF / CSV / 下载当前模板 | 全部触发成功 ✓ |
| Console / PageError | **0 错误** ✓ |

验证覆盖「换数据不换代码」与「按主题模板库切换」两项核心能力，已通过。

## 版本

- v1.0：GDP 专用排名竞速 + 气泡 + 导出
- v2.0：通用数据引擎——通道抽象、导入 JSON、动态文案、单文件双击即用
- **v2.1：按主题拆分的模板库（GDP/人口/城镇化率/互联网），一键切换 + 自定义导入（当前）**
- v2.2（建议）：动态 choropleth 地图（合规底图）、Excel→JSON 转换工具
