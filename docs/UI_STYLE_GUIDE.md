# easy-web-tab UI 规范与代码风格

> **本文件是 UI / 组件层的唯一规范来源**，与根目录 `AGENTS.md` 互补：>   
> `AGENTS.md` 管**数据层与业务约定**（store、备份、版本号、测试命令），本文件管**视觉层与组件约定**。>   
> 两者冲突时，以本文件的 UI 规则为准（`AGENTS.md` 未覆盖 UI 细节）。
>
> **核心目标：消除"双轨道"——同一个功能不允许存在两套实现。**

---

## 0. 第一原则：先对照，后新增

写任何 UI 前，**必须先回答一个问题**：项目里**是否已有同类实现**？

| 场景       | 做法                                                                          |
| -------- | --------------------------------------------------------------------------- |
| 要加"保存"按钮 | 先查 §2.1 按钮体系 → 用 `.btn-submit` / `.ui-btn--primary`，**不要**自造 `.my-save-btn` |
| 要加弹框     | 先查 §2.2 → 用 `BaseDialog`，**不要**自造 `.my-modal-overlay`                       |
| 要加卡片     | 先查 §2.4 → 用 `.ui-card`，**不要**自造 `.my-card`                                  |
| 要加输入框    | 先查 §2.3 → 优先 `el-input`，特殊类型才用 `.ui-input`                                  |
| 要用颜色/间距  | 先查 §1 token，**不要**写裸 `#3b82f6` / `14px`                                     |

**如果你必须写新样式，说明现有体系不满足需求——此时先扩展全局体系，再使用，而不是在业务组件里局部实现。**

---

## 1. Design Token

所有 token 定义在 `src/style.css`（`:root`）。主题覆盖在 `src/styles/themes.css`。  
**一律写 `var(--token)`，不带字面量兜底**（2026-11 起）。历史上满屏的 `var(--color-primary, #3b82f6)` 已于 `83e6ccf` 全部移除，原因很直接：兜底会把「令牌名写错 / 令牌没定义」变成静默降级——`--color-text-soft` 就曾长期未定义、34 处各自兜到 4 个不同 hex，肉眼完全看不出来。缺令牌要在 `npm run lint` 里报错，而不是藏起来。真正需要「取不到就用这个」的语义兜底可保留（如 `var(--preview-color, #667eea)`）。

### 1.1 颜色

| 语义   | Token                                                               | 典型用途               |
| ---- | ------------------------------------------------------------------- | ------------------ |
| 主色   | `--color-primary` / `--color-primary-hover`                         | 主按钮、选中态、focus 环、链接 |
| 主色软底 | `--color-primary-soft`                                              | 选中行底、标签底           |
| 主色**当文字** | `--color-primary-text`                                        | 只要是 `color:`，一律用它（7 套 accent 各自取值） |
| 主色**实底+白字** | `--color-primary-solid` / `-solid-hover`                    | 主按钮、选中分段；各 accent 取「白字 ≥4.5:1」的档位，见 §1.4 |
| 成功   | `--color-success` / `-hover` / `-soft`                              | 成功提示、启用态           |
| 警告   | `--color-warning` / `-hover` / `-soft`                              | 警告徽标               |
| 危险   | `--color-error` / `-hover` / `-soft`                                | 删除按钮、错误态、校验错误      |
| 功能色**当文字** | `--color-success-text` / `--color-warning-text` / `--color-error-text` | 只要是 `color:`，一律用它仨 |
| 页面底  | `--color-bg`                                                        | 页面最底层背景            |
| 卡片面  | `--color-bg-card`                                                   | 卡片/弹框/面板表面         |
| 悬停面  | `--color-bg-hover` / `--color-bg-active`                            | hover / active 背景  |
| 输入面  | `--color-bg-input`                                                  | 输入框底               |
| 边框   | `--color-border` / `--color-border-hover` / `--color-border-strong` | 常规/悬停/强调边框         |
| 文字   | `--color-text` / `-secondary` / `-muted` / `-soft`                  | 正文/次要/弱化/禁用（均指向墨色阶梯） |

> 另有 `--color-slate-50..900` 中性灰阶、`--color-surface` / `--color-surface-2`、`--color-shadow`。

#### 功能色分两套：做实底的 vs 当文字的（2026-11 新增）

`--color-success`（#10b981）当文字放白底只有 **2.9:1**，`--color-error`（#ef4444）是 **3.8:1**，都过不了 AA 的 4.5:1。所以每个功能色有两个用途不同的令牌：

| 用途 | 用哪个 | 值 |
| --- | --- | --- |
| 实底 / 边框 / 图标 | `--color-success` `-warning` `-error`（500 级） | 亮 `#10b981` / `#f59e0b` / `#ef4444`，暗同值 |
| **文字**（`color:`） | `--color-success-text` `-warning-text` `-error-text` | 亮 700 级 `#047857` / `#b45309` / `#b91c1c`，暗 400 级 `#34d399` / `#fbbf24` / `#f87171` |

暗色之所以要反过来提亮：暗底上 700 级反而看不清。

**配套的坑**：`-soft` 浅底是固定浅色（`#d1fae5` 等），暗色下若不覆写，就是「深色界面上贴一块浅色补丁」，再配上已提亮的 `-text` 就是浅字压浅底（实测 `wp-stat.is-success` 从 3.32 掉到 1.7）。`dark.css` 已把三个 `-soft` 改成 `rgba(...,0.16)` 低透明度彩色，与 `--ds-*-soft` / `--color-primary-soft` 同一写法。

**同一个坑还有一个没堵**：`--color-primary-light`（更淡一档的主色底，用于选中页签、统计卡、日历今天列）亮色侧是 `#eff6ff` 这类近白，`themes.css` 的 `html[data-accent='x']` 无条件块在暗色下也生效 → 近白底 + 已提亮的 300 级字，`.wp-day-head.is-today` 实测只剩 **2.36:1**。已在 `dark.css` 与 7 个 `html.dark[data-accent='x']` 块补 `rgba(主色, 0.12)`。

> 判断口径：凡是**承载文字的浅色表面**令牌（`-soft` / `-light` / `-50` / `-100`），都必须有一个暗色版本。只写亮色版本 = 暗色下白补丁。

> 同类问题还剩一类没解决：`--color-primary` 当文字压在 `--color-primary-soft` 上（图书馆标签、智能工作台导航，暗色 1.96~2.24）。要修得给 7 套 accent 各配一个 `--color-primary-text`，属独立工作量。

#### 强调色也分两套：`--color-primary` vs `--color-primary-text`（2026-11 新增）

同一个坑，只是换到了主色上：`--color-primary` 是 **500 级**，做**实底 / 边框 / 图标**没问题，但一旦写进 `color:` 就不够——

| 场景 | `--color-primary` 实测对比度 |
| --- | --- |
| 白底 | 3.68:1（蓝） / 2.09:1（绿） |
| `--color-primary-soft` 合成底 | 3.27（蓝） / 3.19（米黄） / 2.09（绿） / **1.96（暗色图书馆标签）** |

因此新增 `--color-primary-text`，**规则只有一条：只要声明是 `color:`（含 `-webkit-text-fill-color`），就用 `-text`；`background` / `border-color` / `fill` / `stroke` 继续用 `--color-primary`。**

取值方式不是「统一写 700」，而是**每套 accent 取「在 `primary-soft` 合成底色上 ≥4.8:1 的最浅一档」**（留 0.3 余量，防止合成取整后跌破 4.5）。结果各主题档位并不一致——绿色主色太亮，要到 800 级，紫/红 600 就够：

| accent | 亮色 `-text` | 档位 | 对比度 | 暗色 `-text` | 档位 | 对比度 |
| --- | --- | --- | --- | --- | --- | --- |
| blue | `#1d4ed8` | 700 | 5.96 | `#93c5fd` | 300 | 6.26 |
| brown | `#6f4a30` | 700 | 6.20 | `#d6b693` | 300 | 5.82 |
| pink | `#be185d` | 700 | 5.35 | `#f9a8d4` | 300 | 6.59 |
| green | `#166534` | 800 | 6.54 | `#4ade80` | 400 | 5.84 |
| purple | `#7c3aed` | 600 | 5.04 | `#c4b5fd` | 300 | 6.33 |
| red | `#a60d24` | 600 | 6.54 | `#ea7e7e` | 300 | 4.91 |
| gray | `#495463` | 700 | 6.03 | `#9fadb6` | 300 | 4.91 |

**为什么必须先算「合成底」**：`--color-primary-soft` 是 `rgba()`，实际底色 = 该色以 alpha 叠在 `--color-bg-card` 上。7 套主题的 `-bg-card` 和 alpha 都不同（米黄/莫兰迪的卡片本身不是纯白），所以亮色对比度要在**各自的合成色**上验，不能拿白底套。

**暗色侧为什么跳这么多档**：亮色是「加深」思路（500→600~800），暗色必须反过来「提亮」（500→300/400），700 级在深底上等于隐形。这和功能色 `-text` 的暗色处理是同一个道理。

**别碰图标**：`color:` 也常被用来给内联 SVG 上色（`stroke/fill: currentColor`）。把图标一起换成 `-text` 会让暗色下的图标发灰发淡。批量迁移时按选择器排除：含 `svg` / `el-icon` / `::before` / `::after`，以及 `.panel-icon`、`.tb-card-icon`、`.ov-card-icon` 这类具名图标类（共 22 处，留 `--color-primary`）。

**一个反例**：乘法表 `.mt-cell.is-focus` 原本 `color` 与 `background` 都是 `--color-primary`（1:1，完全看不见），口诀模式靠 `.is-small` 的 `#fff` 掩盖了它。这种「实底上放字」属于另一类问题（白字压饱和色），必须压白字，**不能**换 `-text`。

> 另有 `--color-slate-50..900` 中性灰阶、`--color-surface` / `--color-surface-2`、`--color-shadow`。

#### 墨色阶梯 `--ink-1..4`（文字色唯一真源，2026-11 新增）

`--color-text*` / `--ds-text*` / `--text-strong` 全部只是**别名**，真值只有这四级。每套主题（7 accent × 明暗，共 14 组）各自定义一份：色相跟随本主题次要色、饱和度封顶 20%，亮度按对比度目标反解。

| 令牌 | 角色 | 对比度目标（vs 本主题 `--color-bg-card`） | 蓝色主题亮色实测 |
| --- | --- | --- | --- |
| `--ink-1` | 标题 / 正文 | ≥ 9:1 | `#16233a` |
| `--ink-2` | 表头 / 标签 | ≥ 7:1 | `#445064` |
| `--ink-3` | 说明 / 时间戳 / 占位 | ≥ 5.2:1 | `#5b677f` |
| `--ink-4` | 禁用态 | ≥ 3.8:1 | `#6a7995` |

**组件里不要再写 `#333` / `#666` / `#999` / `#94a3b8` 这类灰**——它们是 7 套主题 × 明暗下的赌运气，任何单一字面灰必然在其中一半主题里不达标。这是本项目历史上最大的排版债，已于 `f0824f8` 收敛。

> 米黄 / 莫兰迪两套配色的正文色刻意保持原值（用户偏好暖色低对比观感），只加深了 ink-3/4，不要再往上提。

### 1.2 间距

`--space-1..8` = **4 / 8 / 12 / 16 / 20 / 24 / 32px**（无 5/7，勿自造）。  
基础组件内必须使用；业务组件优先复用，确需新值时先考虑是否该扩展此表。

### 1.3 圆角 / 阴影 / 字体 / 动效

- 圆角：`--radius-sm 4` / `--radius-md 8`（**控件默认**）/ `--radius-lg 12`（弹框、卡片）/ `--radius-xl 16` / `--radius-full`
- 阴影：`--shadow-sm` / `--shadow-md`（悬浮）/ `--shadow-lg` / `--shadow-card` / `--shadow-card-hover` / `--shadow-modal`（弹框）/ `--shadow-dropdown`
- 字号：**8 级 `--fs-*` 是唯一真源**（2026-11 起），见 §1.7；行高 `--line-height-tight/base/relaxed`
- 动效：`--motion-duration 220ms` / `--motion-ease` / `--motion-hover-rise`（上浮 1px）/ `--motion-press`（缩放 0.97）
- 兼容旧写法：`--transition-fast/base/slow`（仍在用，尽量迁移到 `--motion-*`）

### 1.4 主题（accent）

`themes.css` 提供 **8 套**：`blue`（`:root` 兜底）/ `brown` / `pink` / `green` / `purple` / `red` / `gray` / `graphite`，
通过 `html[data-accent='x']` 切换。每套三层：无条件主色块 + `html:not(.dark)` 浅色表面块 + `html.dark` 深色表面块。
出厂默认是 `china-red`（`stores/theme.ts` 的 `DEFAULT_THEME_ID`），`跟随系统` 为附加项。

| 规则 | 说明 |
| --- | --- |
| 色值唯一真源 | 文件顶部 `:root` 的 `--theme-<accent>-primary/surface/surface-dark/solid/solid-hover`；主题块反向引用，`ThemeToggle` 预览也只读它。**禁止再复制第二份色表** |
| `--color-primary` | 500 级，只用于边框 / 图标 / focus 环；`color:` 一律用 `--color-primary-text` |
| `--color-primary-solid` | 「实底 + 白字」专用。500 级白字对比度 blue 3.68 / green 2.28，6/7 主题不达 AA 4.5，故各主题取「白字 ≥4.5 的最浅档位」。在 `.ui-btn--primary` 别名组、`.seg-opt.active` 与 `html .el-button--primary` 上重定义 `--color-primary` 指向它，组件 scoped 里的 `var(--color-primary)` 背景会自动继承，无需逐个改 |
| `--color-primary-light` | 选中态淡底由文件末尾两条统一规则提供：亮色取 `--color-primary-50`、暗色 `color-mix(400 档 12%)`。**不要在各主题块里再声明**（此前 7 套取 50/100/自造档，深浅差近 50%） |
| 暗色高亮面 | `--dark-accent-surface/text/border` 定义在 `dark.css` 的 `html.dark` 块，替代散落在 30+ 面板的 `#1e3a5f` / `#60a5fa` / `#93c5fd`，跟随 accent |
| 首屏 | `index.html` 内联脚本读 nav 的 localStorage 影子副本，在首次绘制前写好 `data-accent` / `dark` / `data-theme`；**改 THEMES 时必须同步这份映射**，由 `scripts/probe-theme-tokens.mjs` 校验 |
| 极简形态层 | `graphite` 额外覆盖留白 / 圆角 / 阴影 / 动效（`themes.css` 末尾），仅 `html[data-accent='graphite']` 生效；同步覆盖 `--ui-*` 以兼容界面美化派生层，用户自定义值走内联变量优先 |
| info 语义 | 刻意中性（EP `--el-color-info` 灰），不随 accent；项目侧不再定义恒蓝的 `--color-info*` |

加载位置：`dark.css` 与 `themes.css` 都在 **`App.vue` 的 `<style>` 里 `@import`**（dark 在前），
不是 `main.ts`。顺序保证 themes.css 覆盖 dark.css 的兜底主色。守卫：`npm run qa:theme`。

### 1.5 硬编码色禁令

| 场景     | ❌ 禁止                        | ✅ 正确                                             |
| ------ | --------------------------- | ------------------------------------------------ |
| 组件里的主色 | `color: #3b82f6`            | `color: var(--color-primary)`                    |
| 边框     | `border: 1px solid #e2e8f0` | `border: 1px solid var(--color-border)`          |
| 卡片底    | `background: #fff`          | `background: var(--color-bg-card)`               |

**只有以下情况可保留字面色**（它们本就不该跟随主题）：

- 分类/状态语义色（成绩等级、进货/出库三色、倒计时紧迫度、性别徽章等刻意区分色）
- 图表 / canvas / SVG 的 fill、stroke
- `linear-gradient` / `radial-gradient` 的色标
- 彩色实底上的白色前景字（`color:#fff` 配彩色底）
- **`<script>` 内导出的 HTML/Excel 字符串**——CSS 变量在其中不解析，替换会导致底色丢失
- 暗色模式专用手调色板（被 `html.dark` 包裹的刻意高对比组合）

> **判断标准**：切换主题色时，这个颜色**该不该跟着变**？该变 → 用 token；不该变 → 保留。

色值类违规已由 `npm run lint:style` 自动拦截，规则与豁免见 §1.7。

---

### 1.6 Design System v2（`--ds-*`，2026-10-31 新增）

「现代 SaaS 扁平」可复用 Token 子系统（规格来源：添加 App 参考稿）。定义在 `src/style.css` 的 `:root`，暗色覆盖在 `dark.css` 的 `html.dark`。**消费方只允许引用 `--ds-*`，禁止在组件里写裸值。**

| 类别 | Token | 值 / 说明 |
| --- | --- | --- |
| 表面 | `--ds-bg` / `--ds-card` / `--ds-card-2` / `--ds-line` | `#f7f8fa` 页面底 / `#fff` 卡片 / 卡内浅灰区 / `#ececf0` 分隔线（**固定值不随 accent**，暗色由 dark.css 覆盖） |
| 文字 | `--ds-text` / `--ds-text-2` / `--ds-text-3` | `#1f2329` / `#646a73` / `#9aa0a6` 三级灰度，层级靠灰度不靠彩色 |
| 强调 | `--ds-primary` / `-hover` / `-soft` | **alias 到 `--color-primary` 体系**（保持 7 套主题 + 明暗自适应）；要锁死参考稿蓝就改成固定值 |
| 语义 | `--ds-danger` / `-soft`、`--ds-success` / `-soft` | 必填星号 / 推荐徽章等小面积点缀 |
| 圆角 | `--ds-radius-card` 12 / `--ds-radius-ctrl` 8 / `--ds-radius-pill` 999 | 卡片 / 控件 / 标签 |
| 字号 | `--ds-fs-title` 24 / `--ds-fs-section` 16 / `--ds-fs-body` 14 / `--ds-fs-body-sm` 13 / `--ds-fs-label` 12 | 信息优先级靠字号拉开；title 配 700，section 配 600 |
| 留白 | `--ds-gap-card` 16 / `--ds-gap-block` 24 | 卡片内边距 / 区块间距（其余间距复用 `--space-*`） |

当前消费方：博客后台全部页面（`BlogAdminView` / `BlogPosts` / `BlogGallery` / `BlogTrash` / `BlogSettingsPanel` / `BlogEditor` 侧栏区块标题）。新页面若要采用同一 look，直接引用本表，**不要**再复制一份值。

### 1.7 字号阶梯与 lint 守卫（2026-11 新增）

10 档，定义在 `src/style.css` 的 `:root`：

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--fs-caption` | 12px | 辅助说明 / 时间戳 / 表头 |
| `--fs-sm` | 13px | 表格内容 / 表单标签 / 次要正文 |
| `--fs-body` | 14px | 默认 UI 正文（存量最高频） |
| `--fs-md` | 15px | 宽松正文 / 大号输入 |
| `--fs-lg` | 16px | 阅读正文 / 卡片标题 |
| `--fs-title` | 18px | 区块标题 |
| `--fs-h2` | 22px | 页面标题 |
| `--fs-h1` | 28px | 页面大标题 |
| `--fs-display` | 32px | 统计数值：分数 / 勋章数 / 倒计时天数 |
| `--fs-hero` | 40px | 计时器 / 倒计时 / 封面大字 |

`--font-size-*`（`xs`..`4xl`）是 v1 旧阶梯，与 `--fs-*` 并存但**不再新增引用**，迁移完再删。

**12px 是下限。** 11 / 11.5 / 12.5px 一律并到 `--fs-caption` 或 `--fs-sm`（2026-11-04 已把 58 处 11/11.5px 全部提到 `--fs-caption`，工具箱小字从 369 处降到 0）。

**唯一例外：固定网格内的可视化标注可以用 9 / 10px。** 判据是「放大之后会不会撑破格子」，成立才允许，且必须在注释里写明原因。当前合法清单：

| 位置 | 字号 | 原因 |
| --- | --- | --- |
| `PeriodicTableTool` `.pt-num` 原子序号 / `.pt-cn` 中文名 | 9 / 10px | 元素格尺寸固定，118 个格子同时放大必溢出 |
| `MultiplicationTableTool` `.mt-cell` @≤480px | 10px | 移动端压缩表格 |
| `PianoTool` `.pn-label` 音名 | 10px | 琴键宽度固定 |
| `ChartColorTool` 色块标注 | 10px | 图形注记 |
| `CalendarTool` `.tu-cal-tag` 格内标签 | 10px | 日历格子窄 |
| `HabitCalendarCard` 打卡角标 | 9px | 日格角标，放大压字 |

这些不追求令牌化 —— 它们不是 UI 正文，属图形注记，跟图表轴标签同级。

#### 守卫怎么用

```bash
npm run lint:style          # 只报「超出基线的新增」，日常与 CI 用（已串进 npm run lint）
npm run lint:style:report   # 全量总账，用于排治理计划
node scripts/check-style-tokens.mjs --update-baseline   # 治理一处后收紧基线
```

三条规则：

1. `font-size` 必须是 `var(--fs-*)` —— 禁止 `12px` / `0.9em` / `90%`；
2. 文字色（`color` / `-webkit-text-fill-color`）必须是 `var(--*)` —— 禁止 `#hex` / `rgb()` / 颜色关键字；
3. `var(--x)` 引用的令牌必须真有定义 —— 专防「名字猜错」这一类：`--color-text-primary`、`--color-danger`、`--color-link` 等 20 多个别名从来没被定义过，全靠兜底 hex 装死。

**只扫 CSS 上下文**：`.css` 全文、`.vue` 的 `<style>` 块、模板里的静态 `style=""`。`<script>` 里的 ECharts / Canvas 配置与 `:style` / `v-bind:style` 绑定不参与 —— 那是图表配色和 JS 对象，不归令牌体系管（否则近半数命中都是假阳性）。

存量按文件计数记在 `scripts/style-token-baseline.json`，ratchet 只允许变小。截至 2026-11-04：**470 处字面量**（已从 688 收敛）+ 74 处死别名引用。剩下的主要是三类：`src/toolbox/**` 里逐断点的装饰尺寸（如退休计算 38px↔30px、考试 32px↔36px，并成单一令牌会破坏断点行为）、约 160 处 `color: #fff` 压色白字（缺 `--color-on-accent` 令牌）、以及 12.5px（卡在 caption 与 sm 之间，几乎全在工具箱密集区）。

> **压色白字（2026-11 结论）**：`--color-on-accent` 已定义（`#fff`），全局按钮基类与 EP 弹框按钮已消费；
> 但存量仍有约 160 处 `color:#fff` 写在组件 scoped 里（含压图片/深底的场景），未机械替换。
> 白字可读性不靠改前景解决，而是把实底换成 `--color-primary-solid`（§1.4）——各主题实测 ≥4.5:1。

---

## 1.8 界面美化（UiStyle，2026-11 新增）

**一句话**：把「同类元素的默认规则」从散落的 CSS 收拢成一份**带默认值与取值域的清单**，既能集中管理，也允许按设备调整。**默认 = 现状**，不调任何一项时视觉零变化。

### 定位与文件

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 配置（唯一真源） | `src/config/uiStyle.ts` | 有哪些项、默认多少、能取哪些值。**不含 CSS** |
| 纯逻辑 | `src/composables/uiStyleCore.ts` | `normalizeUiStyle` / `compileUiStyleVars` / `uiStyleCssText`，可单测（`npm run test:uistyle`，7 断言） |
| 运行时 | `src/composables/useUiStyle.ts` | 写 `<html>` 内联变量 + 持久化（nav 偏好键 `ui-style`） |
| 派生 CSS | `src/styles/ui-style.css` | `--ui-*` → 既有 token 与 EP 变量，`main.ts` 中**最后**引入 |
| 面板 | `src/components/common/UiStylePanel.vue` | 设置 → 个性化 → 界面美化 |

### 覆盖项总表

| 组 | 项 | CSS 变量 | 默认 | 可选值 | 实际消费者 |
| --- | --- | --- | --- | --- | --- |
| 布局 | 内容区边距 | `--ui-content-pad` | 16px | 12 / 16 / 20 / 24 | `.wb-content` / `.bs-content` / `.st-content` / `.tv-content` |
| 布局 | 卡片内边距 | `--ui-card-pad` | 16px | 12 / 16 / 20 / 24 | `.tw-card`、`.panel-scope .stat-card` |
| 尺寸 | 控件高度 | `--ui-ctrl-h` | 36px | 32 / 36 / 40 / 44 | `--input-height(-sm/-lg)`、`.ui-btn`、`.el-button`、`.el-radio-button__inner`、`.seg-control/.seg-opt`、`.close-btn` 及同组关闭按钮、`.btn-sort`、`.stt-week-btn`、`.btn-detail`、`.nav-btn`、`--el-component-size` |
| 尺寸 | 表格行距 | `--ui-table-cell-py` | 8px | 6 / 8 / 12 | `el-table` 的 `td/th.el-table__cell` 上下内边距 |
| 字号 | 字号缩放 | `--ui-fs-scale` | 1 | 0.9 / 0.95 / 1 / 1.05 / 1.1 | `--fs-*` 十档 + 旧阶梯 `--font-size-*`（两套同比缩，避免半屏变大） |
| 字号 | 正文行高 | `--ui-line-height` | 1.6 | 1.5 / 1.6 / 1.75 | `--line-height-base` |
| 字号 | 辅助文字 | （离散） | 标准 | 标准 / 加深 | 加深时 `--color-text-muted → var(--ink-2)`、`--color-text-soft → var(--ink-3)`，仍跟随 accent |
| 间距 | 组件间距 | `--ui-space-scale` | 1 | 0.85 / 1 / 1.15 | `--space-1..8` 七档同比缩放（2026-11 已把 1665 处 gap/padding/margin 从字面量改为 `var(--space-N)`） |
| 圆角 | 控件圆角 | `--ui-radius-ctrl` | 8px | 4 / 8 / 12 | `--radius-md`、`--el-border-radius-base`、输入框 `--input-radius` |
| 圆角 | 卡片圆角 | `--ui-radius-card` | 12px | 8 / 12 / 16 | `--radius-lg`（卡片、弹框、面板） |

> **字段展示与排列**没有独立开关：它由「字号缩放 + 正文行高 + 组件间距 + 卡片内边距 + 表格行距」共同决定——这五项合起来就是字段的疏密与层级，单独再造一个「排列」开关只会与它们互相打架。

**覆盖边界（必须知道，否则会误判为 bug）**

| 范围 | 是否跟随 | 说明 |
| --- | --- | --- |
| `--space-*` 七档（4/8/12/16/20/24/32） | ✅ | 2026-11 已批量收敛为 token，覆盖主应用约 55% 的间距声明（其余是 6/10/14px 微间距，见下） |
| 6 / 10 / 14 / 2px 等**组件内部微间距** | ❌ | 不走阶梯：0.85 档会把图标与文字挤在一起，故有意保留原值。看到「多数地方变紧、个别没变」属正常 |
| `src/toolbox/**` | ❌ | 工具箱是独立 token 体系（68 个工具自带版面），纳入统一缩放会破坏工具布局 |
| `blogTypoZhaotab.css` | ❌ | 脚本生成的 35 套博客排版主题包，跟随用户选择的排版主题，与 App 阶梯无关（§3 豁免清单） |
| 胶囊按钮 `border-radius: 999px` | ❌ | 弹框底部操作、标签等胶囊形态恒为全圆角，改「卡片圆角」不影响它们 |
| 移动端内容区留白 | ✅ | 走 `--ui-content-pad-sm`（= 桌面档 −4px，默认 12px），不再单写死 12px |
| 字号字面量 | ✅ 99% | 主应用仅剩 9 处非阶梯值（34px 大数字、9px 日历微标等），见 `grep 'font-size: [0-9]*px'` 结果 |

**预设配方**：`UI_STYLE_PRESETS`（标准 / 紧凑 / 大字护眼）是同一份 state 的批量赋值，不是第二套机制。套用逻辑是「以默认值为底再叠加配方」；用户任意微调后，`matchesPreset` 不再成立，按钮高亮自动熄灭。

**导出/导入**：`复制 CSS 覆盖` 用于固化成项目默认；`导出配置/导入配置` 是同一份 state 的 JSON，用于换设备或同事复用（导入经 `normalizeUiStyle` 校验，非法项静默回默认）。

### 实现要点（改之前必读）

1. **派生块用 `html:root[data-ui-style]`（特异性 0,2,1）**，稳定压过 `:root`（0,1,0）与 `element-theme.css` 的 `html:root`（0,1,1）。运行时写的是 `<html>` **内联变量**，优先级最高，因此全程不需要 `!important`，也不依赖加载顺序。
2. **只编译与默认不同的项**：全默认 → 空对象 → 不写内联变量，**并且不挂 `data-ui-style` 属性**（派生块整体不参与计算，视觉 100% 由 `style.css` 原 token 决定）。这样「没调过」与「调回默认」完全一致，不会残留 `calc(16px * 1)` 之类的差异。
3. **默认值必须逐项等于规范现值**（36 / 16 / 8 / 1.6 / 1）。改默认值＝改全站视觉，必须同步改 `docs` 与本表。
4. **不进云同步**：字号与密度是设备相关偏好（手机要大、桌面要密）。该键刻意不在 `NAV_SYNC_KEYS` / `WORKBENCH_PREFS_KEYS` / `SMART_PREFS_KEYS` 内，与 `books-prefs` 同理。
5. **`--ui-*` 的默认值写在 `ui-style.css` 的 `:root`**，`style.css` / `element-theme.css` 里直接 `var(--ui-ctrl-h)` 引用即可（同为 `:root`，变量在计算期解析，与加载顺序无关）。
6. **持久化用 `setPrefNow`（非防抖）**：一次调节就是一次点击、写入只有几百字节，但用户常「调完就刷新」，防抖队列会在 pagehide 时赶不上 IDB 事务提交（实测丢配置）。

### 新增一个调节项（5 步）

1. `src/config/uiStyle.ts`：在对应分组加 `{ key, label, affects, default, options }`，并把 key 加进 `UiStyleKnobKey` 联合类型。
2. `src/composables/uiStyleCore.ts`：在 `KNOB_VAR` 里登记 CSS 变量名（离散枚举则在 `compileUiStyleVars` 里特判）。
3. `src/styles/ui-style.css`：`:root` 写默认值，`html:root[data-ui-style]` 写派生规则。
4. 找一个**已有的**消费者改写它（如本次把 `.wb-content` 的 `padding: 16px` 换成 `var(--ui-content-pad)`）。**没有消费者的项不要加**——面板上点了没反应比没有这个开关更糟。
5. 跑 `npm run test:uistyle` + `npm run build`，并按 §3.5 做浏览器抽检（亮/暗 × 2 套 accent × 首末两档）。

### 固化（把调试结果变成项目默认）

面板上调好后点「复制 CSS 覆盖」，把片段粘到 `src/styles/ui-style.css` 末尾即可全设备同款；片段里只有与默认值不同的项。若希望它成为**新的出厂默认**，则改 `config` 里的 `default` 与 `ui-style.css` 的 `:root`，并同步本表。

---

## 2. 组件规范

### 2.1 按钮（`.ui-btn` 体系）⭐

**唯一按钮基类**：`src/style.css` 的 `.ui-btn`。基类样式（inline-flex、**height 36px、padding 0 12px、12px 字号**、1px 边框、`--radius-md` 8px、transition）**已包含全部旧 class 别名**，因此历史 class 无需改名即可统一。

> **2026-11 全站按钮尺寸统一（重要）**：所有按钮（含弹框底部、表格行、工具栏、EP el-button 各档含 small/large）一律 **固定高度 36px / 字号 12px / 宽度由内容决定（padding 0 12px）**。此前 22~44px 的各档自定义高度与移动端 40/44px 触控放大媒体查询已全部归一；图标类按钮（排序方块、周切换箭头、关闭钮等）为 36×36 方块。语义变体的差异只体现在配色，不再体现在尺寸。（高度口径 2026-11 当日由 24px 调整为 36px）

#### 语义变体

| 语义                      | 使用 class                                                                                                                                                                                    | 视觉                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| **主操作**（提交/保存/新增/确认/应用） | `.ui-btn--primary`、`.btn-submit`、`.btn-add`、`.btn-primary`、`.confirm-btn`、`.add-btn`、`.nav-add-site`、`.ob-btn-primary`、`.bs-btn-primary`、`.btn-save`、`.pwd-btn-primary`、`.tw-btn-primary` … | 主色底 + 白字 + 主色边框；hover 加深 + 上浮 + 阴影         |
| **危险**（删除/清空）           | `.ui-btn--danger`、`.btn-delete`、`.btn-clear`、`.btn-danger`、`.site-action-btn.danger`                                                                                                        | 红字透明底红框；hover 红软底                          |
| **次要/取消/关闭/重置**         | `.ui-btn`、`.btn-cancel`、`.cancel-btn`、`.btn-edit`、`.btn-secondary`、`.btn-help`、`.bs-btn`、`.wb-btn`、`.st-btn` …                                                                              | 卡片面 + 边框 + 次文字；hover 主色描边                  |
| **成功/上传**               | `.ui-btn--success`、`.upload-btn`、`.btn-fetch`                                                                                                                                               | 成功绿底白字                                     |
| **文字按钮**                | `.ui-btn--text`                                                                                                                                                                             | 透明底；hover 主色软底                             |
| **小尺寸**                 | `.ui-btn--sm`（叠加在上述任一之上）                                                                                                                                                                    | 与基类同尺寸（36px/12px），仅语义占位     |
| **图标关闭**                | `.close-btn`                                                                                                                                                                                | 36×36 方块，1px 边框 + 8px 圆角；hover 主色          |

禁用态统一 `opacity: 0.5; cursor: not-allowed`；`:active` 统一 `--motion-press`。

**面板小号按钮（2026-11 上收全局，禁止再在各面板 scoped 里重定义）**：
`.nav-btn`（健康面板「设定目标」主色胶囊；el-button 载体走 `.el-button.nav-btn` EP 变量桥接）、
`.btn-sort`（分类/搜索引擎排序 36×36 小方块）、
`.stt-week-btn`（课表周切换 36×36 箭头）、
`.btn-detail`（教师表格「详情」淡主色底按钮，token 化随 accent 变色）。
定义统一在 `style.css`「面板小号按钮」段；各组件 scoped 只保留布局规则。
另注意：表格行按钮上的**语义着色**（如 `.sm-advance-btn { color: var(--ds-success) }`）是对标准按钮的合法局部强调，不算双轨道，无需上收。

**分段控件（2026-11 上收全局）**：`.seg-control`（容器 36px 胶囊）+ `.seg-opt`（内段 30px，选中实心主色）定义在 `style.css`，供设置页的枚举选项与「界面美化」面板共用。此前藏在 `AppSettingsDialog` 的 scoped 里，子组件穿透不到，复制一份就是双轨道。高度随界面美化的「控件高度」联动（见 §1.8）。

**已知尺寸例外**（有意保留，不属于按钮统一范围）：
整行可点的**列表行**（如智能工作台「最近使用」`.ov-recent-btn`、图书卡标题 `.bk-title-btn`）保持行高/content 宽；操作栏内 `flex:1` 等宽分布的多按钮行、移动端整宽 CTA 属布局意图，不视为「宽度不由内容决定」。

#### ⚠️ el-button 主操作必须纳入全局组

```vue

<el-button class="btn-save">保存</el-button>


<el-button class="my-save-btn">保存</el-button>
```

**原理**：`<el-button>` 未加 `type="primary"` 时，EP 按默认按钮渲染，hover 背景为  
`--el-fill-color-light`（灰）。若 scoped 又设了 `color:#fff`，就会出现**白字压灰底**。  
把 class 纳入全局 `.ui-btn--primary` 组后，全局 hover 规则（特异性 0,3,0）稳定覆盖  
`.el-button:hover`（0,2,0），保证 hover 恒为主色深底 + 白字。

> 若新增主操作 class，**必须**同步登记到 `style.css` 的 `.ui-btn--primary` 组及其 `:hover` 组。

> **六个工作台的侧栏「收起 / 展开」按钮是一颗按钮，不是六颗。**
> 模板统一挂 `.tw-btn .tw-btn-sm`，各自只保留布局类
> （教师 `.tv-nav-collapse` / 个人 `.wb-sidebar-toggle` / 销售 `.bs-sidebar-toggle` /
> 学生 `.st-sidebar-toggle` / 智能 `.sv-nav-collapse` / 博客后台 `.ba-nav-collapse`），
> 本地 CSS **只写**「整行铺满 + 左对齐 + margin-bottom:4px」，圆角/字号/边框/悬浮色一律不写
> —— 写了就会在 scoped 里压掉 `.tw-btn`，又长出一套。**暗色也不要写**：`.tw-btn` 全走 token，
> 自写 `html.dark .xxx-toggle { color: … }` 只会把它压成 `--color-text-secondary`，与教师台不一致。
> 实测六边计算样式逐项相同：12px / 500 / `999px` 胶囊 / 30px 高 / `padding 0 10px` / gap 6 / 图标 14px；
> 收起态（侧栏 56px + 横向内边距 6px）胶囊同为 43px 宽；暗色下底色/描边/文字也六边相等。
> 学生台侧栏没有横向内边距（菜单项通栏），故用 `margin: 0 8px 4px`、收起态 6px 做内缩等效。
> 守卫：`scripts/probe-sidebar-collapse.mjs`（22 断言，含展开/收起/暗色三态与截图）。

#### 侧栏拖拽调宽 + 菜单拖动排序（7 工作台统一，2026-12 新增）

**就地调整，不进设置弹窗**：拖动侧栏右缘改宽度、拖动菜单项改顺序，均直接写回 settings store（随 `workbench.json` 云同步）。

| 项 | 规定 |
| --- | --- |
| 宽度来源 | 视图根元素内联 `:style="{ '--sidebar-w': sidebarWidth + 'px' }"`；侧栏 CSS 写 `width: var(--sidebar-w, <各页默认宽>)`，flex 定宽的（智能 / 博客 / 教师）**必须同时写** `flex: 0 0 var(--sidebar-w, 200px)`，只改 width 会被 flex-basis 顶回去 |
| 默认宽 | 个人 / 销售 / 健康 / 智能 / 博客 / 教师 `200px`，学生 `180px`。**默认值不得变动**——`qa-blog-admin-mobile.mjs` / `qa-health-view-mobile.mjs` 断言侧栏宽 180–220px |
| 取值域 | `SIDEBAR_WIDTH_MIN=160` / `SIDEBAR_WIDTH_MAX=360`，取整后存 `settings.sidebarWidths[slug]`；拖到极值实测正好 160 / 360 |
| 手柄 | `SidebarResizeHandle.vue`：`position:absolute; right:0; top:0; bottom:0; width:6px; cursor:col-resize; z-index:5`，`::after` 2px 高亮线 hover/拖拽时变 `--color-primary` |
| 手柄挂点 | 挂**侧栏根元素**，**不要**挂带 `overflow-y:auto` 的滚动容器（`.wb-side-nav` / `.sv-nav` / `.ba-nav` / `.st-menu-list`）——绝对定位子元素会随菜单滚动并被裁剪。教师台侧栏是 `position:sticky` 且自身 overflow，手柄改挂 `.tv-body`，用 `.tv-body .tv-resize-handle { right:auto; left:calc(var(--sidebar-w,200px) - 6px) }` 贴右缘（多带一层提高特异性，压过组件 scoped 的 `right:0`） |
| 拖拽手感 | 侧栏加 `:has(.sidebar-resize-handle.is-dragging){ transition:none }`，否则 220ms 过渡会让拖拽拖泥带水、不跟手 |
| 折叠 / 移动端 | 手柄 `v-if="!sidebarCollapsed"`（健康台无折叠态，常显）；`@media (max-width:768px)` 内 `display:none`（学生台移动端变底部横排 Tab、教师台变底部横滚，均不允许调宽） |
| 菜单拖动 | 菜单项加 `.sidebar-drag-item`（全局定义 `cursor:grab` / `.is-dragging{opacity:.45}` / `.is-drop-target{box-shadow:inset 0 2px 0 0 var(--color-primary)}`）+ `draggable="true"` + dragstart/dragover/drop/dragend，逻辑经 `src/composables/sidebarDrag.ts` 的 `createMenuDrag()` |
| 顺序写入 | 一律经 `menuReorderCore`（`reorderKey` / `reorderIndex` / `reorderKeyLockFirst`，纯函数、不改入参）→ 各自 store action → `persist()`。**组件禁止内联 splice 重排** |
| 锁定项 | 个人台 / 学生台 `home` 恒 index 0：`draggable` 用 `:draggable="item.key !== 'home'"`，store 侧再走 `reorderKeyLockFirst(..., 'home')` 双保险 |
| 分组边界 | 个人台按 `MENU_GROUP_DEFS` 分三段渲染、教师台按 group 分段，**跨组拖动无效**（分组由 key 归类决定、与顺序无关，跨组重排视觉不变）：个人台在 `createMenuDrag` 回调里比对 group 后 return；教师台在 `teacher.reorderMenuItem` 里比对 `TEACHER_MENU_GROUP_OF` 后 return |
| 隐藏项 | 智能台顺序数组里夹着隐藏项，拖动必须先把可见 key 映射回全量下标（`smart.onReorderMenuByKey`），直接用可视下标会错位 |
| 测试 | `npm run test:menu-reorder`（12 项纯函数）；浏览器侧用合成 `DragEvent` + `DataTransfer` 派发（Playwright `dragTo` 在部分页面会卡在 hover 稳定等待而超时） |

#### 云同步 / 设置按钮（跨视图唯一胶囊皮肤，2026-11 新增）

**唯一皮肤类**：`src/style.css` 的 `.ui-btn--pill`。基准 = 智能工作台 `SmartView.vue` 顶栏 `.sv-btn`；8 个视图 + 2 个云同步组件全部叠加该类，**只叠加、不改名**。

| 项 | 规定 |
| --- | --- |
| 形状 | `999px` 胶囊（`--radius-full`）、`1px --color-border` 描边、`--color-bg-card` 底 |
| 内容 | `<Icon>` + 文字，gap `6px`，`--fs-caption` / `--font-weight-medium` / `--color-text`，`white-space: nowrap` |
| 交互 | hover **只换** `--color-bg-hover`（不上浮、不加阴影、描边不变色）；`focus-visible` 主色 2px 环；disabled `opacity .5` |
| 状态色 | pending `--color-primary` / conflict `--color-warning` / error `--color-error`，实底 + `--color-on-accent` 白字；由 `.ui-btn--pill` 统一匹配各视图既有 `*-sync-btn-*` 与组件 `is-*` 状态类名 |
| 暗色 | **不自写** `html.dark` 覆盖，全走 token；历史暗色皮肤声明须用 `:not(.ui-btn--pill)` 排除目标按钮 |

**只约束皮肤，不约束布局**：`height` / `padding` / `flex` / `width` 一律留给各视图布局类。已知差异（见本节「已知尺寸例外」）：

- 侧栏底部三视图（个人 / 健康 / 博客后台）：两枚 `flex:1` 各 50%、桌面 32px、移动端 40px、展开态纯文字、折叠态仅图标、顺序固定 —— 由 `scripts/qa-workbench-layout-v2.mjs` / `qa-health-view-mobile.mjs` / `qa-blog-admin-mobile.mjs` 强断言，**不得改成内容宽胶囊**。
- 顶栏视图走 `.ui-btn` 别名组的 `--ui-ctrl-h` 高度联动（界面美化可调 36/40/44px），属产品能力，不由本规范截断。
- 工具箱 / 图书馆云同步按钮的 `is-off` 虚线弱化态（未配置云同步时引导）是业务态，保留。

**禁止**：

- 不要挂 `.ui-btn` / `.bs-btn` / `.st-btn` / `.btn-help` 等别名组来「顺便」得到胶囊 —— 它们是 8px 矩形、hover 上浮 + 主色描边、高度随 `--ui-ctrl-h` 联动，与基准冲突。
- 不要在视图 scoped 里重定义圆角 / 底色 / 文字色 / hover；`.ui-btn--pill` 用 `html` 前缀 + 双重类提特异性压过 scoped，但**存量重复声明仍是双轨道**，登记在 §8 待清理。
- 不要改 `.tw-btn`（六工作台侧栏收起按钮有 22 条断言守卫）。
- 不要改 `data-testid` 与旧类名（`.btn-help` / `.ba-sync-btn` / `.wb-side-btn*` / `.ba-side-btn*`）：12+ QA 与运维脚本硬依赖。

**清单**（叠加 `.ui-btn--pill` 的位置）：`SmartView` / `TeacherView` / `WorkbenchView` / `HealthView` / `BusinessView` / `StudentView` / `BlogAdminView` / `HomeView` 的云同步与设置按钮，以及 `ToolboxSyncButton.vue`、`BookSyncButton.vue`。新增视图的同类按钮一律照此办理。

### 2.2 弹框（`BaseDialog`）⭐

**唯一弹框基类**：`src/components/common/BaseDialog.vue`。  
所有弹框**必须**基于它，**禁止**自建 `.xxx-overlay` + `.xxx-modal` 外壳。

#### API

| Prop             | 默认        | 说明                                                  |
| ---------------- | --------- | --------------------------------------------------- |
| `title`          | `''`      | 头部标题                                                |
| `width`          | `'480px'` | 面板最大宽度；可传 `var(--dlg-w-xxx, 700px)`                 |
| `maxHeight`      | `'80vh'`  | 面板最大高度                                              |
| `embedded`       | `false`   | 嵌套模式：不渲染遮罩、不固定定位，随父弹框流式排布                           |
| `hideHeader`     | `false`   | 隐藏头部（`embedded` 子面板通常传 `true`）                      |
| `fullscreen`     | `false`   | 全屏模式：遮罩内边距归零、面板铺满视口、无圆角阴影                           |
| `closeOnEscape`  | `true`    | ESC 是否触发关闭。需自定义 ESC 分层行为（如"全屏态先退出"）时置 `false` 并自行处理 |
| `closeOnOverlay` | `true`    | 点遮罩是否关闭                                             |

| Slot      | 用途                                   |
| --------- | ------------------------------------ |
| 默认        | 主体内容，自动包 `.bd-body`（统一 padding + 滚动） |
| `#title`  | 自定义标题（可含 `<Icon>`）                   |
| `#footer` | 底部操作区，自动包 `.bd-footer`（flex 右对齐）     |
| `#panel`  | **整体覆盖**（默认外壳不适用时才用）                 |

事件：`close`（遮罩点击 / ESC / 关闭按钮均触发）。自带 ESC 关闭、暗色与 accent 跟随、移动端适配。

#### 标准用法

```vue
<script setup lang="ts">
import BaseDialog from '@/components/common/BaseDialog.vue'
import { DIALOG_BTN } from '@/config/dialogText'
</script>

<template>
  <BaseDialog title="编辑网站" :width="'var(--dlg-w-site, 864px)'" @close="onClose">
    <form @submit.prevent="onSave"> ... </form>

    <template #footer>
      <button class="btn-cancel" @click="onClose">{{ DIALOG_BTN.close }}</button>
      <button class="btn-submit" @click="onSave">{{ DIALOG_BTN.save }}</button>
    </template>
  </BaseDialog>
</template>
```

#### 底部按钮文案（全局统一，2026-11）

**唯一来源**：`src/config/dialogText.ts` 的 `DIALOG_BTN`。

| 键 | 文案 | 取代 |
| --- | --- | --- |
| `DIALOG_BTN.close` | 关闭 | 「取消」 |
| `DIALOG_BTN.save` | 保存 | 「新增 / 添加」（编辑态原本就是「保存」，合并为一） |

- 组件里**不要裸写**「取消 / 新增 / 添加 / 保存」，一律引用 `DIALOG_BTN`；改配置即全站生效。
- 已是「关闭」「保存」的不用动；危险操作按钮（删除 / 清空 / 驳回）保持各自语义。
- **视觉与全站按钮统一（2026-11 起）**：胶囊圆角（999px）、**36px 高、12px 字 / 字重 500 / padding 0 12px**；
  关闭 = 白底 + `--color-border` 描边 + 正文色，hover 换 `--color-bg-hover`；
  保存 = 实心 `--color-primary` + 白字，hover 用 `--color-primary-hover`，禁用 = 主色 + `opacity .5`。
  由 `src/styles/element-theme.css` 末尾的「弹框底部按钮」段统一提供，作用域为 `.bd-footer` /
  `.ewt-dialog-footer` / `.biz-form-actions` / `.site-form-actions` / `.pwd-form-actions` / `.form-actions`。
  **各面板不要再自绘 `.btn-save` 之类的按钮皮肤**（会盖住全局规则）。
- **例外**：`ConfirmHost`（`showConfirm` 的确认框）沿用「取消 / 确定」——它表达的是「取消本次操作」而非「关闭弹框」。


#### 约定

- **响应式尺寸走 CSS 变量**：弹框宽高由 `settings.ts` 注册的 `--dlg-w-*` / `--dlg-h-*` 控制，    
  BaseDialog 通过 `:width` / `:max-height` 接收，**不要**在组件里写死像素。
- **`embedded` 子面板**：`:embedded="embedded"` + `:hide-header="embedded"` +    
  `:close-on-overlay="!embedded"`；组件内**不要**再自行监听 ESC（基类已统一处理）。
- **例外**：业务上**刻意无关闭按钮**的弹框（如 `CloudSyncConflictModal` 四选一裁决），    
  用 `#panel` 插槽接管内部结构，并设 `:close-on-overlay="false"`。
- **需要叠层更高**的弹框（图标选择器 400 / 冲突 9999 / PIN 3000），    
  用组件自身 class 局部提升 z-index，**不要改 BaseDialog 源码**。
- **确认框**：不要用 `ElMessageBox` 或原生 `confirm()`；用 `utils/dialog.ts` 的 `showConfirm(message, title?)`    
  （底层 = `useConfirm` 单例 + `ConfirmHost` + `BaseDialog`）。返回 `Promise<boolean>`，取消/关闭均为 `false`。    
  宿主 `ConfirmHost` 已在 `App.vue` 挂载，**勿重复挂载**。
- 新增弹框时同步登记 `src/utils/scrollLock.ts` 的遮罩白名单（`.bd-overlay` 已在其中）。

### 2.3 输入框

**全站统一规格（唯一来源：`src/style.css` 的 `--input-*` token + `.ui-input` / `.ui-textarea` / `.ui-search`）**

| 档位 | 高度 | 字号 | 内边距 | 圆角 |
|------|------|------|--------|------|
| 默认 | 36px | 14px | 0 12px | 8px |
| 小号 `.ui-input--sm` | 32px | 13px | 0 10px | 8px |
| 大号 `.ui-input--lg`（仅门户级搜索） | 44px | 15px | 0 16px | 8px |

- 外观：浅灰底 `--input-bg`（=`--color-bg-input`）+ 1px 描边；hover 描边加深；focus 主色描边 + 3px `--color-primary-ring` 外环；`:disabled` 降透明度；`[aria-invalid='true']` 错误描边。
- **字号必须是固定值**，不要用 `--font-size-base`（它是 clamp，会随视口漂）。

#### 选型标准：什么时候用 Element Plus，什么时候用原生

**外观由 token 统一，实现按场景选型** —— 两者渲染结果一致（同高、同圆角、同底色、同焦点环），
不需要为了「看起来统一」而把原生全换成 EP。

| 场景 | 用哪个 | 理由 |
|------|--------|------|
| 表单录入（`el-form` + 校验 / 联动 / 必填提示） | **Element Plus** | 只有 EP 有 `el-form-item` 的校验态与 `prop` 联动 |
| 日期 / 时间 / 下拉 / 数字约束 | **Element Plus** | 原生 `type=date` 在 Safari、移动端体验差；`el-input-number` 自带 clamp |
| 密码 / 密钥（需要查看按钮） | **Element Plus**（`show-password`） | 一行拿到 👁 切换，原生要自己写 |
| 纯文本录入、自定义面板行内输入 | **原生 + `.ui-input`** | 视觉等价，零组件开销（settings 行、内嵌面板大量如此） |
| 搜索框（外壳 + 图标 + 清除） | **原生 + `.ui-search`** | 外壳承载描边与焦点环，内层透明 |
| `file` / `range` / `color` / `checkbox` | **原生** | EP 只有 `el-upload` / `el-slider` / `el-color-picker` 等**不同语义的控件**，改造等于改交互 |
| 工具箱（`src/toolbox`） | **原生 `.tu-input`** | 68 个纯计算工具，无表单校验需求，EP 组件运行时是净负担 |

> 反面参考：当前 `src/` 有原生控件 513 处、EP 表单类 451 处，其中 **71%（363 处）原生在工具箱**。
> 「全量换 EP」收益为零（外观已一致）、成本翻倍（upload/slider/color 要重构交互）。

#### 落地优先级

1. **业务表单** → `el-input` / `el-select` / `el-form-item`（EP **按需自动导入**，无需手动 import）。
   其尺寸/圆角/底色/焦点环由 `styles/element-theme.css` 的 `html:root { --el-component-size… }`
   与 `html .el-input { --el-input-* }` 桥接，**不要再用 `.form-input` 之类视觉类挂到 `el-input` 根节点**（会双层框）。
2. **EP 无对应语义的类型**（`file` / `range` / `color` / `checkbox`）→ 原生控件 + **`.ui-input`** 类。
3. **多行** → `.ui-textarea`；**搜索框** → `.ui-search` 外壳 + `.ui-search-input` 内层，
   内层必须透明（边框/底色/焦点环都在外壳上，靠 `:focus-within` 触发）。
4. **禁止**自造私有输入样式；历史类名（`.form-input` / `.wb-menu-name-input` / `.edit-input` / `.tu-input` 等）
   已在 `.ui-input` 别名列表中，组件内只保留布局（flex/width/margin）。

```vue

<input class="ui-input" type="text" v-model="url" />


<div class="my-input"><input /></div>
```

### 2.4 卡片

**先辨明类别，再选类名。** 项目里的 "card" 是**一组结构与语义都不同的组件**，不是同一个东西的统一实现，**不可机械改名/合并**（实测：`.ewt-card-grid` 只是 `align-content` 的布局容器，加边框阴影会破坏布局；`.tw-card` 带 title/hint 子元素与 16px 内边距，与 `.ui-card` 的无内边距纯表面不同）。

| 类别                 | 现有类名                                         | 特征                                                            | 能否互换              |
| ------------------ | -------------------------------------------- | ------------------------------------------------------------- | ----------------- |
| **通用卡面**           | `.ui-card`                                   | 纯表面：1px 边框 + `--radius-lg` + 卡面底 + `--shadow-card`，hover 主色描边 | —                 |
| **面板卡**（带标题/提示子元素） | `.tw-card`（教师）、`.panel-scope .stat-card`（个人工作台，取值与 `.tw-card` 相同） | 16px 内边距、圆角 12px、标题带 4px 主色竖条（`::before`）、极轻阴影 | ❌ 与 `.ui-card` 不同 |
| **统计卡**（大数字+标签）    | `.bento-card`、销售/学生台各自的 `*-stat-card` | flex 列 + gap 16px、圆角 8px                                      | ❌ 与面板卡不同          |
| **销售台分区卡**        | `.bizhome-card` / `.bizhome-today` / `.bizprod-card` / `.bizstats-card` / `.bizrec-card` / `.bizinv-card` 等 | 16px 内边距、圆角 12px、极轻阴影（圆角/阴影由 `workbench.css` 统一压制，组件里仍是 8px） | ❌ 与 `.ui-card` 不同 |
| **网格/列表布局容器**      | `.ewt-card-grid`                             | 只有 `align-content`，**无表面**                                    | ❌ 不是卡片            |
| **工具箱卡片**          | `.tu-card`（含 `-title`/`-value`）              | toolbox 独立体系                                                  | ❌ 见 §4.1 边界       |

> **个人工作台已收口；销售台同源**：13 个（个人，含留言板）/ 8 个（销售）面板原先各抄一份 `.stat-card` 与各自的**
> **`*-card`，同一段 CSS 逐字节复制多份。现统一到 `src/styles/workbench.css`，作用域标记为 `.panel-scope`
> （`<main class="wb-content panel-scope">` / `<main class="bs-content panel-scope">`）。
> 面板内**不要**再新增 `.stat-card` / `.stat-header` / `.stat-label` / `.stat-value` 的 scoped 副本
> ——scoped 规则在构建时后注入，会盖掉全局值，等于又开一条轨道（详见该文件头注释）。
> 例外：销售台分区卡的圆角/阴影是 `.bs-content.panel-scope .bizxxx-card` 叠三段选择器压制的
> （组件里仍是 8px 且无阴影），改组件那行时记得同步删掉这里的压制，否则会「改了没反应」。

**规则**：

- 新增**通用卡面**（无特殊子元素/尺寸）→ 用 `.ui-card`
- 新增**带标题的卡 / 统计卡 / 网格容器** → 参照对应现有类的结构，**不要硬套 `.ui-card`**
- **禁止**为同一语义另造第二套（这才是双轨道）；但**不同语义各用自己的类不是双轨道**
- 卡面视觉走 token：圆角 `--radius-*`、阴影 `--shadow-card`/`--shadow-card-hover`、背景 `--color-bg-card`/`--color-surface`；**禁止**硬编码 `box-shadow: 0 1px 2px rgba(...)` 这类值
  - **唯一例外**：`.tw-card` / `.panel-scope .stat-card` / `.bs-content.panel-scope .biz*-card` 的
    `box-shadow: 0 1px 2px rgba(15,23,42,0.04)`
    （工作台与销售台共用的「极轻卡面」值，比 `--shadow-card` 明显更淡，直接写死以便多处逐像素一致；改一处必须同步其它处）

### 2.5 图标 / 关闭按钮

- 关闭按钮统一 `.close-btn`（36×36），**不要**自定义尺寸
- 图标统一用 `<Icon name="..." />`，图标资源放 `public/icons/`

### 2.6 z-index 分层

| 层级          | 值                 | 说明            |
| ----------- | ----------------- | ------------- |
| app-bar     | 100               | 顶部栏           |
| panels      | 250               | 工作台面板         |
| **dialogs** | **300**           | BaseDialog 默认 |
| 特殊弹框        | 400 / 3000 / 9999 | 组件 class 局部提升 |

> `style.css` 另有 `--z-dropdown/modal/tooltip/overlay`（100/200/300/400），>   
> 但 **BaseDialog 实际固定 300**，以本表为准；特殊叠层用组件 class 覆盖。

### 2.7 标签页（`BaseTabs`）⭐

**唯一标签页组件**：`src/components/common/BaseTabs.vue`。
**禁止**再自建 `*-tabs` / `*-tab` 的按钮皮肤（此前 20+ 处各写一份，样式漂移）。视觉蓝本＝个人工作台 → 健康管理。

#### API

| Prop           | 默认        | 说明                                     |
| -------------- | --------- | -------------------------------------- |
| `modelValue`   | —         | 当前选中值（配合 `v-model`）                    |
| `items`        | —         | 标签数组，元素至少含 value/label                 |
| `valueField`   | `'value'` | 取值字段名（兼容 `{key,label}` 的既有数组传 `'key'`） |
| `labelField`   | `'label'` | 取文案字段名                                 |
| `iconField`    | `'icon'`  | 取图标字段名；该项无值则不渲染图标                      |
| `badgeField`   | `'badge'` | 右侧计数；无值不渲染                             |
| `testidField`  | `'testid'`| 单项自带 `data-testid`（优先于前缀生成）            |
| `testid`       | `''`      | 前缀，生成 `${testid}-${value}`             |
| `imageField`   | `'image'` | 图片图标（URL / dataURI），优先级最高              |
| `emojiField`   | `'emoji'` | 文本图标（emoji），优先于 `icon`（SVG 名）         |
| `deselectable` | `false`   | 允许再次点击已选项取消选中（emit `''`）              |

图标优先级：`image`（图片）＞ `emoji`（文本）＞ `icon`（SVG 名）。

事件：`update:modelValue`（单选，与 `v-model` 配套）。

#### 标准用法

```vue
<script setup lang="ts">
import BaseTabs from '@/components/common/BaseTabs.vue'
const active = ref('all')
const tabs = computed(() => [
  { value: 'all', label: '全部', testid: 'xx-cat-all' },
  ...store.categories.map((c) => ({ value: c.id, label: c.name, testid: `xx-cat-${c.id}` })),
])
</script>

<template>
  <BaseTabs v-model="active" :items="tabs" testid="xx-cat" />
</template>
```

#### 视觉规格（组件内已固定，不要再覆盖）

| 项 | 值 |
| --- | --- |
| 容器 | `flex-wrap` + `gap: 8px` |
| 单块 | `padding: 8px 16px`、圆角 `--radius-md`(8px)、1px `--color-border` 描边、白底、次要文字色、**14px** |
| hover | 底色 `--color-bg-hover` + 文字主色 |
| 选中 | 底色 `--color-primary-light` + 文字主色 + 主色描边 + 字重 600 |
| 暗色 | 三态各一套覆盖（白底→`--color-bg-card` 深色、选中→`#1e3a5f` + `#60a5fa`） |
| 图标 | 与文字间距 6px，垂直居中 |

#### 约定

- **不要写 `--font-size-base`**：那是 15~16px 的响应式字号，会把页签撑大；页签固定 14px。
- 「全部 / 未分类」这类固定项也走 `items`（自带 `testid`），不要再在外面拼 `el-radio-button`。
- 需要「再次点击取消筛选」的页签（学生成绩 → 学科筛选）**不适用**本组件——`el-radio-group` 天然互斥；
  这类交互单独实现并注释原因，不要为了统一而丢功能。
- 页签是**视图切换 / 筛选**，不是表单单选；表单里的单选按钮继续用 `el-radio-group` 原样，不要套 `BaseTabs`。
- **可取消筛选**用 `deselectable`：族谱、成绩学科筛选这类「再点一次回到全部」的页签，
  传 `deselectable` 即可，仍在组件内实现，不要另写一套。
- **导航站分类标签是定制变体**（`src/components/CategoryTabs.vue`）：结构与交互仍走 `BaseTabs`，
  但视觉在组件内局部覆盖为「胶囊 + 1px `--ds-line` 边框 + 选中实心主色白字」。
  原因：首页是卡片网格，实心胶囊与站点头像/卡片语言一致，块状浅底页签会与整页脱节。
  覆盖时带 `.ui-tabs` 前缀提升特异性（`.category-tabs-wrapper :deep(.ui-tabs .xxx)`），
  并在 `html.dark` 下补一份，否则会被 BaseTabs 的 scoped 规则压回默认皮肤。
- 存量已全部迁移（2026-11）：`fg-tab`（族谱）、`help-tab`（帮助）、`bk-tab`（书架）、
  `category-tab`（首页分类，`deselectable`）、`stp-tabs`（家长协同，原为 hd-tabs 副本）、
  `se-tab`（成绩学科，`deselectable`）。
  仅 `wbcat-tab-*`（设置里分类可见性的**复选行**）与 `stp-tab-pane`（页签**内容面板**）保持原样——
  它们不是页签。

---

## 3. 代码风格

### 3.1 组件与类型

- 一律 `<script setup lang="ts">`（Composition API，**禁止** Options API）
- **TypeScript Strict + `noUnusedLocals` + `noUnusedParameters`** —— 不得有未使用的变量/函数/import
- 路径别名 `@/` → `/src`，**不要**用 `../` 相对路径
- npm only

### 3.2 命名

| 对象          | 约定                                 | 示例                                                            |
| ----------- | ---------------------------------- | ------------------------------------------------------------- |
| 组件文件        | PascalCase 单文件                     | `BaseDialog.vue`                                              |
| 事件处理函数      | `handleXxx`（`on` 前缀仅用于明确的"外部事件回调"） | `handleSave`、`handlePageClick`                                |
| Props/Emits | camelCase                          | `isAllMode`                                                   |
| 布尔 prop     | 语义肯定式                              | `embedded`、`hideHeader`                                       |
| **CSS 类**   | **语义化 kebab，优先用全局类**；**禁止新增功能前缀类** | ✅ `.ui-card`、`.category-list`；❌ `.wb-xxx`、`.st-xxx`、`.bs-xxx` |

> **存量前缀类**（`.wb-*` / `.st-*` / `.bs-*` / `.sa-*` / `.sp-*` / `.ipd-*` / `.dm-*` / `.djm-*` / `.sth-*` / `.nsf-*` / `.bizpur-*` 等）>   
> 是历史分层，**已通过全局别名映射统一视觉**。为避免大范围回归**不强制重命名**，>   
> 但**新代码不得引入**此类前缀。

### 3.3 样式写法

- `<style scoped>` + CSS 变量；**不使用** `<style>` 全局（全局只放 token 与基础类）
- 颜色 / 间距 / 圆角 / 阴影 / 动效 → **一律走 token**（§1）
- 布局数值（padding/margin/gap/width…）→ 新代码优先 `var(--space-*)`；    
  存量不强改，但**同一组件内不得混用**裸 px 与 token
- **不要**写 `!important`（确需覆盖第三方如 EP 时，限定到具体选择器并注释原因）
- 响应式断点：移动端 `max-width: 768px`（与既有 `@media` 一致）

### 3.4 Element Plus

- **按需自动导入**（`vite.config.js` 的 `unplugin-vue-components` + `ElementPlusResolver`），**无需**逐组件 import；
  `main.ts` 只保留 `element-plus/theme-chalk/dark/css-vars.css`
- el-button 圆角/高度已由 `styles/element-theme.css` 对齐全站按钮规范（2026-11 起统一 36px 高 / 12px 字，默认/large/small 全档）
- **输入控件**由同一文件的 `html:root { --el-component-size: 36px… }` 与 `html .el-input { --el-input-* }` 桥接：
  EP 把 `--el-input-*` 声明在 `.el-input` **元素自身**，写在 `:root` 是空操作；焦点 3px 外环用 `html` 前缀提特异性，
  **不要用 `!important`**（会压死表格单元格无框编辑、错误态、打印归一化三处合法覆盖）
- `.el-select__wrapper` 的 min-height 是编译后的字面量，不读变量，需按类覆盖（已处理）；分页条内的小控件固定 24px，避免撑高分页


### 3.5 提交前强制检查

```bash
npm run typecheck   # vue-tsc -b —— 类型检查（注意：npm run build 不含此步）
npm run lint        # ESLint —— 代码正确性
npm run build       # generate-preset-icons + vite build —— 生产构建
```

**必须 0 类型错误 + 0 lint error + 构建通过**才可提交。

> ESLint（`eslint.config.js`，flat config）只管**正确性**（重复键、不可达分支、computed 副作用、>   
> 模板结构错误等），**刻意不引入 Prettier**、不启用 vue 格式类规则——全库重排会产生与治理无关的>   
> 巨大 diff。存量问题（如 `any`）降级为 warning 供持续跟踪，不阻塞构建。

> ⚠️ **构建通过 ≠ 视觉正确**。样式类改动（尤其颜色、层叠、hover）**必须浏览器抽检**：>   
> 至少检查 ① 亮/暗色 ② 切换 3 套以上 accent 主题 ③ hover/disabled 态 ④ 弹框开关与嵌套。>   
> 历史教训：`btn-save` hover 灰底白字、4 处弹框 z-index 降级，均为构建无法捕获的问题。

- **禁止手改 `src/composables/presetIcons.ts`**（build 自动生成，仅时间戳变化时 `git checkout` 还原）
- 提交信息用中文，`fix-` / `feat-` / `style(color):` 等前缀

---

## 4. 项目结构

```
src/
├── components/
│   ├── common/          # 跨模块通用基组件（BaseDialog 等）← 新增通用组件放这里
│   ├── business/        # 销售记账模块
│   ├── student/         # 学生工作台模块
│   ├── teacher/         # 教师工作台模块
│   ├── workbench/       # 个人工作台模块
│   └── *.vue            # 跨职能组件（AppSettingsDialog / SiteCard / Toast / GlobalSearch …）
├── views/               # 页面级组件（HomeView / WorkbenchView / BusinessView / StudentView / TeacherView）
├── composables/         # 可复用逻辑（use*）
├── stores/              # Pinia（域状态）
├── utils/               # 纯函数工具（dialog / scrollLock / idb …）
├── styles/              # element-theme.css / dark.css / themes.css
├── toolbox/             # 工具箱（自带独立 token 体系 tool-ui.css，勿与 src token 混用）
└── style.css            # Design Token + 全局基础类（.ui-btn / .ui-card / .ui-input / .close-btn）
```

**归类规则**：

- 只服务单一模块 → 放该模块子目录
- 跨模块复用 → `components/common/`
- 页面级容器 → `views/`
- 组件内私有样式 → 组件内 `<style scoped>`；**跨组件共享** → 提到 `style.css`

### 4.1 toolbox 边界（重要）

`src/toolbox/` 是**独立子体系**，其工具页面自有一套紧凑视觉（`toolbox/styles/tool-ui.css`）。

- ✅ **允许**：toolbox 内部自行使用 `tool-ui.css` 的类与尺寸（工具箱控件密度与主应用不同，强行统一会破坏工具可用性）
- ❌ **禁止**：把 toolbox 的类名/样式搬进 `src/style.css`，或让 toolbox 依赖 `BaseDialog`/`useConfirm` 等主应用组件
- toolbox **新增工具时**：先查 `toolbox/components/` 是否已有同类工具壳（`TuCard`/`TuDialog` 等），复用之
- toolbox 与主应用**唯一共享**的是 `docs/` 与 `Icon` 等极少数公共资源

> 换言之：`src/style.css` 的 token 与 `.ui-*` 基类**只服务主应用**（导航站 + 三个工作台），不覆盖 toolbox。

---

## 5. 禁止双轨道（最重要）

以下都是**已发生过的真实分裂**，务必避免重演：

| 双轨道   | ✅ 唯一实现                                                        | ❌ 禁止                                |
| ----- | ------------------------------------------------------------- | ----------------------------------- |
| 按钮    | `.ui-btn` 全局体系 + 别名映射                                         | 各组件自建 `.my-btn` 视觉                  |
| 弹框    | `BaseDialog`                                                  | 自建 `.xxx-overlay` + header + footer |
| 确认框   | `showConfirm()` → `useConfirm` + `ConfirmHost` + `BaseDialog` | 原生 `confirm()`、`ElMessageBox`       |
| 提示    | `useToast`（自研 Toast）                                          | 混用 `ElMessage` / `alert()`          |
| 输入框   | `el-input` / `.ui-input`                                      | 自造 `.custom-input`                  |
| 分页    | `usePanelPaging` + `PanelPager` / `el-pagination`             | 各面板自写分页公式                           |
| 颜色    | `var(--color-*)` token                                        | 裸 `#3b82f6`                         |
| 弹框滚动锁 | `utils/scrollLock.ts` 白名单                                     | 各自实现 body 锁滚                        |

**发现双轨道时的处理**：不要新增第三套；而是把**多数派**收敛到既有基类，或扩展基类以覆盖新场景。

---

## 6. 新增 UI 的标准流程

1. **搜索**：项目里是否已有同类实现？（`grep` 组件名 / class 名）
2. **有** → 直接复用，按本文档规范调用
3. **无** → 评估能否用现有基类 + token 组合出来；能 → 用基类
4. **确需新组件** → 放 `components/common/`，接入 `style.css` token 体系，**不**在业务组件里局部造样式
5. **验证**：`npm run build` + 浏览器抽检（亮/暗色 + 多 accent + hover/disabled）

---

## 7. 反模式清单

| ❌ 禁止                                            | 原因                                       |
| ----------------------------------------------- | ---------------------------------------- |
| 自建弹框外壳（overlay + header + close + body）         | 已有 `BaseDialog`；重复实现导致样式分裂               |
| 按钮 scoped 里重定义视觉                                | scoped 特异性更高，会覆盖全局基类，破坏统一；应删 scoped 只留布局 |
| 主操作 el-button 不加 `type="primary"` 且 class 不在全局组 | hover 透出 EP 灰底 → 白字不可读                   |
| 裸写 `#3b82f6` / `#e2e8f0` / `#64748b`            | 切换 accent 主题时不变色                         |
| 裸写间距 `14px` 而非同族 token                          | 间距体系分裂                                   |
| 新增 `.wb-` / `.st-` / `.bs-` 类前缀                 | 历史分层，新代码不应延续                             |
| 复制邻近组件的样式块                                      | 应提取为基类或 token                            |
| 手改 `presetIcons.ts`                             | build 自动生成                               |
| 提交前只看构建通过就合入                                    | 样式/层叠问题构建抓不到，必须浏览器抽检                     |
| 在 `<script>` 导出的 HTML 字符串里用 CSS 变量              | Excel/HTML 不解析变量，会丢样式                    |
| `<KeepAlive>` 下并列多条 `v-if`/`v-else-if` 分支           | Vue 只接受**单个**子节点，模板编译直接失败（`<KeepAlive> expects exactly one child component`）→ 整条路由 500 白屏，且构建同样失败。**注释也算一个子节点**。应收敛为单个 `<component :is>`，缓存仍按组件类型区分 |

---

## 8. 已知技术债（整改后剩余项，勿盲目自动化）

以下为 2026-10 整改后仍存在的项。**均需浏览器验证后再动**，构建通过不代表安全。

| 项                                                                   | 现状                                                                                                                                                                                                                                                                                                                                                   | 评估                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~`AppSettingsDialog` 未迁移到 `BaseDialog`~~                           | **已迁移**（2026-10）：外壳换为 `BaseDialog`，面板 90vw×90vh 经 props 传入，全屏态由基类 `fullscreen` 接管；`IconPickerDialog`/`CloudSyncConflictModal` 移到基类之外（避免被 `.bd-body` 滚动容器裁剪）；ESC 分层（全屏先退出）经 `close-on-escape=false` + 组件自有 `handleKeydown` 保留                                                                                                                         | —                                                                                                                                                                                                                                                                                               |
| `LedgerSwitcher`(workbench) / `BusinessLedgerSwitcher`(business) 两份 | 行数相近但数据源不同（个人账本 vs 销售账本）                                                                                                                                                                                                                                                                                                                             | 中风险，需先抽象数据契约再合并                                                                                                                                                                                                                                                                                 |
| `SpotlightOverlay` / `BusinessSpotlightOverlay` 两份                  | **实测 diff 822 行**，`SpotlightData+searchAll` vs `BizSpotlightData+searchBizSpotlight`，逻辑差异大                                                                                                                                                                                                                                                           | **非机械重复**，合并属真实重构，收益有限                                                                                                                                                                                                                                                                          |
| 4 个 select 薄封装                                                      | 仅 `ExamNameSelect.vue` / `TagFilter.vue` 存在（`SubjectSelect`/`CommitteeRoleSelect` 实际不存在）                                                                                                                                                                                                                                                             | 可用泛型 `<EntitySelect :options>` 收敛，低风险                                                                                                                                                                                                                                                           |
| 业务表单裸 `<input>` 未换 `el-input`                                       | **主应用已收敛**（2026-10）：`SiteModal`（最高频表单）+ `BusinessView` 账本创建门已迁移；学生/工作台/销售面板原本已是 el-*                                                                                                                                                                                                                                                                 | ⚠️ 换 `el-input` 会改变 DOM，原按元素名的样式选择器会失配——**必须逐文件迁移 + 目视验证**。迁移三步：① 裸控件换 `el-input`/`el-select`（`type="textarea"` 覆盖 textarea）；② 删除按元素名（`input`/`textarea`/`select`）的视觉样式，改由组件自带或 `.ui-input` 承担；③ 布局规则补 `.el-input`/`.el-textarea`/`.el-select`，错误态用 `is-error` + `:deep(.el-input__wrapper)` 兜底 |
| ⚠️ 教师模块表单体系（`.tw-input`/`.tw-select`）                               | **已迁移完毕**（2026-10）：14 个教师组件 + `TeacherView.vue` 共 **64 个控件**全部转为 `el-input`/`el-select`/`el-date-picker`/`el-time-picker`；`teacher.css` 中 `.tw-input`/`.tw-select`/`.tw-input-sm` 及其移动端媒体查询已删除                                                                                                                                                       | 迁移中修正一处**高危隐患**：`el-input` 的 `@change` 抛出的是**值本身**而非 DOM 事件，原有 15 处 `($event.target as HTMLInputElement).value` 若照搬会静默得到 `undefined`（输入即清空），已全部改为 `(val: unknown) => …String(val ?? '')`。⚠️ 控件尺寸变小（30px/12px → 24px/12px），密集表格行高收紧，需目视确认                                                        |
| ⚠️ iOS 聚焦缩放（迁移副作用，待决策）                                              | 教师模块原有 `@media (max-width:768px)` 规则把 `.tw-input` 提到 44px/16px 以**防 iOS Safari 聚焦时自动放大页面**；迁移到 `el-input size="small"`（内部 input 12px）后该保护在教师模块消失                                                                                                                                                                                                     | 这是 **el-* 全站共有的既存缺&#x53E3;**（学生/工作台的 el-input 一直缺此保护），非迁移独有。**&#x4E0D;建议直接在 `teacher.css` 补 `.el-input` 规则\*\*——teacher.css 规则加载后即全局生效，会把全站 el-input 在移动端放大到 16px，撑破学生/工作台密集表格。彻底修复需在 `mobile.css` 统一处理并做移动端回归验证                                                                                |
| ⚠️ 迁移易踩坑                                                            | —                                                                                                                                                                                                                                                                                                                                                    | **`el-input type="textarea"` 的根类名是 `.el-textarea`，不是 `.el-input`**；`el-select` 是 `.el-select` 且 EP 下为 `inline-block` 不自带 `width:100%`。只写 `.el-input { width:100% }` 会漏掉这两者，导致**宽度与其它输入框不一致**。布局规则需同时覆盖 `.el-input` / `.el-textarea` / `.el-select` 三种类名                                         |
| ~~存量 `.card` / `.wb-*` / `.st-*` 等历史类名~~                            | **已结案**（2026-10）：核实后发现"card"类名是**一组结构/语义不同的组件**（面板卡 / 统计卡 / 网格容器 / toolbox 卡），**不是同一组件的多套实现**，机械改名会造成破坏（`.ewt-card-grid` 会被加边框、`.tw-card` 会丢内边距）。已在 §2.4 补齐分类表与选用规则。真正值得统一的**圆角 token 兜底值漂移已修复**：152 处 `var(--radius-md, 10px)` 之类的假兜底统一对齐到 `:root` 定义（视觉零变化，因为 token 恒存在，但消除了"同一 token 并存 3–4 个值"的规范分裂）。遗留 3 处 `var(--radius-lg, 14px)` 待你确认是否为有意取值 | `.ui-card` 目前**零组件采用**（仅规范中定义），作为"通用卡面"的预留原语保留；若长期无人使用可考虑从规范中移除，避免"死规范"误导                                                                                                                                                                                                                       |
| ~~开关双轨~~                                                            | **已收敛**（2026-10）：`AppSettingsDialog` 内 12 处自定义 `.switch-btn` 全部改为 `el-switch`，`.switch-btn`/`.switch-thumb`/`.mini-switch` 样式（含 dark 变体）已删除，代码零残留                                                                                                                                                                                                    | —                                                                                                                                                                                                                                                                                               |
| ~~无 ESLint / Prettier~~                                             | **ESLint 已接入**（2026-10）：`npm run lint` / `lint:fix`，只管正确性、不做格式                                                                                                                                                                                                                                                                                       | 存量 96 处 `any`、9 处 computed 副作用为 warning，可随重构逐步收敛；Prettier 仍**刻意不引入**                                                                                                                                                                                                                            |
| toolbox 与 src 双 token 树                                             | `toolbox/` 自带 `tool-ui.css`                                                                                                                                                                                                                                                                                                                          | 建议保持独立（工具箱视觉自成体系），仅在文档标明边界                                                                                                                                                                                                                                                                      |
| ~~六个工作台侧栏「收起/展开」按钮各写一套外观~~ | **已收敛**（2026-10-30）：模板统一挂 `.tw-btn .tw-btn-sm` + 各自布局类（`.tv-nav-collapse` / `.wb-sidebar-toggle` / `.bs-sidebar-toggle` / `.st-sidebar-toggle` / `.sv-nav-collapse` / `.ba-nav-collapse`），本地 CSS 只留「整行铺满 + 左对齐 + margin-bottom 4px」，圆角/字号/边框/背景/hover 不再本地定义；收起态侧栏横向内边距对齐教师台 6px。实测六边 `font-size/weight/family/height/padding/gap/radius/border/bg/color/图标尺寸` 逐项相等，暗色下 bg/color/borderColor 也相等 | 顺带去掉 `.wb-` / `.bs-sidebar-toggle` 的「hover 变主色文字」与各自的 `html.dark` 覆盖（自写暗色会把文字压成 `--color-text-secondary`）；学生台侧栏无横向内边距，用 `margin` 内缩等效；守卫 `scripts/probe-sidebar-collapse.mjs`（22 断言，展开/收起/暗色三态 + 截图） |
| ~~销售台面板视觉与教师台不一致~~ | **已收敛**（2026-10-29）：`workbench.css` 作用域由 `.wb-content` 泛化为标记类 `.panel-scope`，销售台 `<main class="bs-content panel-scope">` 直接复用同一套卡片/竖条/胶囊按钮/表格原语；内容区 padding 20→16px、`.bs-header` 12px 16px、`.bs-menu-item` 对齐 `.tv-nav-item`（9px 10px / 4px 圆角 / hover 只换底不换字色）；8 个面板补「标题 + 一行说明」页头（文案来自 `SECTIONS.hint`，与左树/搜索浮层同源）；`BusinessHome` 删掉从未挂载的 `.stat-*` 死代码，`.bizhome-card` 圆角 8→12px + 极轻阴影、卡片标题补 4px 主色竖条；6 类分区卡（商品/统计/对账/库存预警/今日/引导）圆角阴影统一到 12px | 顺带修掉一个**存量崩溃**：库存表「一天一父行 + 明细子行」的父行没有 `productId/unitPrice/total`，明细列却照样渲染 → `formatYuanOf(undefined).toFixed` 抛 TypeError，打断整页 patch（现象是**后续面板出现上一个面板的残留 DOM**，报错栈还指向下一次渲染，极难定位）。已按行类型 `isDayRow()` 判定，父行只留日期/笔数/当天合计，操作列也不出现在父行（父行 id 是 `day-xxx`，误点会用假 id 写库）；连带补 `default-expand-all`（否则默认折叠，桌面端每天只剩一行空壳）与页内连续序号。新增 `scripts/qa-biz-purchases-tree.mjs`（15 断言）守住这条链路 |
| ~~个人工作台面板视觉与教师台不一致~~                                              | **已收敛**（2026-10-29）：新增 `src/styles/workbench.css`（全部选择器限定 `.wb-content`），把教师台的卡片/标题竖条/统计数字/胶囊按钮/表格取值落成一套原语；删除 6 个面板里逐字节重复的 `.stat-card/.stat-header/.stat-icon/.stat-label`（共 260 行）；面板补「标题 + 一行说明」页头；内容区 padding 20→16px 对齐 `.tv-content` | 两处**有意的局部差异**（已被面板 scoped 规则显式覆盖并写明原因）：① 记账 7 列统计卡保留正文色数字（红=支出，染主色会误读）；② 首页 6 列密集小卡不挂标题竖条（会把标题挤成省略号）。另修掉一处存量 bug：`.btn-primary` 等别名直接写 `background-color`，对 el-button 无效（被 EP 的 `--el-button-bg-color` 压掉），表现为主操作按钮全成白底描边——已在 workbench.css 用 EP 变量覆盖 |

| 云同步 / 设置按钮存量 scoped 皮肤声明 | **视觉已统一**（2026-11）：全局 `.ui-btn--pill` 压过 8 个视图 + 2 个组件的本地皮肤；各视图旧 `*-btn` / `*-sync-btn-*` 的 scoped 圆角、底色、hover、状态色声明仍在，但已不生效 | 属 §5 禁止的双轨道残留，按 §2.1「云同步 / 设置按钮」条款逐步删除；删前须浏览器验证亮 / 暗 / 状态色三态，不要机械批量删除 |

---

## 9. 相关文件索引

| 主题                      | 文件                                                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Token 定义 / 按钮基类 / 全局基础类 | `src/style.css`                                                                                                             |
| 主题（8 套 accent）          | `src/styles/themes.css`                                                                                                     |
| 主题首屏预置 / 预览色值       | `index.html` 内联脚本、`themes.css` 的 `--theme-*-*`、`src/components/ThemeToggle.vue`                                       |
| 8×2 主题令牌守卫              | `scripts/probe-theme-tokens.mjs`（`npm run qa:theme`）                                                                        |
| 界面美化（同类元素默认规则 + 覆盖层） | `src/config/uiStyle.ts`（清单）、`src/styles/ui-style.css`（派生）、`src/composables/useUiStyle.ts`（运行时）、`src/components/common/UiStylePanel.vue`（面板） |
| 暗色                      | `src/styles/dark.css`                                                                                                       |
| EP 桥接 + el-button 尺寸对齐  | `src/styles/element-theme.css`                                                                                              |
| 教师工作台面板原语（tw-*）        | `src/styles/teacher.css`                                                                                                    |
| 工作台面板原语（个人 + 销售共用，`.panel-scope` 作用域，取值同 tw-*） | `src/styles/workbench.css`                                                                                      |
| 弹框基类                    | `src/components/common/BaseDialog.vue`                                                                                      |
| 确认框 / 提示                | `src/utils/dialog.ts`、`src/composables/useConfirm.ts`、`src/components/common/ConfirmHost.vue`、`src/composables/useToast.ts` |
| 弹框滚动锁白名单                | `src/utils/scrollLock.ts`                                                                                                   |
| 数据层 / 业务约定（另一份）         | 根目录 `AGENTS.md`                                                                                                             |
| 侧栏收起按钮一致性守卫             | `scripts/probe-sidebar-collapse.mjs`（六台展开/收起/暗色三态，22 断言 + 截图）                                                          |
| 智能工作台四页切换 + KeepAlive 守卫   | `scripts/qa-smart-keepalive.mjs`（11 断言：路由可渲染、四页可切、搜索词缓存、统计卡 goto）                                              |

---

*最后更新：2026-10-30 · 对应整改批次：按钮统一 → BaseDialog 基类 → 21 个弹框迁移 → 196 处配色 token 化 → 个人/销售工作台对齐教师工作台视觉 → 六台侧栏收起按钮收敛 *
