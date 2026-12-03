import { defineStore } from 'pinia'
import { ref, computed, toRaw } from 'vue'
import { idbGet, idbPut, idbClear } from '@/composables/useIdb'
import { markDirty } from '@/composables/useCloudSync'
import { getPref, setPref } from '@/composables/useNavPrefs'
import { WATERMARK_DEFAULTS, WATERMARK_LIMITS } from '@/types'
import {
  WORKBENCH_MENU_DEFAULT_ORDER,
  WORKBENCH_MENU_KEYS,
  normalizeWorkbenchMenu,
  normalizeWorkbenchMenuVisibility,
  moveMenuItem,
  renameMenuLabel,
  resolveMenuItems
} from '@/composables/workbenchMenuCore'
import type { WorkbenchMenuItem, WorkbenchMenuVisibility } from '@/composables/workbenchMenuCore'
import { normalizeHealthMenu, resolveHealthMenuItems, emptyHealthMenuData, type HealthMenuData } from '@/composables/healthMenuCore'
import type { AppSettingsData, HomeCardLayout, WatermarkMode, WatermarkType, SyncChannel } from '@/types'
import {
  normalizePanelViewModes,
  withPanelViewMode,
  isPanelViewModeKey
} from '@/composables/viewModeCore'
import type { PanelViewMode, PanelViewModeKey, PanelViewModeMap } from '@/composables/viewModeCore'
import { BIZ_SECTIONS } from '@/composables/businessSpotlightCore'
import { BLOG_ADMIN_MENU_DEFAULT_ORDER, normalizeBlogAdminMenu } from '@/composables/blogAdminMenuCore'
import { reorderKey, reorderKeyLockFirst } from '@/composables/menuReorderCore'

// ========================================
// 类型
// ========================================

// 弹窗标识
export type DialogId =
  | 'site'
  | 'engine'
  | 'background'
  | 'category'
  | 'backup'
  | 'icon'
  | 'notes'
  | 'wb-todo'
  | 'wb-todo-cat'
  | 'wb-notes-cat'
  | 'wb-countdown'
  | 'wb-countdown-cat'
  | 'wb-password'
  | 'wb-ledger'
  | 'wb-ledger-cat'

// 弹窗尺寸设置（width 单位 px，height 单位 vh）
export interface DialogSizeSetting {
  width: number // px, clamp 400-1600
  height: number // vh, clamp 30-100
}

// ========================================
// 契约常量（契约表，禁止偏离）
// ========================================

// 弹窗默认尺寸
export const DIALOG_DEFAULTS: Record<DialogId, DialogSizeSetting> = {
  site: { width: 864, height: 90 },
  engine: { width: 700, height: 80 },
  background: { width: 800, height: 85 },
  category: { width: 900, height: 80 },
  backup: { width: 600, height: 80 },
  icon: { width: 900, height: 80 },
  notes: { width: 1000, height: 90 },
  'wb-todo': { width: 480, height: 85 },
  'wb-todo-cat': { width: 480, height: 85 },
  'wb-notes-cat': { width: 480, height: 85 },
  'wb-countdown': { width: 480, height: 85 },
  'wb-countdown-cat': { width: 440, height: 85 },
  'wb-password': { width: 520, height: 90 },
  'wb-ledger': { width: 480, height: 85 },
  'wb-ledger-cat': { width: 480, height: 85 }
}

// 弹窗中文标签
export const DIALOG_LABELS: Record<DialogId, string> = {
  site: '添加/编辑网站',
  engine: '引擎管理',
  background: '背景',
  category: '分类管理',
  backup: '备份',
  icon: '图标管理',
  notes: '便签',
  'wb-todo': '待办表单',
  'wb-todo-cat': '待办分类管理',
  'wb-notes-cat': '便签分类管理',
  'wb-countdown': '倒计时表单',
  'wb-countdown-cat': '倒计时分类管理',
  'wb-password': '密码表单',
  'wb-ledger': '记账表单',
  'wb-ledger-cat': '记账分组管理'
}

// 弹窗对应的 CSS 自定义属性名（字面量逐字等于契约表）
export const DIALOG_VARS: Record<DialogId, { widthVar: string; heightVar: string }> = {
  site: { widthVar: '--dlg-w-site', heightVar: '--dlg-h-site' },
  engine: { widthVar: '--dlg-w-engine', heightVar: '--dlg-h-engine' },
  background: { widthVar: '--dlg-w-background', heightVar: '--dlg-h-background' },
  category: { widthVar: '--dlg-w-category', heightVar: '--dlg-h-category' },
  backup: { widthVar: '--dlg-w-backup', heightVar: '--dlg-h-backup' },
  icon: { widthVar: '--dlg-w-icon', heightVar: '--dlg-h-icon' },
  notes: { widthVar: '--dlg-w-notes', heightVar: '--dlg-h-notes' },
  'wb-todo': { widthVar: '--dlg-w-wb-todo', heightVar: '--dlg-h-wb-todo' },
  'wb-todo-cat': { widthVar: '--dlg-w-wb-todo-cat', heightVar: '--dlg-h-wb-todo-cat' },
  'wb-notes-cat': { widthVar: '--dlg-w-wb-notes-cat', heightVar: '--dlg-h-wb-notes-cat' },
  'wb-countdown': { widthVar: '--dlg-w-wb-countdown', heightVar: '--dlg-h-wb-countdown' },
  'wb-countdown-cat': { widthVar: '--dlg-w-wb-countdown-cat', heightVar: '--dlg-h-wb-countdown-cat' },
  'wb-password': { widthVar: '--dlg-w-wb-password', heightVar: '--dlg-h-wb-password' },
  'wb-ledger': { widthVar: '--dlg-w-wb-ledger', heightVar: '--dlg-h-wb-ledger' },
  'wb-ledger-cat': { widthVar: '--dlg-w-wb-ledger-cat', heightVar: '--dlg-h-wb-ledger-cat' }
}

const SETTINGS_STORAGE_KEY = 'user-app-settings'

// 云配置 localStorage 双写兜底键（华为浏览器清除 IDB 后仍能恢复云配置）
const CLOUD_SYNC_LS_KEY = 'ewt-cloud-sync'

// 站点外观 localStorage 键（浏览器标签标题 + favicon；进 nav.json prefs 云同步白名单）
const SITE_TITLE_KEY = 'site-title'
const SITE_FAVICON_KEY = 'site-favicon'

// 「工作台」→「个人工作台」一次性改名标记：首次加载时清空旧名称，让新默认名生效（只跑一次）
const WORKBENCH_PAGE_RENAMED_KEY = 'settings-workbench-page-renamed-v1'

// 健康独立为单独工作台：旧「个人工作台菜单 → 健康」隐藏配置一次性迁移到新开关（只跑一次）
const HEALTH_VISIBLE_MIGRATED_KEY = 'settings-health-visible-migrated-v1'

// 全部弹窗 id（全量契约遍历来源）
const DIALOG_IDS: DialogId[] = [
  'site',
  'engine',
  'background',
  'category',
  'backup',
  'icon',
  'notes',
  'wb-todo',
  'wb-todo-cat',
  'wb-notes-cat',
  'wb-countdown',
  'wb-countdown-cat',
  'wb-password',
  'wb-ledger',
  'wb-ledger-cat'
]

// 导航设置分组（弹窗尺寸设置 Tab 1）——notes 不属于导航组
export const NAV_DIALOG_IDS: DialogId[] = ['site', 'engine', 'background', 'category', 'backup', 'icon']

// 销售记账工作台合法模块键（用于 businessActiveSection 校验与持久化；缺失/非法回退首页）
export const BUSINESS_SECTION_KEYS = [
  'home',
  'products',
  'purchases',
  'daily',
  'expenses',
  'inventory',
  'stats'
] as const
const BUSINESS_SECTION_SET = new Set<string>(BUSINESS_SECTION_KEYS)

// 工作台设置分组（弹窗尺寸设置 Tab 2）
export const WB_DIALOG_IDS: DialogId[] = [
  'notes',
  'wb-todo',
  'wb-todo-cat',
  'wb-notes-cat',
  'wb-countdown',
  'wb-countdown-cat',
  'wb-password',
  'wb-ledger',
  'wb-ledger-cat'
]

// 取值范围 clamp
const clampWidth = (n: number) => Math.min(1600, Math.max(400, n))
const clampHeight = (n: number) => Math.min(100, Math.max(30, n))
const clampOpacity = (n: number) => Math.min(1, Math.max(0.1, n))
// 主页卡片布局 clamp：列跨度 1-5（各屏列数上限由组件再收窄）、最小高度 60-1200px、排序值整数 -9999~9999
const clampCardW = (n: number) => Math.min(5, Math.max(1, Math.round(n)))
const clampCardH = (n: number) => Math.min(1200, Math.max(60, Math.round(n)))
const clampCardO = (n: number) => Math.min(9999, Math.max(-9999, Math.round(n)))

/**
 * 水印数值参数归一：非有限数（NaN / Infinity / 字符串 / undefined）→ 缺省值；
 * 合法数字再四舍五入并钳到 [min, max]。用于云同步拉回的脏数据兜底。
 */
const clampWatermarkNum = (n: unknown, min: number, max: number, fallback: number): number => {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.min(max, Math.max(min, Math.round(v * 100) / 100))
}

// 深拷贝默认尺寸
const cloneDefaults = (): Record<DialogId, DialogSizeSetting> => {
  const sizes = {} as Record<DialogId, DialogSizeSetting>
  for (const id of DIALOG_IDS) {
    sizes[id] = { ...DIALOG_DEFAULTS[id] }
  }
  return sizes
}

/**
 * 侧栏宽度归一（幂等）：仅采纳有限数值并钳到 [160,360]px；
 * 非法/缺失键丢弃，非对象入参 → {}（各视图回退自身默认宽）。
 */
function normalizeSidebarWidths(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, number> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key !== 'string' || key === '') continue
    if (typeof value === 'number' && Number.isFinite(value)) {
      out[key] = Math.max(160, Math.min(360, Math.round(value)))
    }
  }
  return out
}

/** 菜单顺序归一（幂等）：仅保留白名单内的合法键、去重、缺失键按默认序补全。 */
function normalizeMenuOrder(raw: unknown, defaults: readonly string[]): string[] {
  const valid = new Set(defaults)
  const out: string[] = []
  if (Array.isArray(raw)) {
    for (const key of raw) {
      if (typeof key === 'string' && valid.has(key) && !out.includes(key)) out.push(key)
    }
  }
  for (const key of defaults) if (!out.includes(key)) out.push(key)
  return out
}

/**
 * 主页卡片布局归一（幂等）：仅采纳数值合法字段（w/h/o 各自 clamp）；
 * 非法/缺失字段丢弃，全空条目剔除，非对象入参 → {}（全部回退组件内置默认布局）。
 */
function normalizeHomeCardLayout(raw: unknown): Record<string, HomeCardLayout> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, HomeCardLayout> = {}
  for (const [cardId, item] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof cardId !== 'string' || cardId === '') continue
    if (!item || typeof item !== 'object') continue
    const src = item as Record<string, unknown>
    const entry: HomeCardLayout = {}
    if (typeof src.w === 'number' && Number.isFinite(src.w)) entry.w = clampCardW(src.w)
    if (typeof src.h === 'number' && Number.isFinite(src.h)) entry.h = clampCardH(src.h)
    if (typeof src.o === 'number' && Number.isFinite(src.o)) entry.o = clampCardO(src.o)
    if (entry.w !== undefined || entry.h !== undefined || entry.o !== undefined) out[cardId] = entry
  }
  return out
}

// 解析原始设置记录 → 校验 + clamp 后的完整 AppSettingsData（缺失/非法字段回退默认值）
function parseSettingsData(raw: unknown): AppSettingsData {
  const out: AppSettingsData = {
    dialogSizes: {},
    buttonOpacity: 1,
    bgOpacity: 1,
    workbenchMenuOrder: [...WORKBENCH_MENU_DEFAULT_ORDER],
    workbenchMenuLabels: {},
    workbenchMenuVisibility: {},
    healthMenuOrder: [],
    healthMenuLabels: {},
    healthMenuVisibility: {},
    sidebarWidths: {},
    businessMenuOrder: BIZ_SECTIONS.map(s => s.key),
    blogAdminMenuOrder: [...BLOG_ADMIN_MENU_DEFAULT_ORDER],
    desktopNotifyEnabled: false,
    countdownPopupEnabled: true, // 倒计时弹框默认开启（保持既有行为）
    // ===== 工作台水印（默认关闭 + 空文案，由管理员自定义）=====
    watermarkEnabled: WATERMARK_DEFAULTS.enabled,
    watermarkType: WATERMARK_DEFAULTS.type,
    watermarkText: WATERMARK_DEFAULTS.text,
    watermarkImage: WATERMARK_DEFAULTS.image,
    watermarkMode: WATERMARK_DEFAULTS.mode,
    watermarkOpacity: WATERMARK_DEFAULTS.opacity,
    watermarkFontSize: WATERMARK_DEFAULTS.fontSize,
    watermarkRotate: WATERMARK_DEFAULTS.rotate,
    watermarkGapX: WATERMARK_DEFAULTS.gapX,
    watermarkGapY: WATERMARK_DEFAULTS.gapY,
    reminderEmailEnabled: false,
    reminderEmailTo: '',
    reminderEmailServiceId: '',
    reminderEmailTemplateId: '',
    reminderEmailPublicKey: ''
  }
  const data = raw as Record<string, unknown>
  if (!data || typeof data !== 'object') return out
  const sizes = data.dialogSizes
  if (sizes && typeof sizes === 'object') {
    const dlg: Record<string, { width: number; height: number }> = {}
    for (const id of DIALOG_IDS) {
      const item = (sizes as Record<string, unknown>)[id]
      let width = DIALOG_DEFAULTS[id].width
      let height = DIALOG_DEFAULTS[id].height
      if (item && typeof item === 'object') {
        const size = item as Record<string, unknown>
        if (typeof size.width === 'number' && Number.isFinite(size.width)) width = clampWidth(size.width)
        if (typeof size.height === 'number' && Number.isFinite(size.height)) height = clampHeight(size.height)
      }
      dlg[id] = { width, height }
    }
    out.dialogSizes = dlg
  }
  if (typeof data.buttonOpacity === 'number' && Number.isFinite(data.buttonOpacity)) {
    out.buttonOpacity = clampOpacity(data.buttonOpacity)
  }
  if (typeof data.bgOpacity === 'number' && Number.isFinite(data.bgOpacity)) {
    out.bgOpacity = clampOpacity(data.bgOpacity)
  }
  // 工作台菜单：顺序/名称归一化（home 恒居 index 0、缺失补全、截断 12 code point），非法/缺失回退默认
  const menu = normalizeWorkbenchMenu(data.workbenchMenuOrder, data.workbenchMenuLabels)
  out.workbenchMenuOrder = menu.order
  out.workbenchMenuLabels = menu.labels
  // 工作台菜单开关：仅已知键布尔值（false = 隐藏）；非法/缺失一律显示
  out.workbenchMenuVisibility = normalizeWorkbenchMenuVisibility(data.workbenchMenuVisibility)
  const healthMenu = normalizeHealthMenu({
    order: data.healthMenuOrder,
    labels: data.healthMenuLabels,
    visibility: data.healthMenuVisibility
  })
  out.healthMenuOrder = healthMenu.order
  out.healthMenuLabels = healthMenu.labels
  out.healthMenuVisibility = healthMenu.visibility
  // 侧栏拖拽：宽度 + 销售/博客后台菜单顺序（非法/缺失回退默认）
  out.sidebarWidths = normalizeSidebarWidths(data.sidebarWidths)
  out.businessMenuOrder = normalizeMenuOrder(data.businessMenuOrder, BIZ_SECTIONS.map(s => s.key))
  out.blogAdminMenuOrder = normalizeBlogAdminMenu(data.blogAdminMenuOrder)
  // 导航筛选栏展开态：仅采纳布尔；非法/缺失回退默认（收起）
  if (typeof data.navFiltersExpanded === 'boolean') {
    out.navFiltersExpanded = data.navFiltersExpanded
  }
  // 导航视图模式：仅采纳合法枚举；非法/缺失回退默认（经典）
  if (data.viewMode === 'classic' || data.viewMode === 'sidebar') {
    out.viewMode = data.viewMode
  }
  // 导航排序方式：仅采纳合法枚举；非法/缺失回退默认（点击频率）
  if (data.navSortMode === 'clicks' || data.navSortMode === 'custom') {
    out.navSortMode = data.navSortMode
  }
  // 滚动条显示模式：仅采纳合法枚举；非法/缺失回退默认（auto = 浏览器默认样式）
  if (data.scrollbarMode === 'ghost' || data.scrollbarMode === 'hidden') {
    out.scrollbarMode = data.scrollbarMode
  }
  // 页面命名与可见性（工作台/销售记账）
  if (typeof data.workbenchPageName === 'string') {
    out.workbenchPageName = data.workbenchPageName.trim()
  }
  if (typeof data.workbenchPageVisible === 'boolean') {
    out.workbenchPageVisible = data.workbenchPageVisible
  }
  if (typeof data.businessPageName === 'string') {
    out.businessPageName = data.businessPageName.trim()
  }
  if (typeof data.businessPageVisible === 'boolean') {
    out.businessPageVisible = data.businessPageVisible
  }
  if (typeof data.studentPageName === 'string') {
    out.studentPageName = data.studentPageName.trim()
  }
  if (typeof data.studentPageVisible === 'boolean') {
    out.studentPageVisible = data.studentPageVisible
  }
  if (typeof data.teacherPageName === 'string') {
    out.teacherPageName = data.teacherPageName.trim()
  }
  if (typeof data.teacherPageVisible === 'boolean') {
    out.teacherPageVisible = data.teacherPageVisible
  }
  if (typeof data.smartPageName === 'string') {
    out.smartPageName = data.smartPageName.trim()
  }
  if (typeof data.smartPageVisible === 'boolean') {
    out.smartPageVisible = data.smartPageVisible
  }
  // 入口自定义图标：仅采纳字符串（原样透传，可能是 /icons/xxx.svg 或 base64 dataUrl）；空串即「回退内置图标」
  if (typeof data.workbenchPageIcon === 'string') {
    out.workbenchPageIcon = data.workbenchPageIcon
  }
  if (typeof data.businessPageIcon === 'string') {
    out.businessPageIcon = data.businessPageIcon
  }
  if (typeof data.studentPageIcon === 'string') {
    out.studentPageIcon = data.studentPageIcon
  }
  if (typeof data.teacherPageIcon === 'string') {
    out.teacherPageIcon = data.teacherPageIcon
  }
  if (typeof data.smartPageIcon === 'string') {
    out.smartPageIcon = data.smartPageIcon
  }
  if (typeof data.healthPageName === 'string') {
    out.healthPageName = data.healthPageName.trim()
  }
  if (typeof data.healthPageVisible === 'boolean') {
    out.healthPageVisible = data.healthPageVisible
  }
  if (typeof data.healthPageIcon === 'string') {
    out.healthPageIcon = data.healthPageIcon
  }
  // 博客后台 / 博客前台：名称仅采纳字符串；开关仅采纳布尔（缺失 = 显示）；图标原样透传
  if (typeof data.blogAdminPageName === 'string') {
    out.blogAdminPageName = data.blogAdminPageName.trim()
  }
  if (typeof data.blogAdminPageVisible === 'boolean') {
    out.blogAdminPageVisible = data.blogAdminPageVisible
  }
  if (typeof data.blogAdminPageIcon === 'string') {
    out.blogAdminPageIcon = data.blogAdminPageIcon
  }
  if (typeof data.blogFrontPageName === 'string') {
    out.blogFrontPageName = data.blogFrontPageName.trim()
  }
  if (typeof data.blogFrontPageVisible === 'boolean') {
    out.blogFrontPageVisible = data.blogFrontPageVisible
  }
  if (typeof data.blogFrontPageIcon === 'string') {
    out.blogFrontPageIcon = data.blogFrontPageIcon
  }
  // 个人图书馆（/books）：与其它页面三件套同构
  if (typeof data.booksPageName === 'string') {
    out.booksPageName = data.booksPageName.trim()
  }
  if (typeof data.booksPageVisible === 'boolean') {
    out.booksPageVisible = data.booksPageVisible
  }
  if (typeof data.booksPageIcon === 'string') {
    out.booksPageIcon = data.booksPageIcon
  }
  // 「工作台管理」按钮：名称仅采纳字符串；开关仅采纳布尔（缺失 = 显示）
  if (typeof data.workbenchManageName === 'string') {
    out.workbenchManageName = data.workbenchManageName.trim()
  }
  if (typeof data.workbenchManageVisible === 'boolean') {
    out.workbenchManageVisible = data.workbenchManageVisible
  }
  // 导航站右上角「倒计时」按钮：名称仅采纳字符串；开关仅采纳布尔（缺失 = 显示）
  // 「工作台管理」按钮自定义图标：仅采纳字符串（空串 = 回退内置图标）
  if (typeof data.workbenchManageIcon === 'string') {
    out.workbenchManageIcon = data.workbenchManageIcon
  }
  if (typeof data.countdownButtonName === 'string') {
    out.countdownButtonName = data.countdownButtonName.trim()
  }
  if (typeof data.countdownButtonVisible === 'boolean') {
    out.countdownButtonVisible = data.countdownButtonVisible
  }
  // 导航站右上角「帮助」按钮：名称仅采纳字符串；开关仅采纳布尔（缺失 = 显示）
  if (typeof data.helpButtonName === 'string') {
    out.helpButtonName = data.helpButtonName.trim()
  }
  if (typeof data.helpButtonVisible === 'boolean') {
    out.helpButtonVisible = data.helpButtonVisible
  }
  // 工具箱入口按钮：名称/图标仅采纳字符串（trim 后可为空 = 用默认），显示隐藏仅采纳布尔
  if (typeof data.toolboxButtonName === 'string') {
    out.toolboxButtonName = data.toolboxButtonName.trim()
  }
  if (typeof data.toolboxButtonIcon === 'string') {
    out.toolboxButtonIcon = data.toolboxButtonIcon.trim()
  }
  if (typeof data.toolboxButtonVisible === 'boolean') {
    out.toolboxButtonVisible = data.toolboxButtonVisible
  }
  // 工作台城市：仅采纳 trim 后非空字符串；空串/undefined/null/非字符串一律视为「未配置」
  // （清除城市后重载不复活旧值，非法值回退默认即未配置）
  if (typeof data.workbenchCity === 'string' && data.workbenchCity.trim() !== '') {
    out.workbenchCity = data.workbenchCity.trim()
  }
  // 侧栏折叠态：仅采纳布尔；非法/缺失回退默认（未配置即展开）
  if (typeof data.workbenchSidebarCollapsed === 'boolean') {
    out.workbenchSidebarCollapsed = data.workbenchSidebarCollapsed
  }
  // 销售记账侧栏折叠态：仅采纳布尔；非法/缺失回退默认（未配置即展开）
  if (typeof data.businessSidebarCollapsed === 'boolean') {
    out.businessSidebarCollapsed = data.businessSidebarCollapsed
  }
  // 销售记账当前模块：仅采纳合法 section 键；非法/缺失回退默认（首页）
  if (typeof data.businessActiveSection === 'string' && BUSINESS_SECTION_SET.has(data.businessActiveSection)) {
    out.businessActiveSection = data.businessActiveSection
  }
  // 提醒设置：6 字段白名单解析（布尔仅采纳 true/false，字符串仅采纳 string 原样透传不 trim，非法/缺失回退默认）
  out.desktopNotifyEnabled = typeof data.desktopNotifyEnabled === 'boolean' ? data.desktopNotifyEnabled : false
  // 倒计时弹框开关：缺失（旧数据）→ 默认开启，保持升级后行为不变
  out.countdownPopupEnabled = typeof data.countdownPopupEnabled === 'boolean' ? data.countdownPopupEnabled : true
  // ===== 工作台水印归一化 =====
  // 全部走「类型判定 + 范围钳制」，脏数据/旧数据（字段缺失）一律回落到 WATERMARK_DEFAULTS，绝不报错。
  // clampNum 末位参数为缺省值：非有限数（NaN/Infinity/字符串）用缺省，合法数字再钳到 [min,max]。
  const wm = WATERMARK_LIMITS
  out.watermarkEnabled = typeof data.watermarkEnabled === 'boolean' ? data.watermarkEnabled : WATERMARK_DEFAULTS.enabled
  out.watermarkType = data.watermarkType === 'image' ? 'image' : 'text'
  out.watermarkText = typeof data.watermarkText === 'string' ? data.watermarkText.slice(0, 60) : ''
  // 图片水印仅接受 data URL（拒绝外链，防注入）
  out.watermarkImage = typeof data.watermarkImage === 'string' && /^data:image\//i.test(data.watermarkImage)
    ? data.watermarkImage
    : ''
  out.watermarkMode = data.watermarkMode === 'center' ? 'center' : 'tile'
  out.watermarkOpacity = clampWatermarkNum(data.watermarkOpacity, wm.opacity.min, wm.opacity.max, WATERMARK_DEFAULTS.opacity)
  out.watermarkFontSize = clampWatermarkNum(data.watermarkFontSize, wm.fontSize.min, wm.fontSize.max, WATERMARK_DEFAULTS.fontSize)
  out.watermarkRotate = clampWatermarkNum(data.watermarkRotate, wm.rotate.min, wm.rotate.max, WATERMARK_DEFAULTS.rotate)
  out.watermarkGapX = clampWatermarkNum(data.watermarkGapX, wm.gapX.min, wm.gapX.max, WATERMARK_DEFAULTS.gapX)
  out.watermarkGapY = clampWatermarkNum(data.watermarkGapY, wm.gapY.min, wm.gapY.max, WATERMARK_DEFAULTS.gapY)
  out.reminderEmailEnabled = typeof data.reminderEmailEnabled === 'boolean' ? data.reminderEmailEnabled : false
  out.reminderEmailTo = typeof data.reminderEmailTo === 'string' ? data.reminderEmailTo : ''
  out.reminderEmailServiceId = typeof data.reminderEmailServiceId === 'string' ? data.reminderEmailServiceId : ''
  out.reminderEmailTemplateId = typeof data.reminderEmailTemplateId === 'string' ? data.reminderEmailTemplateId : ''
  out.reminderEmailPublicKey = typeof data.reminderEmailPublicKey === 'string' ? data.reminderEmailPublicKey : ''
  // 云同步：6 字段解析（布尔仅采纳 true/false，字符串原样透传，数字 clamp >=0 整数，非法/缺失回退默认）
  out.cloudSyncEnabled = typeof data.cloudSyncEnabled === 'boolean' ? data.cloudSyncEnabled : false
  out.cloudSyncUrl = typeof data.cloudSyncUrl === 'string' ? data.cloudSyncUrl : ''
  out.cloudSyncUsername = typeof data.cloudSyncUsername === 'string' ? data.cloudSyncUsername : ''
  out.cloudSyncPassword = typeof data.cloudSyncPassword === 'string' ? data.cloudSyncPassword : ''
  if (typeof data.cloudSyncInterval === 'number' && Number.isFinite(data.cloudSyncInterval)) {
    out.cloudSyncInterval = Math.max(0, Math.floor(data.cloudSyncInterval))
  } else {
    out.cloudSyncInterval = 0
  }
  // 静默合并阈值：数字则 clamp >=0 取整，否则回退默认 1000
  if (typeof data.cloudSyncSilentThreshold === 'number' && Number.isFinite(data.cloudSyncSilentThreshold)) {
    out.cloudSyncSilentThreshold = Math.max(0, Math.floor(data.cloudSyncSilentThreshold))
  } else {
    out.cloudSyncSilentThreshold = 1000
  }
  // 保存后立即上云：布尔仅采纳 true/false，非法/缺失回退默认 false（保守，需用户显式开启）
  out.cloudSyncAutoPush = typeof data.cloudSyncAutoPush === 'boolean' ? data.cloudSyncAutoPush : false
  // 同步渠道：仅采纳合法枚举；非法/缺失回退默认 'selfHosted'（保持旧数据原 WebDAV 行为）
  if (data.cloudSyncChannel === 'thirdPartyCloud' || data.cloudSyncChannel === 'selfHosted' || data.cloudSyncChannel === 'feishu') {
    out.cloudSyncChannel = data.cloudSyncChannel
  } else {
    out.cloudSyncChannel = 'selfHosted'
  }
  // 飞书凭据：仅采纳字符串原样透传（空串 = 未配置）；与 WebDAV 凭据同策略，仅本机存储
  out.cloudSyncFeishuAppId = typeof data.cloudSyncFeishuAppId === 'string' ? data.cloudSyncFeishuAppId : ''
  out.cloudSyncFeishuAppSecret = typeof data.cloudSyncFeishuAppSecret === 'string' ? data.cloudSyncFeishuAppSecret : ''
  out.cloudSyncFeishuDatasourceUrl = typeof data.cloudSyncFeishuDatasourceUrl === 'string' ? data.cloudSyncFeishuDatasourceUrl : ''
  out.homeCardLayout = normalizeHomeCardLayout(data.homeCardLayout)
  // 面板视图偏好：白名单 key + 合法枚举（脏数据/旧数据一律回退默认 list）
  out.workbenchPanelViewModes = normalizePanelViewModes(data.workbenchPanelViewModes)
  return out
}

export const useAppSettingsStore = defineStore('app-settings', () => {
  // ========================================
  // 状态
  // ========================================
  const dialogSizes = ref<Record<DialogId, DialogSizeSetting>>(cloneDefaults())
  const buttonOpacity = ref<number>(1)
  const bgOpacity = ref<number>(1)

  // 工作台菜单顺序/名称/开关：初始即默认（顺序拷贝，勿直接引用只读常量），杜绝空菜单闪屏
  const workbenchMenuOrder = ref<string[]>([...WORKBENCH_MENU_DEFAULT_ORDER])
  const workbenchMenuLabels = ref<Record<string, string>>({})
  const workbenchMenuVisibility = ref<WorkbenchMenuVisibility>({})

  // 工作台城市（天气卡显示城市）与侧栏折叠态：默认未配置（undefined = 无城市 / 不折叠）
  const workbenchCity = ref<string | undefined>(undefined)
  const workbenchSidebarCollapsed = ref<boolean | undefined>(undefined)
  const businessSidebarCollapsed = ref<boolean | undefined>(undefined)
  const businessActiveSection = ref<string | undefined>(undefined)

  // 导航站分类/标签栏展开态：默认收起（false）
  const navFiltersExpanded = ref<boolean>(false)

  // 导航站视图模式：经典网格 / 侧边栏导航（默认 classic）
  const viewMode = ref<'classic' | 'sidebar'>('classic')

  // 导航站排序方式：clicks = 点击频率自动置顶（默认，沿用既有行为）；
  // custom = 以拖拽/新增顺序为准，点击只计数不改 sort —— 避免点开一个站点后列表被打散。
  const navSortMode = ref<'clicks' | 'custom'>('clicks')

  // 滚动条显示模式（全局外观开关）：auto = 浏览器默认；ghost = 隐形但保留槽位/拖动，悬停或聚焦时显形；
  // hidden = 常隐（槽位一并移除）。由 applySettings 写到 <html data-scrollbar="…"> 驱动 CSS
  const scrollbarMode = ref<'auto' | 'ghost' | 'hidden'>('auto')
  // 侧栏拖拽：宽度 + 菜单顺序（就地调整，随 workbench.json 云同步）
  const sidebarWidths = ref<Record<string, number>>({})
  const businessMenuOrder = ref<string[]>(BIZ_SECTIONS.map(s => s.key))
  const blogAdminMenuOrder = ref<string[]>([...BLOG_ADMIN_MENU_DEFAULT_ORDER])

  // 页面命名与可见性（工作台/销售记账/学生工作台/教师工作台）
  // 工作台默认「关闭」：需用户在「设置 → 个性化 → 导航开关」主动打开后，导航站按钮与其设置页才显示
  const workbenchPageName = ref<string>('')
  const workbenchPageVisible = ref<boolean>(false)
  const businessPageName = ref<string>('')
  const businessPageVisible = ref<boolean>(true)
  const studentPageName = ref<string>('')
  const studentPageVisible = ref<boolean>(true)
  const teacherPageName = ref<string>('')
  const teacherPageVisible = ref<boolean>(true)
  // 智能工作台（/smart）：默认显示，便于新模块被发现；可在「导航开关」中关闭 / 改名 / 换图标
  const smartPageName = ref<string>('')
  const smartPageVisible = ref<boolean>(true)
  // 入口自定义图标（空串 = 用内置默认图标）：来源为图标管理 / 预置图标库的路径或 dataUrl
  const workbenchPageIcon = ref<string>('')
  const businessPageIcon = ref<string>('')
  const studentPageIcon = ref<string>('')
  const teacherPageIcon = ref<string>('')
  const smartPageIcon = ref<string>('')
  // 健康工作台（/health）：与其它工作台同构，默认显示
  const healthPageName = ref<string>('')
  // 默认即为合法 4 项顺序：initSettings 异步加载前（或个人台未触发时）也能正确渲染与编辑菜单
  const healthMenuOrder = ref<string[]>([...emptyHealthMenuData().order])
  const healthMenuLabels = ref<Record<string, string>>({})
  const healthMenuVisibility = ref<Record<string, boolean>>({})
  const healthPageVisible = ref<boolean>(true)
  const healthPageIcon = ref<string>('')
  // 导航站右上角「工作台管理」按钮：默认显示、默认名称「工作台管理」；
  // workbenchManageIcon 为该按钮的自定义图标（空串 = 用内置默认图标，可在 设置 → 个性化 → 导航开关 中改）
  const workbenchManageName = ref<string>('')
  const workbenchManageVisible = ref<boolean>(true)
  const workbenchManageIcon = ref<string>('')
  // 导航站右上角「倒计时」按钮：默认显示、默认名称「倒计时」（固定文本按钮，不支持自定义图标）
  const countdownButtonName = ref<string>('')
  const countdownButtonVisible = ref<boolean>(true)
  // 导航站右上角「帮助」按钮：默认显示、默认名称「帮助」（固定文本按钮，不支持自定义图标）
  const helpButtonName = ref<string>('')
  const helpButtonVisible = ref<boolean>(true)
  // 导航站「工具箱」入口按钮：默认显示、默认名称「工具箱」、默认图标 🧰；
  // toolboxButtonIcon 为自定义图标（空串 = 用内置默认图标，可在 设置 → 个性化 → 导航开关 中改）
  const toolboxButtonName = ref<string>('')
  const toolboxButtonVisible = ref<boolean>(true)
  const toolboxButtonIcon = ref<string>('')
  // 博客后台 / 博客前台（/blog/admin、/blog）：名称 + 可见性 + 入口图标，默认显示。
  // 命名沿用页面三件套惯例，与其它工作台字段同构，一并进 workbench.json 信封跨设备云同步；
  // 可在 设置 → 个性化 → 导航开关（工具箱卡片下方） 关闭 / 改名 / 换图标
  const blogAdminPageName = ref<string>('')
  const blogAdminPageVisible = ref<boolean>(true)
  const blogAdminPageIcon = ref<string>('')
  const blogFrontPageName = ref<string>('')
  const blogFrontPageVisible = ref<boolean>(true)
  const blogFrontPageIcon = ref<string>('')
  // 个人图书馆（/books 书架 + /books/read 阅读页）
  const booksPageName = ref<string>('')
  const booksPageVisible = ref<boolean>(true)
  const booksPageIcon = ref<string>('')

  // 站点外观（浏览器标签标题 + favicon）：localStorage 驱动（site-title / site-favicon），
  // 与主题同构——不进 IDB persist，经 nav.json prefs 云同步跨设备生效；空值回退默认
  const siteTitle = ref<string>('')
  const siteFavicon = ref<string>('')

  // 提醒设置：桌面通知开关 + 邮件提醒（EmailJS）开关与四字段配置——默认关闭/空串
  const desktopNotifyEnabled = ref<boolean>(false)
  // 倒计时到期/9:00 摘要的页面弹框开关（默认开启；关闭后访问主页不再弹提醒框，
  // 桌面通知与邮件提醒不受影响）
  const countdownPopupEnabled = ref<boolean>(true)

  // ===== 工作台水印（ref 声明）=====
  // 渲染约束：position:fixed + pointer-events:none + z-index:1 → 不占位、不拦截点击、不遮挡顶栏(100)/弹窗(300)
  const watermarkEnabled = ref<boolean>(WATERMARK_DEFAULTS.enabled)
  const watermarkType = ref<WatermarkType>(WATERMARK_DEFAULTS.type)
  const watermarkText = ref<string>(WATERMARK_DEFAULTS.text)
  const watermarkImage = ref<string>(WATERMARK_DEFAULTS.image)
  const watermarkMode = ref<WatermarkMode>(WATERMARK_DEFAULTS.mode)
  const watermarkOpacity = ref<number>(WATERMARK_DEFAULTS.opacity)
  const watermarkFontSize = ref<number>(WATERMARK_DEFAULTS.fontSize)
  const watermarkRotate = ref<number>(WATERMARK_DEFAULTS.rotate)
  const watermarkGapX = ref<number>(WATERMARK_DEFAULTS.gapX)
  const watermarkGapY = ref<number>(WATERMARK_DEFAULTS.gapY)
  const reminderEmailEnabled = ref<boolean>(false)
  const reminderEmailTo = ref<string>('')
  const reminderEmailServiceId = ref<string>('')
  const reminderEmailTemplateId = ref<string>('')
  const reminderEmailPublicKey = ref<string>('')

  // 工作台主页卡片布局（卡片 id → 列跨度/最小高度/排序）：默认空 = 全部用组件内置默认布局
  const homeCardLayout = ref<Record<string, HomeCardLayout>>({})

  // 个人工作台表格面板「列表 / 卡片」视图偏好：默认空 = 全部列表。
  // 随 settings 整体进 workbench.json（WebDAV）/ 飞书 settings 表；不另开 store，避免多一条同步链路。
  const workbenchPanelViewModes = ref<PanelViewModeMap>({})

  // 云同步配置（6 字段）：默认关闭/空串/间隔0/静默阈值1000
  const cloudSyncEnabled = ref<boolean>(false)
  const cloudSyncUrl = ref<string>('')
  const cloudSyncUsername = ref<string>('')
  const cloudSyncPassword = ref<string>('')
  const cloudSyncInterval = ref<number>(0)
  const cloudSyncSilentThreshold = ref<number>(1000)
  const cloudSyncAutoPush = ref<boolean>(false)
  // 同步渠道类型 + 飞书凭据（仅本机）：默认 'selfHosted' 保持旧数据 WebDAV 行为
  const cloudSyncChannel = ref<SyncChannel>('selfHosted')
  const cloudSyncFeishuAppId = ref<string>('')
  const cloudSyncFeishuAppSecret = ref<string>('')
  const cloudSyncFeishuDatasourceUrl = ref<string>('')

  // ========================================
  // 持久化
  // ========================================
  function persist() {
    // toRaw：IDB 结构化克隆无法处理 Vue reactive Proxy（DataCloneError）。
    // 嵌套 reactive 记录必须逐字段 toRaw（对新建外层对象整体 toRaw 是 no-op）
    void idbPut('settings', toRaw({
      dialogSizes: toRaw(dialogSizes.value),
      buttonOpacity: buttonOpacity.value,
      bgOpacity: bgOpacity.value,
      workbenchMenuOrder: toRaw(workbenchMenuOrder.value),
      workbenchMenuLabels: toRaw(workbenchMenuLabels.value),
      workbenchMenuVisibility: toRaw(workbenchMenuVisibility.value),
      workbenchCity: toRaw(workbenchCity.value),
      workbenchSidebarCollapsed: toRaw(workbenchSidebarCollapsed.value),
      businessSidebarCollapsed: toRaw(businessSidebarCollapsed.value),
      businessActiveSection: toRaw(businessActiveSection.value),
      navFiltersExpanded: navFiltersExpanded.value,
      viewMode: viewMode.value,
      navSortMode: navSortMode.value,
      scrollbarMode: scrollbarMode.value,
      // 侧栏拖拽：宽度 + 销售/博客后台菜单顺序（随 workbench.json 云同步）
      sidebarWidths: toRaw(sidebarWidths.value),
      businessMenuOrder: toRaw(businessMenuOrder.value),
      blogAdminMenuOrder: toRaw(blogAdminMenuOrder.value),
      workbenchPageName: workbenchPageName.value,
      workbenchPageVisible: workbenchPageVisible.value,
      businessPageName: businessPageName.value,
      businessPageVisible: businessPageVisible.value,
      studentPageName: studentPageName.value,
      studentPageVisible: studentPageVisible.value,
      teacherPageName: teacherPageName.value,
      teacherPageVisible: teacherPageVisible.value,
      smartPageName: smartPageName.value,
      smartPageVisible: smartPageVisible.value,
      workbenchPageIcon: workbenchPageIcon.value,
      businessPageIcon: businessPageIcon.value,
      studentPageIcon: studentPageIcon.value,
      teacherPageIcon: teacherPageIcon.value,
      smartPageIcon: smartPageIcon.value,
      healthPageName: healthPageName.value,
      healthPageVisible: healthPageVisible.value,
      healthPageIcon: healthPageIcon.value,
      healthMenuOrder: toRaw(healthMenuOrder.value),
      healthMenuLabels: toRaw(healthMenuLabels.value),
      healthMenuVisibility: toRaw(healthMenuVisibility.value),
      workbenchManageName: workbenchManageName.value,
      workbenchManageVisible: workbenchManageVisible.value,
      workbenchManageIcon: workbenchManageIcon.value,
      countdownButtonName: countdownButtonName.value,
      countdownButtonVisible: countdownButtonVisible.value,
      helpButtonName: helpButtonName.value,
      helpButtonVisible: helpButtonVisible.value,
      toolboxButtonName: toolboxButtonName.value,
      toolboxButtonIcon: toolboxButtonIcon.value,
      toolboxButtonVisible: toolboxButtonVisible.value,
      blogAdminPageName: blogAdminPageName.value,
      blogAdminPageVisible: blogAdminPageVisible.value,
      blogAdminPageIcon: blogAdminPageIcon.value,
      blogFrontPageName: blogFrontPageName.value,
      blogFrontPageVisible: blogFrontPageVisible.value,
      blogFrontPageIcon: blogFrontPageIcon.value,
      booksPageName: booksPageName.value,
      booksPageVisible: booksPageVisible.value,
      booksPageIcon: booksPageIcon.value,
      desktopNotifyEnabled: desktopNotifyEnabled.value,
      countdownPopupEnabled: countdownPopupEnabled.value,
      // 水印：随 settings 整体进 workbench.json 信封 → 自动跨设备云同步
      watermarkEnabled: watermarkEnabled.value,
      watermarkType: watermarkType.value,
      watermarkText: watermarkText.value,
      watermarkImage: watermarkImage.value,
      watermarkMode: watermarkMode.value,
      watermarkOpacity: watermarkOpacity.value,
      watermarkFontSize: watermarkFontSize.value,
      watermarkRotate: watermarkRotate.value,
      watermarkGapX: watermarkGapX.value,
      watermarkGapY: watermarkGapY.value,
      reminderEmailEnabled: reminderEmailEnabled.value,
      reminderEmailTo: reminderEmailTo.value,
      reminderEmailServiceId: reminderEmailServiceId.value,
      reminderEmailTemplateId: reminderEmailTemplateId.value,
      reminderEmailPublicKey: reminderEmailPublicKey.value,
      cloudSyncEnabled: cloudSyncEnabled.value,
      cloudSyncUrl: cloudSyncUrl.value,
      cloudSyncUsername: cloudSyncUsername.value,
      cloudSyncPassword: cloudSyncPassword.value,
      cloudSyncInterval: cloudSyncInterval.value,
      cloudSyncSilentThreshold: cloudSyncSilentThreshold.value,
      cloudSyncAutoPush: cloudSyncAutoPush.value,
      cloudSyncChannel: cloudSyncChannel.value,
      cloudSyncFeishuAppId: cloudSyncFeishuAppId.value,
      cloudSyncFeishuAppSecret: cloudSyncFeishuAppSecret.value,
      cloudSyncFeishuDatasourceUrl: cloudSyncFeishuDatasourceUrl.value,
      homeCardLayout: toRaw(homeCardLayout.value),
      // 面板视图偏好：随 settings 整包落 IDB → WebDAV workbench.json / 飞书 settings 表
      workbenchPanelViewModes: toRaw(workbenchPanelViewModes.value)
    })).catch(() => {
      // IDB 写入失败静默忽略（fire-and-forget，不抛错）
    })
    // 云配置 localStorage 双写兜底：与 IDB 平行写入，华为浏览器清除 IDB 后仍能恢复云配置
    try {
      localStorage.setItem(CLOUD_SYNC_LS_KEY, JSON.stringify({
        cloudSyncEnabled: cloudSyncEnabled.value,
        cloudSyncUrl: cloudSyncUrl.value,
        cloudSyncUsername: cloudSyncUsername.value,
        cloudSyncPassword: cloudSyncPassword.value
      }))
    } catch {
      // localStorage 写入失败（隐私模式/配额）静默忽略
    }
    markDirty()
  }

  // ========================================
  // 应用到 document（仅当值 ≠ 默认时才 setProperty，
  // 等于默认则移除该属性，让 CSS 回退含 @media 生效，保证未配置/回默认时小屏一致）
  // ========================================
  function applySettings() {
    const root = document.documentElement
    for (const id of DIALOG_IDS) {
      const size = dialogSizes.value[id]
      const { widthVar, heightVar } = DIALOG_VARS[id]
      if (size.width !== DIALOG_DEFAULTS[id].width) {
        root.style.setProperty(widthVar, `${size.width}px`)
      } else {
        root.style.removeProperty(widthVar)
      }
      if (size.height !== DIALOG_DEFAULTS[id].height) {
        root.style.setProperty(heightVar, `${size.height}vh`)
      } else {
        root.style.removeProperty(heightVar)
      }
    }
    if (buttonOpacity.value !== 1) {
      root.style.setProperty('--ui-btn-opacity', String(buttonOpacity.value))
    } else {
      root.style.removeProperty('--ui-btn-opacity')
    }
    if (bgOpacity.value !== 1) {
      root.style.setProperty('--app-bg-opacity', String(bgOpacity.value))
    } else {
      root.style.removeProperty('--app-bg-opacity')
    }
    // 滚动条显示模式：ghost/hidden 时挂 data-scrollbar 属性驱动 CSS；
    // auto（默认）移除属性，让浏览器原生滚动条样式生效（不写死 auto，保证回默认时与各浏览器默认一致）
    if (scrollbarMode.value === 'ghost' || scrollbarMode.value === 'hidden') {
      root.setAttribute('data-scrollbar', scrollbarMode.value)
    } else {
      root.removeAttribute('data-scrollbar')
    }
  }

  // ========================================
  // 初始化：优先读 IndexedDB，空时尝试从 localStorage 快照一次性非破坏迁移；
  // 逐项校验类型并 clamp，损坏/非法数据/IDB 失败静默回退默认（不抛错）
  // ========================================
  async function initSettings(): Promise<void> {
    // 1. 优先读 IndexedDB（IDB 失败 → undefined，走下方迁移/默认回退）
    let stored: AppSettingsData | undefined
    try {
      stored = await idbGet<AppSettingsData>('settings')
    } catch {
      stored = undefined
    }
    // 2. 一次性非破坏迁移：IDB 空且 localStorage 有遗留快照 → 解析校验后写入 IDB
    //    （localStorage 不删不写，仅作为迁移来源；写入失败静默回退默认）
    let migrated: AppSettingsData | undefined
    const saved = localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (stored === undefined && saved) {
      try {
        migrated = parseSettingsData(JSON.parse(saved))
        await idbPut('settings', toRaw(migrated))
      } catch {
        migrated = undefined
      }
    }
    // 3. 生效来源：IDB 优先，其次 localStorage 迁移结果；缺失/非法字段保持默认值。
    //    菜单两字段在应用前必经 normalizeWorkbenchMenu（两条来源统一归一化，home 恒居 index 0）
    let effective = stored ?? migrated
    // 云配置 localStorage 兜底：IDB（及旧迁移）均空时，回退读取双写兜底的云配置，
    // 使华为浏览器清除 IDB 后云配置仍能恢复、并通过「立即同步」拉回云端数据
    if (!effective) {
      try {
        const lsCloud = localStorage.getItem(CLOUD_SYNC_LS_KEY)
        if (lsCloud) {
          const c = JSON.parse(lsCloud)
          if (c && (c.cloudSyncEnabled || c.cloudSyncUrl || c.cloudSyncUsername || c.cloudSyncPassword)) {
            effective = {
              cloudSyncEnabled: c.cloudSyncEnabled === true,
              cloudSyncUrl: typeof c.cloudSyncUrl === 'string' ? c.cloudSyncUrl : '',
              cloudSyncUsername: typeof c.cloudSyncUsername === 'string' ? c.cloudSyncUsername : '',
              cloudSyncPassword: typeof c.cloudSyncPassword === 'string' ? c.cloudSyncPassword : ''
            } as unknown as AppSettingsData
          }
        }
      } catch {
        // 兜底读取失败静默忽略，走下方默认
      }
    }
    if (effective) {
      const menu = normalizeWorkbenchMenu(effective.workbenchMenuOrder, effective.workbenchMenuLabels)
      workbenchMenuOrder.value = menu.order
      workbenchMenuLabels.value = menu.labels
      workbenchMenuVisibility.value = normalizeWorkbenchMenuVisibility(effective.workbenchMenuVisibility)
      navFiltersExpanded.value = effective.navFiltersExpanded === true
      viewMode.value = effective.viewMode === 'sidebar' ? 'sidebar' : 'classic'
      // 排序方式：仅采纳合法枚举；非法/缺失回退默认（点击频率）
      navSortMode.value = effective.navSortMode === 'custom' ? 'custom' : 'clicks'
      // 滚动条模式：仅采纳合法枚举；非法/缺失回退默认（auto）
      scrollbarMode.value =
        effective.scrollbarMode === 'ghost' || effective.scrollbarMode === 'hidden' ? effective.scrollbarMode : 'auto'
      workbenchPageName.value = typeof effective.workbenchPageName === 'string' ? effective.workbenchPageName.trim() : ''
      // 一次性迁移：「工作台」更名为「个人工作台」（与设置左侧分组名统一）。
      // 首次加载清空旧名称（旧默认名 / 用户旧自定义名），让新默认名生效；只跑一次，
      // 之后用户新输入的名称永久保留（不会再次被清空）。
      if (getPref(WORKBENCH_PAGE_RENAMED_KEY) !== '1') {
        if (workbenchPageName.value !== '') {
          workbenchPageName.value = ''
          persist()
        }
        setPref(WORKBENCH_PAGE_RENAMED_KEY, '1')
      }
      // 工作台默认关闭：只有明确存过 true 才显示（undefined / false 一律视为关闭）
      workbenchPageVisible.value = effective.workbenchPageVisible === true
      businessPageName.value = typeof effective.businessPageName === 'string' ? effective.businessPageName.trim() : ''
      businessPageVisible.value = effective.businessPageVisible !== false
      studentPageName.value = typeof effective.studentPageName === 'string' ? effective.studentPageName.trim() : ''
      studentPageVisible.value = effective.studentPageVisible !== false
      teacherPageName.value = typeof effective.teacherPageName === 'string' ? effective.teacherPageName.trim() : ''
      teacherPageVisible.value = effective.teacherPageVisible !== false
      smartPageName.value = typeof effective.smartPageName === 'string' ? effective.smartPageName.trim() : ''
      smartPageVisible.value = effective.smartPageVisible !== false
      // 入口图标：非字符串一律回退空串（= 用内置默认图标）
      workbenchPageIcon.value = typeof effective.workbenchPageIcon === 'string' ? effective.workbenchPageIcon : ''
      businessPageIcon.value = typeof effective.businessPageIcon === 'string' ? effective.businessPageIcon : ''
      studentPageIcon.value = typeof effective.studentPageIcon === 'string' ? effective.studentPageIcon : ''
      teacherPageIcon.value = typeof effective.teacherPageIcon === 'string' ? effective.teacherPageIcon : ''
      smartPageIcon.value = typeof effective.smartPageIcon === 'string' ? effective.smartPageIcon : ''
      healthPageName.value = typeof effective.healthPageName === 'string' ? effective.healthPageName.trim() : ''
      healthPageVisible.value = effective.healthPageVisible !== false
      // 旧版把「健康」当个人台菜单项隐藏过：独立后尊重该选择，只迁移一次。
      // 末尾 persist() 会把迁移结果写回；之后用户手动改开关不再被覆盖。
      if (!localStorage.getItem(HEALTH_VISIBLE_MIGRATED_KEY)) {
        if (effective.healthPageVisible === undefined && effective.workbenchMenuVisibility?.health === false) {
          healthPageVisible.value = false
        }
        localStorage.setItem(HEALTH_VISIBLE_MIGRATED_KEY, '1')
      }
      healthPageIcon.value = typeof effective.healthPageIcon === 'string' ? effective.healthPageIcon : ''
      const hm = normalizeHealthMenu({
        order: effective.healthMenuOrder,
        labels: effective.healthMenuLabels,
        visibility: effective.healthMenuVisibility
      })
      healthMenuOrder.value = hm.order
      healthMenuLabels.value = hm.labels
      healthMenuVisibility.value = hm.visibility
      // 侧栏拖拽（IDB 直读路径同样要归一化，云拉取后本函数会重跑）
      sidebarWidths.value = normalizeSidebarWidths(effective.sidebarWidths)
      businessMenuOrder.value = normalizeMenuOrder(effective.businessMenuOrder, BIZ_SECTIONS.map(s => s.key))
      blogAdminMenuOrder.value = normalizeBlogAdminMenu(effective.blogAdminMenuOrder)
      blogAdminPageName.value = typeof effective.blogAdminPageName === 'string' ? effective.blogAdminPageName.trim() : ''
      blogAdminPageVisible.value = effective.blogAdminPageVisible !== false
      blogAdminPageIcon.value = typeof effective.blogAdminPageIcon === 'string' ? effective.blogAdminPageIcon : ''
      blogFrontPageName.value = typeof effective.blogFrontPageName === 'string' ? effective.blogFrontPageName.trim() : ''
      blogFrontPageVisible.value = effective.blogFrontPageVisible !== false
      blogFrontPageIcon.value = typeof effective.blogFrontPageIcon === 'string' ? effective.blogFrontPageIcon : ''
      booksPageName.value = typeof effective.booksPageName === 'string' ? effective.booksPageName.trim() : ''
      booksPageVisible.value = effective.booksPageVisible !== false
      booksPageIcon.value = typeof effective.booksPageIcon === 'string' ? effective.booksPageIcon : ''
      workbenchManageName.value = typeof effective.workbenchManageName === 'string' ? effective.workbenchManageName.trim() : ''
      workbenchManageVisible.value = effective.workbenchManageVisible !== false
      workbenchManageIcon.value = typeof effective.workbenchManageIcon === 'string' ? effective.workbenchManageIcon : ''
      countdownButtonName.value = typeof effective.countdownButtonName === 'string' ? effective.countdownButtonName.trim() : ''
      countdownButtonVisible.value = effective.countdownButtonVisible !== false
      helpButtonName.value = typeof effective.helpButtonName === 'string' ? effective.helpButtonName.trim() : ''
      helpButtonVisible.value = effective.helpButtonVisible !== false
      toolboxButtonName.value = typeof effective.toolboxButtonName === 'string' ? effective.toolboxButtonName.trim() : ''
      toolboxButtonIcon.value = typeof effective.toolboxButtonIcon === 'string' ? effective.toolboxButtonIcon.trim() : ''
      toolboxButtonVisible.value = effective.toolboxButtonVisible !== false
      for (const id of DIALOG_IDS) {
        const size = effective.dialogSizes[id]
        if (size) {
          if (Number.isFinite(size.width)) dialogSizes.value[id].width = clampWidth(size.width)
          if (Number.isFinite(size.height)) dialogSizes.value[id].height = clampHeight(size.height)
        }
      }
      if (Number.isFinite(effective.buttonOpacity)) buttonOpacity.value = clampOpacity(effective.buttonOpacity)
      if (Number.isFinite(effective.bgOpacity)) bgOpacity.value = clampOpacity(effective.bgOpacity)
      // 工作台城市/侧栏折叠态：仅采纳合法值（城市 trim 后非空、折叠态布尔），
      // 空串/undefined/非法一律回退未配置（清除后重载不复活旧值）
      if (typeof effective.workbenchCity === 'string' && effective.workbenchCity.trim() !== '') {
        workbenchCity.value = effective.workbenchCity.trim()
      } else {
        workbenchCity.value = undefined
      }
      if (typeof effective.workbenchSidebarCollapsed === 'boolean') {
        workbenchSidebarCollapsed.value = effective.workbenchSidebarCollapsed
      } else {
        workbenchSidebarCollapsed.value = undefined
      }
      if (typeof effective.businessSidebarCollapsed === 'boolean') {
        businessSidebarCollapsed.value = effective.businessSidebarCollapsed
      } else {
        businessSidebarCollapsed.value = undefined
      }
      // 销售记账当前模块：仅采纳合法 section 键；非法/缺失回退默认（首页）
      if (typeof effective.businessActiveSection === 'string' && BUSINESS_SECTION_SET.has(effective.businessActiveSection)) {
        businessActiveSection.value = effective.businessActiveSection
      } else {
        businessActiveSection.value = undefined
      }
      // 提醒设置：6 字段白名单应用（布尔仅采纳 true/false，字符串仅采纳 string 原样透传不 trim，非法/缺失回退默认）
      desktopNotifyEnabled.value = effective.desktopNotifyEnabled === true
      countdownPopupEnabled.value = effective.countdownPopupEnabled !== false
      // 水印：effective 已由 normalizeAppSettings 做过类型判定 + 范围钳制，此处直接取用
      watermarkEnabled.value = effective.watermarkEnabled === true
      watermarkType.value = effective.watermarkType ?? WATERMARK_DEFAULTS.type
      watermarkText.value = effective.watermarkText ?? ''
      watermarkImage.value = effective.watermarkImage ?? ''
      watermarkMode.value = effective.watermarkMode ?? WATERMARK_DEFAULTS.mode
      watermarkOpacity.value = effective.watermarkOpacity ?? WATERMARK_DEFAULTS.opacity
      watermarkFontSize.value = effective.watermarkFontSize ?? WATERMARK_DEFAULTS.fontSize
      watermarkRotate.value = effective.watermarkRotate ?? WATERMARK_DEFAULTS.rotate
      watermarkGapX.value = effective.watermarkGapX ?? WATERMARK_DEFAULTS.gapX
      watermarkGapY.value = effective.watermarkGapY ?? WATERMARK_DEFAULTS.gapY
      reminderEmailEnabled.value = effective.reminderEmailEnabled === true
      reminderEmailTo.value = typeof effective.reminderEmailTo === 'string' ? effective.reminderEmailTo : ''
      reminderEmailServiceId.value = typeof effective.reminderEmailServiceId === 'string' ? effective.reminderEmailServiceId : ''
      reminderEmailTemplateId.value = typeof effective.reminderEmailTemplateId === 'string' ? effective.reminderEmailTemplateId : ''
      reminderEmailPublicKey.value = typeof effective.reminderEmailPublicKey === 'string' ? effective.reminderEmailPublicKey : ''
      // 云同步：5 字段白名单应用
      cloudSyncEnabled.value = effective.cloudSyncEnabled === true
      cloudSyncUrl.value = typeof effective.cloudSyncUrl === 'string' ? effective.cloudSyncUrl : ''
      cloudSyncUsername.value = typeof effective.cloudSyncUsername === 'string' ? effective.cloudSyncUsername : ''
      cloudSyncPassword.value = typeof effective.cloudSyncPassword === 'string' ? effective.cloudSyncPassword : ''
      if (typeof effective.cloudSyncInterval === 'number' && Number.isFinite(effective.cloudSyncInterval)) {
        cloudSyncInterval.value = Math.max(0, Math.floor(effective.cloudSyncInterval))
      } else {
        cloudSyncInterval.value = 0
      }
      if (typeof effective.cloudSyncSilentThreshold === 'number' && Number.isFinite(effective.cloudSyncSilentThreshold)) {
        cloudSyncSilentThreshold.value = Math.max(0, Math.floor(effective.cloudSyncSilentThreshold))
      } else {
        cloudSyncSilentThreshold.value = 1000
      }
      // 主页卡片布局：整包归一（IDB 直读路径不经过 parseSettingsData，此处必须自行 clamp）
      homeCardLayout.value = normalizeHomeCardLayout(effective.homeCardLayout)
      // 面板视图偏好：同上，IDB 直读路径也要自行归一化（云拉取后本函数会重跑，
      // ref 变化会驱动已挂载面板的 watch 切到云端值）
      workbenchPanelViewModes.value = normalizePanelViewModes(effective.workbenchPanelViewModes)
      // 同步渠道 + 飞书凭据（IDB 直读路径不经过 parseSettingsData，此处直接取用）
      cloudSyncChannel.value =
        effective.cloudSyncChannel === 'thirdPartyCloud' || effective.cloudSyncChannel === 'selfHosted' || effective.cloudSyncChannel === 'feishu'
          ? effective.cloudSyncChannel
          : 'selfHosted'
      cloudSyncFeishuAppId.value = typeof effective.cloudSyncFeishuAppId === 'string' ? effective.cloudSyncFeishuAppId : ''
      cloudSyncFeishuAppSecret.value = typeof effective.cloudSyncFeishuAppSecret === 'string' ? effective.cloudSyncFeishuAppSecret : ''
      cloudSyncFeishuDatasourceUrl.value = typeof effective.cloudSyncFeishuDatasourceUrl === 'string' ? effective.cloudSyncFeishuDatasourceUrl : ''
      // 归一化结果写回 IDB（fire-and-forget）：保证导出/导入往返幂等，镜像迁移分支的 idbPut
      persist()
    }
    applySettings()
    // 站点外观：localStorage 驱动（非 IDB），启动时读入并应用到 document
    initSiteMeta()
  }

  // ========================================
  // Setters：clamp → 更新状态 → applySettings → persist
  // ========================================
  function setDialogSize(id: DialogId, width: number, height: number) {
    dialogSizes.value[id].width = clampWidth(width)
    dialogSizes.value[id].height = clampHeight(height)
    applySettings()
    persist()
  }

  function setButtonOpacity(n: number) {
    buttonOpacity.value = clampOpacity(n)
    applySettings()
    persist()
  }

  function setBgOpacity(n: number) {
    bgOpacity.value = clampOpacity(n)
    applySettings()
    persist()
  }

  // 工作台城市：trim 后空串/全空白 = 清除（存 undefined，重载不复活旧值）；非空存 trim 后规范值
  function setWorkbenchCity(name: string) {
    const trimmed = name.trim()
    workbenchCity.value = trimmed === '' ? undefined : trimmed
    persist()
  }

  // 工作台侧栏折叠态：纯布尔（undefined 仅由非法/缺失回退产生，不主动写入）
  function setWorkbenchSidebarCollapsed(v: boolean) {
    workbenchSidebarCollapsed.value = v
    persist()
  }

  // 销售记账侧栏折叠态：纯布尔（undefined 仅由非法/缺失回退产生，不主动写入）
  function setBusinessSidebarCollapsed(v: boolean) {
    businessSidebarCollapsed.value = v
    persist()
  }

  // 销售记账当前模块：仅合法 section 键写入（undefined = 回退首页，不主动写入）
  function setBusinessActiveSection(v: string | undefined) {
    businessActiveSection.value = v && BUSINESS_SECTION_SET.has(v) ? v : undefined
    persist()
  }

  // ========================================
  // 恢复默认：还原状态 → 移除全部弹窗 CSS 变量（不 set 默认值）→ 清除存储（IDB + localStorage 快照）
  // ========================================
  function resetDefaults() {
    dialogSizes.value = cloneDefaults()
    buttonOpacity.value = 1
    bgOpacity.value = 1
    workbenchMenuOrder.value = [...WORKBENCH_MENU_DEFAULT_ORDER]
    workbenchMenuLabels.value = {}
    workbenchMenuVisibility.value = {}
    workbenchCity.value = undefined
    workbenchSidebarCollapsed.value = undefined
    businessSidebarCollapsed.value = undefined
    businessActiveSection.value = undefined
    homeCardLayout.value = {}
    workbenchPanelViewModes.value = {}
    navFiltersExpanded.value = false
    viewMode.value = 'classic'
    navSortMode.value = 'clicks'
    scrollbarMode.value = 'auto'
    workbenchPageName.value = ''
    workbenchPageVisible.value = false
    businessPageName.value = ''
    businessPageVisible.value = true
    studentPageName.value = ''
    studentPageVisible.value = true
    teacherPageName.value = ''
    teacherPageVisible.value = true
    smartPageName.value = ''
    smartPageVisible.value = true
    workbenchPageIcon.value = ''
    businessPageIcon.value = ''
    studentPageIcon.value = ''
    teacherPageIcon.value = ''
    smartPageIcon.value = ''
    healthPageName.value = ''
    healthPageVisible.value = true
    healthPageIcon.value = ''
    healthMenuOrder.value = [...emptyHealthMenuData().order]
    healthMenuLabels.value = {}
    healthMenuVisibility.value = {}
    workbenchManageName.value = ''
    workbenchManageVisible.value = true
    workbenchManageIcon.value = ''
    countdownButtonName.value = ''
    countdownButtonVisible.value = true
    helpButtonName.value = ''
    helpButtonVisible.value = true
    toolboxButtonName.value = ''
    toolboxButtonIcon.value = ''
    toolboxButtonVisible.value = true
    blogAdminPageName.value = ''
    blogAdminPageVisible.value = true
    blogAdminPageIcon.value = ''
    blogFrontPageName.value = ''
    blogFrontPageVisible.value = true
    blogFrontPageIcon.value = ''
    booksPageName.value = ''
    booksPageVisible.value = true
    booksPageIcon.value = ''
    desktopNotifyEnabled.value = false
    countdownPopupEnabled.value = true
    // 水印重置：关闭 + 空文案（回到「出厂」状态，页面无水印）
    watermarkEnabled.value = WATERMARK_DEFAULTS.enabled
    watermarkType.value = WATERMARK_DEFAULTS.type
    watermarkText.value = WATERMARK_DEFAULTS.text
    watermarkImage.value = WATERMARK_DEFAULTS.image
    watermarkMode.value = WATERMARK_DEFAULTS.mode
    watermarkOpacity.value = WATERMARK_DEFAULTS.opacity
    watermarkFontSize.value = WATERMARK_DEFAULTS.fontSize
    watermarkRotate.value = WATERMARK_DEFAULTS.rotate
    watermarkGapX.value = WATERMARK_DEFAULTS.gapX
    watermarkGapY.value = WATERMARK_DEFAULTS.gapY
    reminderEmailEnabled.value = false
    reminderEmailTo.value = ''
    reminderEmailServiceId.value = ''
    reminderEmailTemplateId.value = ''
    reminderEmailPublicKey.value = ''
    const root = document.documentElement
    for (const id of DIALOG_IDS) {
      root.style.removeProperty(DIALOG_VARS[id].widthVar)
      root.style.removeProperty(DIALOG_VARS[id].heightVar)
    }
    root.style.removeProperty('--ui-btn-opacity')
    root.style.removeProperty('--app-bg-opacity')
    root.removeAttribute('data-scrollbar')
    void idbClear('settings').catch(() => {
      // IDB 清除失败静默忽略（不抛错）
    })
    localStorage.removeItem(SETTINGS_STORAGE_KEY)
    localStorage.removeItem(CLOUD_SYNC_LS_KEY)
  }

  // ========================================
  // 工作台菜单：变更函数全部委托 core（禁止内联排序/截断公式）→ 持久化
  // ========================================
  function moveWorkbenchMenuItem(
    key: string,
    dir: 'up' | 'down'
  ): { ok: boolean; reason: 'locked' | 'boundary' | 'not-found' | 'ok' } {
    const r = moveMenuItem(toRaw(workbenchMenuOrder.value), key, dir)
    if (r.ok && r.order) {
      workbenchMenuOrder.value = r.order
      persist()
    }
    return { ok: r.ok, reason: r.reason }
  }

  function renameWorkbenchMenuItem(
    key: string,
    name: string
  ): { ok: boolean; reason: 'empty' | 'not-found' | 'ok' } {
    const r = renameMenuLabel(toRaw(workbenchMenuLabels.value), key, name)
    if (r.ok && r.labels) {
      workbenchMenuLabels.value = r.labels
      persist()
    }
    return { ok: r.ok, reason: r.reason }
  }

  function resetWorkbenchMenu(): { ok: boolean; reason: 'ok' } {
    // 区块级恢复默认：只重置菜单三字段（顺序/名称/开关），不触碰 dialogSizes/opacity/CSS 变量，不调用 resetDefaults
    workbenchMenuOrder.value = [...WORKBENCH_MENU_DEFAULT_ORDER]
    workbenchMenuLabels.value = {}
    workbenchMenuVisibility.value = {}
    persist()
    return { ok: true, reason: 'ok' as const }
  }

  // ========================================
  // 侧栏拖拽：宽度 + 销售/博客后台菜单顺序（就地调整，随 workbench.json 云同步）
  // ========================================
  /** 设置某工作台侧栏宽度（px，clamp 160–360）；传 null 回退默认宽。 */
  function setSidebarWidth(key: string, width: number | null): void {
    const next = { ...sidebarWidths.value }
    if (width === null || !Number.isFinite(width)) {
      delete next[key]
    } else {
      next[key] = Math.max(160, Math.min(360, Math.round(width)))
    }
    sidebarWidths.value = next
    persist()
  }

  /** 销售记账菜单拖动到指定位置（from/to 均为 section key）。 */
  function reorderBusinessMenu(fromKey: string, toKey: string): void {
    const next = reorderKey(businessMenuOrder.value, fromKey, toKey)
    if (next.some((k, i) => k !== businessMenuOrder.value[i])) {
      businessMenuOrder.value = next
      persist()
    }
  }

  /** 博客后台菜单拖动到指定位置（from/to 均为 posts/gallery/trash）。 */
  function reorderBlogAdminMenu(fromKey: string, toKey: string): void {
    const next = reorderKey(blogAdminMenuOrder.value, fromKey, toKey)
    if (next.some((k, i) => k !== blogAdminMenuOrder.value[i])) {
      blogAdminMenuOrder.value = next
      persist()
    }
  }

  /** 个人工作台菜单拖动到指定位置（home 恒锁定 index 0）。 */
  function reorderWorkbenchMenu(fromKey: string, toKey: string): void {
    const next = reorderKeyLockFirst(workbenchMenuOrder.value, fromKey, toKey, 'home')
    if (next.some((k, i) => k !== workbenchMenuOrder.value[i])) {
      workbenchMenuOrder.value = next
      persist()
    }
  }

  /** 健康工作台菜单拖动到指定位置。 */
  function reorderHealthMenu(fromKey: string, toKey: string): void {
    const next = reorderKey(healthMenuOrder.value, fromKey, toKey)
    if (next.some((k, i) => k !== healthMenuOrder.value[i])) {
      healthMenuOrder.value = next
      persist()
    }
  }

  // ========================================
  // 工作台菜单开关 / 导航筛选栏展开态
  // ========================================
  function setWorkbenchMenuVisibility(key: string, visible: boolean) {
    const next = { ...workbenchMenuVisibility.value }
    if (visible) delete next[key] // 恢复显示 = 移除记录（缺省即显示）
    else next[key] = false
    workbenchMenuVisibility.value = next
    persist()
  }

  function setNavFiltersExpanded(v: boolean) {
    navFiltersExpanded.value = v
    persist()
  }

  function setViewMode(v: 'classic' | 'sidebar') {
    viewMode.value = v
    persist()
  }

  // 导航站排序方式：只影响「点击站点后是否自动置顶」，改完立即持久化（随 workbench 信封云同步）
  function setNavSortMode(v: 'clicks' | 'custom') {
    navSortMode.value = v
    persist()
  }

  // 滚动条显示模式：立即应用到 <html data-scrollbar>（applySettings）→ 持久化
  function setScrollbarMode(v: 'auto' | 'ghost' | 'hidden') {
    scrollbarMode.value = v
    applySettings()
    persist()
  }

  // ========================================
  // 工作台主页卡片布局（宽高/位置）：单卡 patch 合并（undefined = 删除该字段回组件默认）→ 持久化
  // ========================================
  function setHomeCardLayout(cardId: string, patch: HomeCardLayout) {
    const next: HomeCardLayout = { ...(homeCardLayout.value[cardId] ?? {}) }
    if (patch.w === undefined) delete next.w
    else next.w = clampCardW(patch.w)
    if (patch.h === undefined) delete next.h
    else next.h = clampCardH(patch.h)
    if (patch.o === undefined) delete next.o
    else next.o = clampCardO(patch.o)
    const all = { ...homeCardLayout.value }
    if (Object.keys(next).length === 0) delete all[cardId] // 全空 = 无自定义，移除条目
    else all[cardId] = next
    homeCardLayout.value = all
    persist()
  }

  // 整页重置：清空全部自定义布局，回退组件内置默认（宽高与顺序）
  function resetHomeCardLayout() {
    homeCardLayout.value = {}
    persist()
  }

  // ========================================
  // 个人工作台表格面板「列表 / 卡片」视图偏好
  // 写入经 persist() → markDirty()：WebDAV 自动同步按既有策略推送 workbench.json；
  // 飞书渠道按项目约定仅手动同步，数据同样随 settings 记录进飞书表。
  // ========================================

  /** 读取单个面板偏好（缺省 = 'list'） */
  function getPanelViewMode(key: PanelViewModeKey): PanelViewMode {
    return workbenchPanelViewModes.value[key] ?? 'list'
  }

  /** 切换面板偏好：'list' 为默认值，删键不落库（避免多设备合并时覆盖云端 card） */
  function setPanelViewMode(key: PanelViewModeKey, mode: PanelViewMode) {
    if (!isPanelViewModeKey(key)) return
    workbenchPanelViewModes.value = withPanelViewMode(toRaw(workbenchPanelViewModes.value), key, mode)
    persist()
  }

  // 页面命名与可见性 setters
  function setWorkbenchPageName(s: string) {
    workbenchPageName.value = s
    persist()
  }
  function setWorkbenchPageVisible(v: boolean) {
    workbenchPageVisible.value = v
    persist()
  }
  function setBusinessPageName(s: string) {
    businessPageName.value = s
    persist()
  }
  function setBusinessPageVisible(v: boolean) {
    businessPageVisible.value = v
    persist()
  }
  function setStudentPageName(s: string) {
    studentPageName.value = s
    persist()
  }
  function setStudentPageVisible(v: boolean) {
    studentPageVisible.value = v
    persist()
  }
  function setTeacherPageName(s: string) {
    teacherPageName.value = s
    persist()
  }
  function setTeacherPageVisible(v: boolean) {
    teacherPageVisible.value = v
    persist()
  }
  function setSmartPageName(s: string) {
    smartPageName.value = s
    persist()
  }
  function setSmartPageVisible(v: boolean) {
    smartPageVisible.value = v
    persist()
  }
  // 入口自定义图标 setters（传空串 = 恢复内置默认图标）
  function setWorkbenchPageIcon(s: string) {
    workbenchPageIcon.value = s
    persist()
  }
  function setBusinessPageIcon(s: string) {
    businessPageIcon.value = s
    persist()
  }
  function setStudentPageIcon(s: string) {
    studentPageIcon.value = s
    persist()
  }
  function setTeacherPageIcon(s: string) {
    teacherPageIcon.value = s
    persist()
  }
  function setSmartPageIcon(s: string) {
    smartPageIcon.value = s
    persist()
  }
  function setHealthPageName(s: string) {
    healthPageName.value = s
    persist()
  }
  function setHealthPageVisible(v: boolean) {
    healthPageVisible.value = v
    persist()
  }
  function setHealthPageIcon(s: string) {
    healthPageIcon.value = s
    persist()
  }
  function setHealthMenu(data: HealthMenuData): void {
    const n = normalizeHealthMenu(data)
    healthMenuOrder.value = n.order
    healthMenuLabels.value = n.labels
    healthMenuVisibility.value = n.visibility
    persist()
  }
  function resetHealthMenu(): void {
    setHealthMenu(emptyHealthMenuData())
  }
  // 博客后台 / 博客前台 setters（与其它页面三件套同构）
  function setBlogAdminPageName(s: string) {
    blogAdminPageName.value = s
    persist()
  }
  function setBlogAdminPageVisible(v: boolean) {
    blogAdminPageVisible.value = v
    persist()
  }
  function setBlogAdminPageIcon(s: string) {
    blogAdminPageIcon.value = s
    persist()
  }
  function setBlogFrontPageName(s: string) {
    blogFrontPageName.value = s
    persist()
  }
  function setBlogFrontPageVisible(v: boolean) {
    blogFrontPageVisible.value = v
    persist()
  }
  function setBlogFrontPageIcon(s: string) {
    blogFrontPageIcon.value = s
    persist()
  }
  // 个人图书馆 setters
  function setBooksPageName(s: string) {
    booksPageName.value = s
    persist()
  }
  function setBooksPageVisible(v: boolean) {
    booksPageVisible.value = v
    persist()
  }
  /** 自定义图标；传空串 = 恢复内置默认图标 */
  function setBooksPageIcon(s: string) {
    booksPageIcon.value = s
    persist()
  }
  // 「工作台管理」按钮 setters
  function setWorkbenchManageName(s: string) {
    workbenchManageName.value = s
    persist()
  }
  function setWorkbenchManageVisible(v: boolean) {
    workbenchManageVisible.value = v
    persist()
  }
  /** 「工作台管理」按钮自定义图标；传空串 = 恢复内置默认图标 */
  function setWorkbenchManageIcon(s: string) {
    workbenchManageIcon.value = s
    persist()
  }

  // 导航站右上角「倒计时」按钮 setters
  function setCountdownButtonName(s: string) {
    countdownButtonName.value = s
    persist()
  }
  function setCountdownButtonVisible(v: boolean) {
    countdownButtonVisible.value = v
    persist()
  }

  // 导航站右上角「帮助」按钮 setters
  function setHelpButtonName(s: string) {
    helpButtonName.value = s
    persist()
  }
  function setHelpButtonVisible(v: boolean) {
    helpButtonVisible.value = v
    persist()
  }

  // 工具箱入口按钮 setters（名称 / 图标 / 显示隐藏）
  function setToolboxButtonName(s: string) {
    toolboxButtonName.value = s
    persist()
  }
  function setToolboxButtonIcon(s: string) {
    toolboxButtonIcon.value = s
    persist()
  }
  function setToolboxButtonVisible(v: boolean) {
    toolboxButtonVisible.value = v
    persist()
  }

  // 工具箱入口显示名 / 显示隐藏的派生值（空值回退默认，保证 UI 与设置项一致）
  const toolboxButtonDisplayName = computed(() => toolboxButtonName.value || '工具箱')
  const toolboxButtonShown = computed(() => toolboxButtonVisible.value !== false)

  // 页面显示名 computed
  const workbenchPageDisplayName = computed(() => workbenchPageName.value || '个人工作台')
  const businessPageDisplayName = computed(() => businessPageName.value || '销售记账')
  const studentPageDisplayName = computed(() => studentPageName.value || '学生工作台')
  const teacherPageDisplayName = computed(() => teacherPageName.value || '教师工作台')
  const smartPageDisplayName = computed(() => smartPageName.value || '智能工作台')
  const healthPageDisplayName = computed(() => healthPageName.value || '健康管理')
  const healthMenuItems = computed(() => resolveHealthMenuItems({
    order: healthMenuOrder.value,
    labels: healthMenuLabels.value,
    visibility: healthMenuVisibility.value
  }))
  const blogAdminPageDisplayName = computed(() => blogAdminPageName.value || '博客后台')
  const blogFrontPageDisplayName = computed(() => blogFrontPageName.value || '博客前台')
  const booksPageDisplayName = computed(() => booksPageName.value || '图书馆')
  const workbenchManageDisplayName = computed(() => workbenchManageName.value || '工作台管理')
  const countdownButtonDisplayName = computed(() => countdownButtonName.value || '倒计时')
  const helpButtonDisplayName = computed(() => helpButtonName.value || '帮助')

  // ========================================
  // 站点外观：浏览器标签标题 + favicon（localStorage 驱动，云同步经 nav.json prefs；空值回退默认）
  // ========================================

  /** 写 <head> 的 favicon link（无则创建）；按 href 推断 mime 保持 type 一致 */
  function setFaviconLink(href: string) {
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']")
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      document.head.appendChild(link)
    }
    link.href = href
    link.type = href.includes('svg') ? 'image/svg+xml' : 'image/png'
  }

  /** 应用站点外观到 document：标签标题 + favicon */
  function applySiteMeta() {
    const title = siteTitle.value.trim()
    document.title = title !== '' ? title : '网页导航'
    const favicon = siteFavicon.value.trim()
    setFaviconLink(favicon !== '' ? favicon : '/vite.svg')
  }

  /**
   * 从 nav store 读入站点外观并应用。
   * App 启动（initSettings 末尾）与云同步拉取 nav.json 后各调用一次，幂等。
   */
  function initSiteMeta() {
    siteTitle.value = getPref(SITE_TITLE_KEY) ?? ''
    siteFavicon.value = getPref(SITE_FAVICON_KEY) ?? ''
    applySiteMeta()
  }

  /** 设置站点名称（浏览器标签标题）：trim 后空串 = 恢复默认「网页导航」 */
  function setSiteTitle(v: string) {
    siteTitle.value = v
    setPref(SITE_TITLE_KEY, v)
    markDirty()
    applySiteMeta()
  }

  /** 设置站点图标（data URL 或相对路径；空串 = 恢复默认 vite.svg） */
  function setSiteFavicon(v: string) {
    siteFavicon.value = v
    setPref(SITE_FAVICON_KEY, v)
    markDirty()
    applySiteMeta()
  }

  // 提醒设置：桌面通知/邮件提醒开关（纯布尔）+ 邮件配置四字段（原样透传不 trim）——更新 ref → persist
  function setDesktopNotifyEnabled(v: boolean) {
    desktopNotifyEnabled.value = v
    persist()
  }

  /** 倒计时弹框开关：关闭后访问主页不再弹出提醒框（桌面通知/邮件不受影响） */
  function setCountdownPopupEnabled(v: boolean) {
    countdownPopupEnabled.value = v
    persist()
  }

  // ===== 工作台水印 setter（统一经 clampWatermarkNum 钳制，防止滑块/外部传入越界值）=====
  function setWatermarkEnabled(v: boolean): void {
    watermarkEnabled.value = v
    persist()
  }
  function setWatermarkType(v: WatermarkType): void {
    watermarkType.value = v === 'image' ? 'image' : 'text'
    persist()
  }
  function setWatermarkText(v: string): void {
    watermarkText.value = v.slice(0, 60)
    persist()
  }
  function setWatermarkImage(v: string): void {
    // 仅接受 data URL（与归一化口径一致，拒绝外链）
    watermarkImage.value = typeof v === 'string' && /^data:image\//i.test(v) ? v : ''
    persist()
  }
  function setWatermarkMode(v: WatermarkMode): void {
    watermarkMode.value = v === 'center' ? 'center' : 'tile'
    persist()
  }
  function setWatermarkOpacity(v: number): void {
    const wm = WATERMARK_LIMITS.opacity
    watermarkOpacity.value = clampWatermarkNum(v, wm.min, wm.max, WATERMARK_DEFAULTS.opacity)
    persist()
  }
  function setWatermarkFontSize(v: number): void {
    const wm = WATERMARK_LIMITS.fontSize
    watermarkFontSize.value = clampWatermarkNum(v, wm.min, wm.max, WATERMARK_DEFAULTS.fontSize)
    persist()
  }
  function setWatermarkRotate(v: number): void {
    const wm = WATERMARK_LIMITS.rotate
    watermarkRotate.value = clampWatermarkNum(v, wm.min, wm.max, WATERMARK_DEFAULTS.rotate)
    persist()
  }
  function setWatermarkGapX(v: number): void {
    const wm = WATERMARK_LIMITS.gapX
    watermarkGapX.value = clampWatermarkNum(v, wm.min, wm.max, WATERMARK_DEFAULTS.gapX)
    persist()
  }
  function setWatermarkGapY(v: number): void {
    const wm = WATERMARK_LIMITS.gapY
    watermarkGapY.value = clampWatermarkNum(v, wm.min, wm.max, WATERMARK_DEFAULTS.gapY)
    persist()
  }
  /** 一键恢复水印默认（关闭 + 空文案 + 默认样式） */
  function resetWatermark(): void {
    watermarkEnabled.value = WATERMARK_DEFAULTS.enabled
    watermarkType.value = WATERMARK_DEFAULTS.type
    watermarkText.value = WATERMARK_DEFAULTS.text
    watermarkImage.value = WATERMARK_DEFAULTS.image
    watermarkMode.value = WATERMARK_DEFAULTS.mode
    watermarkOpacity.value = WATERMARK_DEFAULTS.opacity
    watermarkFontSize.value = WATERMARK_DEFAULTS.fontSize
    watermarkRotate.value = WATERMARK_DEFAULTS.rotate
    watermarkGapX.value = WATERMARK_DEFAULTS.gapX
    watermarkGapY.value = WATERMARK_DEFAULTS.gapY
    persist()
  }

  function setReminderEmailEnabled(v: boolean) {
    reminderEmailEnabled.value = v
    persist()
  }

  function setReminderEmailTo(s: string) {
    reminderEmailTo.value = s
    persist()
  }

  function setReminderEmailServiceId(s: string) {
    reminderEmailServiceId.value = s
    persist()
  }

  function setReminderEmailTemplateId(s: string) {
    reminderEmailTemplateId.value = s
    persist()
  }

  function setReminderEmailPublicKey(s: string) {
    reminderEmailPublicKey.value = s
    persist()
  }

  // 云同步 setters
  function setCloudSyncEnabled(v: boolean) {
    cloudSyncEnabled.value = v
    persist()
  }
  function setCloudSyncUrl(s: string) {
    cloudSyncUrl.value = s
    persist()
  }
  function setCloudSyncUsername(s: string) {
    cloudSyncUsername.value = s
    persist()
  }
  function setCloudSyncPassword(s: string) {
    cloudSyncPassword.value = s
    persist()
  }
  function setCloudSyncInterval(n: number) {
    cloudSyncInterval.value = Math.max(0, Math.floor(n))
    persist()
  }
  function setCloudSyncSilentThreshold(n: number) {
    cloudSyncSilentThreshold.value = Math.max(0, Math.floor(n))
    persist()
  }
  function setCloudSyncAutoPush(v: boolean) {
    cloudSyncAutoPush.value = v === true
    persist()
  }
  // 同步渠道类型 + 飞书凭据 setters（仅本机存储；凭据不进同步数据流）
  function setCloudSyncChannel(v: SyncChannel) {
    cloudSyncChannel.value = v
    persist()
  }
  function setCloudSyncFeishuAppId(s: string) {
    cloudSyncFeishuAppId.value = s
    persist()
  }
  function setCloudSyncFeishuAppSecret(s: string) {
    cloudSyncFeishuAppSecret.value = s
    persist()
  }
  function setCloudSyncFeishuDatasourceUrl(s: string) {
    cloudSyncFeishuDatasourceUrl.value = s
    persist()
  }

  // 菜单开关判定（缺失键 = 显示）；home 恒显示（视图/设置弹窗锁定其开关）
  function isWorkbenchMenuEnabled(key: string): boolean {
    return workbenchMenuVisibility.value[key] !== false
  }

  // 全键开关视图（模板/组件消费：Record<菜单键, boolean>，缺失恒 true）
  const workbenchMenuEnabled = computed<Record<string, boolean>>(() => {
    const out: Record<string, boolean> = {}
    for (const key of WORKBENCH_MENU_KEYS) {
      out[key] = workbenchMenuVisibility.value[key] !== false
    }
    return out
  })

  // 菜单渲染项（label 回退默认名，icon 查表；开关关闭的键剔除）——默认态恒 10 项、home 首位
  const workbenchMenuItems = computed<WorkbenchMenuItem[]>(() =>
    resolveMenuItems(workbenchMenuOrder.value, workbenchMenuLabels.value, workbenchMenuVisibility.value)
  )

  // 全量菜单项（不受开关过滤）：设置弹窗「工作台菜单」列表渲染用——开关关闭的行仍保留，
  // 否则关闭后该行消失将无法重新开启
  const workbenchMenuAllItems = computed<WorkbenchMenuItem[]>(() =>
    resolveMenuItems(workbenchMenuOrder.value, workbenchMenuLabels.value)
  )

  return {
    dialogSizes,
    buttonOpacity,
    bgOpacity,
    workbenchMenuOrder,
    workbenchMenuLabels,
    workbenchMenuVisibility,
    workbenchMenuEnabled,
    workbenchMenuItems,
    workbenchMenuAllItems,
    workbenchCity,
    workbenchSidebarCollapsed,
    businessActiveSection,
    navFiltersExpanded,
    viewMode,
    navSortMode,
    scrollbarMode,
    sidebarWidths,
    businessMenuOrder,
    blogAdminMenuOrder,
    workbenchPageName,
    workbenchPageVisible,
    businessPageName,
    businessPageVisible,
    studentPageName,
    studentPageVisible,
    teacherPageName,
    teacherPageVisible,
    smartPageName,
    smartPageVisible,
    workbenchPageIcon,
    businessPageIcon,
    studentPageIcon,
    teacherPageIcon,
    smartPageIcon,
    healthPageName,
    healthPageVisible,
    healthPageIcon,
    healthMenuOrder,
    healthMenuLabels,
    healthMenuVisibility,
    workbenchManageName,
    workbenchManageVisible,
    workbenchManageIcon,
    countdownButtonName,
    countdownButtonVisible,
    helpButtonName,
    helpButtonVisible,
    toolboxButtonName,
    toolboxButtonIcon,
    toolboxButtonVisible,
    toolboxButtonDisplayName,
    toolboxButtonShown,
    blogAdminPageName,
    blogAdminPageVisible,
    blogAdminPageIcon,
    blogAdminPageDisplayName,
    blogFrontPageName,
    blogFrontPageVisible,
    blogFrontPageIcon,
    blogFrontPageDisplayName,
    booksPageName,
    booksPageVisible,
    booksPageIcon,
    booksPageDisplayName,
    setBooksPageName,
    setBooksPageVisible,
    setBooksPageIcon,
    siteTitle,
    siteFavicon,
    workbenchPageDisplayName,
    businessPageDisplayName,
    studentPageDisplayName,
    teacherPageDisplayName,
    smartPageDisplayName,
    healthPageDisplayName,
    healthMenuItems,
    workbenchManageDisplayName,
    countdownButtonDisplayName,
    helpButtonDisplayName,
    desktopNotifyEnabled,
    countdownPopupEnabled,
    // 水印
    watermarkEnabled,
    watermarkType,
    watermarkText,
    watermarkImage,
    watermarkMode,
    watermarkOpacity,
    watermarkFontSize,
    watermarkRotate,
    watermarkGapX,
    watermarkGapY,
    setWatermarkEnabled,
    setWatermarkType,
    setWatermarkText,
    setWatermarkImage,
    setWatermarkMode,
    setWatermarkOpacity,
    setWatermarkFontSize,
    setWatermarkRotate,
    setWatermarkGapX,
    setWatermarkGapY,
    resetWatermark,
    reminderEmailEnabled,
    reminderEmailTo,
    reminderEmailServiceId,
    reminderEmailTemplateId,
    reminderEmailPublicKey,
    cloudSyncEnabled,
    cloudSyncUrl,
    cloudSyncUsername,
    cloudSyncPassword,
    cloudSyncInterval,
    cloudSyncSilentThreshold,
    cloudSyncAutoPush,
    cloudSyncChannel,
    cloudSyncFeishuAppId,
    cloudSyncFeishuAppSecret,
    cloudSyncFeishuDatasourceUrl,
    homeCardLayout,
    workbenchPanelViewModes,
    initSettings,
    applySettings,
    setDialogSize,
    setButtonOpacity,
    setBgOpacity,
    setWorkbenchCity,
    setWorkbenchSidebarCollapsed,
    businessSidebarCollapsed,
    setBusinessSidebarCollapsed,
    setBusinessActiveSection,
    setWorkbenchMenuVisibility,
    isWorkbenchMenuEnabled,
    setNavFiltersExpanded,
    setViewMode,
    setNavSortMode,
    setScrollbarMode,
    setWorkbenchPageName,
    setWorkbenchPageVisible,
    setBusinessPageName,
    setBusinessPageVisible,
    setStudentPageName,
    setStudentPageVisible,
    setTeacherPageName,
    setTeacherPageVisible,
    setSmartPageName,
    setSmartPageVisible,
    setWorkbenchPageIcon,
    setBusinessPageIcon,
    setStudentPageIcon,
    setTeacherPageIcon,
    setSmartPageIcon,
    setHealthPageName,
    setHealthPageVisible,
    setHealthPageIcon,
    setHealthMenu,
    resetHealthMenu,
    setWorkbenchManageName,
    setWorkbenchManageVisible,
    setWorkbenchManageIcon,
    setCountdownButtonName,
    setCountdownButtonVisible,
    setHelpButtonName,
    setHelpButtonVisible,
    setToolboxButtonName,
    setToolboxButtonIcon,
    setToolboxButtonVisible,
    setBlogAdminPageName,
    setBlogAdminPageVisible,
    setBlogAdminPageIcon,
    setBlogFrontPageName,
    setBlogFrontPageVisible,
    setBlogFrontPageIcon,
    initSiteMeta,
    applySiteMeta,
    setSiteTitle,
    setSiteFavicon,
    setDesktopNotifyEnabled,
    setCountdownPopupEnabled,
    setReminderEmailEnabled,
    setReminderEmailTo,
    setReminderEmailServiceId,
    setReminderEmailTemplateId,
    setReminderEmailPublicKey,
    setCloudSyncEnabled,
    setCloudSyncUrl,
    setCloudSyncUsername,
    setCloudSyncPassword,
    setCloudSyncInterval,
    setCloudSyncSilentThreshold,
    setCloudSyncAutoPush,
    setCloudSyncChannel,
    setCloudSyncFeishuAppId,
    setCloudSyncFeishuAppSecret,
    setCloudSyncFeishuDatasourceUrl,
    setHomeCardLayout,
    resetHomeCardLayout,
    getPanelViewMode,
    setPanelViewMode,
    resetDefaults,
    moveWorkbenchMenuItem,
    renameWorkbenchMenuItem,
    resetWorkbenchMenu,
    setSidebarWidth,
    reorderBusinessMenu,
    reorderBlogAdminMenu,
    reorderWorkbenchMenu,
    reorderHealthMenu
  }
})
