<script setup lang="ts">
import BaseTabs from '@/components/common/BaseTabs.vue'
import { DIALOG_BTN } from '@/config/dialogText'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { showConfirm } from '@/utils/dialog'
import { usePasswordsStore } from '@/stores/passwords'
import type { PasswordSaveResult } from '@/stores/passwords'
import { useSitesStore } from '@/stores/sites'
import { useToast } from '@/composables/useToast'
import { getIconUrl } from '@/composables/useIconCache'
import type { PasswordEntry } from '@/types'
import Icon from '@/components/Icon.vue'
import WorkbenchFab from '@/components/workbench/WorkbenchFab.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'

/** 面板尺寸：沿用「设置 → 弹窗尺寸」写入的 CSS 变量（password），未配置时回退默认值 */
const PANEL_WIDTH = 'var(--dlg-w-wb-password, 520px)'
const PANEL_MAX_HEIGHT = 'var(--dlg-h-wb-password, 90dvh)'

const passwordsStore = usePasswordsStore()
const sitesStore = useSitesStore()
const toast = useToast()

// ===== 三态状态机 =====
// ① 无主密码 → 设置主密码；② 有主密码但未解锁 → 解锁；③ 已解锁 → 工具栏 + 列表 + 弹窗
const isNewSetup = ref(!passwordsStore.hasMasterPassword())

const masterPasswordInput = ref('')
const masterPasswordConfirm = ref('')
const authError = ref('')
const isUnlocking = ref(false)

async function handleSetupMasterPassword(): Promise<void> {
  if (masterPasswordInput.value !== masterPasswordConfirm.value) {
    authError.value = '两次输入的密码不一致'
    return
  }
  isUnlocking.value = true
  authError.value = ''
  try {
    await passwordsStore.setupMasterPassword(masterPasswordInput.value)
    isNewSetup.value = false
    masterPasswordInput.value = ''
    masterPasswordConfirm.value = ''
  } catch {
    authError.value = '设置失败，请重试'
  } finally {
    isUnlocking.value = false
  }
}

async function handleUnlock(): Promise<void> {
  isUnlocking.value = true
  authError.value = ''
  try {
    const success = await passwordsStore.unlock(masterPasswordInput.value)
    if (success) {
      masterPasswordInput.value = ''
    } else {
      authError.value = '密码错误'
    }
  } catch {
    authError.value = '解锁失败，请重试'
  } finally {
    isUnlocking.value = false
  }
}

function handleLock(): void {
  passwordsStore.lock()
  masterPasswordInput.value = ''
  masterPasswordConfirm.value = ''
  authError.value = ''
  cancelForm()
}

// ===== 重置密码（忘记主密码自救）=====
// 清空全部密码条目并清除主密码身份，之后回到「设置主密码」流程。
// 破坏性操作，二次确认后执行；已启用云同步时清空状态会同步到其他设备。
async function handleResetVault(): Promise<void> {
  if (
    !await showConfirm(
      '确定要重置密码吗？\n\n此操作将清空所有已保存的密码条目，并清除主密码。\n重置后需重新设置主密码，已保存的密码无法恢复。'
    )
  ) {
    return
  }
  // 先同步切换 UI 状态：重置会清空本地加密身份，界面应立即回到「设置主密码」，
  // 不等待（也不依赖）云端推送结果——否则云推送卡住/失败会让本应跳转的页面停在解锁界面（"重置后没刷新"）。
  isNewSetup.value = true
  masterPasswordInput.value = ''
  masterPasswordConfirm.value = ''
  authError.value = ''
  try {
    const result = await passwordsStore.resetVault()
    if (!result.saved) toast.warning('密码已重置，但本地存储清理失败，重设主密码即可覆盖')
    else if (result.synced) toast.success('密码已重置，已同步到云端')
    else if (result.cloudEnabled) toast.warning('密码已重置，但云同步失败，请稍后手动同步')
    else toast.success('密码已重置，所有密码条目已清空')
  } catch {
    // 本地加密身份已清空、界面已跳转；仅云端同步异常，提示用户稍后手动同步
    toast.error('重置完成，但云端同步异常，请稍后手动同步')
  }
}

// ===== P0-3：空闲自动锁定 =====
// 解锁后启动计时，任一用户活动（鼠标/键盘/触摸/滚动）重置计时；
// 超时（默认 5 分钟）且无操作则自动锁定，与加密身份体系配套提升安全性。
const IDLE_LOCK_MS = 5 * 60 * 1000
let idleTimer = 0
let lastActivityTs = 0
const IDLE_ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'] as const

function scheduleIdleLock(): void {
  window.clearTimeout(idleTimer)
  idleTimer = window.setTimeout(() => {
    if (passwordsStore.isUnlocked) handleLock()
  }, IDLE_LOCK_MS)
}

function onIdleActivity(): void {
  if (!passwordsStore.isUnlocked) return
  const now = Date.now()
  // 节流：连续活动每 >1s 才重置一次，避免 mousemove 高频抖动反复重建定时器
  if (now - lastActivityTs > 1000) {
    lastActivityTs = now
    scheduleIdleLock()
  }
}

function startIdleWatch(): void {
  lastActivityTs = Date.now()
  scheduleIdleLock()
  IDLE_ACTIVITY_EVENTS.forEach((e) =>
    window.addEventListener(e, onIdleActivity, { passive: true })
  )
}

function stopIdleWatch(): void {
  window.clearTimeout(idleTimer)
  idleTimer = 0
  IDLE_ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, onIdleActivity))
}

// ===== 搜索（按网站名称）+ 分类标签页（'' = 全部）=====
const searchQuery = ref('')
const activeCategoryId = ref('')

/** 分类按 sort 升序（undefined 视作 999 排末尾），标签页只显示 showInTabs !== false 的 */
const sortedCategories = computed(() =>
  [...passwordsStore.categories].sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999))
)
const tabCategories = computed(() => sortedCategories.value.filter(c => c.showInTabs !== false))
/** 分类标签页：全部 + 显示在页签里的分类 */
const catTabItems = computed(() => [
  { value: '', label: '全部', testid: 'pwd-cat-all' },
  ...tabCategories.value.map((c) => ({ value: c.id, label: c.name, testid: `pwd-cat-${c.id}` }))
])

function categoryName(id?: string): string {
  if (!id) return '未分类'
  return passwordsStore.categories.find(c => c.id === id)?.name ?? '未分类'
}

function selectCategory(id: string): void {
  activeCategoryId.value = id
}

const filteredPasswords = computed<PasswordEntry[]>(() => {
  let list = passwordsStore.passwords
  // 分类筛选：'' = 全部；其余按 categoryId 精确匹配（未分类条目 categoryId 为空 → 归入「未分类」时筛不到，
  // 这里只筛显式挂了该分类的条目，未分类项在「全部」里可见）
  if (activeCategoryId.value) {
    list = list.filter(p => (p.categoryId ?? '') === activeCategoryId.value)
  }
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return list
  return list.filter(p => (p.siteName ?? '').toLowerCase().includes(q))
})

// 列表全量渲染，不再分页；滚动由 .wb-content 页面级滚动承载

// ===== 新增/编辑弹窗（共用表单，四字段全部必填）=====
const showForm = ref(false)
const editingId = ref<string | null>(null)
const formSiteName = ref('')
const formUrl = ref('')
const formUsername = ref('')
const formPassword = ref('')
const formCategoryId = ref('')
const showFormPassword = ref(false)

// 站点关联下拉（从书签库匹配网站，选中自动带出名称 + URL）
const siteSearchQuery = ref('')
const showSiteDropdown = ref(false)

// 下拉 Teleport 到 body 后不再随 DOM 自动定位，改用 fixed + 输入框可视矩形定位：
// 这样脱离 BaseDialog .bd-body(overflow-y:auto) / .bd-panel(overflow:hidden) 的裁剪，选项不会被裁掉。
const siteInputWrapRef = ref<HTMLElement | null>(null)
const dropdownPos = ref({ top: 0, left: 0, width: 0 })
const dropdownStyle = computed(() => ({
  top: `${dropdownPos.value.top}px`,
  left: `${dropdownPos.value.left}px`,
  width: `${dropdownPos.value.width}px`
}))

/** 定位浮层：getBoundingClientRect 与 position:fixed 同为视口坐标系 */
function updateDropdownPos(): void {
  const el = siteInputWrapRef.value
  if (!el) return
  const r = el.getBoundingClientRect()
  dropdownPos.value = { top: r.bottom + 4, left: r.left, width: r.width }
}

const availableSites = computed(() => {
  const query = siteSearchQuery.value.toLowerCase()
  return sitesStore.sites
    .filter(site =>
      (site.name ?? '').toLowerCase().includes(query) ||
      (site.url ?? '').toLowerCase().includes(query)
    )
    .slice(0, 20)
})

function onSiteNameInput(): void {
  showSiteDropdown.value = true
  siteSearchQuery.value = formSiteName.value
  updateDropdownPos()
}

function onSiteNameFocus(): void {
  showSiteDropdown.value = true
  updateDropdownPos()
}

function onSiteNameBlur(): void {
  // 延迟关闭，让点击事件先触发
  setTimeout(() => {
    showSiteDropdown.value = false
  }, 200)
}

function selectSite(site: { name: string; url: string }): void {
  formSiteName.value = site.name
  formUrl.value = site.url
  showSiteDropdown.value = false
  siteSearchQuery.value = ''
}

// 列表内按 URL 匹配书签库图标（无匹配则回退 favicon 服务）
function getSiteIcon(url: string): string {
  return sitesStore.sites.find(s => s.url === url)?.icon || getIconUrl(url)
}

const isFormValid = computed(() => {
  return (
    formSiteName.value.trim() !== '' &&
    formUrl.value.trim() !== '' &&
    formUsername.value.trim() !== '' &&
    formPassword.value.trim() !== ''
  )
})

function startAdd(): void {
  editingId.value = null
  formSiteName.value = ''
  formUrl.value = ''
  formUsername.value = ''
  formPassword.value = ''
  // 新增默认落在当前标签页分类下（在「全部」页新增则为未分类）
  formCategoryId.value = activeCategoryId.value
  showFormPassword.value = false
  siteSearchQuery.value = ''
  showSiteDropdown.value = false
  showForm.value = true
}

function startEdit(entry: PasswordEntry): void {
  editingId.value = entry.id
  formSiteName.value = entry.siteName
  formUrl.value = entry.url
  formUsername.value = entry.username
  formPassword.value = entry.password
  formCategoryId.value = entry.categoryId ?? ''
  showFormPassword.value = false
  siteSearchQuery.value = ''
  showSiteDropdown.value = false
  showForm.value = true
}

function cancelForm(): void {
  showForm.value = false
  editingId.value = null
  formSiteName.value = ''
  formUrl.value = ''
  formUsername.value = ''
  formPassword.value = ''
  formCategoryId.value = ''
  showFormPassword.value = false
  siteSearchQuery.value = ''
  showSiteDropdown.value = false
}

/**
 * 已落盘后的提示：按云推送结果细化文案。
 * 密码改动会立即主动推送云端，所以"同步成功"必须如实告知；
 * 推送失败也要讲清楚——否则用户会以为什么都好了，下次拉取被云端覆盖才发现丢了。
 */
function toastSaved(verb: string, r: PasswordSaveResult): void {
  if (r.synced) toast.success(`${verb}成功，已同步到云端`)
  else if (r.cloudEnabled) toast.warning(`${verb}成功，但云同步失败，请稍后手动同步`)
  else toast.success(`${verb}成功`)
}

async function handleSave(): Promise<void> {
  if (!isFormValid.value) return
  const data = {
    siteName: formSiteName.value.trim(),
    url: formUrl.value.trim(),
    username: formUsername.value.trim(),
    password: formPassword.value.trim(),
    categoryId: formCategoryId.value || undefined
  }
  const isEdit = Boolean(editingId.value)
  const result = isEdit
    ? await passwordsStore.updatePassword(editingId.value!, data)
    : await passwordsStore.addPassword(data)
  // 保存失败多为密码库已锁定（空闲自动锁定后未重新解锁）：
  // 必须明确提示并保留表单内容，否则用户以为改成功了、实际未落盘也未同步
  if (!result.saved) {
    toast.error('保存失败：密码库已锁定，请重新解锁后重试')
    return
  }
  toastSaved(isEdit ? '更新' : '添加', result)
  cancelForm()
}

/**
 * 删除条目。返回是否真的删掉了（弹框侧据此决定要不要关闭）。
 * 卡片上的常显删除入口与编辑弹框内的删除按钮共用本方法，二次确认逻辑只此一份。
 */
async function handleDelete(id: string): Promise<boolean> {
  if (!(await showConfirm('确定要删除这个密码条目吗？'))) return false
  const result = await passwordsStore.deletePassword(id)
  if (!result.saved) {
    toast.error('删除失败：密码库已锁定，请重新解锁后重试')
    return false
  }
  toastSaved('删除', result)
  return true
}

/** 弹框内删除：删除成功后一并关闭弹框（否则会留在已删除条目的编辑态上） */
async function handleDeleteInForm(): Promise<void> {
  const id = editingId.value
  if (!id) return
  if (await handleDelete(id)) cancelForm()
}

// ===== 列表密码显示/隐藏 =====
const visiblePasswords = ref<Set<string>>(new Set())

function togglePasswordVisibility(id: string): void {
  if (visiblePasswords.value.has(id)) {
    visiblePasswords.value.delete(id)
  } else {
    visiblePasswords.value.add(id)
  }
}

function isPasswordVisible(id: string): boolean {
  return visiblePasswords.value.has(id)
}

// ===== 复制（clipboard API + toast，失败降级 execCommand）=====
async function copyToClipboard(text: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${label}已复制到剪贴板`)
  } catch {
    const textarea = document.createElement('textarea')
    textarea.value = text
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    document.body.removeChild(textarea)
    toast.success(`${label}已复制到剪贴板`)
  }
}

onMounted(() => {
  // 为网站名称关联下拉准备书签数据（幂等：已有数据不重复加载）
  if (sitesStore.sites.length === 0) {
    sitesStore.loadSites()
  }
  // 弹框内部滚动 / 窗口缩放时让 Teleport 浮层继续跟随输入框
  window.addEventListener('resize', updateDropdownPos)
  window.addEventListener('scroll', updateDropdownPos, true)
})

onUnmounted(() => {
  stopIdleWatch()
  window.removeEventListener('resize', updateDropdownPos)
  window.removeEventListener('scroll', updateDropdownPos, true)
})

// P0-3：解锁态变化时启停空闲锁定监听（immediate 处理挂载时已是解锁态的情况）
watch(
  () => passwordsStore.isUnlocked,
  (unlocked) => {
    if (unlocked) startIdleWatch()
    else stopIdleWatch()
  },
  { immediate: true }
)
</script>

<template>
  <div class="wb-password">
    <!-- ① 设置主密码（首次进入，无 password-verification-v2） -->
    <div v-if="!passwordsStore.isUnlocked && isNewSetup" class="pwd-auth">
      <div class="pwd-auth-card">
        <h3>设置主密码</h3>
        <p class="pwd-auth-hint">首次使用，请设置主密码来保护您的密码数据</p>
        <el-input
          v-model="masterPasswordInput"
          type="password"
          placeholder="输入主密码"
         
          data-testid="pwd-setup-input"
          @keyup.enter="handleSetupMasterPassword"
          show-password
        />
        <el-input
          v-model="masterPasswordConfirm"
          type="password"
          placeholder="确认主密码"
         
          data-testid="pwd-setup-confirm"
          @keyup.enter="handleSetupMasterPassword"
          show-password
        />
        <p v-if="authError" class="pwd-auth-error" data-testid="pwd-auth-error">{{ authError }}</p>
        <el-button
          class="pwd-btn-primary"
          data-testid="pwd-setup-submit"
          :disabled="isUnlocking || !masterPasswordInput || !masterPasswordConfirm"
          @click="handleSetupMasterPassword"
        >
          {{ isUnlocking ? '设置中...' : '设置密码' }}
        </el-button>
      </div>
    </div>

    <!-- ② 解锁（已有主密码，尚未解锁） -->
    <div v-else-if="!passwordsStore.isUnlocked" class="pwd-auth">
      <div class="pwd-auth-card">
        <h3>输入主密码</h3>
        <p class="pwd-auth-hint">请输入主密码以解锁密码</p>
        <el-input
          v-model="masterPasswordInput"
          type="password"
          placeholder="主密码"
         
          data-testid="pwd-unlock-input"
          @keyup.enter="handleUnlock"
          show-password
        />
        <p v-if="authError" class="pwd-auth-error" data-testid="pwd-auth-error">{{ authError }}</p>
        <el-button
          class="pwd-btn-primary"
          data-testid="pwd-unlock-submit"
          :disabled="isUnlocking || !masterPasswordInput"
          @click="handleUnlock"
        >
          {{ isUnlocking ? '解锁中...' : '解锁' }}
        </el-button>
        <p class="pwd-reset-hint">
          <button
            type="button"
            class="pwd-reset-link"
            data-testid="pwd-reset-btn"
            :disabled="isUnlocking"
            @click="handleResetVault"
          >忘记密码？重置密码</button>
        </p>
      </div>
    </div>

    <!-- ③ 已解锁：工具栏 + 条目列表 -->
    <div v-else class="pwd-main">
      <div class="pwd-toolbar">
        <div class="pwd-search-wrap">
          <el-input
            v-model="searchQuery"
            type="text"
            placeholder="搜索网站名称…"
            class="pwd-search"
            data-testid="pwd-search-input"
            clearable
          />
          <el-button
            v-if="searchQuery"
            type="button"
            class="pwd-search-clear"
            title="清除搜索"
            data-testid="pwd-search-clear"
            @click="searchQuery = ''"
          ><Icon name="close" /></el-button>
        </div>
        <el-button class="pwd-btn-lock" data-testid="pwd-lock-btn" title="锁定" @click="handleLock">
          <Icon name="lock" :size="16" />锁定
        </el-button>
        <el-button class="pwd-btn-primary pwd-btn-add" data-testid="pwd-add-btn" @click="startAdd">
          + 新增密码
        </el-button>
      </div>

      <!-- 分类标签页：全部 + 各分类（分类在「设置 → 密码分类管理」维护） -->
      <div v-if="tabCategories.length > 0" class="pwd-cat-tabs" data-testid="pwd-cat-tabs">
        <BaseTabs
      v-model="activeCategoryId"
      :items="catTabItems"
      testid="pwd-cat"
      @update:model-value="selectCategory"
    />
      </div>

      <!-- 空态 -->
      <div v-if="filteredPasswords.length === 0" class="empty-state" data-testid="pwd-empty">
        {{ searchQuery ? '没有找到匹配的密码' : '暂无保存的密码' }}
      </div>

      <!-- 条目列表（6 列卡片网格，全量渲染不再分页；移动端单列） -->
      <div v-else class="pwd-list">
        <TransitionGroup name="grid">
        <div
          v-for="entry in filteredPasswords"
          :key="entry.id"
          class="pwd-item"
          data-testid="pwd-item"
          role="button"
          tabindex="0"
          title="点击编辑"
          @click="startEdit(entry)"
          @keydown.enter.self.prevent="startEdit(entry)"
          @keydown.space.self.prevent="startEdit(entry)"
        >
          <div class="pwd-card-head">
            <img
              v-if="getSiteIcon(entry.url)"
              :src="getSiteIcon(entry.url)"
              class="pwd-site-icon"
              alt=""
              loading="lazy"
              @error="(e: Event) => ((e.target as HTMLImageElement).style.display = 'none')"
            />
            <span class="pwd-site-name" :title="entry.siteName">{{ entry.siteName }}</span>
            <a
              class="pwd-icon-btn pwd-open"
              :href="entry.url"
              target="_blank"
              rel="noopener noreferrer"
              title="打开网站"
              :data-testid="`pwd-open-${entry.id}`"
              @click.stop
              @keydown.stop
            >↗</a>
          </div>
          <!-- 分类名独立一行：原来挤在标题行会与站点名抢宽度，双方都被省略号截断 -->
          <div class="pwd-card-meta">
            <span class="pwd-cat-badge" :data-testid="`pwd-cat-badge-${entry.id}`">{{ categoryName(entry.categoryId) }}</span>
          </div>
          <div class="pwd-details">
            <span class="pwd-username" :title="entry.username">{{ entry.username }}</span>
            <span class="pwd-masked" :title="isPasswordVisible(entry.id) ? entry.password : ''">
              {{ isPasswordVisible(entry.id) ? entry.password : '••••••••' }}
            </span>
          </div>
          <!-- 卡片内保留三个查看/复制动作（编辑靠点整张卡片）
               删除入口只在编辑弹框内（卡片曾有的 .pwd-del-row 已移除） -->
          <div class="pwd-actions" @click.stop @keydown.stop>
            <el-button
              text
              class="pwd-action-btn"
              :data-testid="`pwd-toggle-${entry.id}`"
              @click="togglePasswordVisibility(entry.id)"
            >{{ isPasswordVisible(entry.id) ? '隐藏密码' : '显示密码' }}</el-button>
            <el-button
              text
              class="pwd-action-btn"
              :data-testid="`pwd-copy-username-${entry.id}`"
              @click="copyToClipboard(entry.username, '用户名')"
            >复制用户名</el-button>
            <el-button
              text
              class="pwd-action-btn"
              :data-testid="`pwd-copy-password-${entry.id}`"
              @click="copyToClipboard(entry.password, '密码')"
            >复制密码</el-button>
          </div>
        </div>
        </TransitionGroup>
      </div>

    </div>

    <!-- 新增/编辑弹窗 -->
    <BaseDialog
      v-if="showForm"
      :title="editingId ? '编辑密码' : '新增密码'"
      :width="PANEL_WIDTH"
      :max-height="PANEL_MAX_HEIGHT"
      data-testid="pwd-form-modal"
      @close="cancelForm"
    >
      <form class="pwd-form-body" @submit.prevent="handleSave">
            <div class="form-group">
              <label>网站名称</label>
              <div ref="siteInputWrapRef" class="pwd-site-input-wrap">
                <el-input
                  v-model="formSiteName"
                  type="text"
                  placeholder="输入网站名称或从下拉选择"
                 
                  data-testid="pwd-form-site"
                  @input="onSiteNameInput"
                  @blur="onSiteNameBlur"
                  @focus="onSiteNameFocus"
                />
              </div>
            </div>
            <div class="form-group">
              <label>网站 URL</label>
              <el-input
                v-model="formUrl"
                type="text"
                placeholder="https://example.com"
               
                data-testid="pwd-form-url"
              />
            </div>
            <div class="form-group">
              <label>用户名</label>
              <el-input
                v-model="formUsername"
                type="text"
                placeholder="用户名或邮箱"
               
                data-testid="pwd-form-username"
              />
            </div>
            <div class="form-group">
              <label>密码</label>
              <div class="pwd-password-wrap">
                <el-input
                  v-model="formPassword"
                  :type="showFormPassword ? 'text' : 'password'"
                  placeholder="密码"
                 
                  data-testid="pwd-form-password"
                  show-password
                />
              </div>
            </div>
            <div class="form-group">
              <label>分类（可选）</label>
              <el-select
                v-model="formCategoryId"
                class="pwd-form-cat"
                size="default"
                placeholder="未分类"
                clearable
                data-testid="pwd-form-category"
              >
                <el-option value="" label="未分类" />
                <el-option
                  v-for="cat in sortedCategories"
                  :key="cat.id"
                  :value="cat.id"
                  :label="cat.name"
                />
              </el-select>
              <p class="pwd-form-hint">分类在「设置 → 密码分类管理」中维护</p>
            </div>
            <div class="pwd-form-actions">
            <!-- 编辑弹框内删除只在编辑态存在（新增态无可删对象）；卡片另有常显删除入口 -->
            <el-button
              v-if="editingId"
              type="danger"
              plain
              native-type="button"
              class="pwd-btn-delete"
              data-testid="pwd-form-delete"
              @click="handleDeleteInForm"
            >删除</el-button>
<el-button type="button" class="pwd-btn-cancel" data-testid="pwd-cancel-btn" @click="cancelForm">
              {{ DIALOG_BTN.close }}
            </el-button>
            <el-button type="primary" native-type="submit" class="pwd-btn-primary" data-testid="pwd-save-btn" :disabled="!isFormValid">
              {{ DIALOG_BTN.save }}
            </el-button>
          </div>
        </form>
    </BaseDialog>

    <!-- 站点关联下拉 Teleport 到 body：脱离 BaseDialog .bd-body(overflow-y:auto)/.bd-panel(overflow:hidden) 裁剪，
         fixed + 输入框 getBoundingClientRect 定位（dropdownStyle），选项完整可见可点。
         保留 data-testid="pwd-site-option" 与 selectSite 逻辑不变。 -->
    <Teleport to="body">
      <div
        v-if="showForm && showSiteDropdown && availableSites.length > 0"
        class="pwd-site-dropdown"
        :style="dropdownStyle"
      >
        <div
          v-for="site in availableSites"
          :key="site.url"
          class="pwd-site-option"
          data-testid="pwd-site-option"
          @mousedown.prevent="selectSite(site)"
        >
          <span class="pwd-site-option-name">{{ site.name }}</span>
          <span class="pwd-site-option-url">{{ site.url }}</span>
        </div>
      </div>
    </Teleport>
  </div>
<WorkbenchFab @click="startAdd" />

</template>

<style scoped>
/* 面板容器（WorkbenchView 的 .wb-content 已提供滚动与背景，此处不 position:fixed） */
.wb-password {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

/* 已解锁主体（工具栏 + 列表 + 分页条）：flex 列，让 .pwd-list 的 flex:1 撑满剩余高度供 RO 测量
   （缺此规则时 .pwd-main 为块级，.pwd-list flex:1 失效 → RO 只测到 1 行内容高 → rowsPerPage=1） */
.pwd-main {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

/* ===== 认证区（设置/解锁共用）：在可用高度内居中 =====
   原 padding:48px 0 是固定留白，短屏挤、长屏不居中；改成 flex 居中 + 视口高度下限自适应。 */
.pwd-auth {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
}

.pwd-auth-card {
  width: 100%;
  max-width: 360px;
  background: var(--color-bg-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md, 8px);
  padding: var(--space-6);
  box-shadow: var(--shadow-card, 0 1px 3px rgba(0, 0, 0, 0.08));
}

.pwd-auth-card h3 {
  font-size: var(--fs-title, 18px);
  font-weight: 600;
  color: var(--color-text);
  margin: 0 0 6px 0;
}

.pwd-auth-hint {
  font-size: var(--fs-sm, 13px);
  color: var(--color-text-secondary);
  margin: 0 0 18px 0;
}

.pwd-auth-card .el-input {
  margin-bottom: var(--space-3);
}

.pwd-auth-card .pwd-btn-primary {
  width: 100%;
}

.pwd-auth-error {
  color: var(--color-error-text);
  font-size: var(--fs-sm, 13px);
  margin: 0 0 var(--space-3) 0;
}

.pwd-reset-hint {
  margin: 14px 0 0 0;
  text-align: center;
}

.pwd-reset-link {
  background: none;
  border: none;
  color: var(--color-text-muted);
  font-size: var(--fs-sm, 13px);
  cursor: pointer;
  text-decoration: underline;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm, 4px);
  transition: color var(--transition-fast, 0.15s ease);
}

.pwd-reset-link:hover:not(:disabled) {
  color: var(--color-error-text);
}

.pwd-reset-link:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* ===== 输入框 ===== */
/* 输入框视觉统一到全局 .ui-input，这里只保留宽度布局 */
.form-input {
  width: 100%;
}

/* ===== 主按钮 ===== */
.pwd-btn-primary {padding: 0 var(--space-3);
  background: var(--color-primary);
  border: none;
  border-radius: var(--radius-md, 8px);
  font-size: var(--fs-caption, 12px);
  cursor: pointer;
  color: #fff;
  white-space: nowrap;
  transition: background-color var(--transition-fast, 0.15s ease);
  height: 36px;}

.pwd-btn-primary:hover:not(:disabled) {
  background: var(--color-primary-hover);
}

.pwd-btn-primary:disabled {
  background: var(--color-text-muted);
  cursor: not-allowed;
}

/* ===== 工具栏 ===== */
.pwd-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

/* ===== 分类标签页（全部 + 各分类）===== */
.pwd-cat-tabs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.pwd-cat-tabs-group {
  flex-wrap: wrap;
}
/* 卡片头部分类徽标（现已移到标题下方独立一行） */
.pwd-cat-badge {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--fs-caption, 12px);
  line-height: 1.6;
  padding: 0 var(--space-2);
  border-radius: var(--radius-full, 9999px);
  color: var(--color-primary-text);
  background: var(--color-primary-light, #eff6ff);
}
.pwd-form-cat {
  width: 100%;
}
.pwd-form-hint {
  margin: var(--space-1) 0 0;
  font-size: var(--fs-caption, 12px);
  color: var(--color-text-muted);
}
html.dark .pwd-cat-badge {
  background: var(--dark-accent-surface);
  color: var(--dark-accent-text);
}

.pwd-search-wrap {
  position: relative;
  flex: 1;
  min-width: 160px;
}

.pwd-search {
  padding-right: 30px;
}

.pwd-search-clear {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  cursor: pointer;
  font-size: var(--fs-caption, 12px);
  color: var(--color-text-muted);
  padding: 2px 4px;
  border-radius: var(--radius-sm, 4px);
}

.pwd-search-clear:hover {
  color: var(--color-text);
  background: var(--color-bg-card, var(--color-bg-hover));
}

.pwd-btn-add {
  flex-shrink: 0;
}

.pwd-btn-lock {padding: 0 var(--space-3);
  font-size: var(--fs-caption, 12px);
  border-radius: var(--radius-full, 9999px);
  background: var(--color-bg-card);
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  cursor: pointer;
  white-space: nowrap;
  transition: all var(--transition-fast, 0.15s ease);
  height: 36px;}

.pwd-btn-lock:hover {
  color: var(--color-primary-text);
  border-color: var(--color-primary);
}

/* ===== 列表（卡片网格）：桌面固定 5 列，逐档降列保证窄屏不挤 =====
 * 固定列数而不是 auto-fill：卡片内容是「图标+站名/分类/账号/密码/三个动作」的定长结构，
 * auto-fill 在宽屏会排到 7-8 列把每张卡压到 160px 以下，站名与分类被截成两个字。
 * 下面的档位按可用宽度递减：5 → 4 → 3 → 2 → 1。 */
.pwd-list {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
  align-content: start;
}

@media (max-width: 1360px) {
  .pwd-list { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@media (max-width: 1100px) {
  .pwd-list { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 860px) {
  .pwd-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
/* 移动端（≤768px）：单列全量渲染 */
@media (max-width: 768px) {
  .pwd-list {
    grid-template-columns: minmax(0, 1fr);
  }
}

.pwd-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  padding: 8px 10px;
  background: var(--color-bg-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md, 8px);
  box-shadow: var(--shadow-card, 0 1px 3px rgba(0, 0, 0, 0.08));
  transition: border-color var(--transition-fast, 0.15s ease);
  /* 整张卡片即编辑入口（编辑按钮已移除） */
  cursor: pointer;
}

.pwd-item:hover {
  border-color: var(--color-primary);
}

/* 键盘可达：卡片现在是可聚焦的「编辑」触发器，必须有可见焦点环 */
.pwd-item:focus-visible {
  outline: 2px solid var(--color-primary, #3b82f6);
  outline-offset: 1px;
}

.pwd-card-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pwd-site-icon {
  width: 16px;
  height: 16px;
  border-radius: 3px;
  object-fit: contain;
  flex-shrink: 0;
  background: var(--color-bg-card, var(--color-bg-hover));
}

.pwd-site-name {
  flex: 1;
  min-width: 0;
  font-size: var(--fs-sm, 13px);
  font-weight: 600;
  color: var(--color-text);
  /* 站名优先完整显示：独占标题行（分类已移到下一行），最多两行再省略。
     原来单行 + 与分类徽标抢宽度，稍长的名字就被截成三四个字。 */
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
  line-height: 1.35;
}

/* 分类名独立一行：给足宽度，不做 90px 截断 */
.pwd-card-meta {
  display: flex;
  min-width: 0;
}

.pwd-details {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  font-size: var(--fs-caption, 12px);
  color: var(--color-text-secondary);
}

.pwd-username,
.pwd-masked {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pwd-masked {
  font-family: monospace;
}

.pwd-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 4px;
  margin-top: auto;
  padding-top: var(--space-1);
  border-top: 1px solid var(--color-border);
}

/* 卡片内的动作按钮：文字版（原来是眼睛/复制图标，看不出功能）。
 * 5 列固定网格下单卡宽约 230px，三个中文按钮平铺正好一行；用 flex:1 + 等分
 * 让三个按钮均分宽度，而不是各按文字宽度参差排列。
 * 选择器写成 .pwd-actions .pwd-action-btn（而非单类）：Element Plus 的 .el-button.is-text
 * 与本类同特异性，靠后代选择器抬一级才能稳定覆盖其 padding / margin-left。 */
.pwd-actions .pwd-action-btn {margin-left: 0;
  flex: 1 1 0;
  min-width: 0;
  padding: 0 2px;
  font-size: var(--fs-caption, 12px);
  line-height: 1.4;
  color: var(--color-text-secondary);
  height: 32px;}

.pwd-actions .pwd-action-btn:hover {
  color: var(--color-primary-text);
  background: var(--color-bg-hover, #f1f5f9);
}

/* 卡片常显删除入口已移除（删除只在编辑弹框内）。
 * 原 .pwd-del-row / .pwd-del-btn 规则已随模板节点一并删除，避免留下永不命中的死样式。 */

/* 「打开网站 ↗」常显：原 opacity:0.6 让入口半隐，移动端更难发现；
   去掉透明度及只服务于它的 transition / hover opacity */
.pwd-icon-btn {padding: 0;
  background: none;
  border: none;
  cursor: pointer;
  font-size: var(--fs-caption, 12px);
  line-height: 1;
  border-radius: var(--radius-sm, 4px);
  text-decoration: none;
  color: inherit;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  height: 36px;}

.pwd-icon-btn:hover {
  background: var(--color-bg-card, var(--color-bg-hover));
}

/* 删除入口只在编辑弹框内（.pwd-btn-delete），卡片上已无删除按钮。 */

/* ===== 空态：复用全局 .empty-state（src/style.css，.wb-content 作用域） ===== */

/* ===== 新增/编辑弹窗内容区 =====
   弹框外壳（遮罩/面板/头部/关闭/主体）已统一到 common/BaseDialog.vue */
.pwd-form-body {
  display: block;
}

.form-group {
  margin-bottom: 14px;
}

.form-group label {
  display: block;
  font-size: var(--fs-sm, 13px);
  font-weight: 500;
  color: var(--color-text-secondary);
  margin-bottom: 6px;
}

/* ===== 网站名称关联下拉 ===== */
.pwd-site-input-wrap {
  position: relative;
}

/* Teleport 到 body + position:fixed：脱离 BaseDialog 的 overflow 裁剪；
   top/left/width 由 dropdownStyle 按输入框可视矩形注入，层级走 --z-overlay 浮在弹框之上 */
.pwd-site-dropdown {
  position: fixed;
  background: var(--color-bg-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md, 8px);
  max-height: 200px;
  overflow-y: auto;
  z-index: var(--z-overlay, 400);
  /* 下拉浮层统一走 --shadow-dropdown（原字面值作为 fallback 保留） */
  box-shadow: var(--shadow-dropdown, 0 4px 12px rgba(0, 0, 0, 0.12));
}

.pwd-site-option {
  padding: 10px 12px;
  cursor: pointer;
  border-bottom: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pwd-site-option:last-child {
  border-bottom: none;
}

.pwd-site-option:hover {
  background: var(--color-bg-card, var(--color-bg-hover));
}

.pwd-site-option-name {
  font-size: var(--fs-body, 14px);
  color: var(--color-text);
  font-weight: 500;
}

.pwd-site-option-url {
  font-size: var(--fs-caption, 12px);
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ===== 密码输入 ===== */
.pwd-password-wrap {
  position: relative;
}

.pwd-eye-btn {position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  cursor: pointer;
  font-size: var(--fs-caption, 12px);
  padding: 0;
  opacity: 0.7;
  transition: opacity var(--transition-fast, 0.15s ease);
  min-width: 36px;
  height: 36px;}

.pwd-eye-btn:hover {
  opacity: 1;
}

/* ===== P3-14 移动端触控目标：图标按钮点击区放大 ===== */
@media (max-width: 768px) {
  /* 卡片头「打开网站 ↗」等图标按钮点击区 ≥40px（常显，不再压透明度） */
  .pwd-icon-btn {min-width: 40px;
  height: 36px;
  padding: 0 var(--space-3);}

  /* 密码输入框内嵌的眼睛按钮受输入高度限制，给 32px（仍明显大于默认） */
  .pwd-eye-btn {min-width: 32px;
  height: 36px;
  padding: 0;}
}

.pwd-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 18px;
}

/* 删除按钮靠左、与「取消/保存」拉开距离：危险操作不与主按钮相邻，避免误点 */
.pwd-form-actions .pwd-btn-delete {
  margin-right: auto;
}

.pwd-btn-cancel {padding: 0 var(--space-3);
  background: var(--color-bg-card, var(--color-bg-hover));
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md, 8px);
  font-size: var(--fs-caption, 12px);
  cursor: pointer;
  color: var(--color-text-secondary);
  white-space: nowrap;
  transition: all var(--transition-fast, 0.15s ease);
  height: 36px;}

.pwd-btn-cancel:hover {
  background: var(--color-bg-hover, var(--color-bg-active));
}

/* ===== 暗色模式覆盖 ===== */
html.dark .pwd-auth-card,
html.dark .pwd-item {
  background-color: var(--color-bg-card, #1f2937);
}

html.dark .pwd-item {
  box-shadow: none;
}

html.dark .pwd-auth-card h3 {
  color: var(--color-text);
}

html.dark .pwd-auth-hint {
  color: var(--color-text-secondary);
}

html.dark .pwd-reset-link {
  color: var(--color-text-muted);
}

html.dark .pwd-reset-link:hover:not(:disabled) {
  color: var(--color-error-text);
}

html.dark .pwd-search {
  background-color: var(--color-bg-input, #374151);
  color: var(--color-text);
  border-color: var(--color-border, #374151);
}

html.dark .pwd-btn-lock,
html.dark .pwd-btn-cancel {
  background-color: var(--color-bg-card, #1f2937);
  color: var(--color-text-secondary);
  border-color: var(--color-border, #374151);
}

html.dark .pwd-icon-btn:hover {
  background-color: var(--color-bg-hover, #374151);
}

html.dark .pwd-site-name {
  color: var(--color-text);
}

html.dark .pwd-details {
  color: var(--color-text-secondary);
}

html.dark .pwd-site-dropdown {
  background-color: var(--color-bg-card, #1f2937);
  border-color: var(--color-border, #374151);
}

html.dark .pwd-site-option {
  border-bottom-color: var(--color-border, #374151);
}

html.dark .pwd-site-option:hover {
  background-color: var(--color-bg-hover, #374151);
}

html.dark .pwd-site-option-name {
  color: var(--color-text);
}

html.dark .pwd-site-option-url {
  color: var(--color-text-secondary);
}

/* 禁用态主按钮：亮灰底 + 白字在暗色下对比度不足，改用暗输入底 + 灰色文字 */
html.dark .pwd-btn-primary:disabled {
  background-color: var(--color-bg-input, #374151);
  color: var(--color-text-muted);
}
</style>
