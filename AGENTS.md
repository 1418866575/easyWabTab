# PROJECT KNOWLEDGE BASE

> ## ⚠️ UI / 组件 / 样式任务必读（AI 智能体请先看这里）
>
> **凡涉及 UI、组件、样式、命名、间距、配色、弹框、按钮、表单控件的改动，动手前必须先读 [`docs/UI_STYLE_GUIDE.md`](docs/UI_STYLE_GUIDE.md)。**
>
> 该文件是 UI 层的**唯一规范来源**（Design Token、`.ui-btn` 按钮体系、`BaseDialog` 弹框基类、卡片/表单控件分类、禁止双轨道清单、已知技术债台账）。本 `AGENTS.md` 管数据层与业务约定，UI 层以 `UI_STYLE_GUIDE.md` 为准，两者冲突时以它为准。
>
> **核心原则：先对照，后新增。** 写任何 UI 前先查项目里是否已有同类实现——加按钮先查 §2.1 按钮体系、加弹框先查 §2.2 `BaseDialog`、用颜色间距先查 §1 Token。**不要另造第二套实现。**
>
> 提交前必须：`npm run typecheck`（0 类型错）+ `npm run lint`（0 error）+ `npm run build`，并**浏览器目视验证**（样式/层叠类改动构建查不出来）。

Personal browser new-tab page / bookmark manager. Vue 3 + Pinia + TypeScript SPA with Markdown-based data, dark mode, multi-engine search, password manager, 个人工作台, 学生工作台（含家长协同）, 销售记账（摆摊进销存）, and standalone mini-games. Chinese-language UI. **Element Plus is globally registered** (full import + `zh-cn` locale in `src/main.ts`) and used for Tables/Pagination in several panels.

## HIERARCHICAL AGENTS.md

Subdirectory `AGENTS.md` files hold per-file detail not repeated here — read the relevant one before working in that area:
- **`docs/UI_STYLE_GUIDE.md`** — **UI / 组件 / 样式 / 命名的唯一规范**（按钮体系、弹框基类、Token、卡片与表单控件分类、禁止双轨道、技术债台账）。**任何 UI 相关任务必读，见上方提示。**
- `src/components/AGENTS.md` — the 24 root SFCs + 21 workbench SFCs（含留言板 `WorkbenchMessages.vue`）+ 19 student SFCs + 8 business SFCs, sizes, component-level anti-patterns
- `src/stores/AGENTS.md` — the 32 Pinia stores (17 workbench/biz + 15 student) and data-layer invariants
- `src/composables/AGENTS.md` — the 54 composables (incl. auto-generated `presetIcons.ts` + `messageBoardCore.ts` + the `student*Core.ts` pure-logic family)
- `scripts/AGENTS.md` — build/serve scripts, test scripts, and game rewrite rules

## STRUCTURE

```
easy-web-tab/
├── src/                          # Vue 3 SPA
│   ├── components/               # 24 root SFCs + workbench/ + student/ + business/ subdirs (UI layer)
│   │   ├── workbench/            # 面板 SFC（主页/待办/便签/日记本/倒计时/番茄钟/习惯打卡/密码/记账 + 运动/饮食/睡眠/体重/身高）+ PanelPager 共享分页条 + WorkbenchHealthReminders 只读提醒 + WeatherCard/CalendarAnchorCard/HomeLayoutCard 主页内嵌卡 + WorkbenchHabitWeek（健康 tabs 容器已随 /health 独立化删除）
│   │   ├── student/              # 19 SFC 学生工作台（14 面板已 Element Plus 全统一 + 4 手写保留 Home/Onboarding/Placeholder/PinDialog + StudentToolbar 共享工具栏）；data-testid 前缀：sa/dj/edu/se/sh/student/shw/sm/stg/stp/sp/spm/sr（Reading/Review/Reward 共用 sr），Timetable 无 testid
│   │   └── business/             # 8 SFC 销售记账面板（首页/商品/进货/销售/支出/库存/统计 + BusinessCategoryManager）
│   ├── composables/              # 54 composables (reusable logic incl. useIdb.ts, useCloudSync.ts, useBackup.ts, useSnapshots.ts, useHomeLayout.ts, useHomeStats.ts, useWeather.ts, spotlightCore.ts, snapshotCore.ts, messageBoardCore.ts + 15 student*Core.ts 纯逻辑 family; 1 auto-generated presetIcons.ts)
│   ├── stores/                   # 32 Pinia stores (17 workbench/biz workbenchTodos/Notes/Diary/Messages/Health/Ledger/Pomodoro/Habits/Business + 15 student*)
│   ├── views/                    # 5 views: HomeView (admin), WorkbenchView (个人工作台), BusinessView (销售记账/摆摊进销存), StudentView (学生工作台)
│   ├── router/index.ts           # / → admin, /workbench → 个人工作台, /business → 销售记账, /student → 学生工作台 (eager imports)
│   ├── config/beian.ts           # 备案信息页脚常量（ICP/公安，写死，改后需重编译）
│   ├── types/index.ts            # Site, Category, WorkbenchDiary/DiaryData interfaces + Business 摆摊进销存接口/种子常量 + DEFAULT_CATEGORIES + WORKBENCH_DATA_VERSION=9 + STUDENT_DATA_VERSION=1（v8 起备份内嵌 passwordsSalt/passwordVerification 密码加密身份）
│   └── styles/                   # dark.css, background.css
├── public/
│   ├── data/sites.zip            # 示例数据包（sites.md + icons/），HelpModal「下载示例数据」源
│   ├── icons/                    # 14 .svg brand icons (scanned at build) + icons.json export artifact
│   ├── backgrounds/              # 30 wallpaper images
│   ├── beian/ghs.png             # 公安备案徽标（BeianFooter @error 兜底隐藏）
│   └── games/                    # 5 apps: szbf(孙子兵法), tetris, gushi, cron-generator, id-generator
├── scripts/                      # Build helpers + 纯逻辑 test runners + Playwright QA (see scripts/AGENTS.md)
├── server.cjs / pm2.config.cjs   # PM2 path: npx serve -s dist, port 16718 (NO game rewrites)
├── Dockerfile                    # serve -s, port 16718 (no serve.json copied → no game rewrites)
├── start-server.bat / stop-server.bat  # Windows launch scripts (path-agnostic — see KEY GOTCHAS)
├── start-pm2.ps1                 # PM2 autostart script
├── vite.config.js                # NOT .ts — alias @ → /src + dev 中间件（/api/webdav-proxy、/api/blog-share、/api/stats/*），dev port 16718
├── serve.json                    # Rewrites for `serve -s` (stale tetris mapping — see KEY GOTCHAS)
└── [config files]
```

## WHERE TO LOOK

| Task | Location | Notes |
|------|----------|-------|
| Add/edit bookmark UI | `src/components/SiteModal.vue` | Auto-fetches metadata via Jina.ai |
| Bookmark CRUD logic | `src/stores/sites.ts` | God store: filtering, pagination, import/export |
| Add new route | `src/router/index.ts` | Eager-loaded (no lazy loading); 4 routes: `/`, `/workbench`, `/business`, `/student` |
| Add new type | `src/types/index.ts` | Single file, all interfaces（`AppSettingsData` 含 6 个提醒设置可选字段 + `Countdown.emailReminder` opt-in + Business 摆摊进销存全部接口与种子常量 `DEFAULT_BUSINESS_EXPENSE_CATEGORIES`/`DEFAULT_BUSINESS_PRODUCT_CATEGORIES` + 学生工作台 STUDENT_MENU_KEYS/StudentParentTask/StudentStage；`WORKBENCH_DATA_VERSION=9` + `STUDENT_DATA_VERSION=1`（v8 起备份内嵌 passwordsSalt/passwordVerification 密码加密身份）） |
| Dark mode styles | `src/styles/dark.css` | CSS variables, class toggle |
| 界面美化（同类元素默认规则） | `src/config/uiStyle.ts` + `src/styles/ui-style.css` + `src/composables/useUiStyle.ts` + `src/components/common/UiStylePanel.vue` | 调节项清单 / 派生 token / 运行时写入 / 设置页面板；规范见 `docs/UI_STYLE_GUIDE.md` §1.8；`npm run test:uistyle`、`node scripts/qa-ui-style.mjs` |
| Sample data | `public/data/sites.zip` | Fetched by `HelpModal.vue` (「下载示例数据」source；zip 可直传管理后台「导入」) |
| Keyboard shortcuts | `src/composables/useKeyboardShortcuts.ts` | Ctrl+N/B/D, Esc |
| Icon caching | `src/composables/useIconCache.ts` | localStorage, 30-day expiry |
| Toast notifications | `src/composables/useToast.ts` | Singleton (module-level shallowRef, not Pinia) |
| Password management | `src/stores/passwords.ts` | crypto-js AES-CBC encrypted, `useCrypto.ts` for crypto |
| Countdown management | `src/stores/countdowns.ts` + `src/components/workbench/WorkbenchCountdown.vue` | 6 repeat rules (once/daily/weekly/monthly/yearly/interval), 6 categories (work/life/study/exercise/diet/sleep) + 自定义分类注册表, 5 sort modes；`Countdown.emailReminder?: boolean` opt-in 邮件提醒（缺省=不发邮件，normalizeCountdown 非布尔不输出字段） |
| Countdown repeat/category math | `src/composables/countdownCore.ts` | `parseRepeat`/`normalizeCountdown`/`calcNextOccurrence`/`getReminderDue`/`repeatLabel`/`categoryLabel`/`serializeRepeatYaml`/`moveCustomCategoryInList` |
| Reminder engine | `src/composables/useCountdownReminder.ts` + `src/composables/reminderCore.ts` + `src/composables/useDesktopNotify.ts` + `src/composables/reminderEmail.ts` | 三通道分发：60s tick 单例；到期→弹框（CountdownReminder.vue）+ 桌面通知（开关开时）+ 邮件（仅到点，isEmailConfigured && 倒计时 emailReminder 才发）；9:00 摘要→弹框+桌面通知，**永不发邮件** |
| 健康数据（运动/饮食/睡眠/体重） | `src/stores/workbenchHealth.ts` + `src/components/workbench/WorkbenchExercise.vue` 等四面板 | 目标计划+按天记录混合模型；IndexedDB store 'health'；**健康已独立为 `/health` 工作台**（`HealthView.vue`），个人工作台不再有 tabs 容器——原 `WorkbenchHealth.vue` 已于 2026-11-21 清理删除；四个面板为受控组件（activeTab + change emit）；运动/饮食/睡眠面板顶部挂只读「定时提醒」区块 WorkbenchHealthReminders.vue（按倒计时 category 1:1 映射，纯展示） |
| 健康纯逻辑（BMI/达标率/睡眠时长/折线图坐标） | `src/composables/healthCore.ts` | `calcExerciseAttainment`/`calcDailyAttainment`/`calcBmi`/`classifyBmi`(国标 WS/T 428-2013)/`weightTarget`/`dietCalories`/`sleepDurationHours`/`weightChartScale`/`normalizeHealthData` |
| 留言板（给自己留言） | `src/stores/workbenchMessages.ts` + `src/composables/messageBoardCore.ts` + `src/components/workbench/WorkbenchMessages.vue` | 卡片式展示；标题可选 + 正文 + 取色器任意色（旧语义键兼容）+ 置顶；删除走墓碑（`SyncStamp`）并进统一回收站；IDB store `messages`（DB_VERSION=25，刻意跳过废弃分支占用的 24）；随 workbench.json / 飞书 `messages` 表同步；菜单键 `messages` 位于「日常」分组、紧跟 `diary`。卡片区上方另有独立**多行弹幕区**（`--mb-marquee-extra: 200px`，原约 54px → 252px）：rAF 按 34px/s 匀速平移 + 每条轨道两份同构内容组取模回绕（**不用 CSS keyframes**，避免 resize 重算 duration 造成跳变），固定伪随机相位错开、每轨道独立 offset/width；hover 任一标题经 `mouseover/mouseout` 委托**暂停全部轨道**且从当前位置恢复，点击开 BaseDialog 详情。**「留言速览」标签绝对定位浮在卡片左上角上边缘**（`top: calc(var(--space-2) * -1)`、`pointer-events:none`；卡片 `overflow:visible`，裁剪交给各 lane），viewport 占满整宽，移动端也保留。**名称不重复**：`marqueeItems` 按展示名去重 → round-robin 分配到 `min(5, N)` 条轨道（轨道间集合互不相交），组内不再重复标题，改用 spacer 均分到每条标题后撑宽；组宽必须 ≥ 视口宽 **+ 最宽标题**（只 ≥ 视口时，接缝处 A 组标题右缘与 B 组副本左缘会同时露出 → 视觉重名）。卡片区模板/CSS 未动。**日期与取色器**：弹幕胶囊标题前带本地年月日（`formatDate`）；`MessageColor` 改为 `string`（语义键或 `#rrggbb`），`messageBoardCore` 提供 `MESSAGE_PRESET_HEX` / `MESSAGE_RANDOM_COLORS` / `randomMessageColor` / `toPickerColor` / `isCustomMessageColor`，hex 归一为小写 6 位。表单用 `el-color-picker`（+ 素色 / 随机一个），**新增时先随机一个色填入 picker，不选即保存该随机色**——`modelValue=null` 时 Element Plus 首次选色不回写，这是必须保留的坑；卡片与弹幕共用 `--mb-custom` 派生背景，暗色另用 16% 混合。**卡片交互**：卡片上不再有置顶/编辑/删除按钮，整卡 `role=button` + 点击/Enter/Space 打开 BaseDialog 详情，三个操作收进详情 footer（沿用原 `mb-edit-*/mb-pin-*/mb-delete-*` testid）；详情色调字段显示 hex 或语义名。守卫 `scripts/qa-workbench-messages.mjs`（23 项）+ `scripts/qa-workbench-marquee.mjs`（22 项；Playwright 直接 hover/click 会因元素永动等 stable 超时，须按视口内标题中心点坐标 `page.mouse.move/click`，且要连 A/B 两组一起找）；`qa-workbench-mobile-overlap.mjs` 的 S4b 已改轮询等抽屉展开（消除 220ms 动画竞态） |
| 记账数据 | `src/stores/workbenchLedger.ts` + `src/components/workbench/WorkbenchLedger.vue` | 六指标统计（收入/支出/结余/存款/笔数/支出比）+ 近 6 月收支趋势柱状图（`ld-trend-*`）+ 支出分类占比环形图（`ld-donut-*`）+ 图表区可折叠（`ld-charts-toggle`；展开记录自动收起图表、收起记录恢复，防图表压塌列表区只剩 2-91px/0-1 行）+ 行式记录列表可折叠 + 分组管理（内置 8 组不可删）；IndexedDB store 'ledger' |
| 记账纯逻辑（月统计/分类占比/存款累计/自动复制/趋势图表） | `src/composables/ledgerCore.ts` | `calcMonthlyStats`/`calcDepositTotal`/`monthKeyOf`/`prevMonthKeyOf`/`planAutoCopy`/`AUTO_COPY_CATEGORY_IDS`/`formatYuan`/`normalizeLedgerData`/`findCategory`/`maskOrReveal`（金额掩码）/`calcTrendSeries`/`trendChartScale`/`LEDGER_CATEGORY_COLORS`（趋势序列/图表坐标/调色板） |
| 日记数据（每日一篇） | `src/stores/workbenchDiary.ts` + `src/components/workbench/WorkbenchDiary.vue` | date 本地 'YYYY-MM-DD' 唯一、upsert 语义、id `dy_` 前缀；`saveDiary` 写 DiaryData 对象形状 `{ entries: toRaw(...) }`（normalizeDiaryData 拒绝裸数组，勿改回数组写入）；排序/归一化一律走 `diaryCore` 纯函数；IndexedDB store 'diary' |
| 日记纯逻辑（日期键/星期标签/排序） | `src/composables/diaryCore.ts` | `dateKeyOf`（本地日期防 UTC 偏移）/`diaryDateLabel`（'YYYY-MM-DD 周X'）/`isValidDateKey`/`normalizeDiaryData`/`sortDiaryEntries`/`findDiaryByDate` |
| 便签数据（分类+时光轴） | `src/stores/workbenchNotes.ts` + `src/components/workbench/WorkbenchNotes.vue` | 便签分类 CRUD（`addCategory`/`updateCategory`/`moveCategory`/`deleteCategory`，名称唯一、删除后该分类便签归未分类）+ 时光轴条目 CRUD（`addTimelineEntry`/`updateTimelineEntry`/`deleteTimelineEntry`）；排序/筛选/归一化一律走 `noteCore` 纯函数（类型筛选默认全部类型 'all'，普通/时光轴精确匹配，拆分走 `noteCore.partitionNotesByType`）；IndexedDB store 'notes' 存 `{categories, notes}`（NoteData） |
| 待办数据（分类注册表） | `src/stores/workbenchTodos.ts` + `src/components/workbench/WorkbenchTodo.vue` | 待办分类 CRUD（`addCategory`/`updateCategory`/`deleteCategory`/`moveCategory`/`toggleTabCategory`，全自定义分类无内置、被引用禁删、重命名同步存量 categoryId、存量 work/life/study 一次性迁移未分类，`user-todo-categories-migrated` marker '2' 门控 + 注册表清理）+ 分类筛选 tabs（`tabCategories` 可见性，`td-cat-*`）+ 表单分类下拉（`allCategories` 仅自定义分类，`td-form-category`）+ 卡片分类徽标；筛选/归一化一律走 `todoCore` 纯函数；分类偏好存 localStorage `user-todo-categories`/`user-todo-tab-categories`（不随 JSON 备份导出）；IndexedDB store 'todos' 存待办数组 |
| Custom icons | `src/stores/icons.ts` | User-uploaded icon storage |
| 设置（弹窗尺寸/导航筛选栏/工作台菜单开关/提醒设置） | `src/stores/settings.ts` + `src/components/AppSettingsDialog.vue` | 设置数据存 IDB store 'settings'（经 `useIdb.ts` 持久化）；`AppSettingsData` 类型 + `emptyAppSettingsData()` 在 `src/types/index.ts`；导航设置 tab 含「导航筛选栏」开关（`navFiltersExpanded`，控制导航管理页分类/标签栏展开收起，默认收起）；「提醒设置」tab（remind-* testid：桌面通知开关开启即请求权限；邮件四字段+测试按钮，模板变量契约 to_email/countdown_name/occurrence_time/app_url） |
| 工作台菜单设置 | `src/stores/settings.ts` + `src/components/AppSettingsDialog.vue`（工作台设置 tab「工作台菜单」区块）+ `src/composables/workbenchMenuCore.ts` | 10 项菜单顺序/改名/显示开关（主页恒居 index 0、开关锁定不可关、名称 ≤12 code point）；排序/改名/开关归一化一律走 `workbenchMenuCore` 纯函数（组件/视图禁止内联重算）；开关关闭 → 左菜单隐藏 + 面板不可进入 + 主页对应统计/面板/快捷添加一并隐藏（设置弹窗列表走 `workbenchMenuAllItems` 全量渲染，关闭项行保留可重新开启）；左菜单渲染由 `settingsStore.workbenchMenuItems` 驱动（WorkbenchView 消费，navigateTo 白名单+开关双守卫、激活区被关自动回退首项）；IDB store 'settings' 持久化，随备份导出 |
| Game list | `public/games/manifest.json` | 4 entries loaded by `useGames.ts` |
| Game URL rewrites | `scripts/serve-with-rewrites.cjs` | Custom rewrite rules for /games/* |
| Icon generation | `scripts/generate-preset-icons.cjs` | Runs at build time, generates presetIcons.ts |
| 菜谱/健身图 WebP | `scripts/build-webp-images.mjs` + `src/components/health/webpImage.ts` | `public/recipes`（321 张）与 `public/fitness`（72 张）各生成同目录同名 `.webp`（限宽 900px、q82），jpg 原图保留作回退与源材料；组件用 `<picture><source type="image/webp">` 接入（`toWebpUrl`/`webpVariantOf`）。**新增/替换图片后必须重跑 `npm run gen:webp`**——`<source>` 指向的 webp 若 404，浏览器**不会回退**到 `<img>`，会直接破图。全量实测 56.24 MB → 24.36 MB（−57%），健身面板首屏由 4.87 MB 降到 0.72 MB |
| 静态服务缓存策略 | `scripts/serve-with-rewrites.cjs`（`sendFile`） | 三档：`/assets/*-<hash>.{js,css}` → `public, max-age=31536000, immutable`；图片（png/jpg/jpeg/webp/gif/svg/ico/avif）→ `public, max-age=604800, must-revalidate`；其余（index.html/json/SPA 兜底）→ `no-cache, must-revalidate`。**所有响应都带 `ETag` 并按 `If-None-Match` 返回 304**（图片文件名无 hash，不能 immutable，否则换图要等过期）。PM2 走 `server.cjs` → require 的就是这份；`Dockerfile` 走 `serve -s` 是另一条无此逻辑的路径 |
| 个人工作台 | `src/views/WorkbenchView.vue` + `src/components/workbench/` | 左侧菜单 10 项（主页/待办/便签/日记本/倒计时/番茄钟/习惯打卡/密码/健康管理/记账，每项带显示开关）；健康管理已独立为 `/health` 工作台（HealthView.vue），工作台菜单项仅作跳转入口；运动/饮食/睡眠面板含只读定时提醒区块（WorkbenchHealthReminders.vue）；便签面板 WorkbenchNotes.vue 支持类型切换（普通/时光轴）+ 分类筛选 + 时光轴条目；日记本面板 WorkbenchDiary.vue（每日一篇，date 本地唯一，Markdown 编辑/预览 + 历史卡片分页）；主页 WorkbenchHome.vue=问候条 + 三屏轮播（行动台/数据概览/工具，6s 自动轮播 hover 暂停、箭头/圆点切换，统计卡按 visibleStatCards 隐藏且随菜单开关联动）；习惯打卡 WorkbenchHabits.vue=左表单右卡片网格；数据经 `useIdb.ts` 存 IndexedDB |
| 学生工作台 | `src/views/StudentView.vue` + `src/components/student/` + `src/stores/student*.ts` + `src/composables/student*Core.ts` | 独立页面 `/student`（学习/家长协同）；左菜单由 studentMenuCore 驱动；15 个 studentXxx store（命名 `useStudentXxxStore`）+ 15 个 student*Core 纯函数（全部薄委托 + useIdb 持久化）；面板 19 SFC（14 面板已 Element Plus 全统一：表单/弹框/表格/radio/checkbox/color-picker/slider/分页全 el-*、data-testid 全保 + 4 手写保留 Home/Onboarding/Placeholder/PinDialog + StudentToolbar 共享工具栏）；家长协同（StudentParent.vue）=6-tab 布局（统计/每日任务/孩子报告/手动加分/发放勋章/配置奖励）+ PIN 锁态（StudentParentPinDialog，4-8 位、5 次错锁 5 分钟），session 守卫在 StudentView；学段 K/P/J 由 studentSettings/studentStageCore（StudentOnboarding 强制） |
| 教师工作台（含请假信息） | `src/views/TeacherView.vue` + `src/components/teacher/` + `src/stores/teacher.ts` + `src/composables/teacherCore.ts`/`teacherMenuCore.ts` | 独立页面 `/teacher`；数据为 IndexedDB `teacher_workbench` 单对象（学期×班级 → `ClassBucket`：students/parents/exams/papers/seats/duty/timetable/growth/random/**leaves**）；班主任专属页由 `TEACHER_HEAD_ONLY_PAGES` 控制（seats/duty/parents/special/**leave**，非班主任导航移除 + `guardPage` 直达拦截）；「请假信息」= `TeacherLeave.vue` + `leaves` 桶（班级维度流水）+ `leaveStats()` 纯函数（登记/编辑/删除、批准·不批准·销假、按学生·状态·类型筛选、正在请假/本月人次与天数/待审批/类型分布统计、打印 + CSV 带 BOM 导出），`LeaveType`/`LeaveStatus`/`LEAVE_STATUS_META` 在 `src/types/teacher.ts`，删除学生走 `removeStudentCascade` 级联清理请假记录；需求见 `docs/教师工作台-请假信息-需求.md` |
| 主页卡片布局/统计 | `src/composables/useHomeLayout.ts` + `src/components/workbench/HomeLayoutCard.vue` + `src/composables/useHomeStats.ts` | useHomeLayout=单例：WorkbenchHome 三容器（action 4 卡/overview 10 卡/tools 2 卡）卡片顺序/尺寸/HTML5 拖拽排序，持久化到 settingsStore.homeCardLayout，重排后 600ms 防抖 pushNow（动态 import useCloudSync）；HomeLayoutCard=薄包装（cardStyle + data-card-id + draggable）；useHomeStats=只读聚合 8 store 的统计卡数据（todoStats/noteStats/.../ledgerStats 掩码、visibleStatCards 按菜单开关与空数据隐藏、upcomingCountdowns top3/pendingTodos top5/habitWeekOf） |
| 主导航/工作台/业务快捷键 | `src/composables/useWorkbenchShortcuts.ts` | /workbench 与 /business 共用：Alt+K 开 Spotlight（输入态跳过）、Ctrl+Alt+1..9 跳菜单项、Esc 关、g 切工作台↔业务、[ / ] 步进菜单模块（单键需非输入焦点） |
| 全局搜索（Spotlight） | `src/composables/spotlightCore.ts` + `src/components/SpotlightOverlay.vue` | spotlightCore=纯逻辑跨 9 类数据搜索+排序（待办/便签/日记/习惯/倒计时/记账/密码[只搜 siteName/url 不解密]/家谱[成员+取名记录，kind 判别]/网址，每类上限 5，title 命中分 2/次字段 1，score 降序→updatedAt 降序，searchAll → SpotlightGroups + rankResults）；SpotlightOverlay=全屏浮层（z-index 3000，↑↓/Enter/Esc，testid sp-overlay/sp-input/sp-result-<group>-<id>） |
| Cloud Sync（WebDAV） | `src/composables/useCloudSync.ts` + `src/components/CloudSyncConflictModal.vue` | WebDAV（坚果云/Nextcloud）5 文件信封（v10）：nav.json/icons.json/workbench.json/business.json/student.json，经同源代理 `/api/webdav-proxy`（vite 与 Node 服务器都挂）；冲突=本地脏+远端新+diff>500 字 → 三选弹框（全部云端覆盖/全部本地覆盖/全部合并），合并=mergeById 按 id 并集+updatedAt 新者胜，密码恒取远端、设置恒取本地；触发=visibilitychange + 60s 轮询 + 手动；配置在 settingsStore 5 字段（cloudSyncEnabled/Url/Username/Password/Interval，不入备份）；旧 v9 单文件 backup.json 自动迁移 v10 |
| 本地版本历史备份 | `src/composables/useBackup.ts` + `src/components/BackupManager.vue` | 仅导航数据（sites/categories/searchEngines）localStorage `easywebtab-backups`，最多 10 版环形，5 分钟防抖自动备份；导出/导入 .md 用自带正则解析器（比 useMarkdown/gray-matter 保真度低，可能丢字段）；restoreFromBackup 写回 localStorage 后强制 reload — 与云端/工作台备份相互独立 |
| 工作台快照（时光机） | `src/composables/useSnapshots.ts` + `src/composables/snapshotCore.ts` | 捕获 IDB 全量状态到 store 'snapshots'（SnapshotRecord{id,date,data,createdAt}），环形最多 10 份，同日去重（force 手动绕过），'auto'/'manual' 来源标签；captureSnapshot 调 idbExportAll + 补 pomodoro/habits 直读 idbGet；snapshotCore=纯逻辑 makeSnapshotId/normalizeSnapshotList/pushSnapshot/findSnapshot（snapshots 永不进备份） |
| 天气/日历锚点卡 | `src/composables/useWeather.ts` + `src/components/workbench/WeatherCard.vue` + `src/components/workbench/CalendarAnchorCard.vue` | useWeather=Open-Meteo（免 key）两段串行获取（geocoding→weather，4s/8s 超时，任何失败静默 null）+ weatherEmoji/weatherDesc(formatTime 纯函数)；WeatherCard 读 settingsStore.workbenchCity，空→「未设置城市」；CalendarAnchorCard=最多 3 锚点（发薪日 ledgerCore.nextPayday + category='life' 倒计时按剩余天数排序非过期），跨天 midnight + visibilitychange 刷新 |
| 访问统计（本机 + 全网） | `src/components/NavStatsPanel.vue` + `src/composables/useVisitStats.ts` / `useSiteStats.ts` / `statsCore.ts` + `scripts/statsService.cjs` | 设置 → 导航设置 → 访问统计，面板内 `BaseTabs` 拆两个标签页（**全网访问**默认第一 / **我的使用**）。**全网访问**：自家服务端 `/api/stats/*`（`statsService.cjs`，落盘 `data/stats/<日期>.json`，UV=加盐哈希、不存明文 IP），**今日 KPI（PV/UV）只统计导航首页 `home`**（UV 靠 `uvByPath` 按路由分桶，老日文件无该字段时首页访客从升级生效起累计），区间/趋势/页面排行/来源构成仍为全站，底部附 Vercount 第三方累计做交叉校验；接口未就绪时显示「未接入」原因与部署命令，不影响其它功能。**我的使用**：本机 IndexedDB `nav` store 的 `stats:day:<日期>`（90 天裁剪、不进云同步），趋势/活跃时段/模块分布/站点 Top5/工具 Top5。两个路由钩子（`initVisitStats` / `initSiteStats`）都必须在 `app.use(router)` 之后**同步**注册 |
| 断链检测 | `src/composables/useDeadLinkChecker.ts` | 批量检查书签 URL：HEAD→GET 兜底、no-cors 不透明=可达、8s 超时、500ms 节流；结果存 localStorage 'link-check-results'；触发自 AppSettingsDialog 导航设置 tab「断链检测」按钮 |
| 备案页脚 | `src/config/beian.ts` | ICP/公安备案号常量写死（ICP_NUMBER/PSB_NUMBER），空串=该段不渲染、两段都空=整个页脚不渲染；公安徽标 public/beian/ghs.png（@error 兜底隐藏）；改后需 `npm run build` 重编译；BeianFooter 挂 App.vue 覆盖全部视图 |
| Element Plus 表格/分页 | `src/main.ts`（全局注册）+ 各面板 | Element Plus **全量导入**（非按需）+ zh-cn locale；学生工作台 14 面板已全统一（表单/弹框/表格/radio/checkbox/color-picker/slider/分页全 el-*，testid 全保）、健康四面板记录弹框、记账查看弹框、教育经历（StudentEducation）与业务多处 el-table + el-pagination（10 条/页）；无需逐组件 import |
| 工作台一屏布局（自适应分页） | `src/composables/usePanelPaging.ts` + `src/composables/panelPagingCore.ts` + `src/components/workbench/PanelPager.vue` | 桌面 ≥769px 一屏布局（页面滚动关闭，`.wb-content` flex 列 + 面板根 flex:1 min-height:0 钉满）；长列表经共享分页条翻页（← 第 X / Y 页 →）；`usePanelPaging` 返回普通对象（非 reactive），ResizeObserver 测列表区可用高 + `gridTemplateColumns` 实测列数，行高常量来自 `各面板 rowHeight 常量（口径：实测行高 MAX + 2px，已内联在面板代码中）` 实测（MAX+2px）；`maxRows` 行数上限钳制每页行数（运动/饮食/睡眠 1 行）；≤768px 移动端分页惰性（全量渲染无切片）；10 面板接入（todo/notes 双实例/diary/countdown/habits/exercise/diet/sleep/weight/ledger）——**密码面板不接入分页**（全量渲染，滚动交给 `.wb-content`，卡片网格桌面固定 5 列）；Home 与健康 tabs 容器不接入 |
| 销售记账（摆摊进销存） | `src/views/BusinessView.vue` + `src/components/business/` + `src/stores/workbenchBusiness.ts` + `src/composables/businessCore.ts` | 独立页面 `/business`（HomeView 左上「💰 销售记账」入口），布局复刻 WorkbenchView（左树 7 项固定：首页/商品/进货/销售/支出/库存/统计，emoji 图标）；头部右上角「📤 导出 / 📥 导入」= 销售记账独立 JSON 备份（`business-backup` v1 信封 `{type,version,exportedAt,data:七字段}`，仅本模块数据，导入经 `store.importData` normalizeBusinessData 归一化后覆盖写入 + confirm 确认，toast 计数）；商品分类内置 5 种子可删、支出分类内置 5 不可删；进货面板=分类筛选 tabs（全部+可见商品分类，bizpur-cat-*）+ 卡片网格（桌面固定 5 列 repeat(5,minmax(0,1fr))，≤640px 单列）含分类徽标（bizpur-cat-badge-*，分类取自关联商品 categoryId，已删商品/未分类仅在「全部」可见，卡片 testid bizpur-card-<id>）+ 新增/编辑弹框（数量×单价自动合计）；支出记录=tabs 容器（受控 activeTab+change，仿 WorkbenchHealth）+ 4 列卡片；销售日记录 date 唯一 upsert、卡片四项（营业额=落库 totalRevenue + 成本/利润/损耗实时按 items×现价走 calcDailyCost/calcDailyLossAmount，testid bizday-revenue/cost/profit/loss-<id>）、编辑弹框四项预览（营业额/成本/利润/损耗，bizday-form-revenue/cost/profit/loss）；库存=进货−带出+剩余、低库存预警阈值可配置（默认 20）、库存页=卡片网格（桌面固定 5 列 repeat(5,minmax(0,1fr))，≤640px 单列，卡片 testid bizinv-card-<id>，五项 商品/单位/进货合计/带出合计/库存剩余（row.stock 走 calcInventory），聚合走 calcPurchaseTotals/calcBroughtOutTotals）+ 低库存预警停售商品（active=false）不参与；统计=营业额/成本（纯 COGS：Σ售出数量×进货价，按销售记录不计支出）/利润/毛利率 + 近 N 天趋势每日一柱堆叠分色按销售记录口径（仅销售日有柱：revenue=当日销售收入、cost=当日销售 COGS 售出×进货价、无销售记录日全 0 无段；盈利日=成本琥珀底段+利润绿顶段（段高和=营业额）、亏损日=红色亏损段悬挂零下、每柱单标签（亏损日显负利润）、柱宽 ≤48 视觉放大、全部/营业额/利润模式切换，坐标走 businessTrendBars）；首页=5 统计卡（营业额/成本/支出/利润/毛利率）+ 摊位名称 + 低库存概览 + 分类/商品排行（top 8、仅含有销量条目，bizhome-rank-cat/prod 容器 + bizhome-cat-<categoryId>/bizhome-prod-<productId> 行）；共享分类管理弹框 BusinessCategoryManager（页面 ⚙️ 与设置弹窗「销售记账」tab 复用）；IndexedDB store 'business'，随工作台备份 v9 导出/导入 |

| 博客管理后台 | `src/views/BlogAdminView.vue` + `src/components/blog/` + `src/stores/blog.ts` + `src/composables/blogCore.ts`/`blogSyncCore.ts` | 独立页面 `/blog/admin`（左菜单：文章/分类/标签/回收站/设置；右上角写文章 + 云同步）。数据=IndexedDB store `blog` 单对象 `BlogData{settings,categories,tags,articles}`（DB v22），云同步走第 9 份信封 `blog.json`（与 teacher.json 同构：exportBlog/importBlogData + mergeBlogEnvelope）。纯逻辑全在 `blogCore.ts`（slugify/makeUniqueSlug 保留中文 / plainTextOfMarkdown / estimateReadingMinutes 400 字每分钟 / normalizeBlogData 永不抛错 / filterArticles / sortArticles **置顶恒在最前** / paginate / TRANSITIONS 状态机 draft→reviewing|published|scheduled、reviewing→published|rejected|draft、scheduled→published|draft、published→offline|reviewing、offline→published / collectPublishErrors / collectSettingsErrors / formatDateTime / relativeTime），store 只做薄委托 + `markDirty()`。软删除走 `deletedAt` tombstone（进入回收站，status 不变），回收站可恢复/彻底删除；删除分类/标签**绝不级联删文章**（转未分类 / 只摘引用）。评论实体本期未实现（详见 `docs/博客前台与博客管理-需求.md`「决策记录：评论功能本期不做」），故 `commentCount` 恒为 0。测试：`npm run test:blog`（scripts/test-blog-core.ts）。入口：`WorkbenchManagePanel` 的 `blog` 卡片（暂未纳入「显示控制」开关组，见该组件内 TODO） |

## CODE MAP

| Symbol | Type | Location | Notes |
|--------|------|----------|-------|
| `useSitesStore` | store | `src/stores/sites.ts` | Core data: CRUD, filtering, pagination, import/export |
| `useThemeStore` | store | `src/stores/theme.ts` | Dark mode + background state |
| `useCategoriesStore` | store | `src/stores/categories.ts` | Legacy categories (migrated user-deletable) + custom |
| `useSearchEnginesStore` | store | `src/stores/searchEngines.ts` | 3 built-in + custom engines |
| `usePasswordsStore` | store | `src/stores/passwords.ts` | Encrypted password vault |
| `useIconsStore` | store | `src/stores/icons.ts` | Custom icon uploads |
| `useCountdownsStore` | store | `src/stores/countdowns.ts` | Countdown CRUD + custom-category registry (add/rename/delete/move) + sort preference (rule-based repeat, IndexedDB) |
| `useWorkbenchTodosStore` | store | `src/stores/workbenchTodos.ts` | Workbench todo CRUD + filter/search/sort + 分类注册表（全自定义分类 customCategories/tabCategories/allCategories + addCategory/updateCategory/deleteCategory/moveCategory/toggleTabCategory，localStorage user-todo-categories/user-todo-tab-categories 不随备份导出，重命名同步存量 categoryId、被引用禁删，存量 work/life/study 经 migrateLegacyBuiltinCategories 迁移未分类 + purgeLegacyBuiltinCategories 清理注册表，marker '2' 门控）(IndexedDB store 'todos') |
| `useWorkbenchNotesStore` | store | `src/stores/workbenchNotes.ts` | 便签 CRUD + 置顶 + 分类 CRUD（addCategory/updateCategory/moveCategory/deleteCategory，名称唯一、删除后该分类便签归未分类）+ 时光轴条目 CRUD（addTimelineEntry/updateTimelineEntry/deleteTimelineEntry）；IndexedDB store 'notes' 存 `{categories, notes}`（NoteData） |
| `useWorkbenchDiaryStore` | store | `src/stores/workbenchDiary.ts` | 日记每日一篇：`loadDiary`/`upsertEntry`（trim 空跳过、同日期更新、新日期 push `dy_` 前缀）/`deleteEntry`；`saveDiary` 写 DiaryData 对象形状 `{ entries: toRaw(...) }`（normalizeDiaryData 拒绝裸数组）；`sortedEntries` 委托 sortDiaryEntries；IndexedDB store 'diary' |
| `useWorkbenchHealthStore` | store | `src/stores/workbenchHealth.ts` | 健康数据（height/plans/records 四模块 CRUD，IndexedDB store 'health'） |
| `useWorkbenchLedgerStore` | store | `src/stores/workbenchLedger.ts` | 记账（categories/entries CRUD + 分组管理，内置 8 组不可删，IndexedDB store 'ledger'）；金额可见性 `showAmount`+`toggleAmountVisibility()`（纯内存，不持久化） |
| `useWorkbenchBusinessStore` | store | `src/stores/workbenchBusiness.ts` | 销售记账（商品/支出双分类 CRUD + 商品/进货/销售/支出 CRUD + 设置，全部薄委托 businessCore 纯函数；`importData(raw)` 整包导入归一化覆盖写入，供头部「导入」按钮用；IndexedDB store 'business'；商品被进货/销售引用禁删、支出内置 5 不可删、分类重命名同步不涉及 id 引用；saveBusiness 逐字段 toRaw） |
| `emptyBusinessData` / `normalizeBusinessData` / `calcInventory` / `calcDailyRevenue` / `calcDailyCost` / `calcDailyLossAmount` / `calcBusinessStats` / `calcProductRanking` / `calcCategoryRanking` / `calcBusinessTrend` / `businessTrendBars` / `compactAmount` / `calcPurchaseTotals` / `calcBroughtOutTotals` / `filterPurchasesByCategory` + 双分类 CRUD 结果函数 | functions | `src/composables/businessCore.ts` | 销售记账纯逻辑：归一化（内置支出 5 缺失自动补回、商品分类空数组尊重存量）/分类 CRUD 结果计算（`{ok,reason:'empty'|'duplicate'|'not-found'|'in-use'|'builtin'|'boundary'}`，不改入参）/库存（进货−带出+剩余）/进货带出合计聚合（`calcPurchaseTotals` 进货、`calcBroughtOutTotals` 带出，按商品跨记录 Σ）/低库存预警（lowStockProducts，停售商品 active=false 排除）/日收入（Σ max(0,带出−剩余−损耗)×售价）/日成本（纯 COGS：Σ售出×进货价，缺失商品计 0，calcDailyCost）/日损耗金额（Σ损耗×售价，缺失商品计 0，calcDailyLossAmount）/统计（含 expenseTotal=Σ支出金额；成本=纯 COGS：Σ售出数量×进货价，按销售记录不计支出）/排行/近 N 天趋势按销售记录口径（仅销售日有值）+ 每日一柱堆叠分色柱状图坐标（盈利日 成本琥珀底(cost)+利润绿顶(profit) 段高和=营业额、亏损日 收入成本色段+loss 红段悬挂零下、每柱单标签（亏损日显负利润）、barW=max(2,min(48,dayW×0.72)) 放大、nice 天花板+底部 + 5 网格线，businessTrendBars）+ 柱顶金额缩写（compactAmount）/进货分类过滤（`filterPurchasesByCategory`：'all' 返回排序副本、其余按关联商品 categoryId 过滤，已删商品/未分类商品仅在 'all' 可见）— 纯函数零 vue/pinia/DOM，`node --experimental-strip-types` 可测 |
| `useAppSettingsStore` | store | `src/stores/settings.ts` | 弹窗尺寸/透明度契约 + 工作台菜单（顺序/名称/显示开关）+ 导航筛选栏展开态：状态 `workbenchMenuOrder`/`workbenchMenuLabels`/`workbenchMenuVisibility`/`navFiltersExpanded`，变更 `moveWorkbenchMenuItem`/`renameWorkbenchMenuItem`/`setWorkbenchMenuVisibility`/`setNavFiltersExpanded`/`resetWorkbenchMenu`（全部委托 core + persist），computed `workbenchMenuItems`（resolveMenuItems 解析并过滤关闭项）/`workbenchMenuAllItems`（不过滤，设置弹窗列表用）/`workbenchMenuEnabled`（全键布尔视图）+ `isWorkbenchMenuEnabled(key)`；IDB store 'settings'，initSettings 两条来源经 normalizeWorkbenchMenu/normalizeWorkbenchMenuVisibility |
| `useStudentXxxStore` (15) | stores | `src/stores/student*.ts` | 学生工作台 15 store（studentSettings/Habits/Homework/Timetable/Plan/Review/Mistakes/Reading/Exam/Education/Pomodoro/Achievements/Rewards/ParentTasks），命名 `useStudentXxxStore`；全部薄委托 `student*Core` 纯函数 + useIdb 持久化；studentSettings=枢纽（学段/菜单/PIN）；studentExam 复用共享 `student_countdowns` store |
| `student*Core` (15) | functions | `src/composables/student*Core.ts` | 学生工作台纯逻辑 family（studentMenuCore/StageCore/HabitsCore/HomeworkCore/TimetableCore/PlanCore/ReviewCore/MistakesCore/ReadingCore/ExamCore/EducationCore/PomodoroCore/AchievementCore/RewardCore/ParentTaskCore）；零 vue/pinia，`node --experimental-strip-types` 可测（需 `--experimental-loader ./scripts/resolve-extensionless.mjs`，见 CONVENTIONS） |
| `useToast` | composable | `src/composables/useToast.ts` | Singleton toast state |
| `getIconUrl` / `getFaviconImgSrc` | functions | `src/composables/useIconCache.ts` | Icon resolution chain |
| `calcRemaining` / `sortCountdowns` / `moveCustomCategoryInList` | functions | `src/composables/countdownCore.ts` | Pure countdown math + sorting |
| `parseRepeat` / `getReminderDue` / `serializeRepeatYaml` | functions | `src/composables/countdownCore.ts` | Repeat rule engine (parse/normalize, due detection, YAML serialization) |
| `calcExerciseAttainment` / `calcDailyAttainment` / `calcBmi` / `classifyBmi` / `weightChartScale` | functions | `src/composables/healthCore.ts` | 健康纯逻辑：达标率/BMI 国标四档/减肥建议/折线图坐标（组件禁止重算） |
| `calcMonthlyStats` / `monthKeyOf` / `formatYuan` | functions | `src/composables/ledgerCore.ts` | 记账纯逻辑：月统计（income/expense/balance/ratio/byCategory）/月份键/金额格式化；金额掩码由 `maskOrReveal`/`MASKED_TEXT` 统一提供 |
| `calcDepositTotal` | function | `src/composables/ledgerCore.ts` | 存款统计：累计结余（≤upToMonthKey，未知分类计支出） |
| `prevMonthKeyOf` / `planAutoCopy` / `AUTO_COPY_CATEGORY_IDS` | functions | `src/composables/ledgerCore.ts` | 每月自动复制计划：目标月缺 salary/mortgage 且上月有记录 → 生成草稿（金额取上月该分类最新一条）；幂等，不跨月回溯 |
| `calcTrendSeries` / `trendChartScale` / `LEDGER_CATEGORY_COLORS` (+ `TrendMonth` / `TrendChartBar` / `TrendChartScale` types) | functions | `src/composables/ledgerCore.ts` | 记账图表纯逻辑：近 6 月收支序列（`calcTrendSeries(entries, endMonthKey, categories, months=6)`，末月窗口恒 months 条升序、缺失月补 0、跨年走 prevMonthKeyOf、未知分类计支出、非法 endMonthKey → []）+ 分组柱状图坐标（`trendChartScale(series, width, height, pad=24)`，全 0 → null、maxY {1,2,5}×10^k nice 天花板、5 网格线含 label、12 柱、monthLabels + barWidth）+ 8 色暗色安全调色板（`LEDGER_CATEGORY_COLORS`，[0]=`#10b981` emerald 等价应用主色）；组件禁止重算 |
| `filterNotes` / `partitionNotesByType` / `sortNotes` / `sortTimelineEntries` | functions | `src/composables/noteCore.ts` | 便签纯逻辑：筛选（type/categoryId/keyword，type='all' 全部类型不过滤、categoryId='uncategorized' 字面量匹配未分类）/拆分（`partitionNotesByType` 过滤后便签 → {normal,timeline}）/排序（置顶优先 → updatedAt 降序）/时光轴条目排序（datetime 升序 → createdAt 升序）+ `normalizeNoteData`（数组旧格式兼容）+ `findNoteCategory`/`isUncategorized` |
| `renderMarkdown` | function | `src/composables/noteMarkdown.ts` | 便签 Markdown 渲染：markdown-it 懒单例（html:false 防 XSS + linkify:true 自动链接 + breaks:true 单换行→`<br>`）；自定义 link_open 复跑 normalizeLink+validateLink（javascript: 等协议 → 空串锚点抑制）+ target=_blank/rel=noopener nofollow；空/non-string 输入 → ''；幂等 |
| `emptyDiaryData` / `normalizeDiaryData` / `dateKeyOf` / `diaryDateLabel` / `isValidDateKey` / `sortDiaryEntries` / `findDiaryByDate` | functions | `src/composables/diaryCore.ts` | 日记纯逻辑：归一化（非对象/数组 → empty、非法 date 剔除、缺 id 回退 `dy_<date>`、content 强转字符串、时间戳回填，幂等）/本地日期键（`dateKeyOf` 防 UTC 偏移）/星期标签（'YYYY-MM-DD 周X'）/排序（date 降序 → createdAt 降序，不改入参）/按日期查找（组件/视图禁止内联重算） |
| `LEGACY_BUILTIN_TODO_CATEGORIES` / `normalizeTodo` / `filterTodos` / `dueInfo` / `migrateLegacyBuiltinCategories` / `purgeLegacyBuiltinCategories` / `isTodoUncategorized` / `moveCustomCategoryInList` | functions | `src/composables/todoCore.ts` | 待办纯逻辑：归一化（categoryId trim 后空值剔除）/查询筛选（title/description/priority/status/categoryId，categoryId='uncategorized' 字面量匹配未分类）/截止倒计时主角（剩余/今天/逾期）/旧内置分类 work/life/study → 未分类迁移（migrateLegacyBuiltinCategories）+ 注册表残留清理（purgeLegacyBuiltinCategories，不改入参、幂等、返回新数组）/自定义分类移动（组件禁止重算） |
| `WORKBENCH_MENU_KEYS` / `WORKBENCH_MENU_DEFAULT_ORDER` / `MENU_DEFAULT_LABELS` / `MENU_ICONS` + `normalizeWorkbenchMenu` / `normalizeWorkbenchMenuVisibility` / `moveMenuItem` / `renameMenuLabel` / `resolveMenuItems` | functions | `src/composables/workbenchMenuCore.ts` | 工作台菜单纯逻辑：10 键/默认序/默认名（逐字一致，load-bearing；home/todos/notes/diary/countdowns/pomodoro/habits/passwords/health/ledger，diary 默认名 日记本、图标键 diary→Icon.vue MDI notebook path）/图标常量；归一化（home 恒 index 0、未知键剔除、去重首次优先、缺失按默认序补全恒 10 项、label trim 去空截断 12 code point）/可见性归一化（仅已知键布尔，缺失=显示）/移动（`{ok, reason:'locked'|'boundary'|'not-found'|'ok'}`，不改入参）/改名（`{ok, reason:'empty'|'not-found'|'ok'}`）/解析渲染（label 回退默认名、icon 查表；可选第 3 参 visibility 过滤 false 键，未传全显示向后兼容）；组件/视图禁止重算 |
| `calcRowsPerPage` / `clampMaxRows` / `clampPage` / `slicePage` | functions | `src/composables/panelPagingCore.ts` | 面板自适应分页纯逻辑：`calcRowsPerPage(availH, rowHeight, gap=12, maxRows?)` 行槽公式 `Math.max(1, Math.floor((availH + gap) / (rowHeight + gap)))`（availH≤0 → 1），第 4 参 maxRows 上限（经 `clampMaxRows` 归一后 `Math.min`，undefined/NaN/±Infinity → 不钳制）/`clampMaxRows(maxRows?)` 行数上限归一（undefined/NaN/±Infinity → Infinity，否则 `Math.max(1, Math.floor(maxRows))`）/`clampPage(page, totalPages)` 钳制 [1,totalPages]（totalPages≤0 → 1、分数四舍五入）/`slicePage(items, page, pageSize)` 等分切片（pageSize≤0 → []、越界钳末页、返回新数组不改入参）— 纯函数，零 vue/pinia/DOM 依赖，`node --experimental-strip-types` 可测（组件禁止内联重算） |
| `usePanelPaging` | composable | `src/composables/usePanelPaging.ts` | 工作台面板自适应分页：options `{ items: () => T[], rowHeight, gap=12, maxRows?, containerRef, gridRef? }` → 返回**普通对象（非 reactive）**`{ isDesktop, rowsPerPage, colsPerRow, currentPage, totalPages, pageItems, fitsOnePage, next, prev, goto }`；matchMedia `(min-width: 769px)` 桌面检测；ResizeObserver 测高 + `getComputedStyle(grid).gridTemplateColumns` 实测列数；`maxRows` 行数上限（RO 回调传 `calcRowsPerPage` 第 4 参，兜底 FALLBACK 走 `Math.min(6, clampMaxRows(...))`）；≤768px/rowsPerPage 0（未测量/区域未渲染）→ 分页惰性（pageItems 全量、totalPages 恒 1）；`fitsOnePage` = availH ≥ rowHeight+gap，false 时列表区回退 overflow-y:auto（R7） |
| `useCountdownReminder` | composable | `src/composables/useCountdownReminder.ts` | Singleton reminder engine（三通道）：60s tick 单例，tick 每轮读一次 settings store；到期→弹框（CountdownReminder.vue）+ 桌面通知（开关开时）+ 邮件（isEmailConfigured && shouldSendReminderEmail 才发，buildEmailParams 带 window.location.href 作 app_url）；lastRemindedAt 先落库不被邮件阻塞；9:00 摘要→弹框+桌面通知，**永不发邮件** |
| `ReminderEmailConfig` / `isEmailConfigured` / `shouldSendReminderEmail` / `buildEmailParams` | functions | `src/composables/reminderCore.ts` | 提醒纯逻辑：邮件配置校验（enabled 且四字段 trim 非空）/发送决策（c.emailReminder===true && 配置完整）/EmailJS 模板参数构造（{to_email,countdown_name,occurrence_time,app_url?}）— 纯函数零 vue/pinia，node --experimental-strip-types 可测 |
| `notificationsSupported` / `notificationPermission` / `requestNotifyPermission` / `sendDesktopNotification` | functions | `src/composables/useDesktopNotify.ts` | 桌面通知封装：浏览器不支持→'unsupported'、异常→'denied'；仅 permission==='granted' 才 new Notification（tag 去重），失败 false 静默；不主动请求权限（请求属 UI 层职责） |
| `sendReminderEmail` | function | `src/composables/reminderEmail.ts` | EmailJS v4 邮件发送：send(serviceId, templateId, params, { publicKey })（options 传公钥免全局 init），res?.status===200 判定，失败 console.warn 返回 false 不重试不 toast |
| `useCrypto` | composable | `src/composables/useCrypto.ts` | crypto-js AES-CBC + PBKDF2 encryption |
| `idbGet` / `idbPut` / `idbExportAll` / `idbImportAll` + `exportStudent` / `importStudentData` | functions | `src/composables/useIdb.ts` | IndexedDB wrapper (DB `easy-web-tab` v12, out-of-line key `'items'`). Stores: 9 core (todos/notes/diary/countdowns/passwords/health/ledger/settings/business) + 3 aux (pomodoro/habits/snapshots) + 1 icons (v11, migrated from localStorage) + 16 student (student_settings/…/student_education/student_images; v9 +student_parent_tasks, v12 +student_education). 工作台备份导出 `WORKBENCH_DATA_VERSION=9`（v1-v9 兼容导入，`idbImportAll` 范围守卫 `<1 || >9` 拒绝；v1-v7 补 business 空数据；snapshots 永不进备份）；v8 起备份内嵌 passwordsSalt/passwordVerification，idbImportAll 在事务成功后经 useCrypto.adoptPasswordIdentity 成对接管加密身份（仅当身份完整且密码库非空）；导入后 UI 强制锁定密码面板，解锁密码=备份来源设备主密码)；学生备份独立 `student-backup` 信封（`STUDENT_DATA_VERSION=1`），随云端 `student.json` 走 exportStudent/importStudentData（单事务全 16 student store） |
| `useCloudSync` | composable | `src/composables/useCloudSync.ts` | WebDAV 同步单例（5 文件信封）：返回 `{status, lastSyncAt, errorMessage, conflictData, init, pushNow, pullNow, syncNow, resolveConflict, testConnection, markDirty, isDirty}`；经同源代理 `/api/webdav-proxy`；冲突弹框 CloudSyncConflictModal；配置在 settingsStore（cloudSync* 5 字段不入备份）；合并 mergeById 按 id 并集 + updatedAt 新者胜、密码恒远端、设置恒本地 |
| `useSnapshots` / `snapshotCore` | composable / functions | `src/composables/useSnapshots.ts` + `snapshotCore.ts` | 工作台快照（时光机）：captureSnapshot(force?) 捕获 IDB 全量到 store 'snapshots'，环形最多 10 份、同日去重；snapshotCore=makeSnapshotId/normalizeSnapshotList/pushSnapshot/findSnapshot 纯函数 |
| `useHomeLayout` / `useHomeStats` | composables | `src/composables/useHomeLayout.ts` / `useHomeStats.ts` | 主页卡片布局（单例，3 容器 action4/overview10/tools2，HTML5 拖拽排序，持久化 settingsStore.homeCardLayout）+ 只读统计聚合（visibleStatCards 按菜单开关/空数据隐藏、upcomingCountdowns/pendingTodos/habitWeekOf） |
| `useWeather` | composable | `src/composables/useWeather.ts` | Open-Meteo（免 key）两段串行（geocoding→weather 4s/8s，失败静默 null）+ weatherEmoji/weatherDesc/formatTime 纯函数 |
| `spotlightCore` | functions | `src/composables/spotlightCore.ts` | 全局搜索纯逻辑：searchAll 跨 6 类（待办/便签/倒计时/记账/密码[仅 siteName/url]/网址）每类上限 5 + rankResults 排序 |
| `useBackup` | composable | `src/composables/useBackup.ts` | 本地导航版本历史（localStorage `easywebtab-backups` 环形 10 版，5 分钟防抖）；自带正则解析器导入 .md（保真度低于 useMarkdown）；restoreFromBackup 写 localStorage 后 reload — 与云端/工作台备份独立 |

## CONVENTIONS

- **All components**: `<script setup lang="ts">` (Composition API only, no Options API)
- **State**: Pinia stores for domain state; `useToast` and `useHelpModal` are exceptions (module-level singletons)
- **Styling**: Scoped CSS + CSS custom properties (`var(--color-primary)` etc.). **完整 UI/组件规范见 `docs/UI_STYLE_GUIDE.md`（UI 任务必读）** —— 按钮走 `.ui-btn` 全局体系、弹框走 `BaseDialog`、颜色/间距必须用 token、禁止双轨道（写 UI 前先对照现有实现）
- **Path alias**: `@` → `/src` (use `@/` imports, not relative `../`)
- **Package manager**: npm only (no pnpm/yarn/bun)
- **Port**: 16718 hardcoded in vite.config.js, serve-with-rewrites.cjs, Dockerfile, start-server.bat, PM2 flow
- **Module type**: ESM (`"type": "module"`, `.cjs` for CommonJS scripts including PM2 configs)
- **TypeScript**: Strict + noUnusedLocals + noUnusedParameters
- **Commits**: Chinese messages prefixed `fix-` / `feat-` (e.g. `fix-导出不导出默认引擎`)
- **Element Plus**: **全量导入**（非按需）在 `src/main.ts` `app.use(ElementPlus, { locale: zhCn })` — 各面板直接用 `<el-table>`/`<el-pagination>` 等，**无需逐组件 import**；学生工作台 14 面板全统一（表单/弹框/表格/radio/checkbox/color-picker/slider/分页全 el-*，testid 全保）、健康四面板记录弹框、记账查看弹框、教育经历（StudentEducation）与业务多处
- **学生工作台数据规范**: 15 个 `studentXxx` store（`student_settings/_habits/_homework/_timetable/_plans/_review/_mistakes/_reading/_countdowns/_education/_diary/_pomodoro/_achievements/_rewards/_parent_tasks/_images` 共 16 IDB store）全部薄委托 `student*Core` 纯函数；`studentSettings`=枢纽（学段 K/P/J + 菜单 + 家长 PIN）；**学生 cores 用无扩展名相对导入（`./countdownCore` 等）+ `@/` 别名** — 纯 `node --experimental-strip-types` 会 `ERR_MODULE_NOT_FOUND`，测试必须带 `--experimental-loader ./scripts/resolve-extensionless.mjs`（见 COMMANDS，`npm run test:student` 聚合）；家长协同=StudentParent.vue 6-tab（统计/每日任务/孩子报告/手动加分/发放勋章/配置奖励）+ PIN 锁（StudentParentPinDialog 4-8 位、5 次错锁 5 分钟），session 守卫在 StudentView；学生数据随云端 `student.json` 信封独立同步，**不随工作台备份 v9**
- **IndexedDB persistence**: 工作台数据（待办/便签/日记/倒计时/密码/健康/记账/设置/销售记账/番茄钟/习惯打卡/快照）存浏览器 IndexedDB — DB 名 `easy-web-tab` v12，object store：9 核心 todos/notes/diary/countdowns/passwords/health/ledger/settings/business + 3 辅助 pomodoro/habits/snapshots + 1 icons + 16 student（student_settings/…/student_education/student_images），由 `useIdb.ts` 封装，统一 out-of-line 键 `'items'`；写入前需 `toRaw()`（IDB 结构化克隆无法处理 Vue reactive Proxy，否则 DataCloneError；**嵌套 reactive 数组需逐数组 toRaw**，整体 `toRaw({...})` 不拆嵌套 Proxy）；notes store 存 NoteData `{categories, notes}` 双数组；diary store 存 DiaryData `{entries}` 对象（勿写裸数组，normalizeDiaryData 拒绝）；business store 存 BusinessData（七字段）；工作台备份导出 `WORKBENCH_DATA_VERSION=9`，v1-v9 兼容导入（`idbImportAll` 范围守卫 `<1 || >9` 拒绝；v1 补 health/ledger 空数据，v1/v2/v3 补 settings 空数据，v1-v4 补 pomodoro/habits 空数据，v1-v5 补 diary 空数据，v1-v7 补 business 空数据；notes 旧数组格式归一为 `{categories:[], notes:[...]}`，snapshots 永不进备份）；v8 起备份内嵌 passwordsSalt/passwordVerification，idbImportAll 在事务成功后经 useCrypto.adoptPasswordIdentity 成对接管加密身份（仅当身份完整且密码库非空）；导入后 UI 强制锁定密码面板，解锁密码=备份来源设备主密码）；学生备份独立 `student-backup` 信封（`STUDENT_DATA_VERSION=1`，exportStudent/importStudentData 单事务全 16 student store），随云端 `student.json` 信封，**不随工作台备份**
- **倒计时 repeat 规范**: `once` 规范存 `null`；旧字符串 `'yearly'` → `{type:'yearly'}`；所有入口（loadCountdowns/importCountdowns/addCountdown/updateCountdown/useMarkdown 解析）经 `normalizeCountdown`/`parseRepeat` 归一化，幂等
- **倒计时分类规范**: 内置 6 类（work/life/study/exercise/diet/sleep）+ 自定义分类注册表（`customCategories`，localStorage `user-countdown-categories`，不随 JSON 备份导出，与排序偏好同策略）；标签页可见分类 `tabCategories` 默认 exercise/diet/sleep（localStorage `user-countdown-tab-categories`，首次无记录时落默认值）；`normalizeCountdown` 保留任意 trim 后非空的自定义分类值（不再剥离为 'work'），`categoryLabel` 对未知分类回退原名；`CountdownCategory` 类型 = `string`；表单下拉全量取 `store.allCategories`（内置+自定义）；自定义分类被倒计时引用时删除返回 `{ ok:false, reason:'in-use' }`；重命名会同步存量条目 category 字段（toRaw 重建后 idbPut）
- **倒计时邮件提醒规范**: `emailReminder` opt-in——缺省/非布尔（normalizeCountdown 不输出该字段）= 默认不发邮件；仅当倒计时 `emailReminder === true` 且设置中邮件配置完整（`isEmailConfigured`）才发；模板变量契约 to_email/countdown_name/occurrence_time/app_url（`buildEmailParams` 唯一来源，组件禁止内联拼参）；导出 Markdown 仅 emailReminder===true 才输出 `emailReminder: true` 行
- **待办分类规范**: 无内置分类，全部自定义；`customCategories`（localStorage `user-todo-categories`，不随 JSON 备份导出）；标签页可见分类 `tabCategories` 默认空数组（无默认定义，仅恢复用户勾选记录，localStorage `user-todo-tab-categories`）；`normalizeTodo` 归一化 categoryId（trim 后空值剔除，保留任意非空自定义值），`WorkbenchTodo.categoryId` 类型 = `string`（undefined/'' = 未分类，`isTodoUncategorized` 判定）；表单下拉全量取 `store.allCategories`（仅自定义分类）；分类 CRUD 统一返回 `{ ok, reason: empty|duplicate|not-found|in-use|boundary }`（无 builtin，组件经 `CAT_ERROR_MESSAGES` 映射中文 toast）；自定义分类被待办引用时删除返回 `{ ok:false, reason:'in-use' }`；重命名会同步存量条目 categoryId 字段（toRaw 重建后 saveTodos）；新建分类自动加入标签页；存量迁移：`user-todo-categories-migrated` marker 数据版本化（当前 '2'），`loadTodos()` 在 `!== '2'` 时触发：`migrateLegacyBuiltinCategories`（todoCore 纯函数）将旧版内置 work/life/study → undefined（未分类）+ `purgeLegacyBuiltinCategories` 清理分类注册表残留（customCategories/tabCategories 两处），持久化后置 marker '2'，幂等，marker '2' 后不再执行；组件禁止重算筛选（走 `filterTodos` categoryId 维度，'uncategorized' 字面量=未分类）
- **健康/记账数据规范**: 健康=「目标计划(HealthPlan)+按天记录(HealthRecord 四模块)」混合模型，达标率/时长/BMI 一律走 `healthCore` 纯函数（组件禁止重算）；记账=内置 8 分组（工资=收入 + 房贷/车贷/早餐/午餐/晚餐/通勤/日常=支出，不可删改）+ 自定义分组（唯一名、被记录引用禁删），月统计/存款累计/自动复制计划一律走 `ledgerCore` 纯函数
- **记账自动复制规范**: `loadLedger()` 成功后调 `applyMonthlyAutoCopy()` 补当前月 — 目标月缺 `salary`/`mortgage` 且上月有该类记录 → 生成草稿（date=`当月-01`，金额取上月该类最新一条），幂等（已存在/上月无记录均跳过），不跨月回溯；生成的条目 id 前缀 `ld_`
- **记账敏感金额掩码规范**: 金额展示（收入/支出/结余/存款/支出比/分类占比金额+百分比/单条记录金额）默认隐藏显示 `****`，经 `ledgerCore` 的 `maskOrReveal`/`MASKED_TEXT` 统一掩码（组件禁止自造掩码串）；`showAmount`+`toggleAmountVisibility()` 为纯内存开关（刷新即重置，不写 IDB/localStorage）；空月 `—` 不掩码、消费笔数/共 N 条不掩码、`0.00` 存款照掩（真实值）；编辑弹框金额回填保持明文（用户主动编辑）；工作台 JSON 导出 `idbExportAll` 保持明文（与密码导出一致）
- **便签数据规范**: 便签=「分类(NoteCategory)+便签(WorkbenchNote)」混合模型，IDB store 'notes' 存 `{categories, notes}`（NoteData）；便签带 `categoryId`（undefined/null/空串 = 未分类）+ `entries`（时光轴条目，仅 type='timeline' 保留，normal 类型归一化时强制剔除）；时光轴条目排序走 `sortTimelineEntries`（datetime 升序 → createdAt 升序，noteCore 纯函数，组件禁止内联排序公式）；类型筛选默认 'all'（全部类型，不过滤），普通/时光轴精确匹配，'all' 视图经 `partitionNotesByType` 拆分为双段（普通+时光轴）渲染；类型切换（normal ↔ timeline）保留 content+entries 数据不删除
- **日记数据规范**: 日记=纯条目模型（无分类），每日一篇，`date` 本地 'YYYY-MM-DD' 唯一（`dateKeyOf` 本地日期防 UTC 偏移）；id `dy_` 前缀（缺失回退 `dy_<date>`）；IDB store 'diary' 存 DiaryData 对象 `{ entries }`——**`saveDiary` 写对象形状 `{ entries: toRaw(entries.value) }`，`normalizeDiaryData` 拒绝裸数组（Array.isArray → empty），写裸数组会导致保存后刷新日记全部丢失（T5 round-trip bug 实证），勿改回数组写入**；`upsertEntry` content trim 空跳过不保存；排序/归一化/星期标签一律走 `diaryCore` 纯函数（组件禁止内联重算）
- **工作台一屏布局规范**: 桌面（≥769px，matchMedia `(min-width: 769px)`）页面滚动关闭，`.wb-content` flex 列 + 面板根 `flex:1; min-height:0` 钉满视口，长列表经共享分页条（PanelPager，testid `panel-pager`/`panel-pager-prev`/`panel-pager-info`/`panel-pager-next`，totalPages≤1 不渲染、边界禁用）翻页；分页一律走 `usePanelPaging` composable（核心公式委托 `panelPagingCore` 纯函数，组件禁止内联重算）；rowHeight 常量来自 `各面板 rowHeight 常量（口径：实测行高 MAX + 2px，已内联在面板代码中）` 实测 MAX+2px（todo 214/notes 287/timeline 2343/diary 192/countdown 158/habits 82/exercise 533/diet 537/sleep 563/weight 88/ledger 49，被测文件勿手改）；运动/饮食/睡眠 3 面板为 6 列卡片网格（`repeat(6, minmax(0,1fr))` + gridRef 实测列数）且 `maxRows` 钳制每页行数（exercise/diet/sleep maxRows:1=6 卡/页）；**密码面板不接入分页**（全量渲染，滚动交给 `.wb-content`），卡片网格桌面固定 5 列（`repeat(5, minmax(0,1fr))`，1360/1100/860/768 四档降为 4/3/2/1 列）——固定列数而非 `auto-fill`，因为卡片是「图标+站名 / 分类 / 账号+密码 / 三个等宽动作」的定长结构，auto-fill 在宽屏会排到 7–8 列把单卡压到 160px 以下，站名与分类双双被省略号截断；分类徽标必须独立在 `.pwd-card-meta` 一行（挤进 `.pwd-card-head` 会与站名抢宽度），站名用 `-webkit-line-clamp:2` 最多两行再省略；筛选/排序/增删改/月份切换后 `goto(1)` 回页 1（items 变化仅 clampPage 钳制不自动回 1）；`!fitsOnePage` 时列表区回退 `overflow-y:auto` 区内滚动兜底（`*-scroll` 类，R7）；≤768px 移动端分页惰性（全量渲染、无切片、无 pager）；条件渲染列表（健康折叠/密码锁态/记账折叠）containerRef null → 分页惰性直到渲染（R8）；密码面板 `.pwd-main` 必须 flex 列（`display:flex; flex-direction:column`）——它是唯一带中间包装层的面板，缺此规则时 `.pwd-list` 的 `flex:1` 失效（C5 实证 bug，勿删该包装层规则）

## ANTI-PATTERNS (THIS PROJECT)

- **NEVER edit** `src/composables/presetIcons.ts` — auto-generated by `scripts/generate-preset-icons.cjs` at build time
- **NEVER append `.html`** to game/file paths in routes — serve redirects cause content loss
- **Built-in search engines** (local, baidu, bing) cannot be deleted; local engine URL is immutable
- **Only `video` is a permanently built-in category** — others (office, tech, etc.) are legacy seeds users can delete
- **No built-in seed data** — `public/data/sites.md` was removed from the repo; `loadSites()` still fetches `/data/sites.md` (404 → caught → empty), so data comes solely from localStorage/imports
- **ESLint 已接入**（`eslint.config.js` flat config，vue essential + TS recommended）：`npm run lint` / `npm run lint:fix`。**刻意不引入 Prettier**（会全库重排产生无关 diff），格式沿用既有风格；vue 的格式类规则（html-indent 等约 18000 条告警）未启用，ESLint 只管**正确性**。存量问题（96 处 `any`、9 处 computed 副作用）降级为 warning 供跟踪，不阻塞构建
- **No Prettier** — 格式不自动化，靠沿用既有风格 + 人工评审
- **No test framework** — no vitest/jest/cypress; `countdownCore.ts`/`todoCore.ts`/`healthCore.ts`/`ledgerCore.ts`/`workbenchMenuCore.ts`/`noteCore.ts`/`diaryCore.ts`/`panelPagingCore.ts`/`reminderCore.ts`/`businessCore.ts`/`spotlightCore.ts`/`snapshotCore.ts`/`pomodoroCore.ts`/`habitCore.ts` pure functions are tested via `node --experimental-strip-types` (`npm run test:countdown` / `test:todo` / `test:health` / `test:ledger` / `test:menu` / `test:notes` / `test:diary` / `test:paging` / `test:reminder` / `test:business` / `test:spotlight` / `test:snapshot` / `test:pomodoro` / `test:habits`); student cores run via `npm run test:student`（14 个 `test:student-*` 子任务，需 `--experimental-loader ./scripts/resolve-extensionless.mjs`）; UI 验证走手动/Playwright QA
- **User data priority**: localStorage data overrides built-in data (same-URL merge in `loadSites()`)
- **No Pinia `persist` plugin** — persistence is manual: `localStorage.setItem` for sites/categories/engines/theme/icons; `idbPut` (via `useIdb.ts`) for countdowns/passwords/workbench todos/notes/diary/health/ledger

## UNIQUE STYLES

- Data stored as YAML frontmatter Markdown (`sites.md` inside `sites.zip`), parsed by `useMarkdown.ts`
- Icon resolution chain: custom icon → localStorage cache → Google Favicon API → async background cache from page HTML
- Dual server strategy: `server.cjs` (PM2, uses `serve` package, NO game rewrites) vs `scripts/serve-with-rewrites.cjs` (custom, has game rewrites) — **divergent serving**
- Games are standalone HTML files in `public/games/`, registered via `manifest.json`, loaded by `src/stores/sites.ts`. **2026-10-13 起 games 只剩真游戏（tetris / cron-generator / id-generator / postman）；原先 category 为 `books` 的 4 本书已迁到 `public/bookdata/` 走独立图书馆页面**
- Password storage uses crypto-js (AES-CBC + PBKDF2, pure JS — works without HTTPS), not Web Crypto API or plaintext localStorage
- Categories have a legacy migration system: old hardcoded categories (office, tech, etc.) are seeded once then become user-deletable custom categories
- 推荐用 `npm run serve`（`scripts/serve-with-rewrites.cjs`）启动，它内置游戏路由重写；直接用 `serve -s dist` 会因缺少重写导致部分小游戏资源 404

## COMMANDS

```bash
npm install          # Install deps (first time only)
npm run dev          # Dev server: http://localhost:16718
npm run build        # generate-preset-icons → vite build (注意：**不含** vue-tsc，类型检查需单独跑)
npm run typecheck    # vue-tsc -b（TS 严格类型检查，与 lint 互补）
npm run lint         # ESLint 检查（正确性规则；存量 warning 不阻塞）
npm run lint:fix     # ESLint 自动修复可修项
npm run preview      # Preview production build
npm run test:countdown  # Pure-function tests for countdownCore.ts (16 assertions, node --experimental-strip-types)
npm run test:reminder   # Pure-function tests for reminderCore.ts (10 断言 T1-T10: 邮件配置校验/发送决策/模板参数构造, node --experimental-strip-types)
npm run test:todo       # Pure-function tests for todoCore.ts (16 断言 T1-T16: 归一化/筛选/categoryId 维度/dueInfo/移动/旧内置分类迁移/注册表清理, node --experimental-strip-types)
npm run test:health     # Pure-function tests for healthCore.ts (BMI/达标率/睡眠/折线图, node --experimental-strip-types)
npm run test:ledger     # Pure-function tests for ledgerCore.ts (月统计/占比/自动复制, node --experimental-strip-types)
npm run test:notes      # Pure-function tests for noteCore.ts (归一化/排序/筛选, node --experimental-strip-types)
npm run test:diary      # Pure-function tests for diaryCore.ts (15 断言 T1-T15: 归一化/日期键/星期标签/排序/查找, node --experimental-strip-types)
npm run test:note-markdown  # Pure-function tests for noteMarkdown.ts (18 断言 T1-T18: markdown 渲染/breaks 换行/链接 target+rel/XSS 转义/javascript: 链接抑制/空输入, node --experimental-strip-types)
npm run test:menu       # Pure-function tests for workbenchMenuCore.ts (18 断言 T1-T18: 归一化/home 恒 0/移动/改名/解析/常量完整性/可见性归一化+过滤, node --experimental-strip-types)
npm run test:paging     # Pure-function tests for panelPagingCore.ts (15 断言 T1-T15: calcRowsPerPage/clampPage/slicePage 边界, node --experimental-strip-types)
npm run test:business   # Pure-function tests for businessCore.ts (24 断言 T1-T24: 归一化/种子/分类 CRUD/库存/日收入/日成本/日损耗/统计/排行/趋势坐标/进货分类过滤/进货带出合计聚合/停售过滤, node --experimental-strip-types)
npm run test:habits     # Pure-function tests for habitCore.ts (node --experimental-strip-types)
npm run test:pomodoro   # Pure-function tests for pomodoroCore.ts (node --experimental-strip-types)
npm run test:spotlight  # Pure-function tests for spotlightCore.ts (node --experimental-strip-types)
npm run test:snapshot   # Pure-function tests for snapshotCore.ts (node --experimental-strip-types)
npm run test:student    # 聚合 14 个 test:student-*（menu/habits/homework/reward/plan/reading/review/mistakes/timetable/exam/stage/pomodoro/achievement/parenttask）— 每个都需 `--experimental-loader ./scripts/resolve-extensionless.mjs`（学生 cores 用无扩展名 `./countdownCore` 等相对导入 + `@/` 别名，纯 node --experimental-strip-types 会 ERR_MODULE_NOT_FOUND）
npm run qa:student-ui  # Playwright UI QA: 学生工作台 UI（后台/复用 vite dev 16718-16726）
npm run webdav-proxy   # 独立 WebDAV 同源代理（Nginx 静态托管时配合 /api/webdav-proxy 反代，端口 16719）
npm run stats          # 独立全网访问统计服务（Nginx 静态托管时配合 /api/stats/ 反代，端口 16723）
npm run test:stats     # statsCore 纯函数测试（按天分桶 / 趋势补零 / Top N / 90 天裁剪）
npm run serve        # Production server WITH game rewrites (custom Node.js server)
npm start            # Build + serve
pm2 start pm2.config.cjs  # PM2 production (uses server.cjs, NO game rewrites, uses `serve` package)
```

## GIT 推送规范（master 必须双推）

**双远端，master 必须两边都推**（2026-11-22 用户明确要求）：

| 远端 | 地址 | 认证 |
| --- | --- | --- |
| `origin` | `git@gitee.com:sifujiang/easy-web-tab.git` | SSH 公钥 |
| `gitee`  | `git@gitee.com:sifujiang/easy-web-tab.git` | SSH 公钥（与 origin 同地址，保留历史习惯） |
| `github` | `git@github.com:1418866575/easyWabTab.git` | SSH 公钥 |

- **推 master：两个远端都要推**，缺一不可。用 `npm run push:all`（等价 `git push origin master && git push github master`）。
- 推功能分支时按需分别推；分支名两边保持一致。
- **Gitee 一律走 SSH，不要用 HTTPS + 令牌**：`origin` 曾是 HTTPS，因本机无凭据助手而报 `could not read Username`；令牌方式已弃用（且令牌会过期）。
- **凭据绝不进仓库**：仓库是公开的，禁止把令牌/口令写进任何入库文件（含 remote URL 里的 `user:token@`）。需要凭证走 `config/*.env`（已 gitignore）。

## KEY GOTCHAS

- `pm2.config.cjs` → `server.cjs` → `npx serve -s dist -l 16718` (no game rewrites); `server.cjs` auto-runs `npm run build` if `dist/` is missing. Dockerfile is the same (`serve -s`, serve.json never copied).
- `npm run serve` → `scripts/serve-with-rewrites.cjs` — rewrites `/games/{tetris,id-generator,cron-generator}` to `/{game}/index.html` (302 → trailing slash). **2026-10-13 起 `gushi`/`szbf`/`opencode`/`daodejing` 已迁出 games 到 `public/bookdata/`（图书馆），故此处不再需要它们的 rewrite**；`postman` 无 rewrite，同为自包含单文件不依赖相对资源，实测可正常打开。
- Real Vite config is `vite.config.js` (not `.ts`); `tsconfig.node.json` still includes a non-existent `vite.config.ts` — harmless, don't "fix" by renaming the config.
- `public/data/sites.md` was **removed from the repo** (exists only in git history); `.gitignore` now ignores `sites.md` + `public/data/sites.md` — do not re-add a seed file there.
- `start-server.bat` / `stop-server.bat` / `start-pm2.ps1` no longer hardcode machine-specific paths (Node path line is commented out; pm2 script uses `$PSScriptRoot`) — keep them path-agnostic. **`run.bat` 已于 2026-10-30 删除**（前台版，与 `start-server.bat` 重复），双击启动改走 `start-server.bat`。
- **Credentials never go in source** — the Gitee repo is **public**. WebDAV 口令硬编码过（`import-today-to-blog.mjs` / `resume-publish.mjs` 的 `DAV_PASS`），已改为 `scripts/dav-creds.mjs` 统一读取 `EWT_DAV_URL` / `EWT_DAV_USER` / `EWT_DAV_PASS` 或 gitignored 的 `config/webdav.env`（模板 `config/webdav.env.example` 入库）。后端类凭证同款范式见 `config/blog-share.env` / `config/wechat.env`。
- `presetIcons.ts` is code-generated — edit `scripts/generate-preset-icons.cjs` or add files to `public/icons/` instead.
- `searchEngines.ts` stores engine state across 3 separate localStorage keys.
- `sites.ts` is the largest store (628 lines) — avoid adding more responsibilities.
- 小游戏需同时登记 `public/games/manifest.json`；`scripts/serve-with-rewrites.cjs` 里的 rewrite 需与之一致，否则相对资源会 404。
- **图书馆（`public/bookdata/`）绝不可加 `X-Frame-Options` / CSP `frame-ancestors`**：`/books/read` 阅读页靠 iframe 内嵌原书 HTML 并读取其滚动位置记录阅读书签，加了这两个头会直接白屏。书都是**自包含单文件**（内联 CSS/JS），所以也不需要 serve 侧的 rewrite。
- **⚠️ 静态资源目录绝不可与 SPA 路由重名（2026-10-13 事故）**：书架路由是 `/books`，书籍数据曾放在 `public/books/` → `dist/books/`。nginx `try_files $uri $uri/ /index.html` 在 URI 命中**真实存在但没有 index.html 的目录**时交给 index 模块，`autoindex` 关闭 → 直接 **403 Forbidden**，`/index.html` 的 SPA 回退永远走不到（`/books/` 403、`/smart/` 200 实测复现）。故书籍数据必须放在 `public/bookdata/`，与路由命名空间彻底分开。**新增任何「挂在 SPA 路由下的静态目录」前先自查这一条。**
- 用户数据现主要存 IndexedDB（DB `easy-web-tab` v12），localStorage 仅剩迁移备份与偏好/密钥等（如 `user-sites`、`password-verification-v2`、`user-countdown-sort`）。
- 倒计时/密码 store 已切换 IndexedDB（store 'countdowns' / 'passwords'），`user-countdowns` / `user-passwords` 旧 localStorage key 仅作一次性非破坏迁移来源，勿再直接读写。
- 备份版本号：IdxDB `DB_VERSION=12`；工作台备份 `WORKBENCH_DATA_VERSION=9`（`idbImportAll` 范围守卫 `<1 || >9`）；学生备份独立 `STUDENT_DATA_VERSION=1`（`student-backup` 信封，随云端 `student.json`，**不随工作台备份**）——改版本号需同步 `useIdb.ts` 导入守卫与迁移分支。
- 云端同步走 **5 文件信封**（nav/icons/workbench/business/student.json），经同源代理 `/api/webdav-proxy`；本地「版本历史备份」（`useBackup`）仅导航数据、与云端/工作台备份三者相互独立，勿混淆。
