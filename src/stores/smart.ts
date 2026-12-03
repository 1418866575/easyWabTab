import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { markDirty } from '@/composables/useCloudSync'
import { getPref, setPref } from '@/composables/useNavPrefs'
import {
  activeSmart,
  buildEnvelope,
  calcSmartStats,
  gcSmartTombstones,
  makeSmartId,
  markSmartDeleted,
  normalizePrompts,
  normalizeSkills,
  normalizeWorkflows,
  parseVariables,
  planImport,
  applyImport,
  SMART_PROMPT_KIND,
  SMART_PROMPT_IMAGES_MAX,
  SMART_WORKFLOW_KIND,
  UNCATEGORIZED,
  UNCATEGORIZED as UNCATEGORIZED_SKILL
} from '@/composables/smartCore'
import {
  addCategory,
  collectCategories,
  countByCategory,
  defaultMenuData,
  mergeDefaultCategories,
  moveMenu,
  canHideMenu,
  normalizeCategories,
  normalizeMenuData,
  removeCategory,
  renameCategory,
  reorderCategories,
  reorderMenu,
  resolveMenu,
  setMenuLabel,
  SMART_PROMPT_DEFAULT_CATEGORIES,
  toggleMenuHidden,
  visibleMenu,
  type CategoryResult,
  type SmartMenuData
} from '@/composables/smartSettingsCore'
import { markSmartExplicitDelete } from '@/composables/smartSyncGuard'
import {
  PLATFORM_ACCOUNT_MAX,
  PLATFORM_GROUP_MAX,
  PLATFORM_NAME_MAX,
  PLATFORM_NOTE_MAX,
  PLATFORM_PLAN_MAX,
  PLATFORM_UNGROUPED,
  defaultAiPlatforms,
  mergeDefaultPlatforms,
  nextOrder,
  normalizeAiPlatforms
} from '@/composables/aiPlatformsCore'
import type { AiPlatform, SmartEnvelope, SmartImportPreview, SmartPrompt, SmartSkill, SmartWorkflow } from '@/types'

const SKILLS_KEY = 'smart-skills'
const PROMPTS_KEY = 'smart-prompts'
const WORKFLOWS_KEY = 'smart-workflows'
/** 左侧菜单配置（顺序 / 改名 / 隐藏） */
const MENU_KEY = 'smart-menu'
/** 自定义技能分类（允许存在还没有技能挂上去的空分类） */
const CATEGORIES_KEY = 'smart-skill-categories'
/** 默认分类是否已播种（'1' = 已播种）。播种后默认分类归用户自己管，删掉不会再被塞回来 */
const CATEGORIES_SEEDED_KEY = 'smart-skill-categories-seeded'
/** 自定义工作流分类（允许存在还没有工作流挂上去的空分类） */
const WORKFLOW_CATEGORIES_KEY = 'smart-workflow-categories'
/** AI 平台入口（只存链接与标识，不存密码/密钥；按 id 参与云合并） */
const PLATFORMS_KEY = 'smart-ai-platforms'

/** 读取并归一化（解析失败降级为空数组，绝不抛错阻断页面） */
function loadList<T>(key: string, normalize: (raw: unknown) => T[]): T[] {
  const raw = getPref(key)
  if (!raw) return []
  try {
    return normalize(JSON.parse(raw))
  } catch {
    console.warn(`[smart] ${key} 解析失败，降级为空列表`)
    return []
  }
}

function save(key: string, value: unknown): void {
  setPref(key, JSON.stringify(value))
  markDirty()
}

/**
 * 已创建 store 的计数补写入口（main.ts 在 pagehide 时调用）。
 * 不直接 `useSmartStore()` 是为了避免「从没进过智能工作台」的会话在 pagehide
 * 时仅因为补写就实例化 store（那会连带触发默认分类播种等副作用）。
 */
let usageFlusher: (() => void) | null = null

/** 若 smart store 已创建，立即把挂起的使用计数落盘；未创建则无操作 */
export function flushSmartUsageIfCreated(): void {
  usageFlusher?.()
}

export const useSmartStore = defineStore('smart', () => {
  const skills = ref<SmartSkill[]>(loadList(SKILLS_KEY, normalizeSkills))
  const prompts = ref<SmartPrompt[]>(loadList(PROMPTS_KEY, normalizePrompts))
  const workflows = ref<SmartWorkflow[]>(loadList(WORKFLOWS_KEY, normalizeWorkflows))

  /**
   * 墓碑语义：`skills/prompts/workflows` 三个 ref 是**全量数组**（含墓碑），
   * 它们负责落库与随信封上云；对外暴露的 store 字段是下面的 activeXxx（已剔除墓碑）。
   *
   * ⚠ 顺序不可颠倒：合并 / 落库用全量，展示用 active —— 先过滤再合并等于把删除状态丢掉。
   */
  const activeSkills = computed(() => activeSmart(skills.value))
  const activePrompts = computed(() => activeSmart(prompts.value))
  const activeWorkflows = computed(() => activeSmart(workflows.value))

  /**
   * 本次会话内是否发生过**用户显式删除** —— 状态放在 smartSyncGuard 里共享
   * （云同步的退化拦截要读它，但 useCloudSync 不能反向静态 import store，否则循环依赖）。
   */

  // ==================== 使用计数落盘（防写放大）====================
  /**
   * touchX 只写本地 IDB，**不 markDirty、不触发云推送**：
   *   1) 计数不推进 updatedAt，云端按记录取新时本来就会被对端整条覆盖，同步意义有限；
   *   2) 每次复制都 markDirty 会让 1.5s 后整包 smart.json（含 base64 资源，可达数 MB）重传一次。
   * 连续点击用 2s 防抖合并成一次写入。
   */
  let usageTimer: ReturnType<typeof setTimeout> | null = null
  const usageDirty = { skills: false, prompts: false, workflows: false, platforms: false }

  function persistUsageSoon(kind: 'skills' | 'prompts' | 'workflows' | 'platforms'): void {
    usageDirty[kind] = true
    if (usageTimer) return
    usageTimer = setTimeout(() => {
      usageTimer = null
      if (usageDirty.skills) setPref(SKILLS_KEY, JSON.stringify(skills.value))
      if (usageDirty.prompts) setPref(PROMPTS_KEY, JSON.stringify(prompts.value))
      if (usageDirty.workflows) setPref(WORKFLOWS_KEY, JSON.stringify(workflows.value))
      if (usageDirty.platforms) setPref(PLATFORMS_KEY, JSON.stringify(platformsAll.value))
      usageDirty.skills = false
      usageDirty.prompts = false
      usageDirty.workflows = false
      usageDirty.platforms = false
    }, 2000)
  }

  /** 立即落盘挂起的计数（页面隐藏 / 卸载时可调用，避免丢最后几次计数） */
  function flushUsageCounters(): void {
    if (!usageTimer) return
    clearTimeout(usageTimer)
    usageTimer = null
    if (usageDirty.skills) setPref(SKILLS_KEY, JSON.stringify(skills.value))
    if (usageDirty.prompts) setPref(PROMPTS_KEY, JSON.stringify(prompts.value))
    if (usageDirty.workflows) setPref(WORKFLOWS_KEY, JSON.stringify(workflows.value))
    if (usageDirty.platforms) setPref(PLATFORMS_KEY, JSON.stringify(platformsAll.value))
    usageDirty.skills = false
    usageDirty.prompts = false
    usageDirty.workflows = false
    usageDirty.platforms = false
  }
  usageFlusher = flushUsageCounters

  /**
   * 墓碑 GC：物理清除超过保留期（7 天）的墓碑；必须在墓碑已推送上云之后调用。
   * 返回 Promise 与其他 store 的 gcTombstones 契约一致（useCloudSync.runTombstoneGc 统一 await）。
   */
  async function gcTombstones(): Promise<number> {
    const now = Date.now()
    let purged = 0
    const s = gcSmartTombstones(skills.value, now)
    if (s.purged) {
      purged += s.purged
      skills.value = s.kept
      persistSkills()
    }
    const p = gcSmartTombstones(prompts.value, now)
    if (p.purged) {
      purged += p.purged
      prompts.value = p.kept
      persistPrompts()
    }
    const w = gcSmartTombstones(workflows.value, now)
    if (w.purged) {
      purged += w.purged
      workflows.value = w.kept
      persistWorkflows()
    }
    const pl = gcSmartTombstones(platformsAll.value, now)
    if (pl.purged) {
      purged += pl.purged
      platformsAll.value = pl.kept
      persistPlatforms()
    }
    return purged
  }


  // ==================== AI 平台入口 ====================

  /**
   * 全量数组（含墓碑）：落库与云合并都用它；对外暴露的 platforms 是剔除墓碑后的展示视图。
   * ⚠ 顺序不可颠倒：合并（含墓碑）→ 落库 → 再 activeSmart() 过滤展示。
   */
  const platformsAll = ref<AiPlatform[]>(loadPlatforms())

  /**
   * 首次读取：键不存在 → 播种预置 10 家并落库（戳固定为 PLATFORM_SEED_AT=1）。
   * 解析失败 → 只在内存回落默认值、**不落盘**（避免把损坏数据覆盖成默认值，等云拉取或用户编辑）。
   */
  function loadPlatforms(): AiPlatform[] {
    const raw = getPref(PLATFORMS_KEY)
    if (raw === null) {
      const seeded = defaultAiPlatforms()
      save(PLATFORMS_KEY, seeded)
      return seeded
    }
    try {
      return normalizeAiPlatforms(JSON.parse(raw))
    } catch {
      console.warn('[smart] AI 平台列表解析失败，内存回落默认值（不落盘）')
      return defaultAiPlatforms()
    }
  }

  const platforms = computed(() => activeSmart(platformsAll.value))

  function persistPlatforms(): void {
    save(PLATFORMS_KEY, platformsAll.value)
  }

  async function reloadPlatforms(): Promise<void> {
    platformsAll.value = loadPlatforms()
  }

  /** 按 code point 截断，避免中文/emoji 被切断 */
  function clampText(text: string, max: number): string {
    const chars = [...text]
    return chars.length > max ? chars.slice(0, max).join('') : text
  }

  function addPlatform(input: Partial<AiPlatform>): string | null {
    const id = typeof input.id === 'string' && input.id ? input.id : makeSmartId('ai')
    const now = Date.now()
    const name = clampText(String(input.name ?? '').trim(), PLATFORM_NAME_MAX)
    if (!name) return null
    platformsAll.value.push({
      id,
      name,
      url: String(input.url ?? '').trim(),
      group: clampText(String(input.group ?? '').trim(), PLATFORM_GROUP_MAX) || PLATFORM_UNGROUPED,
      icon: String(input.icon ?? '').trim(),
      accountLabel: clampText(String(input.accountLabel ?? '').trim(), PLATFORM_ACCOUNT_MAX),
      plan: clampText(String(input.plan ?? '').trim(), PLATFORM_PLAN_MAX),
      note: clampText(String(input.note ?? '').trim(), PLATFORM_NOTE_MAX),
      pinned: input.pinned === true,
      isFavorite: input.isFavorite === true,
      order: nextOrder(platformsAll.value),
      usageCount: 0,
      lastOpenedAt: null,
      createdAt: now,
      updatedAt: now
    })
    persistPlatforms()
    return id
  }

  /** 编辑：推进 ver + updatedAt（与 updateSkill 同理，否则会被对端墓碑判旧而丢失） */
  function updatePlatform(id: string, input: Partial<AiPlatform>): boolean {
    const i = platformsAll.value.findIndex(p => p.id === id)
    if (i === -1) return false
    const prev = platformsAll.value[i]
    const next: AiPlatform = {
      ...prev,
      ...(input.name !== undefined ? { name: clampText(input.name.trim(), PLATFORM_NAME_MAX) } : {}),
      ...(input.url !== undefined ? { url: input.url.trim() } : {}),
      ...(input.group !== undefined
        ? { group: clampText(input.group.trim(), PLATFORM_GROUP_MAX) || PLATFORM_UNGROUPED }
        : {}),
      ...(input.icon !== undefined ? { icon: input.icon.trim() } : {}),
      ...(input.accountLabel !== undefined
        ? { accountLabel: clampText(input.accountLabel.trim(), PLATFORM_ACCOUNT_MAX) }
        : {}),
      ...(input.plan !== undefined ? { plan: clampText(input.plan.trim(), PLATFORM_PLAN_MAX) } : {}),
      ...(input.note !== undefined ? { note: clampText(input.note.trim(), PLATFORM_NOTE_MAX) } : {}),
      ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
      ...(input.isFavorite !== undefined ? { isFavorite: input.isFavorite } : {}),
      ver: (prev.ver ?? 0) + 1,
      updatedAt: Date.now()
    }
    platformsAll.value[i] = next
    persistPlatforms()
    return true
  }

  /**
   * 删除 = 写墓碑（保留记录 + ver 前进），**不物理移除**，否则对端并集会把这条当新增补回来。
   * ⚠ 刻意不调用 markSmartExplicitDelete()：那是「三库退化拦截」的放行阀，
   *   删一个平台不该顺带解除技能库的清空保护。
   */
  function deletePlatform(id: string): boolean {
    const i = platformsAll.value.findIndex(p => p.id === id)
    if (i === -1 || platformsAll.value[i].deletedAt) return false
    platformsAll.value[i] = markSmartDeleted(platformsAll.value[i])
    persistPlatforms()
    return true
  }

  function togglePlatformPinned(id: string): void {
    const p = platformsAll.value.find(x => x.id === id)
    if (!p) return
    updatePlatform(id, { pinned: !p.pinned })
  }

  function togglePlatformFavorite(id: string): void {
    const p = platformsAll.value.find(x => x.id === id)
    if (!p) return
    updatePlatform(id, { isFavorite: !p.isFavorite })
  }

  /** 重排：按传入 id 顺序整体重编号（0..n-1），未列出的保持相对顺序落在末尾 */
  function reorderPlatforms(orderedIds: string[]): void {
    const rank = new Map(orderedIds.map((id, i) => [id, i]))
    const sorted = [...platformsAll.value].sort((a, b) => {
      const ra = rank.get(a.id)
      const rb = rank.get(b.id)
      if (ra === undefined && rb === undefined) return a.order - b.order
      if (ra === undefined) return 1
      if (rb === undefined) return -1
      return ra - rb
    })
    sorted.forEach((p, i) => {
      p.order = i
    })
    platformsAll.value = sorted
    persistPlatforms()
  }

  /** 恢复预置：只补缺失的 builtinKey，跳过仍有墓碑的记录（不会立刻复活） */
  function restoreDefaultPlatforms(): number {
    const before = platformsAll.value.length
    platformsAll.value = mergeDefaultPlatforms(platformsAll.value)
    const added = platformsAll.value.length - before
    if (added > 0) persistPlatforms()
    return added
  }

  /**
   * 打开即计数：只改本机痕迹，**不推进 ver/updatedAt、不 markDirty**，2s 防抖落盘。
   * 理由同 touchSkill：每次点击都推 smart.json 会让含 base64 的技能包整包重传。
   */
  function reportPlatformOpened(id: string): void {
    const p = platformsAll.value.find(x => x.id === id)
    if (!p) return
    p.usageCount += 1
    p.lastOpenedAt = Date.now()
    persistUsageSoon('platforms')
  }

  // ==================== 左侧菜单配置 ====================

  const menu = ref<SmartMenuData>(loadMenu())

  function loadMenu(): SmartMenuData {
    const raw = getPref(MENU_KEY)
    if (!raw) return defaultMenuData()
    try {
      return normalizeMenuData(JSON.parse(raw))
    } catch {
      console.warn('[smart] 菜单配置解析失败，回落默认菜单')
      return defaultMenuData()
    }
  }

  function persistMenu(): void {
    save(MENU_KEY, menu.value)
  }

  /** 云同步拉取后调用：用 IDB 最新值覆盖内存 */
  async function reloadMenu(): Promise<void> {
    menu.value = loadMenu()
  }

  /** 渲染用菜单项（含隐藏项，隐藏项在设置里可再打开） */
  const menuItems = computed(() => resolveMenu(menu.value))
  /** 侧边栏只渲染可见项 */
  const visibleMenuItems = computed(() => visibleMenu(menu.value))

  function onMoveMenu(key: string, dir: 'up' | 'down'): void {
    menu.value = moveMenu(menu.value, key, dir)
    persistMenu()
  }

  /** 拖拽换位（下标为完整菜单顺序的下标，隐藏项也参与排序） */
  function onReorderMenu(fromIndex: number, toIndex: number): void {
    menu.value = reorderMenu(menu.value, fromIndex, toIndex)
    persistMenu()
  }

  /**
   * 侧栏就地拖拽：按 key 换位（供 SmartView 使用）。
   * 侧栏只渲染可见项，但顺序数组里还夹着隐藏项，所以这里先把 key 映射回完整顺序的下标，
   * 再复用 onReorderMenu —— 保证隐藏项不会因为可视下标错位而被甩到别处。
   */
  function onReorderMenuByKey(fromKey: string, toKey: string): void {
    if (fromKey === toKey) return
    const order = menu.value.order
    const fromIndex = order.indexOf(fromKey)
    const toIndex = order.indexOf(toKey)
    if (fromIndex < 0 || toIndex < 0) return
    onReorderMenu(fromIndex, toIndex)
  }

  function onRenameMenu(key: string, label: string): void {
    menu.value = setMenuLabel(menu.value, key, label)
    persistMenu()
  }

  /**
   * 切换显示 / 隐藏。
   * 可见项只剩 1 个时拒绝继续隐藏（否则侧边栏空了、页面无处可去），返回是否真的生效。
   */
  function onToggleMenuHidden(key: string): boolean {
    if (!canHideMenu(menu.value, key)) return false
    menu.value = toggleMenuHidden(menu.value, key)
    persistMenu()
    return true
  }

  function resetMenu(): void {
    menu.value = defaultMenuData()
    persistMenu()
  }

  // ==================== 技能分类 ====================

  const customCategories = ref<string[]>(loadCategoriesWithDefaults())

  function loadCategories(): string[] {
    const raw = getPref(CATEGORIES_KEY)
    if (!raw) return []
    try {
      return normalizeCategories(JSON.parse(raw))
    } catch {
      console.warn('[smart] 分类配置解析失败，回落空列表')
      return []
    }
  }

  /**
   * 默认分类播种（只做一次）：首次使用或本次升级时把 SMART_SKILL_DEFAULT_CATEGORIES 补进列表，
   * 随后打上标记。播种完成后，默认分类就和用户自建分类一样可删可改名，不会在下次打开时复活。
   */
  function loadCategoriesWithDefaults(): string[] {
    const cur = loadCategories()
    if (getPref(CATEGORIES_SEEDED_KEY) === '1') return cur
    const merged = mergeDefaultCategories(cur)
    if (merged.length !== cur.length) save(CATEGORIES_KEY, merged)
    setPref(CATEGORIES_SEEDED_KEY, '1')
    markDirty()
    return merged
  }

  function persistCategories(): void {
    save(CATEGORIES_KEY, customCategories.value)
  }

  async function reloadCategories(): Promise<void> {
    customCategories.value = loadCategories()
  }

  /** 设置页展示的分类：自定义分类 ∪ 技能上实际用到的分类 */
  const allSkillCategories = computed(() =>
    collectCategories(customCategories.value, activeSkills.value.map(s => s.category))
  )

  /** 每个分类下的技能数量 */
  const skillCountByCategory = computed(() => countByCategory(activeSkills.value.map(s => s.category)))

  function onAddCategory(name: string): CategoryResult {
    const r = addCategory(customCategories.value, name)
    if (r.ok) {
      customCategories.value = r.list
      persistCategories()
    }
    return r
  }

  function onRenameCategory(oldName: string, newName: string): CategoryResult {
    const r = renameCategory(allSkillCategories.value, oldName, newName)
    if (!r.ok) return r
    // 改名要落到两处：自定义分类列表 + 已有技能的 category 字段
    customCategories.value = r.list
    persistCategories()
    const changed = skills.value.some(s => s.category === oldName)
    if (changed) {
      const now = Date.now()
      skills.value = skills.value.map(s => (s.category === oldName ? { ...s, category: newName, updatedAt: now } : s))
      persistSkills()
    }
    return r
  }

  /** 删除分类：该分类下的技能回落「未分类」，同时从自定义列表移除 */
  function onDeleteCategory(name: string): number {
    const now = Date.now()
    let moved = 0
    skills.value = skills.value.map(s => {
      if (s.category !== name) return s
      moved++
      return { ...s, category: UNCATEGORIZED_SKILL, updatedAt: now }
    })
    if (moved) persistSkills()
    customCategories.value = removeCategory(customCategories.value, name)
    persistCategories()
    return moved
  }

  /** 把技能加入某个分类（设置页的「添加技能」） */
  function onAssignSkillToCategory(skillId: string, category: string): void {
    const target = String(category ?? '').trim() || UNCATEGORIZED_SKILL
    const now = Date.now()
    let changed = false
    skills.value = skills.value.map(s => {
      if (s.id !== skillId || s.category === target) return s
      changed = true
      return { ...s, category: target, updatedAt: now }
    })
    if (changed) persistSkills()
  }

  /** 把技能移出某个分类（设置页的「移除」）：回落「未分类」 */
  function onRemoveSkillFromCategory(skillId: string): void {
    onAssignSkillToCategory(skillId, UNCATEGORIZED_SKILL)
  }

  // ==================== 工作流分类 ====================

  const workflowCustomCategories = ref<string[]>(loadWorkflowCategories())

  function loadWorkflowCategories(): string[] {
    const raw = getPref(WORKFLOW_CATEGORIES_KEY)
    if (!raw) return []
    try {
      return normalizeCategories(JSON.parse(raw))
    } catch {
      console.warn('[smart] 工作流分类配置解析失败，回落空列表')
      return []
    }
  }

  function persistWorkflowCategories(): void {
    save(WORKFLOW_CATEGORIES_KEY, workflowCustomCategories.value)
  }

  async function reloadWorkflowCategories(): Promise<void> {
    workflowCustomCategories.value = loadWorkflowCategories()
  }

  /** 设置页展示的分类：自定义分类 ∪ 工作流上实际用到的分类 */
  const allWorkflowCategories = computed(() =>
    collectCategories(workflowCustomCategories.value, activeWorkflows.value.map(w => w.category))
  )

  /** 每个分类下的工作流数量 */
  const workflowCountByCategory = computed(() => countByCategory(activeWorkflows.value.map(w => w.category)))

  function onAddWorkflowCategory(name: string): CategoryResult {
    const r = addCategory(workflowCustomCategories.value, name)
    if (r.ok) {
      workflowCustomCategories.value = r.list
      persistWorkflowCategories()
    }
    return r
  }

  function onRenameWorkflowCategory(oldName: string, newName: string): CategoryResult {
    const r = renameCategory(allWorkflowCategories.value, oldName, newName)
    if (!r.ok) return r
    // 改名要落到两处：自定义分类列表 + 已有工作流的 category 字段
    workflowCustomCategories.value = r.list
    persistWorkflowCategories()
    const changed = workflows.value.some(w => w.category === oldName)
    if (changed) {
      const now = Date.now()
      workflows.value = workflows.value.map(w => (w.category === oldName ? { ...w, category: newName, updatedAt: now } : w))
      persistWorkflows()
    }
    return r
  }

  /** 删除分类：该分类下的工作流回落「未分类」，同时从自定义列表移除 */
  function onDeleteWorkflowCategory(name: string): number {
    const now = Date.now()
    let moved = 0
    workflows.value = workflows.value.map(w => {
      if (w.category !== name) return w
      moved++
      return { ...w, category: UNCATEGORIZED, updatedAt: now }
    })
    if (moved) persistWorkflows()
    workflowCustomCategories.value = removeCategory(workflowCustomCategories.value, name)
    persistWorkflowCategories()
    return moved
  }

  /** 把工作流归入某个分类（设置页的「添加工作流」） */
  function onAssignWorkflowToCategory(workflowId: string, category: string): void {
    const target = String(category ?? '').trim() || UNCATEGORIZED
    const now = Date.now()
    let changed = false
    workflows.value = workflows.value.map(w => {
      if (w.id !== workflowId || w.category === target) return w
      changed = true
      return { ...w, category: target, updatedAt: now }
    })
    if (changed) persistWorkflows()
  }

  /** 把工作流移出某个分类（设置页的「移除」）：回落「未分类」 */
  function onRemoveWorkflowFromCategory(workflowId: string): void {
    onAssignWorkflowToCategory(workflowId, UNCATEGORIZED)
  }

  // ==================== 提示词分类 ====================
  // 与「技能分类」同构：自定义分类列表 ∪ 提示词上实际用到的分类（collectCategories），
  // 新增 / 重命名 / 删除；重命名同步更新该分类下的提示词，删除把提示词回落「未分类」。
  // 排序（上移/下移）通过 reorderCategories 维护自定义列表顺序，promptCategories 仅作展示派生。

  const PROMPT_CATEGORIES_KEY = 'smart-prompt-categories'
  const PROMPT_CATEGORIES_SEEDED_KEY = 'smart-prompt-categories-seeded'

  const promptCustomCategories = ref<string[]>(loadPromptCategoriesWithDefaults())

  function loadPromptCategories(): string[] {
    const raw = getPref(PROMPT_CATEGORIES_KEY)
    if (!raw) return []
    try {
      return normalizeCategories(JSON.parse(raw))
    } catch {
      console.warn('[smart] 提示词分类配置解析失败，回落空列表')
      return []
    }
  }

  /**
   * 默认分类播种（只做一次）：首次使用或本次升级时把 SMART_PROMPT_DEFAULT_CATEGORIES 补进列表，
   * 随后打上标记。播种完成后，默认分类就和用户自建分类一样可删可改名，不会在下次打开时复活。
   */
  function loadPromptCategoriesWithDefaults(): string[] {
    const cur = loadPromptCategories()
    if (getPref(PROMPT_CATEGORIES_SEEDED_KEY) === '1') return cur
    const merged = mergeDefaultCategories(cur, SMART_PROMPT_DEFAULT_CATEGORIES)
    if (merged.length !== cur.length) save(PROMPT_CATEGORIES_KEY, merged)
    setPref(PROMPT_CATEGORIES_SEEDED_KEY, '1')
    markDirty()
    return merged
  }

  function persistPromptCategories(): void {
    save(PROMPT_CATEGORIES_KEY, promptCustomCategories.value)
  }

  async function reloadPromptCategories(): Promise<void> {
    promptCustomCategories.value = loadPromptCategories()
  }

  /** 设置页展示的分类：自定义分类 ∪ 提示词上实际用到的分类 */
  const allPromptCategories = computed(() =>
    collectCategories(promptCustomCategories.value, activePrompts.value.map(p => p.category))
  )

  /** 每个分类下的提示词数量 */
  const promptCountByCategory = computed(() => countByCategory(activePrompts.value.map(p => p.category)))

  function onAddPromptCategory(name: string): CategoryResult {
    const r = addCategory(promptCustomCategories.value, name)
    if (r.ok) {
      promptCustomCategories.value = r.list
      persistPromptCategories()
    }
    return r
  }

  function onRenamePromptCategory(oldName: string, newName: string): CategoryResult {
    const r = renameCategory(allPromptCategories.value, oldName, newName)
    if (!r.ok) return r
    // 改名要落到两处：自定义分类列表 + 已有提示词的 category 字段
    promptCustomCategories.value = r.list
    persistPromptCategories()
    const changed = prompts.value.some(p => p.category === oldName)
    if (changed) {
      const now = Date.now()
      prompts.value = prompts.value.map(p => (p.category === oldName ? { ...p, category: newName, updatedAt: now } : p))
      persistPrompts()
    }
    return r
  }

  /** 删除分类：该分类下的提示词回落「未分类」，同时从自定义列表移除 */
  function onDeletePromptCategory(name: string): number {
    const now = Date.now()
    let moved = 0
    prompts.value = prompts.value.map(p => {
      if (p.category !== name) return p
      moved++
      return { ...p, category: UNCATEGORIZED, updatedAt: now }
    })
    if (moved) persistPrompts()
    promptCustomCategories.value = removeCategory(promptCustomCategories.value, name)
    persistPromptCategories()
    return moved
  }

  /** 排序（上移/下移）：维护自定义分类列表顺序；边界处不动 */
  function onMovePromptCategory(name: string, dir: 'up' | 'down'): void {
    const i = promptCustomCategories.value.indexOf(name)
    if (i === -1) return
    const j = dir === 'up' ? i - 1 : i + 1
    if (j < 0 || j >= promptCustomCategories.value.length) return
    promptCustomCategories.value = reorderCategories(promptCustomCategories.value, i, j)
    persistPromptCategories()
  }

  // ==================== 派生视图 ====================

  /** 分类清单（技能） */
  const skillCategories = computed(() => allSkillCategories.value)

  /**
   * 分类清单（提示词）—— 与技能侧同构：自定义分类 ∪ 提示词上实际用到的分类。
   *
   * ⚠️ 不能退回「只从 prompts 派生」：那样设置里新建、但还没有提示词挂上去的分类
   * 会从筛选药丸和编辑弹框的分类下拉里消失，用户看不到自己刚建的分类（实测复现）。
   * 自定义分类在前（保持设置里的排序），提示词上额外出现的分类追加在后。
   */
  const promptCategories = computed(() => allPromptCategories.value)

  // 统计只算活记录：墓碑不该出现在「技能 N 个」「本月新增」里
  const stats = computed(() => calcSmartStats(activeSkills.value, activePrompts.value, activeWorkflows.value))

  // ==================== 技能 CRUD ====================

  function persistSkills(): void {
    save(SKILLS_KEY, skills.value)
  }

  /** 云同步拉取后调用：用 IDB 最新值覆盖内存（smart.json 信封会带 smart-skills） */
  async function reloadSkills(): Promise<void> {
    skills.value = loadList(SKILLS_KEY, normalizeSkills)
  }

  /**
   * 新增技能。
   * @returns 新技能 id；校验/重名失败返回 null（调用方负责提示，提示文案由 validateSkill 给出）
   */
  function addSkill(input: Partial<SmartSkill>): string | null {
    const id = input.id && typeof input.id === 'string' ? input.id : makeSmartId('sk')
    const now = Date.now()
    const skill: SmartSkill = {
      id,
      name: (input.name ?? '').trim(),
      description: (input.description ?? '').trim(),
      version: (input.version ?? '').trim() || '1.0.0',
      author: (input.author ?? '').trim(),
      category: (input.category ?? '').trim() || '未分类',
      tags: Array.isArray(input.tags) ? [...input.tags] : [],
      whenToUse: (input.whenToUse ?? '').trim(),
      tools: Array.isArray(input.tools) ? [...input.tools] : [],
      license: (input.license ?? '').trim(),
      github: (input.github ?? '').trim(),
      extra: input.extra && typeof input.extra === 'object' ? { ...input.extra } : {},
      body: input.body ?? '',
      resources: Array.isArray(input.resources) ? input.resources.map(r => ({ ...r })) : [],
      usageCount: 0,
      lastUsedAt: null,
      createdAt: now,
      updatedAt: now
    }
    skills.value.push(skill)
    persistSkills()
    return id
  }

  /** 更新技能（不存在则无操作，返回 false） */
  function updateSkill(id: string, input: Partial<SmartSkill>): boolean {
    const i = skills.value.findIndex(s => s.id === id)
    if (i === -1) return false
    const prev = skills.value[i]
    const next: SmartSkill = {
      ...prev,
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
      ...(input.category !== undefined ? { category: input.category.trim() || '未分类' } : {}),
      ...(input.tags !== undefined ? { tags: [...input.tags] } : {}),
      ...(input.version !== undefined ? { version: input.version.trim() || '1.0.0' } : {}),
      ...(input.author !== undefined ? { author: input.author.trim() } : {}),
      ...(input.whenToUse !== undefined ? { whenToUse: input.whenToUse.trim() } : {}),
      ...(input.tools !== undefined ? { tools: [...input.tools] } : {}),
      ...(input.license !== undefined ? { license: input.license.trim() } : {}),
      ...(input.github !== undefined ? { github: input.github.trim() } : {}),
      ...(input.extra !== undefined ? { extra: { ...input.extra } } : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.resources !== undefined ? { resources: input.resources.map(r => ({ ...r })) } : {}),
      // 变更要推进 Lamport 版本：否则对端已写墓碑(ver>=1)时，本地这次编辑(ver 0)会被判旧而丢失
      ver: (prev.ver ?? 0) + 1,
      updatedAt: Date.now()
    }
    skills.value[i] = next
    persistSkills()
    return true
  }

  /**
   * 删除技能 = 写墓碑（保留记录 + ver 前进），**不是**物理移除。
   * 物理移除会让对端的并集合并把这条当成"远端新增"补回来（删除复活）。
   * 墓碑 7 天后由 gcTombstones 物理清除。
   */
  function deleteSkill(id: string): boolean {
    const i = skills.value.findIndex(s => s.id === id)
    if (i === -1 || skills.value[i].deletedAt) return false
    skills.value[i] = markSmartDeleted(skills.value[i])
    markSmartExplicitDelete()
    persistSkills()
    return true
  }

  /** 克隆技能：名称追加「（副本）」，使用计数归零 */
  function cloneSkill(id: string): string | null {
    const src = skills.value.find(s => s.id === id)
    if (!src) return null
    let name = `${src.name}（副本）`
    let n = 2
    while (skills.value.some(s => s.name === name)) {
      name = `${src.name}（副本${n}）`
      n++
    }
    return addSkill({ ...src, id: undefined, name, usageCount: 0, lastUsedAt: null })
  }

  /** 记录一次使用（复制/填充后调用）；只本地落盘，不触发云推送（见 persistUsageSoon 说明） */
  function touchSkill(id: string): void {
    const s = skills.value.find(x => x.id === id)
    if (!s) return
    s.usageCount += 1
    s.lastUsedAt = Date.now()
    persistUsageSoon('skills')
  }

  /** 收藏 / 取消收藏（与 toggleFavorite(提示词) 同口径；字段只进记录不写 skill.md） */
  function toggleSkillFavorite(id: string): void {
    const s = skills.value.find(x => x.id === id)
    if (!s) return
    s.isFavorite = !s.isFavorite
    persistSkills()
  }

  // ==================== 提示词 CRUD ====================

  function persistPrompts(): void {
    save(PROMPTS_KEY, prompts.value)
  }

  /** 云同步拉取后调用：用 IDB 最新值覆盖内存（smart.json 信封会带 smart-prompts） */
  async function reloadPrompts(): Promise<void> {
    prompts.value = loadList(PROMPTS_KEY, normalizePrompts)
  }

  function addPrompt(input: Partial<SmartPrompt>): string | null {
    const id = input.id && typeof input.id === 'string' ? input.id : makeSmartId('pm')
    const now = Date.now()
    const content = input.content ?? ''
    const prompt: SmartPrompt = {
      id,
      title: (input.title ?? '').trim(),
      category: input.category?.trim() || '未分类',
      tags: Array.isArray(input.tags) ? [...input.tags] : [],
      model: input.model?.trim() ?? '',
      content,
      // 变量恒由正文推导，保证与正文一致
      variables: parseVariables(content),
      // 参考图：透传已压缩的 dataURL 列表（按上限截断）
      images: Array.isArray(input.images)
        ? input.images.slice(0, SMART_PROMPT_IMAGES_MAX).map(img => ({ ...img }))
        : [],
      isFavorite: input.isFavorite === true,
      usageCount: 0,
      lastUsedAt: null,
      createdAt: now,
      updatedAt: now
    }
    prompts.value.push(prompt)
    persistPrompts()
    return id
  }

  function updatePrompt(id: string, input: Partial<SmartPrompt>): boolean {
    const i = prompts.value.findIndex(p => p.id === id)
    if (i === -1) return false
    const prev = prompts.value[i]
    const content = input.content !== undefined ? input.content : prev.content
    const next: SmartPrompt = {
      ...prev,
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.category !== undefined ? { category: input.category.trim() || '未分类' } : {}),
      ...(input.tags !== undefined ? { tags: [...input.tags] } : {}),
      ...(input.model !== undefined ? { model: input.model.trim() } : {}),
      ...(input.images !== undefined
        ? {
            images: Array.isArray(input.images)
              ? input.images.slice(0, SMART_PROMPT_IMAGES_MAX).map(img => ({ ...img }))
              : []
          }
        : {}),
      ...(input.isFavorite !== undefined ? { isFavorite: input.isFavorite } : {}),
      content,
      variables: parseVariables(content),
      // 变更要推进 Lamport 版本：否则对端已写墓碑(ver>=1)时，本地这次编辑(ver 0)会被判旧而丢失
      ver: (prev.ver ?? 0) + 1,
      updatedAt: Date.now()
    }
    prompts.value[i] = next
    persistPrompts()
    return true
  }

  /** 删除提示词 = 写墓碑（同 deleteSkill，理由见上） */
  function deletePrompt(id: string): boolean {
    const i = prompts.value.findIndex(p => p.id === id)
    if (i === -1 || prompts.value[i].deletedAt) return false
    prompts.value[i] = markSmartDeleted(prompts.value[i])
    markSmartExplicitDelete()
    persistPrompts()
    return true
  }

  function clonePrompt(id: string): string | null {
    const src = prompts.value.find(p => p.id === id)
    if (!src) return null
    let title = `${src.title}（副本）`
    let n = 2
    while (prompts.value.some(p => p.title === title)) {
      title = `${src.title}（副本${n}）`
      n++
    }
    return addPrompt({ ...src, id: undefined, title, usageCount: 0, lastUsedAt: null })
  }

  function toggleFavorite(id: string): void {
    const p = prompts.value.find(x => x.id === id)
    if (!p) return
    p.isFavorite = !p.isFavorite
    persistPrompts()
  }

  function touchPrompt(id: string): void {
    const p = prompts.value.find(x => x.id === id)
    if (!p) return
    p.usageCount += 1
    p.lastUsedAt = Date.now()
    persistUsageSoon('prompts')
  }

  // ==================== 工作流 CRUD ====================

  function persistWorkflows(): void {
    save(WORKFLOWS_KEY, workflows.value)
  }

  /** 云同步拉取后调用：用 IDB 最新值覆盖内存（smart.json 信封会带 smart-workflows） */
  async function reloadWorkflows(): Promise<void> {
    workflows.value = loadList(WORKFLOWS_KEY, normalizeWorkflows)
  }

  function addWorkflow(input: Partial<SmartWorkflow>): string | null {
    const id = input.id && typeof input.id === 'string' ? input.id : makeSmartId('wf')
    const now = Date.now()
    const wf: SmartWorkflow = {
      id,
      name: (input.name ?? '').trim(),
      description: (input.description ?? '').trim(),
      category: (input.category ?? '').trim() || UNCATEGORIZED,
      tags: Array.isArray(input.tags) ? [...input.tags] : [],
      author: (input.author ?? '').trim(),
      version: (input.version ?? '').trim() || '1.0.0',
      definition: input.definition ?? '',
      isFavorite: input.isFavorite === true,
      usageCount: 0,
      lastUsedAt: null,
      createdAt: now,
      updatedAt: now
    }
    workflows.value.push(wf)
    persistWorkflows()
    return id
  }

  function updateWorkflow(id: string, input: Partial<SmartWorkflow>): boolean {
    const i = workflows.value.findIndex(w => w.id === id)
    if (i === -1) return false
    const prev = workflows.value[i]
    const next: SmartWorkflow = {
      ...prev,
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
      ...(input.category !== undefined ? { category: input.category.trim() || UNCATEGORIZED } : {}),
      ...(input.tags !== undefined ? { tags: [...input.tags] } : {}),
      ...(input.author !== undefined ? { author: input.author.trim() } : {}),
      ...(input.version !== undefined ? { version: input.version.trim() || '1.0.0' } : {}),
      ...(input.definition !== undefined ? { definition: input.definition } : {}),
      ...(input.isFavorite !== undefined ? { isFavorite: input.isFavorite } : {}),
      // 变更要推进 Lamport 版本：否则对端已写墓碑(ver>=1)时，本地这次编辑(ver 0)会被判旧而丢失
      ver: (prev.ver ?? 0) + 1,
      updatedAt: Date.now()
    }
    workflows.value[i] = next
    persistWorkflows()
    return true
  }

  /** 删除工作流 = 写墓碑（批量删除也逐条走这里，语义与单条一致） */
  function deleteWorkflow(id: string): boolean {
    const i = workflows.value.findIndex(w => w.id === id)
    if (i === -1 || workflows.value[i].deletedAt) return false
    workflows.value[i] = markSmartDeleted(workflows.value[i])
    markSmartExplicitDelete()
    persistWorkflows()
    return true
  }

  function cloneWorkflow(id: string): string | null {
    const src = workflows.value.find(w => w.id === id)
    if (!src) return null
    let name = `${src.name}（副本）`
    let n = 2
    while (workflows.value.some(w => w.name === name)) {
      name = `${src.name}（副本${n}）`
      n++
    }
    return addWorkflow({ ...src, id: undefined, name, usageCount: 0, lastUsedAt: null })
  }

  function toggleWorkflowFavorite(id: string): void {
    const w = workflows.value.find(x => x.id === id)
    if (!w) return
    w.isFavorite = !w.isFavorite
    persistWorkflows()
  }

  function touchWorkflow(id: string): void {
    const w = workflows.value.find(x => x.id === id)
    if (!w) return
    w.usageCount += 1
    w.lastUsedAt = Date.now()
    persistUsageSoon('workflows')
  }

  // ==================== 导入导出 ====================

  // 技能不再提供 JSON 信封导出：技能 = 一个目录，统一走 zip（见 utils/skillPackage）。
  // 提示词没有目录形态，仍保留 JSON 信封导入导出。

  function exportPrompts(): SmartEnvelope<SmartPrompt> {
    return buildEnvelope(SMART_PROMPT_KIND, prompts.value)
  }

  /** 技能导入预览（解析与冲突计算均委托纯函数） */
  function previewSkillImport(items: SmartSkill[]): SmartImportPreview<SmartSkill> {
    return planImport(items, skills.value)
  }

  function previewPromptImport(items: SmartPrompt[]): SmartImportPreview<SmartPrompt> {
    return planImport(items, prompts.value)
  }

  /** 提交导入：合并为最终列表并落库，返回实际新增/更新数 */
  function commitSkillImport(plan: SmartImportPreview<SmartSkill>): { added: number; updated: number } {
    skills.value = applyImport(skills.value, plan)
    persistSkills()
    return { added: plan.added.length, updated: plan.updated.length }
  }

  function commitPromptImport(plan: SmartImportPreview<SmartPrompt>): { added: number; updated: number } {
    prompts.value = applyImport(prompts.value, plan)
    persistPrompts()
    return { added: plan.added.length, updated: plan.updated.length }
  }

  /** 整体替换（导入备份/恢复示例用） */
  function replaceSkills(list: SmartSkill[]): void {
    skills.value = normalizeSkills(list)
    persistSkills()
  }

  function replacePrompts(list: SmartPrompt[]): void {
    prompts.value = normalizePrompts(list)
    persistPrompts()
  }

  // ==================== 工作流导入导出 ====================

  function exportWorkflows(): SmartEnvelope<SmartWorkflow> {
    return buildEnvelope(SMART_WORKFLOW_KIND, workflows.value)
  }

  function previewWorkflowImport(items: SmartWorkflow[]): SmartImportPreview<SmartWorkflow> {
    return planImport(items, workflows.value)
  }

  function commitWorkflowImport(plan: SmartImportPreview<SmartWorkflow>): { added: number; updated: number } {
    workflows.value = applyImport(workflows.value, plan)
    persistWorkflows()
    return { added: plan.added.length, updated: plan.updated.length }
  }

  function replaceWorkflows(list: SmartWorkflow[]): void {
    workflows.value = normalizeWorkflows(list)
    persistWorkflows()
  }

  return {
    // 对外只暴露活记录：墓碑留在内部全量数组里参与合并与推送，不进任何 UI / 统计
    skills: activeSkills,
    prompts: activePrompts,
    workflows: activeWorkflows,
    skillCategories,
    promptCategories,
    stats,
    // 左侧菜单配置
    menu,
    menuItems,
    visibleMenuItems,
    reloadMenu,
    onMoveMenu,
    onReorderMenu,
    onReorderMenuByKey,
    onRenameMenu,
    onToggleMenuHidden,
    resetMenu,
    // 技能分类
    customCategories,
    allSkillCategories,
    skillCountByCategory,
    reloadCategories,
    onAddCategory,
    onRenameCategory,
    onDeleteCategory,
    onAssignSkillToCategory,
    onRemoveSkillFromCategory,
    // 工作流分类
    workflowCustomCategories,
    allWorkflowCategories,
    workflowCountByCategory,
    reloadWorkflowCategories,
    onAddWorkflowCategory,
    onRenameWorkflowCategory,
    onDeleteWorkflowCategory,
    onAssignWorkflowToCategory,
    onRemoveWorkflowFromCategory,
    // 提示词分类
    promptCustomCategories,
    allPromptCategories,
    promptCountByCategory,
    reloadPromptCategories,
    onAddPromptCategory,
    onRenamePromptCategory,
    onDeletePromptCategory,
    onMovePromptCategory,
    // 云同步回写
    reloadSkills,
    reloadPrompts,
    reloadWorkflows,
    addSkill,
    updateSkill,
    deleteSkill,
    cloneSkill,
    touchSkill,
    toggleSkillFavorite,
    gcTombstones,
    flushUsageCounters,
    addPrompt,
    updatePrompt,
    deletePrompt,
    clonePrompt,
    toggleFavorite,
    touchPrompt,
    addWorkflow,
    updateWorkflow,
    deleteWorkflow,
    cloneWorkflow,
    toggleWorkflowFavorite,
    touchWorkflow,
    exportPrompts,
    exportWorkflows,
    previewSkillImport,
    previewPromptImport,
    previewWorkflowImport,
    commitSkillImport,
    commitPromptImport,
    commitWorkflowImport,
    replaceSkills,
    replacePrompts,
    replaceWorkflows,
    // ===== AI 平台入口 =====
    platforms,
    reloadPlatforms,
    addPlatform,
    updatePlatform,
    deletePlatform,
    togglePlatformPinned,
    togglePlatformFavorite,
    reorderPlatforms,
    restoreDefaultPlatforms,
    reportPlatformOpened
  }
})
