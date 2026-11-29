<script setup lang="ts">
/**
 * 博客文章编辑器（后台）
 *
 * 左：正文（Markdown 编辑 / 预览双栏切换，预览复用 @/composables/noteMarkdown 的安全渲染）
 * 右：元数据（分类 / 标签 / slug / 摘要 / 封面 / SEO）
 * 底部：保存草稿、发布、查看当次改动能否通过发布校验。
 *
 * 「发布」不是写库那么简单：会跑 collectPublishErrors 全量校验，任一不通过都不改状态，
 * 且错误要求直接展示在底部，避免用户对着「发布失败」干瞪眼。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useBlogStore } from '@/stores/blog'
import {
  ARTICLE_STATUS_LABELS,
  autoExcerpt,
  collectPublishErrors,
  estimateReadingMinutes,
  isReservedSlug,
  slugify
} from '@/composables/blogCore'
import { applyMarkdown, isAllowedDataImage } from '@/composables/blogEditorMd'
import type { MdBlockKind, MdTransformOptions } from '@/composables/blogEditorMd'
import { imageRef, parseImageRefs, removeImageRefs, resolveImageRefs } from '@/composables/blogImages'
import { renderMarkdown } from '@/composables/noteMarkdown'
import { buildWechatContentHtml } from '@/composables/useWechatPublish'
import { copyRichHtml, copyText } from '@/utils/download'
import { resolveTypo, typoHrStyle, typoVars } from '@/composables/blogTypoCore'
import { decorateTypoHtml } from '@/composables/blogTypoDecor'
import type { BlogTypo } from '@/types'
import { compressImageDataUrl, dataUrlBytes, formatBytes } from '@/composables/blogImageCompress'
import type { BlogImage } from '@/types'
import Icon from '@/components/Icon.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import BlogImagePicker from '@/components/blog/BlogImagePicker.vue'
import BlogTypoPanel from '@/components/blog/BlogTypoPanel.vue'
import BlogTypoDialog from '@/components/blog/BlogTypoDialog.vue'
import { showConfirm, toastAlert } from '@/utils/dialog'
// 模块级云同步：切走「博客后台」时先把未保存草稿落盘再上传
import { registerModuleFlush } from '@/composables/useModuleSync'
// 微信公众号发布（草稿箱）
import { useWechatPublish } from '@/composables/useWechatPublish'
import { useBlogSettingsDialog } from '@/composables/useBlogSettingsDialog'
// 博客共享发布（单篇同步到服务器目录）：编辑器复用与列表页一致的 onShare 逻辑
import { useBlogShare } from '@/composables/blogShare'

const props = defineProps<{ articleId: string }>()
const emit = defineEmits<{ close: [] }>()

const store = useBlogStore()

const form = reactive({
  title: '',
  subtitle: '',
  slug: '',
  excerpt: '',
  contentMarkdown: '',
  categoryId: '',
  tagIds: [] as string[],
  coverKind: 'none' as 'none' | 'image' | 'gradient' | 'solid',
  coverToken: '',
  coverImageId: '',
  seoTitle: '',
  seoDescription: '',
  typo: { themeId: '' } as BlogTypo
})

/** 单图体积告警阈值（公众号正文图片建议不超过 2MB） */
const IMAGE_WARN_BYTES = 2 * 1024 * 1024

/** 排版主题：预览容器注入的 --t-* 变量与分割线结构（跟随系统返回空 → CSS 现值） */
const typoVarStyle = computed(() => typoVars(form.typo, store.settings.defaultTypoId))

// ---------- 找Tab 主题装饰（仅亮色；暗色降级为纯 --t-* token） ----------
const isDark = ref(
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
)
let darkObserver: MutationObserver | null = null
/** 生效主题：暗色时返回 null（不装饰、不挂 data-typo） */
const typoThemeLive = computed(() =>
  isDark.value ? null : resolveTypo(form.typo, store.settings.defaultTypoId)
)
const typoHr = computed(() => typoHrStyle(form.typo, store.settings.defaultTypoId))
/** 顶栏「主题」按钮 + 右栏「换主题」共用同一个选择弹框 */
const typoOpen = ref(false)
const typoTheme = computed(() => resolveTypo(form.typo, store.settings.defaultTypoId))

function onApplyTypo(id: string): void {
  // 换主题同时清空微调：微调是「覆盖主题值」，换主题后应回到新主题基线
  form.typo = { themeId: id }
}

/** 快照：用于判断「有未保存改动」并据此提示 */
let snapshot = ''
const dirty = ref(false)
/** 保存状态指示：saved 已保存 / saving 保存中 / unsaved 有未保存改动 */
const saveState = ref<'saved' | 'saving' | 'unsaved'>('saved')
const savedAt = ref('')
/** 打开文章时的 revision 基线：保存时做乐观锁校验，防另一标签页/设备被静默覆盖 */
const baseRevision = ref(0)
/** 表格行列选择器 */
const tablePickerOpen = ref(false)
const tablePick = ref<{ r: number; c: number }>({ r: 3, c: 2 })
const TABLE_CELLS = Array.from({ length: 30 }, (_, i) => ({
  key: `${Math.floor(i / 5) + 1}-${(i % 5) + 1}`,
  r: Math.floor(i / 5) + 1,
  c: (i % 5) + 1
}))
/** 公众号效果预览（按草稿箱规则转换后的正文，避免发出去才发现变样） */
const wechatPreviewOpen = ref(false)
const wechatPreviewHtml = ref('')
const viewMode = ref<'edit' | 'split' | 'preview'>('split')
const publishedHtml = ref('')
/** 右侧元数据抽屉开合状态：true 时向左滑出，false 时滑回右侧隐藏 */
const sideOpen = ref(false)
function toggleSide(): void {
  sideOpen.value = !sideOpen.value
}
function closeSide(): void {
  sideOpen.value = false
}

/** Markdown 语法帮助弹框开合 */
const helpOpen = ref(false)

/** 文中图片清单弹框开合 */
const imageDialogOpen = ref(false)

/**
 * 从文中图弹框定位某张图：切到编辑视图让 textarea 挂载，关闭弹框后在正文选中其短引用，
 * 用户即可在编辑区看到上下文（预览/分屏时弹框会遮住选区，故先切编辑）。
 */
async function openImageInText(id: string): Promise<void> {
  if (viewMode.value === 'preview') viewMode.value = 'edit'
  imageDialogOpen.value = false
  await nextTick()
  locateImageRef(id)
}

/** 常用 Markdown 语法示例：syntax 为原始写法，sample 用于渲染「效果」（图片项用 note 说明） */
interface MdHelpItem {
  name: string
  syntax: string
  sample?: string
  note?: string
}
const mdHelpItems: MdHelpItem[] = [
  { name: '标题', syntax: '# 一级标题\n## 二级标题\n### 三级标题', sample: '# 一级标题\n## 二级标题\n### 三级标题' },
  { name: '强调', syntax: '**加粗文字**\n*斜体文字*\n~~删除线~~', sample: '**加粗文字**\n*斜体文字*\n~~删除线~~' },
  { name: '列表', syntax: '- 无序项一\n- 无序项二\n\n1. 有序一\n2. 有序二', sample: '- 无序项一\n- 无序项二\n\n1. 有序一\n2. 有序二' },
  { name: '链接', syntax: '[easy-web-tab](https://gitee.com/sifujiang/easy-web-tab)', sample: '[easy-web-tab](https://gitee.com/sifujiang/easy-web-tab)' },
  { name: '引用', syntax: '> 这是一段引用文字', sample: '> 这是一段引用文字' },
  { name: '代码', syntax: '行内代码：`const a = 1`\n\n```\n代码块内容\n```', sample: '行内代码：`const a = 1`\n\n```\n代码块内容\n```' },
  { name: '分割线', syntax: '---', sample: '---' },
  { name: '表格', syntax: '| 名称 | 说明 |\n| --- | --- |\n| 博客 | 个人站点 |\n| 工具 | 效率套件 |', sample: '| 名称 | 说明 |\n| --- | --- |\n| 博客 | 个人站点 |\n| 工具 | 效率套件 |' },
  { name: '图片', syntax: '![图片描述](图片地址)', note: '推荐点工具栏「图片」按钮选择本地图片：图片会存入图片库，正文只写短引用（可在编辑器「文中图片」里查看缩略图）。' }
]

// ---------- Markdown 工具栏 ----------
/** 正文 textarea 引用，用于读取选区并恢复光标 */
const contentEl = ref<HTMLTextAreaElement | null>(null)
/** 实时预览容器引用，分屏时与 textarea 同步滚动 */
const previewEl = ref<HTMLElement | null>(null)
/** 隐藏的图片文件选择框 */
const fileInput = ref<HTMLInputElement | null>(null)

interface MdToolbarButton {
  /** image = 选本地文件上传；library = 从图库选取（可多选）；scroll-* = 滚动到编辑器顶/底 */
  kind: MdBlockKind | 'image' | 'library' | 'scroll-top' | 'scroll-bottom'
  label: string
  title: string
  group: number
}
/** 工具栏按钮（含分组，group 用于渲染分隔线）；图片按钮单独走文件选择 */
const MD_TOOLBAR: MdToolbarButton[] = [
  // 图库入口置顶：写文章时最常用的就是插图，独立分组与标题组分隔
  { kind: 'library', label: '图库', title: '从图库插入已有图片（可多选）', group: -1 },
  { kind: 'heading-1', label: 'H1', title: '一级标题', group: 0 },
  { kind: 'heading-2', label: 'H2', title: '二级标题', group: 0 },
  { kind: 'heading-3', label: 'H3', title: '三级标题', group: 0 },
  { kind: 'bold', label: '加粗', title: '加粗（Ctrl/Cmd+B）', group: 1 },
  { kind: 'italic', label: '斜体', title: '斜体（Ctrl/Cmd+I）', group: 1 },
  { kind: 'strike', label: '删除线', title: '删除线', group: 1 },
  { kind: 'highlight', label: '高亮', title: '高亮（==文字==）', group: 1 },
  { kind: 'inline-code', label: '行内代码', title: '行内代码', group: 1 },
  { kind: 'blockquote', label: '引用', title: '引用块', group: 2 },
  { kind: 'code-block', label: '代码块', title: '代码块', group: 2 },
  { kind: 'ul', label: '无序列表', title: '无序列表', group: 2 },
  { kind: 'ol', label: '有序列表', title: '有序列表', group: 2 },
  { kind: 'task-list', label: '待办', title: '任务列表（- [ ] 可勾选）', group: 2 },
  { kind: 'link', label: '链接', title: '插入链接（Ctrl/Cmd+K）', group: 3 },
  { kind: 'image', label: '图片', title: '插入图片（选择本地图片，存入图片库）', group: 3 },
  { kind: 'table', label: '表格', title: '插入表格', group: 3 },
  { kind: 'hr', label: '分割线', title: '插入分割线', group: 3 },
  { kind: 'scroll-top', label: '顶部', title: '滚动到编辑器顶部', group: 4 },
  { kind: 'scroll-bottom', label: '底部', title: '滚动到编辑器底部', group: 4 }
]

const toolbarGroups = computed(() => {
  const map = new Map<number, MdToolbarButton[]>()
  for (const b of MD_TOOLBAR) {
    if (!map.has(b.group)) map.set(b.group, [])
    map.get(b.group)!.push(b)
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([group, items]) => ({ group, items }))
})

/** 在光标/选区处应用某种 Markdown 变换，并恢复光标（图片走文件选择，不在此处理） */
async function applyMd(kind: MdBlockKind, opts: MdTransformOptions = {}): Promise<void> {
  const ta = contentEl.value
  if (!ta) return
  const start = ta.selectionStart
  const end = ta.selectionEnd
  const res = applyMarkdown(kind, form.contentMarkdown, start, end, opts)
  insertWithUndo(ta, res.value)
  await nextTick()
  ta.focus()
  ta.setSelectionRange(res.selStart, res.selEnd)
}

/**
 * 把变换结果写回 textarea，但**尽量保留浏览器原生撤销栈**：
 * 直接 `form.contentMarkdown = next` 会让 Ctrl+Z 断链（撤销变成整段替换）。
 * 做法：算出公共前缀/后缀，只对差异区间执行 execCommand('insertText')——
 * 它走浏览器编辑管线，可被 Ctrl+Z 撤销；失败时（非 Chromium 内核）回退为直接赋值。
 */
function insertWithUndo(ta: HTMLTextAreaElement, next: string): void {
  const prev = ta.value
  if (prev === next) return
  let prefix = 0
  const minLen = Math.min(prev.length, next.length)
  while (prefix < minLen && prev.charCodeAt(prefix) === next.charCodeAt(prefix)) prefix += 1
  let suffix = 0
  while (
    suffix < minLen - prefix &&
    prev.charCodeAt(prev.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
  ) {
    suffix += 1
  }
  const oldEnd = prev.length - suffix
  const middle = next.slice(prefix, next.length - suffix)
  ta.focus()
  ta.setSelectionRange(prefix, oldEnd)
  let ok = false
  try {
    ok = middle === ''
      ? document.execCommand('delete', false)
      : document.execCommand('insertText', false, middle)
  } catch {
    ok = false
  }
  if (!ok) form.contentMarkdown = next
}

/** 表格选择器：按行列插入（含表头行） */
function insertTable(rows: number, cols: number): void {
  tablePickerOpen.value = false
  void applyMd('table', { tableRows: rows, tableCols: cols })
}

function onToolbarClick(b: MdToolbarButton): void {
  if (b.kind === 'image') {
    fileInput.value?.click()
    return
  }
  if (b.kind === 'library') {
    libraryOpen.value = true
    return
  }
  if (b.kind === 'scroll-top' || b.kind === 'scroll-bottom') {
    scrollEditor(b.kind === 'scroll-top' ? 'start' : 'end')
    return
  }
  void applyMd(b.kind)
}

/**
 * 找最近的「可滚动」宿主：自身或祖先里第一个 overflow-y 为 auto/scroll
 * 且内容确实溢出的元素。
 *
 * 为什么不能用 scrollIntoView：它只滚动**祖先**滚动容器，滚不到元素自身。
 * 改弹框后 `.be` 自己就是滚动容器（overflow-y:auto），旧实现点了没反应。
 */
function findScrollHost(start: HTMLElement | null): HTMLElement | null {
  let el: HTMLElement | null = start
  while (el) {
    const overflowY = getComputedStyle(el).overflowY
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return el
    el = el.parentElement
  }
  return null
}

const rootEl = ref<HTMLElement | null>(null)
function scrollEditor(block: 'start' | 'end'): void {
  const host = findScrollHost(rootEl.value)
  if (!host) return
  host.scrollTo({ top: block === 'start' ? 0 : host.scrollHeight, behavior: 'smooth' })
}

// ---------- 分屏左右同步滚动 ----------
/**
 * 两侧可滚动距离天然不等（Markdown 源与渲染后的 HTML 行高/段边距都不同），
 * 所以不能按像素滚，也不能只按"滚动比例"——比例会让同一屏幕位置漂好几节。
 *
 * 这里按**标题锚点**对齐：Markdown 的每个 `#` 标题在预览里都有对应的 h1~h6，
 * 取两侧锚点的像素位置做分段线性插值；夹在首尾锚点之外的部分按比例延伸到边界。
 * 只有鼠标悬停/聚焦的那一侧会驱动另一侧，避免两边互抢。
 *
 * textarea 取不到某行的像素位置，用同款样式的隐藏镜像 div 复刻文本来量。
 */
const scrollSide = ref<'edit' | 'preview' | null>(null)
const scrollSyncLock = ref(false)

interface ScrollAnchor {
  /** 该锚点距源文本内容顶部的像素偏移 */
  srcTop: number
  /** 同一锚点距预览内容顶部的像素偏移 */
  pvTop: number
}

/** 锚点类型：标题行、独占一行的图片行、紧跟图片之后的首个正文行 */
type AnchorKind = 'heading' | 'image' | 'after-image'

interface SourceAnchorLine {
  line: number
  kind: AnchorKind
}

const anchors = ref<ScrollAnchor[]>([])
let mirrorEl: HTMLDivElement | null = null

/**
 * 抽出 Markdown 里的锚点行号（跳过围栏代码块里的 `#` 与图片）。
 *
 * 图片必须参与锚点：源码里 `![alt](img:x)` 只占一行（约 20px），
 * 预览里却渲染成几百像素高的整块图 —— 只按标题插值时，图片之后
 * 的所有段落都会被这个高度差推开，左右彻底对不上。
 *
 * 图片还需要一个 `after-image` 锚点：图片行底 → 图后首段顶这一段在
 * 源码里只有一两行（几十像素），在预览里是「图片下边距 + 段落间距」，
 * 不给它单独一个锚点，图片撑开的高度差会整段漏到下一个标题锚点，
 * 图片后第一段就会偏出半屏。
 */
function sourceAnchorLines(md: string): SourceAnchorLine[] {
  const lines = md.split('\n')
  const out: SourceAnchorLine[] = []
  let fence = ''
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? ''
    const t = raw.trimStart()
    const f = /^(`{3,}|~{3,})/.exec(t)
    if (f) {
      if (!fence) fence = f[1][0] ?? '`'
      else if (t.startsWith(fence)) fence = ''
      continue
    }
    if (fence) continue
    // 至多 3 个前导空格 + 1~6 个 # + 空白 + 非空标题
    if (/^ {0,3}#{1,6}[ \t]+\S/.test(raw)) {
      out.push({ line: i, kind: 'heading' })
      continue
    }
    // 独占一行的图片（前面至多 3 个空格、后面至多行尾空白）
    if (/^ {0,3}!\[[^\]]*\]\([^)]*\)[ \t]*$/.test(raw)) {
      out.push({ line: i, kind: 'image' })
      // 图片之后的第一行非空正文（跳过空行与前导空格）
      let j = i + 1
      while (j < lines.length && !(lines[j] ?? '').trim()) j += 1
      const next = lines[j] ?? ''
      const nt = next.trimStart()
      const isBlockFence = /^(`{3,}|~{3,})/.test(nt)
      const isHeading = /^ {0,3}#{1,6}[ \t]+\S/.test(next)
      const isImage = /^ {0,3}!\[[^\]]*\]\([^)]*\)[ \t]*$/.test(next)
      if (j < lines.length && !isBlockFence && !isHeading && !isImage) {
        out.push({ line: j, kind: 'after-image' })
        i = j
      }
      continue
    }
  }
  return out
}

/** 隐藏镜像：复制 textarea 的字体/间距/宽度，用来量标题行的 offsetTop */
function ensureMirror(el: HTMLTextAreaElement): HTMLDivElement {
  if (!mirrorEl) {
    mirrorEl = document.createElement('div')
    mirrorEl.setAttribute('aria-hidden', 'true')
    mirrorEl.style.position = 'absolute'
    mirrorEl.style.visibility = 'hidden'
    mirrorEl.style.top = '0'
    mirrorEl.style.left = '-9999px'
    mirrorEl.style.pointerEvents = 'none'
    document.body.appendChild(mirrorEl)
  }
  const cs = getComputedStyle(el)
  const m = mirrorEl.style
  m.width = `${el.clientWidth}px`
  m.boxSizing = cs.boxSizing
  m.font = cs.font
  m.fontFamily = cs.fontFamily
  m.fontSize = cs.fontSize
  m.fontWeight = cs.fontWeight
  m.lineHeight = cs.lineHeight
  m.letterSpacing = cs.letterSpacing
  m.padding = cs.padding
  m.border = cs.border
  m.whiteSpace = 'pre-wrap'
  m.wordBreak = cs.wordBreak
  m.overflowWrap = cs.overflowWrap
  return mirrorEl
}

function measureSourceTops(
  md: string,
  lines: SourceAnchorLine[]
): Array<{ top: number; bottom: number; kind: AnchorKind }> {
  const ta = contentEl.value
  if (!ta || !lines.length) return []
  const mirror = ensureMirror(ta)
  const all = md.split('\n')
  mirror.textContent = ''
  const marks: HTMLElement[] = []
  let cursor = 0
  for (const item of lines) {
    // 注意：不能写 `if (before)` —— 两锚点之间若只有空行，before 是空串，
    // 跳过就会漏掉这些空行的行高（每张图后丢一行 ≈21px，长篇累积成明显漂移）。
    // 判据必须是「中间确实有行」。
    if (cursor < item.line) {
      mirror.appendChild(document.createTextNode(`${all.slice(cursor, item.line).join('\n')}\n`))
    }
    const mark = document.createElement('span')
    mark.textContent = all[item.line] ?? ''
    mirror.appendChild(mark)
    mirror.appendChild(document.createTextNode('\n'))
    marks.push(mark)
    cursor = item.line + 1
  }
  const rest = all.slice(cursor).join('\n')
  if (rest) mirror.appendChild(document.createTextNode(rest))
  return marks.map((m, i) => {
    const kind = lines[i]?.kind ?? 'heading'
    const top = m.offsetTop
    // 图片行只有一行高（约 20px），预览里却是几百像素的整块图；
    // 给出「行顶→图顶」「行底→图底」两个锚点，让这一个行高内平滑穿过整张图。
    return { top, bottom: kind === 'image' ? top + m.offsetHeight : top, kind }
  })
}

/** 预览侧顶层块分类：标题块 / 独占图片块 / 普通文本块 */
interface PreviewBlock {
  el: HTMLElement
  kind: 'heading' | 'image' | 'text'
  img?: HTMLImageElement
}

function previewBlocks(): PreviewBlock[] {
  const pv = previewEl.value
  if (!pv) return []
  const out: PreviewBlock[] = []
  for (const el of Array.from(pv.children) as HTMLElement[]) {
    const tag = el.tagName
    if (/^H[1-6]$/.test(tag)) {
      out.push({ el, kind: 'heading' })
      continue
    }
    const img = el.querySelector('img')
    // 段落里只有一张图（可能带 alt 文本）才算「图片块」，行内图不算
    if (img && (el.textContent ?? '').trim() === '' ) {
      out.push({ el, kind: 'image', img })
      continue
    }
    out.push({ el, kind: 'text' })
  }
  return out
}

/**
 * 量预览侧锚点偏移。
 *
 * 按源码锚点类型序列（heading / image / after-image）在预览块序列里
 * 顺次匹配；对不上就返回 null，由调用方退回纯标题锚点。
 */
function measurePreviewTops(
  kinds: AnchorKind[]
): Array<{ top: number; bottom: number }> | null {
  const pv = previewEl.value
  if (!pv) return null
  const blocks = previewBlocks()
  if (!kinds.length) return []
  const pvTop = pv.getBoundingClientRect().top
  const topOf = (el: HTMLElement): number => el.getBoundingClientRect().top - pvTop + pv.scrollTop

  const out: Array<{ top: number; bottom: number }> = []
  let cursor = 0
  let lastImageIdx = -1
  for (const kind of kinds) {
    if (kind === 'heading') {
      while (cursor < blocks.length && blocks[cursor]?.kind !== 'heading') cursor += 1
      const b = blocks[cursor]
      if (!b) return null
      out.push({ top: topOf(b.el), bottom: topOf(b.el) })
      cursor += 1
      continue
    }
    if (kind === 'image') {
      while (cursor < blocks.length && blocks[cursor]?.kind !== 'image') cursor += 1
      const b = blocks[cursor]
      if (!b) return null
      const imgRect = b.img?.getBoundingClientRect()
      const top = imgRect ? imgRect.top - pvTop + pv.scrollTop : topOf(b.el)
      const bottom = imgRect ? top + imgRect.height : top
      out.push({ top, bottom })
      lastImageIdx = cursor
      cursor += 1
      continue
    }
    // after-image：紧跟在刚匹配到的图片块之后的那个文本块
    const idx = lastImageIdx + 1
    const b = blocks[idx]
    if (!b || b.kind === 'image') return null
    out.push({ top: topOf(b.el), bottom: topOf(b.el) })
    cursor = idx + 1
  }
  return out
}

/** 预览里的图片解码完成后高度才确定，必须重量一次锚点 */
const previewImgHooked = new WeakSet<HTMLImageElement>()
function hookPreviewImages(): HTMLImageElement[] {
  const pv = previewEl.value
  if (!pv) return []
  const imgs = Array.from(pv.querySelectorAll('img'))
  for (const img of imgs) {
    if (previewImgHooked.has(img)) continue
    previewImgHooked.add(img)
    img.addEventListener('load', onSplitResize, { once: true })
  }
  return imgs
}

/**
 * 等图片解码后重建锚点。
 *
 * data URL 图片插入 DOM 后 `complete` 往往已是 true（尺寸可取），但此时
 * 还没完成解码/布局 —— `getBoundingClientRect().height` 仍是 0。若只靠
 * `load` 事件补测，complete 已为 true 的图片永远不会再触发 load，
 * 图片锚点底边就会被钉死在 0 高度，整篇越往后偏得越多。
 */
let imgDecodeSeq = 0
async function settlePreviewImages(): Promise<void> {
  const seq = ++imgDecodeSeq
  const imgs = hookPreviewImages()
  if (!imgs.length) return
  await Promise.allSettled(
    imgs.map((img) =>
      typeof img.decode === 'function' ? img.decode() : Promise.resolve()
    )
  )
  // 期间又渲染了新内容 → 交给新一轮
  if (seq !== imgDecodeSeq) return
  rebuildAnchors()
}

/** 内容/视图/宽度变化后重建锚点；两侧锚点数量不一致就退回比例同步 */
function rebuildAnchors(): void {
  if (viewMode.value !== 'split' || !contentEl.value || !previewEl.value) {
    anchors.value = []
    return
  }
  const md = form.contentMarkdown || ''
  const lines = sourceAnchorLines(md)
  if (!lines.length) {
    anchors.value = []
    return
  }
  const kinds = lines.map((l) => l.kind)
  const src = measureSourceTops(md, lines)
  const pv = measurePreviewTops(kinds)
  if (pv && pv.length === src.length) {
    const out: ScrollAnchor[] = []
    for (let i = 0; i < src.length; i += 1) {
      const s = src[i]
      const p = pv[i]
      if (!s || !p) continue
      out.push({ srcTop: s.top, pvTop: p.top })
      // 图片额外补一个「行底 ↔ 图底」锚点，否则图片高度差会整段累积到后面
      if (s.kind === 'image' && p.bottom > p.top) out.push({ srcTop: s.bottom, pvTop: p.bottom })
    }
    anchors.value = dedupeAnchors(out)
    return
  }
  // 图片对不上 → 退回只用标题锚点（至少保证标题处对齐）
  const headingLines = lines.filter((l) => l.kind === 'heading')
  if (!headingLines.length) {
    anchors.value = []
    return
  }
  const hSrc = measureSourceTops(md, headingLines)
  const hPv = measurePreviewTops(headingLines.map(() => 'heading' as AnchorKind))
  if (!hPv || hPv.length !== hSrc.length) {
    anchors.value = []
    return
  }
  anchors.value = dedupeAnchors(
    hSrc.map((s, i) => ({ srcTop: s.top, pvTop: hPv[i]?.top ?? 0 }))
  )
}
/** 去掉重复/倒退的锚点（图片行底与紧邻段落顶可能重合，重复会让折线回折） */
function dedupeAnchors(list: ScrollAnchor[]): ScrollAnchor[] {
  const out: ScrollAnchor[] = []
  for (const a of list) {
    const prev = out[out.length - 1]
    if (prev && (a.srcTop <= prev.srcTop || a.pvTop <= prev.pvTop)) continue
    out.push(a)
  }
  return out
}

/** 生成 [源位置, 目标位置] 折线点，含首尾边界 */
function buildMap(fromMax: number, toMax: number, fromIsSource: boolean): Array<[number, number]> {
  const pts: Array<[number, number]> = [[0, 0]]
  for (const a of anchors.value) {
    const x = fromIsSource ? a.srcTop : a.pvTop
    const y = fromIsSource ? a.pvTop : a.srcTop
    if (x <= 0 || x >= fromMax) continue
    const prev = pts[pts.length - 1]
    if (prev && x <= prev[0]) continue
    pts.push([x, y])
  }
  pts.push([fromMax, toMax])
  return pts
}

function interp(pts: Array<[number, number]>, x: number): number {
  for (let i = 1; i < pts.length; i += 1) {
    const cur = pts[i]
    if (!cur) continue
    if (x <= cur[0]) {
      const prev = pts[i - 1] ?? [0, 0]
      const span = cur[0] - prev[0]
      const t = span > 0 ? (x - prev[0]) / span : 0
      return prev[1] + t * (cur[1] - prev[1])
    }
  }
  return pts[pts.length - 1]?.[1] ?? 0
}

function syncScroll(from: HTMLElement, to: HTMLElement | null, fromIsSource: boolean): void {
  if (!to || scrollSyncLock.value) return
  const fromMax = from.scrollHeight - from.clientHeight
  const toMax = to.scrollHeight - to.clientHeight
  if (fromMax <= 0 || toMax <= 0) return
  let next: number
  if (anchors.value.length >= 2) {
    next = interp(buildMap(fromMax, toMax, fromIsSource), from.scrollTop)
  } else {
    // 无可用锚点（标题太少/两侧对不上）→ 退回比例
    next = (from.scrollTop / fromMax) * toMax
  }
  next = Math.max(0, Math.min(toMax, Math.round(next)))
  if (Math.abs(to.scrollTop - next) < 1) return
  // 加锁防止对侧 scroll 事件回灌造成抖动
  scrollSyncLock.value = true
  to.scrollTop = next
  requestAnimationFrame(() => {
    scrollSyncLock.value = false
  })
}

function onEditScroll(): void {
  if (viewMode.value !== 'split' || scrollSide.value !== 'edit') return
  syncScroll(contentEl.value as HTMLElement, previewEl.value, true)
}

function onPreviewScroll(): void {
  if (viewMode.value !== 'split' || scrollSide.value !== 'preview') return
  syncScroll(previewEl.value as HTMLElement, contentEl.value, false)
}

/** 视图切到分屏、正文/预览重渲染、窗口尺寸变化后都要重量锚点 */
watch([publishedHtml, viewMode], () => {
  void nextTick(() => {
    rebuildAnchors()
    // 图片此时可能还没解码完（height=0），解码后补测一次
    void settlePreviewImages()
  })
})
watch(
  () => form.contentMarkdown,
  () => {
    if (viewMode.value !== 'split') return
    window.clearTimeout(anchorTimer)
    anchorTimer = window.setTimeout(() => {
      rebuildAnchors()
      void settlePreviewImages()
    }, 300)
  }
)
let anchorTimer = 0
function onSplitResize(): void {
  rebuildAnchors()
  void settlePreviewImages()
}
onMounted(() => {
  window.addEventListener('resize', onSplitResize, { passive: true })
  void settlePreviewImages()
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', onSplitResize)
  window.clearTimeout(anchorTimer)
  mirrorEl?.remove()
  mirrorEl = null
})

/** 正文快捷键：Ctrl/Cmd+B 加粗、+I 斜体、+K 链接 */
function onContentKeydown(e: KeyboardEvent): void {
  if (!(e.ctrlKey || e.metaKey)) return
  const key = e.key.toLowerCase()
  if (key === 'b') {
    e.preventDefault()
    void applyMd('bold')
  } else if (key === 'i') {
    e.preventDefault()
    void applyMd('italic')
  } else if (key === 'k') {
    e.preventDefault()
    void applyMd('link')
  }
}

/** FileReader → base64 data URL（Promise 化，便于多文件串行插入） */
function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/**
 * 选中图片文件后：逐个读为 base64 → 白名单校验 → 存入图片库 → 光标处插入**短引用** `![名称](img:<id>)`。
 * 这样正文里不会出现超长 base64 串，图片在预览/前台由 resolveImageRefs 还原显示。
 */
async function onPickImages(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = '' // 复位，便于重复选择同一文件
  if (files.length === 0) return
  const ta = contentEl.value
  let pos = ta ? ta.selectionStart : form.contentMarkdown.length
  let value = form.contentMarkdown
  let rejected = 0
  let compressedCount = 0
  let savedBytes = 0
  let oversizedCount = 0
  for (const file of files) {
    let dataUrl: string
    try {
      dataUrl = await readFileAsDataUrl(file)
    } catch {
      rejected += 1
      continue
    }
    if (!isAllowedDataImage(dataUrl)) {
      rejected += 1
      continue
    }
    const name = file.name.replace(/\.[^.]+$/, '') || '图片'
    // 上传前压缩：最长边 1600 / JPEG 0.85，避免原图 base64 撑大 IDB 与云同步信封
    const bytesIn = dataUrlBytes(dataUrl)
    let bytesOut = bytesIn
    try {
      const compressed = await compressImageDataUrl(dataUrl)
      dataUrl = compressed.dataUrl
      bytesOut = compressed.bytes
      if (compressed.compressed) {
        compressedCount += 1
        savedBytes += Math.max(0, bytesIn - bytesOut)
      }
    } catch {
      // 压缩失败（解码异常等）→ 按原图继续，不阻断插入
    }
    if (bytesOut > IMAGE_WARN_BYTES) oversizedCount += 1
    const saved = await store.addImage(name, dataUrl, bytesOut)
    const res = applyMarkdown('image', value, pos, pos, { alt: name, url: imageRef(saved.id) })
    value = res.value
    pos = res.selEnd
  }
  if (value === form.contentMarkdown) {
    if (rejected) toastAlert(`已跳过 ${rejected} 个不支持的图片（仅支持位图 base64，svg 被禁止）`, 'warning')
    return
  }
  form.contentMarkdown = value
  await nextTick()
  if (ta) {
    ta.focus()
    ta.setSelectionRange(pos, pos)
  }
  if (rejected) {
    toastAlert(`已插入图片，${rejected} 个不支持的格式被跳过（仅支持位图 base64）`, 'warning')
  } else if (compressedCount > 0) {
    const tip = `已压缩 ${compressedCount} 张图片，节省约 ${formatBytes(savedBytes)}`
    toastAlert(oversizedCount > 0 ? `${tip}；仍有 ${oversizedCount} 张超过 2MB` : tip, oversizedCount > 0 ? 'warning' : 'success')
  } else if (oversizedCount > 0) {
    toastAlert(`已插入图片，其中 ${oversizedCount} 张超过 2MB，建议压缩后再用于公众号`, 'warning')
  }
}

// ---------- 文中图片（缩略图条） ----------
/** 正文引用的图片（按出现顺序）；库中已无该图时标记 missing */
const articleImages = computed(() =>
  parseImageRefs(form.contentMarkdown).map(id => {
    const img = store.images.find(i => i.id === id)
    return { id, name: img?.name || '图片', dataUrl: img?.dataUrl || '', missing: !img }
  })
)

/** 点击缩略图：把正文里对应的短引用选中（便于定位） */
function locateImageRef(id: string): void {
  const ta = contentEl.value
  if (!ta) return
  const needle = imageRef(id)
  const idx = form.contentMarkdown.indexOf(needle)
  if (idx < 0) return
  ta.focus()
  ta.setSelectionRange(idx, idx + needle.length)
}

/** 移除图片：先清正文引用并保存，再由 store 决定是否回收图片库条目（被其它文章引用则保留） */
async function removeImageRef(id: string): Promise<void> {
  const name = articleImages.value.find(i => i.id === id)?.name ?? '这张图片'
  if (!await showConfirm(`从正文移除「${name}」？`, '移除')) return
  form.contentMarkdown = removeImageRefs(form.contentMarkdown, id)
  // 等 dirty watcher 落定再保存，否则 saveDraft 会因「尚未标记为脏」而跳过，导致图片库条目残留
  await nextTick()
  await saveDraft(true)
  await store.removeImage(id)
}

// ---------- 图库选择器 ----------
/** 正文插入用（多选） */
const libraryOpen = ref(false)
/** 封面选择用（单选） */
const coverPickerOpen = ref(false)

/** 当前已选的封面图（取自图库） */
const coverImage = computed<BlogImage | undefined>(() =>
  store.images.find(i => i.id === form.coverImageId)
)

/** 从图库插入：在光标处依次插入短引用（图片本体仍只在图库存一份） */
async function insertFromLibrary(images: BlogImage[]): Promise<void> {
  if (images.length === 0) return
  const ta = contentEl.value
  let pos = ta ? ta.selectionStart : form.contentMarkdown.length
  let value = form.contentMarkdown
  for (const img of images) {
    const res = applyMarkdown('image', value, pos, pos, { alt: img.name || '图片', url: imageRef(img.id) })
    value = res.value
    pos = res.selEnd
  }
  form.contentMarkdown = value
  await nextTick()
  if (ta) {
    ta.focus()
    ta.setSelectionRange(pos, pos)
  }
}

/** 封面选图（单选）：写入 coverImageId 并把封面类型切到「图片」 */
function pickCover(images: BlogImage[]): void {
  const img = images[0]
  if (!img) return
  form.coverImageId = img.id
  form.coverKind = 'image'
}

const article = computed(() => store.findArticle(props.articleId))
const canRead = computed(() => article.value !== undefined)

// ---------- 共享发布（单篇同步到服务器目录）----------
const { share: doShare, unshare: doUnshare, sharingId } = useBlogShare()
const isSharing = (): boolean => !!article.value && sharingId.value === article.value.id
const shareLabel = (): string => (article.value?.sharedAt ? '取消共享' : '共享')

async function onShare(): Promise<void> {
  const a = article.value
  if (!a) return
  if (a.status !== 'published') {
    toastAlert('仅已发布文章可共享到服务器', 'warning')
    return
  }
  if (isSharing()) return
  if (a.sharedAt) {
    const r = await doUnshare(a)
    toastAlert(r.ok ? '已取消共享' : r.error || '操作失败', r.ok ? 'success' : 'error')
  } else {
    const r = await doShare(a)
    toastAlert(r.ok ? '已共享到服务器' : r.error || '操作失败', r.ok ? 'success' : 'error')
  }
}

function fillFromArticle(): void {
  const a = article.value
  if (!a) return
  form.title = a.title
  form.subtitle = a.subtitle ?? ''
  form.slug = a.slug
  form.excerpt = a.excerpt
  form.contentMarkdown = a.contentMarkdown
  form.categoryId = a.categoryId ?? ''
  form.tagIds = [...a.tagIds]
  form.coverKind = a.coverKind
  form.coverToken = a.coverToken ?? ''
  form.coverImageId = a.coverImageId ?? ''
  form.seoTitle = a.seoTitle ?? ''
  form.seoDescription = a.seoDescription ?? ''
  form.typo = a.typo ? { ...a.typo } : { themeId: '' }
  baseRevision.value = a.revision
  snapshot = JSON.stringify(form)
  dirty.value = false
  refreshPreview()
}

watch(
  () => [props.articleId, store.loaded] as const,
  () => fillFromArticle(),
  { immediate: true }
)

watch(form, () => {
  dirty.value = JSON.stringify(form) !== snapshot
  if (dirty.value) saveState.value = 'unsaved'
  scheduleAutoSave()
})

// ---------- 预览 ----------
function refreshPreview(): void {
  // 正文里图片是 img:<id> 短引用，渲染前用图片库还原为 data URL，预览才会显示成图片
  const md = resolveImageRefs(form.contentMarkdown, id => store.imageUrlById.get(id))
  publishedHtml.value = decorateTypoHtml(renderMarkdown(md), typoThemeLive.value)
}
// 预览重渲染开销大（全量 markdown-it + 替换 DOM），连续输入时防抖 150ms
let previewTimer: number | undefined
function schedulePreview(): void {
  if (previewTimer !== undefined) window.clearTimeout(previewTimer)
  previewTimer = window.setTimeout(() => {
    previewTimer = undefined
    refreshPreview()
  }, 150)
}
watch(() => form.contentMarkdown, schedulePreview)
// 主题切换会改变标题装饰（找Tab 主题），预览需重渲染
watch(() => form.typo, schedulePreview)
watch(typoThemeLive, schedulePreview)
// 图片库变化（插入/移除图片）也要重渲染预览
watch(() => store.imageUrlById, schedulePreview)

let beforeunloadRegistered = false

// ---------- 自动保存 ----------
let timer: number | undefined
function scheduleAutoSave(): void {
  if (timer !== undefined) window.clearTimeout(timer)
  // 少于作者设定间隔时不清掉已有定时器，避免高频输入时反复重置导致永远不落盘
  timer = window.setTimeout(() => {
    void saveDraft(true)
  }, Math.max(1, store.settings.autoSaveSeconds) * 1000)
}
// 模块级同步：注册为「博客后台」模块的 flush。切换模块时编排器会在组件仍挂载时
// 同步调用它，把未保存的草稿写进 store/IDB，避免切走丢稿。
const unregisterModuleFlush = registerModuleFlush('blogAdmin', () => saveDraft(true))
onBeforeUnmount(() => {
  if (timer !== undefined) window.clearTimeout(timer)
  if (previewTimer !== undefined) window.clearTimeout(previewTimer)
  window.removeEventListener('keydown', onWindowKeydown)
  if (beforeunloadRegistered) window.removeEventListener('beforeunload', onBeforeUnloadGuard)
  unregisterModuleFlush()
  darkObserver?.disconnect()
  darkObserver = null
})

async function saveDraft(silent = false): Promise<void> {
  if (!dirty.value) {
    if (!silent) toastAlert('没有需要保存的改动', 'info')
    return
  }
  saveState.value = 'saving'
  const patch = {
    title: form.title.trim(),
    subtitle: form.subtitle.trim() || undefined,
    slug: form.slug.trim(),
    excerpt: form.excerpt.trim(),
    contentMarkdown: form.contentMarkdown,
    categoryId: form.categoryId || undefined,
    tagIds: [...form.tagIds],
    coverKind: form.coverKind,
    coverToken: form.coverToken.trim() || undefined,
    coverImageId: form.coverImageId.trim() || undefined,
    seoTitle: form.seoTitle.trim() || undefined,
    seoDescription: form.seoDescription.trim() || undefined,
    typo: { ...form.typo }
  }
  // 乐观锁：库中 revision 与打开时的基线不一致 → 说明另一标签页/设备已改过
  const res = await store.updateArticleWithRevision(props.articleId, patch, baseRevision.value)
  let updated = res.article ?? null
  if (res.status === 'conflict') {
    saveState.value = 'unsaved'
    const current = article.value?.revision ?? 0
    const ok = await showConfirm(
      `这篇文章已在其它标签页或设备被修改（版本 ${baseRevision.value} → ${res.currentRevision ?? current}）。仍用当前内容覆盖吗？`,
      '覆盖'
    )
    if (!ok) {
      toastAlert('已保留本地改动，请先合并对方的修改再保存', 'warning')
      return
    }
    updated = await store.updateArticle(props.articleId, patch)
  }
  if (!updated) {
    saveState.value = 'unsaved'
    toastAlert('保存失败：文章不存在', 'error')
    return
  }
  // store 会按标题/正文重算 slug 与摘要，回填保证界面与库一致
  form.slug = updated.slug
  form.excerpt = updated.excerpt
  baseRevision.value = updated.revision
  snapshot = JSON.stringify(form)
  dirty.value = false
  saveState.value = 'saved'
  savedAt.value = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  if (!silent) toastAlert('草稿已保存', 'success')
}

// ---------- 校验提示 ----------
/** 不触碰数据库、只做同一套校验，编辑器里就能提前看到「为什么发不出去」 */
const liveErrors = computed(() => {
  const a = article.value
  if (!a) return [] as string[]
  const draft = {
    ...a,
    title: form.title.trim(),
    slug: form.slug.trim(),
    contentMarkdown: form.contentMarkdown,
    categoryId: form.categoryId || undefined,
    tagIds: form.tagIds
  }
  return collectPublishErrors(draft, {
    takenSlugs: store.takenSlugs(props.articleId),
    knownCategoryIds: store.categories.map(c => c.id),
    knownTagIds: store.tags.map(t => t.id)
  })
})
/**
 * 底部实时提示：标题/正文为空属于显而易见的情况，不再在底部列表里反复提示，
 * 改为点击「发布」时由 publishArticle 统一校验并以 toast 告知。发布闸门本身不受影响。
 */
const SUPPRESSED_HINTS = new Set(['标题不可为空', '正文不可为空'])
const visibleErrors = computed(() => liveErrors.value.filter(e => !SUPPRESSED_HINTS.has(e)))

const slugReserved = computed(() => isReservedSlug(form.slug))
const excerptPreview = computed(
  () => form.excerpt.trim() || autoExcerpt(form.contentMarkdown, store.settings.excerptLength)
)
const readingMinutes = computed(() => estimateReadingMinutes(form.contentMarkdown))
const wordCount = computed(() => form.contentMarkdown.replace(/\s/g, '').length)

// ---------- 标签选择 ----------
function toggleTag(id: string): void {
  const index = form.tagIds.indexOf(id)
  if (index >= 0) form.tagIds.splice(index, 1)
  else form.tagIds.push(id)
}

// ---------- 发布 ----------
async function handlePublish(): Promise<void> {
  await saveDraft(true)
  const res = await store.publishArticle(props.articleId)
  if (!res.ok) {
    const detail = res.errors && res.errors.length > 0 ? res.errors.join('；') : ''
    toastAlert(detail || '发布失败', 'error')
    return
  }
  toastAlert('文章已发布', 'success')
}

// ---------- 发布到微信公众号草稿箱 ----------
const wechat = useWechatPublish()
const blogSettings = useBlogSettingsDialog()

async function handlePublishWechat(): Promise<void> {
  // 先把未保存改动落库，保证发出去的是最新正文（图片库本身即时入库，无需等保存）
  await saveDraft(true)
  const ok = await wechat.publish({
    title: form.title.trim(),
    digest: form.excerpt.trim(),
    contentMarkdown: form.contentMarkdown,
    coverImageId: form.coverImageId.trim() || undefined,
    // 图片库 id → dataUrl（与预览同一来源）
    resolveImage: (id) => store.imageUrlById.get(id),
    typo: { ...form.typo }
  })
  if (ok) {
    // 记「已发送公众号」：列表状态列据此显示「公众号」，随 blog.json 落盘并上云
    await store.setWechatSentAt(props.articleId, new Date().toISOString())
    toastAlert('已发布到公众号草稿箱', 'success')
  } else if (wechat.notConfigured.value) {
    // 未配置凭证：引导去博客设置页「微信公众号」
    blogSettings.openBlogSettings('wechat')
  } else if (wechat.egressIp.value) {
    // 白名单类失败：完整指引（含 IP）常驻在上方提示区，这里只给一次轻提示
    toastAlert('服务器出口 IP 未加入公众号白名单，请按上方提示操作', 'error')
  } else {
    toastAlert(wechat.error.value || '发布失败', 'error')
  }
}

/** 复制服务器出口 IP（公众号后台「IP 白名单」要填的就是它） */
function copyEgressIp(): void {
  void copyText(wechat.egressIp.value, '服务器出口 IP 已复制')
}

/** 复制公众号排版正文到剪贴板：与「发布到公众号」同一套转换，粘贴到公众号编辑器即保留格式 */
async function handleCopyWechat(): Promise<void> {
  if (!form.contentMarkdown.trim()) {
    toastAlert('正文内容为空，没有可复制的内容', 'info')
    return
  }
  const html = buildWechatContentHtml(
    form.contentMarkdown,
    (id) => store.imageUrlById.get(id),
    form.typo,
    store.settings.defaultTypoId
  )
  await copyRichHtml(html, form.contentMarkdown, '已复制公众号排版，去公众号编辑器粘贴即可')
}

// ---------- 关闭（有未保存改动时先问） ----------
async function handleClose(): Promise<void> {
  if (dirty.value) {
    if (!await showConfirm('有改动尚未保存，确定离开吗？', '放弃改动')) return
  }
  emit('close')
}

// ---------- 大纲（## / ###）与跳转 ----------
const outline = computed(() => {
  const items: Array<{ level: number; text: string; offset: number }> = []
  let offset = 0
  for (const line of form.contentMarkdown.split('\n')) {
    const m = /^(#{2,3})\s+(.+?)\s*$/.exec(line)
    if (m) {
      items.push({ level: m[1].length, text: m[2].replace(/[*`~]/g, '').trim(), offset })
    }
    offset += line.length + 1
  }
  return items
})

/** 点大纲项：切到编辑视图并把光标放到该标题所在行（浏览器会把光标滚入可视区） */
function jumpToHeading(offset: number): void {
  if (viewMode.value === 'preview') viewMode.value = 'edit'
  void nextTick(() => {
    const ta = contentEl.value
    if (!ta) return
    ta.focus()
    ta.setSelectionRange(offset, offset)
    closeSide()
  })
}

// ---------- 公众号效果预览（发之前先看，避免发到草稿箱才发现变样） ----------
function openWechatPreview(): void {
  if (!form.contentMarkdown.trim()) {
    toastAlert('正文内容为空，无需预览', 'info')
    return
  }
  // 与「发布到公众号」走完全相同的转换（列表摊平 / 表格保留 / 代码块折行 / 内联样式）
  wechatPreviewHtml.value = buildWechatContentHtml(
    form.contentMarkdown,
    (id) => store.imageUrlById.get(id),
    form.typo,
    store.settings.defaultTypoId
  )
  wechatPreviewOpen.value = true
}

// ---------- Ctrl/Cmd+S 保存 + 关页/刷新守卫 ----------
function onWindowKeydown(e: KeyboardEvent): void {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return
  e.preventDefault()
  void saveDraft()
}

function onBeforeUnloadGuard(e: BeforeUnloadEvent): void {
  if (!dirty.value) return
  // 现代浏览器忽略自定义文案，但必须 preventDefault + 赋值才会弹确认
  e.preventDefault()
  e.returnValue = ''
}

onMounted(() => {
  window.addEventListener('keydown', onWindowKeydown)
  beforeunloadRegistered = true
  window.addEventListener('beforeunload', onBeforeUnloadGuard)
  darkObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark')
  })
  darkObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
})

// ---------- slug 辅助 ----------
async function regenerateSlug(): Promise<void> {
  form.slug = slugify(form.title) || form.slug
  if (!form.slug) toastAlert('标题不含可用于 slug 的字符，请手工填写', 'warning')
}
</script>

<template>
  <!-- 编辑器以弹框形式呈现（原先占满后台内容区）。
       关闭动作统一走 handleClose：BaseDialog 的遮罩点击 / ESC 也汇到同一处，
       这样「有未保存改动」的二次确认不会被绕过。
       尺寸用 98vw/98vh 而不是 98%：BaseDialog 把 width 当 max-width、相对遮罩内边距盒计算，
       写 % 会被遮罩 padding 二次扣减（实测只剩 95%）。遮罩内边距在 blog-admin.css 里
       同步收成 1vh/1vw，两者相加正好铺满视口，面板即 98% × 98%。 -->
  <BaseDialog
    v-if="canRead"
    class="be-dialog"
    hide-header
    width="98vw"
    height="98vh"
    max-height="98vh"
    body-layout="flex-column"
    :close-on-overlay="false"
    @close="handleClose"
  >
  <section ref="rootEl" class="be">
    <div class="be-body">
      <!-- 左：正文 -->
      <div class="be-main">
      <!-- 固定区：顶栏（状态 + 操作）+ Markdown 工具栏 + 标题（sticky，相对 .ba-content 吸顶） -->
      <div class="be-fixed-head">
        <!-- 单卡片两行：① 左侧状态 / 右侧操作，中间留白 ② Markdown 工具栏 -->
        <div class="be-topcard">
          <div class="be-head">
            <!-- 左半：退出 + 视图 + 设置 + 保存状态 + 帮助 -->
            <div class="be-head-l">
              <button type="button" class="be-side-toggle" data-testid="blog-editor-close" @click="handleClose">
                <Icon name="close" :size="14" />
                <span>关闭</span>
              </button>
              <div class="be-view-switch" role="group" aria-label="编辑器视图">
                <button
                  v-for="m in (['edit', 'split', 'preview'] as const)"
                  :key="m"
                  type="button"
                  class="be-view-btn"
                  :class="{ active: viewMode === m }"
                  :data-testid="`blog-editor-view-${m}`"
                  @click="viewMode = m"
                >
                  {{ m === 'edit' ? '编辑' : m === 'split' ? '分屏' : '预览' }}
                </button>
              </div>
              <button
                type="button"
                class="be-side-toggle"
                :class="{ active: sideOpen }"
                :aria-expanded="sideOpen"
                aria-controls="blog-editor-side"
                data-testid="blog-editor-side-toggle"
                @click="toggleSide"
              >
                <span>文章设置</span>
              </button>
              <!-- 保存状态：比 toast 更让人安心（未保存 / 保存中 / 已保存 hh:mm） -->
              <span
                class="be-save-state"
                :class="`is-${saveState}`"
                data-testid="blog-editor-save-state"
                :title="dirty ? '有改动尚未保存（Ctrl/Cmd+S 保存）' : '内容已保存'"
              >
                <span class="be-save-dot" aria-hidden="true"></span>
                <template v-if="saveState === 'saving'">保存中…</template>
                <template v-else-if="saveState === 'unsaved'">未保存</template>
                <template v-else>已保存{{ savedAt ? ` ${savedAt}` : '' }}</template>
              </span>
              <button
                type="button"
                class="be-side-toggle"
                data-testid="blog-editor-help"
                aria-haspopup="dialog"
                @click="helpOpen = true"
              >
                <Icon name="info" :size="14" />
                <span>帮助</span>
              </button>
            </div>

            <!-- 右半：保存 / 公众号动作 / 发布 / 共享；窄屏整组换行到第二行，不会被拆散 -->
            <div class="be-head-r">
              <button type="button" class="ui-btn ui-btn--sm be-act be-act-save" data-testid="blog-editor-save-top" @click="saveDraft()">保存草稿</button>
              <!-- 文中图：列出正文已插入的所有图片，便于快速查看（预览/分屏均可用） -->
              <button
                type="button"
                class="ui-btn ui-btn--sm be-act be-act-images"
                :disabled="articleImages.length === 0"
                :title="articleImages.length === 0 ? '正文还没有插入图片' : `查看文中图片（${articleImages.length}）`"
                data-testid="blog-editor-images-top"
                @click="imageDialogOpen = true"
              >
                文中图{{ articleImages.length ? `（${articleImages.length}）` : '' }}
              </button>
              <button
                type="button"
                class="ui-btn ui-btn--sm be-typo-btn be-act be-act-typo"
                :title="`排版主题：${typoTheme.name}（点击更换）`"
                data-testid="blog-editor-typo-top"
                @click="typoOpen = true"
              >
                <!-- 「主题」二字固定不变，其后用当前主题色点分隔、再接当前主题名 -->
                <span class="be-typo-label">主题</span>
                <span class="be-typo-dot" :style="{ background: typoTheme.swatch }" aria-hidden="true"></span>
                <span class="be-typo-name" data-testid="blog-editor-typo-name">{{ typoTheme.name }}</span>
              </button>
              <button
                type="button"
                class="ui-btn ui-btn--sm be-act be-act-preview"
                title="按公众号草稿箱的排版规则预览正文（列表/表格/代码块已转换）"
                data-testid="blog-editor-wechat-preview-top"
                @click="openWechatPreview()"
              >
                公众号预览
              </button>
              <button
                type="button"
                class="ui-btn ui-btn--sm be-act be-act-wechat"
                :disabled="wechat.publishing.value || visibleErrors.length > 0"
                data-testid="blog-editor-publish-wechat-top"
                @click="handlePublishWechat()"
              >
                <span v-if="wechat.publishing.value" class="btn-spinner" aria-hidden="true"></span>
                {{ wechat.publishing.value ? '发布中' : '发布到公众号' }}
              </button>
              <button
                type="button"
                class="ui-btn ui-btn--sm be-act be-act-copy"
                title="按公众号排版规则复制正文，粘贴到公众号编辑器即可（不发送到草稿箱）"
                data-testid="blog-editor-copy-wechat-top"
                @click="handleCopyWechat()"
              >
                复制到公众号
              </button>
              <!-- 发布紧邻共享左侧：两步都是文章对外状态，放一起便于顺序操作 -->
              <button
                type="button"
                class="ui-btn ui-btn--sm be-act be-act-publish"
                :disabled="visibleErrors.length > 0"
                data-testid="blog-editor-publish-top"
                @click="handlePublish()"
              >
                发布
              </button>
              <button
                type="button"
                class="ui-btn ui-btn--sm be-act be-act-share"
                :disabled="article?.status !== 'published' || isSharing()"
                :title="article?.status !== 'published' ? '仅已发布可共享' : (article?.sharedAt ? '取消共享' : '共享到服务器')"
                data-testid="blog-editor-share-top"
                @click="onShare()"
              >
                {{ isSharing() ? '共享中…' : shareLabel() }}
              </button>
            </div>
          </div>

          <!-- Markdown 工具栏：第二行 -->
          <div v-if="viewMode !== 'preview'" class="be-md-toolbar" role="toolbar" aria-label="Markdown 编辑工具栏">
          <div class="be-md-groups">
            <template v-for="grp in toolbarGroups" :key="grp.group">
              <span class="be-md-sep" aria-hidden="true"></span>
              <div class="be-md-group">
                <template v-for="b in grp.items" :key="b.kind">
                  <!-- 表格：先选行列再插入（1~6 行 × 1~5 列） -->
                  <el-popover
                    v-if="b.kind === 'table'"
                    v-model:visible="tablePickerOpen"
                    placement="bottom-start"
                    :width="168"
                    trigger="click"
                    popper-class="be-tp-popper"
                  >
                    <template #reference>
                      <button type="button" class="be-md-btn" :title="b.title" :aria-label="b.title" data-testid="blog-editor-md-table">
                        {{ b.label }}
                      </button>
                    </template>
                    <div class="be-tp">
                      <div class="be-tp-tip" data-testid="blog-editor-table-tip">{{ tablePick.r }} 行 × {{ tablePick.c }} 列</div>
                      <div class="be-tp-grid">
                        <button
                          v-for="cell in TABLE_CELLS"
                          :key="cell.key"
                          type="button"
                          class="be-tp-cell"
                          :class="{ 'is-on': cell.r <= tablePick.r && cell.c <= tablePick.c }"
                          :data-testid="`blog-editor-table-${cell.r}-${cell.c}`"
                          @mouseenter="tablePick = { r: cell.r, c: cell.c }"
                          @click="insertTable(cell.r, cell.c)"
                        ></button>
                      </div>
                    </div>
                  </el-popover>
                  <button
                    v-else
                    type="button"
                    class="be-md-btn"
                    :title="b.title"
                    :aria-label="b.title"
                    :data-testid="`blog-editor-md-${b.kind}`"
                    @click="onToolbarClick(b)"
                  >
                    {{ b.label }}
                  </button>
                </template>
              </div>
            </template>
          </div>
        </div>
        </div>
        <label class="be-title-field">
          <span class="be-title-label">标题</span>
          <input
            v-model="form.title"
            class="be-title-input"
            placeholder="请输入文章标题"
            aria-label="标题"
            data-testid="blog-editor-title"
          />
        </label>
      </div>

      <!-- 发布校验错误 / 公众号发布进度 / 公众号发布失败：固定区下方，发布后不用滚到底部也能看到 -->
      <div v-if="visibleErrors.length || wechat.publishing.value || wechat.error.value" class="be-alerts">
        <ul v-if="visibleErrors.length" class="be-errors" data-testid="blog-editor-errors">
          <li v-for="e in visibleErrors" :key="e">{{ e }}</li>
        </ul>
        <p v-if="wechat.publishing.value" class="be-hint" data-testid="blog-editor-wechat-status">
          {{ wechat.progressMsg.value }}<span v-if="wechat.progressTotal.value">（{{ wechat.progressStep.value }}/{{ wechat.progressTotal.value }}）</span>
        </p>
        <!-- 公众号发布失败常驻展示：toast 几秒就消失，白名单类错误需要照着 IP 去后台配置 -->
        <div v-else-if="wechat.error.value" class="be-wx-error" data-testid="blog-editor-wechat-error">
          <p class="be-wx-msg">{{ wechat.error.value }}</p>
          <div v-if="wechat.egressIp.value" class="be-wx-ip" data-testid="blog-editor-egress-ip">
            <!-- 文案里已含 IP，这里只给可复制的一颗「胶囊」，不再重复标签 -->
            <code class="be-wx-ip-val">{{ wechat.egressIp.value }}</code>
            <button type="button" class="ui-btn ui-btn--sm" data-testid="blog-editor-copy-egress-ip" @click="copyEgressIp">复制 IP</button>
            <a class="be-wx-link" href="https://mp.weixin.qq.com/" target="_blank" rel="noopener noreferrer">打开公众号后台</a>
            <span class="be-wx-alt">或改用「复制到公众号」手动粘贴</span>
          </div>
        </div>
      </div>

        <div class="be-editor-wrap" :class="`is-${viewMode}`">
          <textarea
            v-if="viewMode !== 'preview'"
            ref="contentEl"
            v-model="form.contentMarkdown"
            class="be-md"
            :style="typoVarStyle"
            placeholder="用 Markdown 书写正文…"
            aria-label="正文 Markdown"
            spellcheck="false"
            data-testid="blog-editor-content"
            @keydown="onContentKeydown"
            @scroll.passive="onEditScroll"
            @mouseenter="scrollSide = 'edit'"
            @focus="scrollSide = 'edit'"
          ></textarea>
          <!-- v-html 的内容来自 markdown-it（html:false，仅白名单图片 data URL），不含可执行脚本 -->
          <div
            v-if="viewMode !== 'edit'"
            ref="previewEl"
            class="be-preview md-body"
            :style="typoVarStyle"
            :data-hr="typoHr || undefined"
            :data-typo="typoThemeLive?.id || undefined"
            data-testid="blog-editor-preview"
            @scroll.passive="onPreviewScroll"
            @mouseenter="scrollSide = 'preview'"
            v-html="publishedHtml"
          ></div>
        </div>
        <!-- 隐藏的图片选择框：由工具栏「图片」按钮触发，选择后转 base64 内联插入 -->
        <input
          ref="fileInput"
          type="file"
          accept="image/*"
          multiple
          class="be-file-hidden"
          data-testid="blog-editor-image-input"
          @change="onPickImages"
        />
      </div>

      </div>

    <!-- 遮罩：点击收起右侧抽屉 -->
    <div class="be-side-overlay" :class="{ 'is-open': sideOpen }" @click="closeSide" aria-hidden="true"></div>

    <!-- 右：元数据抽屉（点击顶栏「设置」向左滑出，再次点击或点遮罩滑回） -->
    <aside id="blog-editor-side" class="be-side" :class="{ 'is-open': sideOpen }" :aria-hidden="!sideOpen">
      <div class="be-side-head">
        <h2 class="be-side-title">文章设置</h2>
        <button type="button" class="be-side-close" aria-label="收起设置" data-testid="blog-editor-side-close" @click="closeSide">
          <Icon name="close" :size="14" />
        </button>
      </div>
        <BlogTypoPanel v-model="form.typo" @open="typoOpen = true" />

        <div class="be-block">
          <h3 class="be-block-title">大纲</h3>
          <p v-if="outline.length === 0" class="be-stat">正文里还没有 ## / ### 标题</p>
          <ul v-else class="be-outline" data-testid="blog-editor-outline">
            <li v-for="(h, i) in outline" :key="`${h.offset}-${i}`">
              <button
                type="button"
                class="be-outline-item"
                :class="`is-h${h.level}`"
                :data-testid="`blog-editor-outline-${i}`"
                :title="h.text"
                @click="jumpToHeading(h.offset)"
              >
                {{ h.text }}
              </button>
            </li>
          </ul>
        </div>

      <div class="be-block">
          <h3 class="be-block-title">发布</h3>
          <label class="be-field">
            <span class="be-label">状态</span>
            <div class="be-static">{{ ARTICLE_STATUS_LABELS[article!.status] }}</div>
          </label>
          <label class="be-field">
            <span class="be-label">slug（文章地址）</span>
            <div class="be-inline">
              <el-input v-model="form.slug" size="small" class="be-flex" placeholder="article-url" data-testid="blog-editor-slug" />
              <button type="button" class="be-mini" title="按标题重新生成" @click="regenerateSlug">生成</button>
            </div>
          </label>
          <p v-if="slugReserved" class="be-warn">该 slug 是系统保留字，发布时会被拦截</p>
          <label class="be-field">
            <span class="be-label">分类</span>
            <select v-model="form.categoryId" class="be-select" data-testid="blog-editor-category">
              <option value="">未分类</option>
              <option v-for="c in store.categories" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select>
          </label>
          <div class="be-field">
            <span class="be-label">标签</span>
            <div v-if="store.tags.length === 0" class="be-hint">还没有标签，可到「标签」页新建</div>
            <div v-else class="be-tag-picker">
              <button
                v-for="t in store.tags"
                :key="t.id"
                type="button"
                class="be-tag"
                :class="{ 'is-on': form.tagIds.includes(t.id) }"
                @click="toggleTag(t.id)"
              >
                {{ t.name }}
              </button>
            </div>
          </div>
        </div>

        <div class="be-block">
          <h3 class="be-block-title">摘要与封面</h3>
          <label class="be-field">
            <span class="be-label">副标题</span>
            <el-input v-model="form.subtitle" size="small" placeholder="可选，显示在标题下方" />
          </label>
          <label class="be-field">
            <span class="be-label">摘要（留空自动截取正文）</span>
            <textarea v-model="form.excerpt" rows="3" class="be-textarea" placeholder="自动截取结果会随正文变化"></textarea>
          </label>
          <p class="be-hint">列表将展示：{{ excerptPreview || '（暂无正文）' }}</p>
          <label class="be-field">
            <span class="be-label">封面</span>
            <select v-model="form.coverKind" class="be-select" data-testid="blog-editor-cover-kind">
              <option value="none">无</option>
              <option value="image">图片</option>
              <option value="gradient">渐变</option>
              <option value="solid">纯色</option>
            </select>
          </label>
          <div v-if="form.coverKind === 'image'" class="be-field">
            <span class="be-label">封面图片（来自图库）</span>
            <div class="be-cover-pick">
              <span class="be-cover-thumb">
                <img v-if="coverImage" :src="coverImage.dataUrl" :alt="coverImage.name" />
                <span v-else class="be-hint">未选择</span>
              </span>
              <button type="button" class="be-mini" data-testid="blog-editor-cover-pick" @click="coverPickerOpen = true">
                选择
              </button>
              <button
                v-if="form.coverImageId"
                type="button"
                class="be-mini"
                data-testid="blog-editor-cover-clear"
                @click="form.coverImageId = ''"
              >
                清除
              </button>
            </div>
            <p v-if="form.coverImageId && !coverImage" class="be-warn">所选封面图已不在图库中，请重新选择</p>
          </div>
          <label v-if="form.coverKind !== 'none' && form.coverKind !== 'image'" class="be-field">
            <span class="be-label">封面色值 / 渐变</span>
            <el-input v-model="form.coverToken" size="small" placeholder="如 linear-gradient(135deg,#60a5fa,#a78bfa)" />
          </label>
        </div>

        <div class="be-block">
          <h3 class="be-block-title">SEO</h3>
          <label class="be-field">
            <span class="be-label">SEO 标题（留空用文章标题）</span>
            <el-input v-model="form.seoTitle" size="small" />
          </label>
          <label class="be-field">
            <span class="be-label">SEO 描述（留空用摘要）</span>
            <textarea v-model="form.seoDescription" rows="2" class="be-textarea"></textarea>
          </label>
        </div>

        <div class="be-block">
          <h3 class="be-block-title">统计</h3>
          <p class="be-stat">正文字数 {{ wordCount }} · 约 {{ readingMinutes }} 分钟读完</p>
        </div>
    </aside>



    <!-- Markdown 语法帮助弹框 -->
    <BaseDialog v-if="helpOpen" title="Markdown 语法帮助" width="760px" max-height="86vh" @close="helpOpen = false">
      <div class="md-help">
        <p class="md-help-intro">以下为常用 Markdown 语法，右侧为渲染效果（与编辑器「预览」一致）。</p>
        <div v-for="item in mdHelpItems" :key="item.name" class="md-help-row">
          <div class="md-help-head">{{ item.name }}</div>
          <pre class="md-help-code">{{ item.syntax }}</pre>
          <div v-if="item.sample" class="md-help-preview md-body" v-html="renderMarkdown(item.sample)"></div>
          <p v-else class="md-help-note">{{ item.note }}</p>
        </div>
      </div>
    </BaseDialog>

    <!-- 文中图片清单弹框：列出正文所有已插入图片，便于快速查看/定位/移除 -->
    <BaseDialog v-if="imageDialogOpen" :title="`文中图片（${articleImages.length}）`" width="720px" max-height="84vh" @close="imageDialogOpen = false">
      <div class="img-dialog">
        <p v-if="articleImages.length === 0" class="img-dialog-empty">正文还没有插入图片。点工具栏「图库」或「图片」即可插入。</p>
        <ul v-else class="img-dialog-grid">
          <li v-for="(img, idx) in articleImages" :key="img.id" class="img-dialog-card">
            <button
              type="button"
              class="img-dialog-thumb"
              :class="{ 'is-missing': img.missing }"
              :title="img.missing ? '图片缺失（可能未同步到本机）' : `在正文定位：${img.name}`"
              :data-testid="`blog-editor-dialog-image-${img.id}`"
              @click="openImageInText(img.id)"
            >
              <img v-if="!img.missing" :src="img.dataUrl" :alt="img.name" />
              <span v-else class="img-dialog-missing">缺失</span>
            </button>
            <div class="img-dialog-meta">
              <span class="img-dialog-idx">第 {{ idx + 1 }} 张</span>
              <span class="img-dialog-name" :title="img.name">{{ img.name }}</span>
            </div>
            <div class="img-dialog-ops">
              <button type="button" class="img-dialog-op" title="在正文定位该图" @click="openImageInText(img.id)">定位</button>
              <button type="button" class="img-dialog-op img-dialog-op--danger" title="从正文移除该图" @click="removeImageRef(img.id)">移除</button>
            </div>
          </li>
        </ul>
      </div>
    </BaseDialog>

    <!-- 公众号效果预览：与「发布到公众号」同一套转换，375px 宽模拟手机正文 -->
    <BaseDialog
      v-if="wechatPreviewOpen"
      title="公众号效果预览"
      width="430px"
      max-height="88vh"
      data-testid="blog-editor-wechat-preview-dialog"
      @close="wechatPreviewOpen = false"
    >
      <div class="be-wx-preview">
        <p class="be-wx-tip">按草稿箱规则转换后的正文（375px 宽）。列表、代码块已处理，表格保留真实表头与列，实际效果以公众号为准。</p>
        <div class="be-wx-phone">
          <div class="be-wx-body" data-testid="blog-editor-wechat-preview-body" v-html="wechatPreviewHtml"></div>
        </div>
      </div>
    </BaseDialog>

    <!-- 排版主题选择：顶栏 / 底部操作条「主题」按钮与右栏「换主题」共用 -->
    <BlogTypoDialog
      v-if="typoOpen"
      :theme-id="form.typo.themeId"
      :default-id="store.settings.defaultTypoId ?? ''"
      :content-markdown="form.contentMarkdown"
      :typo="form.typo"
      @apply="onApplyTypo"
      @set-default="(id) => void store.updateSettings({ defaultTypoId: id })"
      @close="typoOpen = false"
    />

    <!-- 图库选择器：正文插入（多选）/ 封面选择（单选） -->
    <BlogImagePicker
      v-if="libraryOpen"
      multiple
      title="从图库插入图片"
      @select="insertFromLibrary"
      @close="libraryOpen = false"
    />
    <BlogImagePicker
      v-if="coverPickerOpen"
      title="选择封面图片"
      @select="pickCover"
      @close="coverPickerOpen = false"
    />

  </section>
  </BaseDialog>

  <div v-else class="be-missing">
    这篇文章不存在或已被彻底删除。<button type="button" class="ui-btn ui-btn--sm" @click="emit('close')">返回列表</button>
  </div>
</template>

<style scoped>
.be {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: var(--space-4) var(--space-5) var(--space-5);
  /* 弹框形态：撑满 .bd-body 剩余高度并自己滚动（顶栏 sticky 依赖此滚动容器）。
     原先在页面里它是随 `.ba-content` 滚动的普通 section。 */
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

/* 顶部单卡片：第 1 行（状态 + 操作）+ 第 2 行（Markdown 工具栏），共用一层边框/阴影 */
.be-topcard {
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: var(--ds-card, #ffffff);
  box-shadow: var(--shadow-sm, 0 1px 2px rgba(15, 23, 42, 0.06));
  overflow: hidden;
}

/* 第 1 行：左半状态、右半操作，中间留白（space-between） */
.be-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 6px 8px;
  border-bottom: 1px solid var(--ds-line, #ececf0);
}
.be-head-l,
.be-head-r {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}
.be-head-l { gap: var(--space-2); }
/* 右半：操作按钮。gap/padding 略收紧，保证 1440 屏下与左半同排放下 */
.be-head-r { gap: 5px; margin-left: auto; justify-content: flex-end; }
.be-head-r > .ui-btn { padding: 0 10px; }

/* 顶栏 8 个动作各一种低饱和底色：--be-tone 与卡片面混合出浅底，文字用 --be-ink。
   暗色下 --ds-card 变深、--be-ink 提亮，无需另配浅色补丁。仅在编辑器顶栏生效。 */
.be-head-r > .be-act {
  background-color: color-mix(in srgb, var(--be-tone) 12%, var(--ds-card));
  border-color: color-mix(in srgb, var(--be-tone) 30%, transparent);
  color: var(--be-ink);
}
.be-head-r > .be-act:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--be-tone) 20%, var(--ds-card));
  border-color: color-mix(in srgb, var(--be-tone) 48%, transparent);
  color: var(--be-ink);
}
.be-act-save    { --be-tone: #6366f1; --be-ink: #3730a3; }
.be-act-images  { --be-tone: #0891b2; --be-ink: #0e7490; }
.be-act-typo    { --be-tone: #8b5cf6; --be-ink: #6d28d9; }
.be-act-preview { --be-tone: #64748b; --be-ink: #475569; }
.be-act-wechat  { --be-tone: #f59e0b; --be-ink: #b45309; }
.be-act-copy    { --be-tone: #ec4899; --be-ink: #be185d; }
.be-act-publish { --be-tone: #10b981; --be-ink: #047857; }
.be-act-share   { --be-tone: #ef4444; --be-ink: #b91c1c; }
html.dark .be-head-r > .be-act-save    { --be-ink: #a5b4fc; }
html.dark .be-head-r > .be-act-images  { --be-ink: #67e8f9; }
html.dark .be-head-r > .be-act-typo    { --be-ink: #c4b5fd; }
html.dark .be-head-r > .be-act-preview { --be-ink: #cbd5e1; }
html.dark .be-head-r > .be-act-wechat  { --be-ink: #fcd34d; }
html.dark .be-head-r > .be-act-copy    { --be-ink: #f9a8d4; }
html.dark .be-head-r > .be-act-publish { --be-ink: #6ee7b7; }
html.dark .be-head-r > .be-act-share   { --be-ink: #fca5a5; }

.be-view-switch {
  display: flex;
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-pill, 999px);
  overflow: hidden;
}

.be-view-btn {padding: 0 var(--space-3);
  border: none;
  background-color: var(--ds-card, #ffffff);
  color: var(--ds-text-2);
  font-size: var(--font-size-xs, 12px);
  cursor: pointer;
  height: 36px;}

.be-view-btn.active {
  background-color: var(--color-primary-soft, #eff6ff);
  color: var(--color-primary-text);
}

.be-side-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-pill, 999px);
  background-color: var(--ds-card, #ffffff);
  color: var(--ds-text-2);
  font-size: var(--font-size-xs, 12px);
  cursor: pointer;
}

.be-side-toggle.active {
  background-color: var(--color-primary-soft, #eff6ff);
  color: var(--color-primary-text);
  border-color: var(--color-primary, #3b82f6);
}

.be-body {
  display: flex;
  gap: var(--space-3);
  align-items: stretch;
  /* 必须 nowrap：wrap 模式下多行 flex 的行高由内容撑开，
     .be-main 会被正文撑到数千 px，高度链断掉 → 两侧只能跟着 .be 整体滚，
     分屏里左右无法各自独立滚动。 */
  flex-wrap: nowrap;
  /* 弹框形态下撑满剩余高度：正文区跟着面板一起长高，而不是留一大片空白 */
  flex: 1 1 auto;
  min-height: 0;
}

.be-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-height: 0;
}

/* 标题行：固定文案「标题」+ 输入框（标签常显，不依赖 placeholder） */
.be-title-field {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.be-title-label {
  flex: none;
  color: var(--ds-text-2);
  font-size: var(--font-size-xs, 12px);
  font-weight: var(--font-weight-medium, 500);
  line-height: 1;
  white-space: nowrap;
}

.be-title-input {
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
  height: 40px;
  padding: 0 var(--space-3);
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: var(--ds-card, #ffffff);
  color: var(--ds-text);
  font-family: inherit;
  font-size: var(--font-size-lg, 16px);
  font-weight: var(--font-weight-medium, 500);
}

.be-editor-wrap {
  display: flex;
  gap: var(--space-2);
  /* 弹框形态：吃掉 .be-main 的剩余高度让编辑区填满（原 420px 是页面内的最小高） */
  flex: 1 1 auto;
  min-height: 420px;
}

/* ===== Markdown 工具栏 ===== */
/* 吸顶：相对滚动容器 .ba-content（BlogAdminView）；sticky 保留原占位，无布局跳动。
   z-index 20：高于普通流内容，低于右侧设置抽屉(200)与弹框(300)。 */
/* 吸顶：滚动容器是 BaseDialog 的 .bd-body（已归零内边距）；
   top 取负值补掉 .be 自身的 padding-top，否则那 16px 会透出滚动内容。
   sticky 保留原占位，无布局跳动。z-index 20：高于普通流内容，低于设置抽屉(200)与其它弹框(300)。 */
.be-fixed-head {
  position: sticky;
  top: calc(-1 * var(--space-4, 16px));
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  background-color: var(--ds-bg, #f7f8fa);
  padding: var(--space-4, 16px) 0 10px;
  margin-bottom: var(--space-2);
}

/* 第 2 行：Markdown 工具栏（边框/阴影由 .be-topcard 提供） */
.be-md-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 5px 8px;
}

/* 工具栏按钮分组（模板里的表格弹层与普通按钮共用） */
.be-md-groups {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}


.be-md-group {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.be-md-sep {
  align-self: stretch;
  width: 1px;
  margin: 2px 2px;
  background-color: var(--ds-line, #ececf0);
}

.be-md-btn {padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: transparent;
  color: var(--ds-text-2);
  font-size: var(--fs-caption, 12px);
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  height: 36px;}

.be-md-btn:hover {
  background-color: var(--ds-card-2, #f7f8fa);
  color: var(--ds-text);
}

.be-md-btn:active {
  background-color: var(--color-primary-soft, #eff6ff);
  color: var(--color-primary-text);
}

/* 隐藏的图片文件选择框：不应占据任何布局空间 */
.be-file-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}

.be-md,
.be-preview {
  flex: 1 1 0;
  min-width: 0;
  /* 关键：min-height:0 让 flex 子项能收缩到父容器高度以下，
     配合父级 height 链才能真正"各自滚动"而不是被内容撑高 */
  min-height: 0;
  max-height: 100%;
  padding: var(--space-3);
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-card, 12px);
  background-color: var(--ds-card, #ffffff);
}

/* 分屏左右共用一套阅读排版：字号 16px / 行高 1.75 / 段距 0.9em。
   两端都消费同一组 --t-*（typoVarStyle），所以切换排版主题时左右同步变化，
   不会出现「左边 16px、右边 13px」这种一眼可见的不一致。
   16px × 1.75 是中文长文的通用舒适区间（行宽 ~40 汉字时最易读）。 */
.be-md,
.be-preview {
  font-family: var(--t-font, inherit);
  font-size: var(--t-font-size, var(--fs-lg, 16px));
  line-height: var(--t-line-height, var(--line-height-relaxed, 1.75));
  letter-spacing: 0.01em;
  overflow-y: auto;
  /* 屏蔽浏览器按滚动位置自动"锚定"内容，左右对齐靠我们的同步逻辑 */
  overflow-anchor: none;
}

.be-md {
  resize: vertical;
  /* 分屏/单编辑时自己滚，不把 .be 顶长 */
}

.be-preview {
  color: var(--ds-text);
}

.be-side {
  /* 抽屉贴在弹框面板右缘（面板已 position:relative），不再相对视口 fixed：
     否则会滑出弹框、盖住遮罩与页面。 */
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 200;
  width: 320px;
  max-width: 86vw;
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  background-color: var(--ds-card, #ffffff);
  border-left: 1px solid var(--ds-line, #ececf0);
  box-shadow: -8px 0 24px rgba(15, 23, 42, 0.10);
  transform: translateX(100%);
  transition: transform 0.25s ease;
  overflow-y: auto;
}

.be-side.is-open {
  transform: translateX(0);
}

.be-side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: 2px;
}

.be-side-title {
  margin: 0;
  font-size: var(--font-size-base, 14px);
  font-weight: var(--font-weight-semibold, 600);
  color: var(--ds-text);
}

.be-side-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: var(--ds-card, #ffffff);
  color: var(--ds-text-2);
  cursor: pointer;
}

.be-side-close:hover {
  color: var(--color-primary-text);
  border-color: var(--color-primary, #3b82f6);
}

.be-side-overlay {
  /* 同 .be-side：只在弹框面板内铺一层，不能盖住整页遮罩 */
  position: absolute;
  inset: 0;
  z-index: 150;
  background-color: rgba(15, 23, 42, 0.35);
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.25s ease, visibility 0.25s ease;
}

.be-side-overlay.is-open {
  opacity: 1;
  visibility: visible;
}

.be-block {
  padding: var(--space-3);
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-card, 12px);
  background-color: var(--ds-card, #ffffff);
}

.be-block-title {
  margin: 0 0 var(--space-2);
  font-size: var(--ds-fs-section, 16px);
  font-weight: var(--font-weight-semibold, 600);
  color: var(--ds-text);
}

.be-field {
  display: block;
  margin-bottom: 10px;
}

.be-label {
  display: block;
  margin-bottom: var(--space-1);
  color: var(--ds-text-2);
  font-size: var(--font-size-xs, 12px);
}

.be-static {
  color: var(--ds-text);
  font-size: var(--font-size-sm, 13px);
}

.be-inline {
  display: flex;
  align-items: center;
  gap: 6px;
}

.be-flex { flex: 1 1 auto; }

.be-mini {
  flex: 0 0 auto;
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: var(--ds-card, #ffffff);
  color: var(--ds-text-2);
  font-size: var(--font-size-xs, 12px);
  cursor: pointer;
}

.be-select,
.be-input {
  width: 100%;
  height: 30px;
  padding: 0 var(--space-2);
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: var(--color-bg-input, #ffffff);
  color: var(--ds-text);
  font-family: inherit;
  font-size: var(--font-size-sm, 13px);
}

.be-textarea {
  width: 100%;
  resize: vertical;
}

/* 顶栏 / 底部操作条的「主题」按钮：「主题」固定文案 + 主题色点 + 当前主题名 */
.be-typo-btn { gap: 6px; white-space: nowrap; flex: none; }
.be-typo-label { flex: none; }
/* 主题名最长 5 字（经典公众号），限宽 + 省略兜底，避免任何异常名称把按钮撑爆 */
.be-typo-name {
  flex: none;
  max-width: 6em;
  overflow: hidden;
  text-overflow: ellipsis;
}
.be-typo-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex: none;
  border: 1px solid rgba(15, 23, 42, 0.12);
}

.be-tag-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.be-tag {
  padding: 2px 8px;
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-pill, 999px);
  background-color: var(--ds-card, #ffffff);
  color: var(--ds-text-2);
  font-size: var(--font-size-xs, 12px);
  cursor: pointer;
}

.be-tag.is-on {
  border-color: var(--color-primary, #3b82f6);
  background-color: var(--color-primary-soft, #eff6ff);
  color: var(--color-primary-text);
}

.be-hint,
.be-stat {
  margin: 0;
  color: var(--ds-text-3);
  font-size: var(--font-size-xs, 11px);
  line-height: var(--line-height-relaxed, 1.6);
}

.be-warn {
  margin: -6px 0 10px;
  color: var(--color-error-text);
  font-size: var(--font-size-xs, 12px);
}

/* 封面图选择（取自图库） */
.be-cover-pick {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.be-cover-thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1 1 auto;
  min-width: 0;
  height: 56px;
  overflow: hidden;
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: var(--ds-card-2, #f7f8fa);
}

.be-cover-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}


.be-alerts {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid rgba(239, 68, 68, 0.35);
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: rgba(239, 68, 68, 0.06);
}

.be-errors {
  margin: 0;
  padding-left: var(--space-4);
  color: var(--color-error-text);
  font-size: var(--font-size-xs, 12px);
  line-height: var(--line-height-relaxed, 1.7);
}

/* 公众号发布失败：文案 + 出口 IP（可复制）+ 后台入口；窄屏自动换行 */
.be-wx-error {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.be-wx-msg {
  margin: 0;
  color: var(--color-error-text);
  font-size: var(--font-size-xs, 12px);
  line-height: var(--line-height-relaxed, 1.7);
  /* 发布自检是多行编号清单 + 可能很长的外链 URL：保留换行、允许长串折行 */
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.be-wx-ip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.be-wx-ip-val {
  padding: 3px 8px;
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: 6px;
  background-color: var(--ds-card, #ffffff);
  color: var(--ds-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--fs-caption, 12px);
}

.be-wx-link {
  color: var(--color-primary-text);
  font-size: var(--font-size-xs, 12px);
  text-decoration: none;
}

.be-wx-link:hover {
  text-decoration: underline;
}

.be-wx-alt {
  color: var(--ds-text-3);
  font-size: var(--font-size-xs, 12px);
}


.be-missing {
  padding: 40px 16px;
  color: var(--ds-text-2);
  text-align: center;
}

/* ===== Markdown 语法帮助弹框 ===== */
.md-help-intro {
  margin: 0 0 14px;
  color: var(--ds-text-2);
  font-size: var(--font-size-sm, 13px);
}

.md-help-row {
  margin-bottom: 14px;
  padding-bottom: 14px;
  border-bottom: 1px dashed var(--ds-line, #ececf0);
}

.md-help-row:last-child {
  margin-bottom: 0;
  padding-bottom: 0;
  border-bottom: none;
}

.md-help-head {
  margin: 0 0 6px;
  font-size: var(--font-size-sm, 13px);
  font-weight: var(--font-weight-semibold, 600);
  color: var(--ds-text);
}

.md-help-code {
  margin: 0 0 6px;
  padding: 8px 10px;
  background-color: var(--ds-card-2, #f7f8fa);
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: var(--font-size-xs, 12px);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  color: var(--ds-text);
  overflow-x: auto;
}

.md-help-preview {
  margin: 0;
  padding: 8px 10px;
  background-color: var(--ds-card, #ffffff);
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  font-size: var(--font-size-sm, 14px);
}

.md-help-note {
  margin: 0;
  color: var(--ds-text-3);
  font-size: var(--font-size-xs, 12px);
}

/* ===== 文中图片清单弹框 ===== */
.img-dialog-empty {
  margin: 0;
  padding: var(--space-6) var(--space-2);
  text-align: center;
  color: var(--ds-text-3);
  font-size: var(--font-size-sm, 13px);
}

.img-dialog-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.img-dialog-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: var(--space-2);
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: var(--ds-card, #ffffff);
}

.img-dialog-thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 96px;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: var(--ds-card-2, #f7f8fa);
  cursor: pointer;
}

.img-dialog-thumb:hover {
  border-color: var(--color-primary, #3b82f6);
}

.img-dialog-thumb.is-missing {
  cursor: default;
}

.img-dialog-thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  background-color: var(--ds-card-2, #f7f8fa);
}

.img-dialog-missing {
  color: var(--ds-text-3);
  font-size: var(--font-size-sm, 13px);
}

.img-dialog-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.img-dialog-idx {
  color: var(--ds-text-3);
  font-size: var(--font-size-xs, 11px);
}

.img-dialog-name {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--ds-text);
  font-size: var(--font-size-xs, 12px);
}

.img-dialog-ops {
  display: flex;
  gap: 6px;
}

.img-dialog-op {
  flex: 1 1 auto;
  padding: var(--space-1) 0;
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
  background-color: var(--ds-card, #ffffff);
  color: var(--ds-text-2);
  font-size: var(--font-size-xs, 12px);
  cursor: pointer;
}

.img-dialog-op:hover {
  color: var(--color-primary-text);
  border-color: var(--color-primary, #3b82f6);
}

.img-dialog-op--danger:hover {
  color: var(--color-error-text);
  border-color: var(--color-error, #ef4444);
}

/* ===== 表格行列选择器 ===== */
.be-tp-tip {
  margin-bottom: 6px;
  font-size: var(--font-size-xs, 12px);
  color: var(--ds-text-2);
  text-align: center;
}

.be-tp-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: var(--space-1);
}

.be-tp-cell {
  width: 100%;
  aspect-ratio: 1 / 1;
  padding: 0;
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: 3px;
  background: var(--ds-card, #ffffff);
  cursor: pointer;
}

.be-tp-cell.is-on {
  border-color: var(--color-primary, #3b82f6);
  background: var(--color-primary-soft, rgba(59, 130, 246, 0.15));
}

/* ===== 侧栏大纲 ===== */
.be-outline {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 220px;
  overflow-y: auto;
}

.be-outline-item {
  display: block;
  width: 100%;
  padding: 4px 6px;
  border: none;
  border-left: 2px solid transparent;
  background: none;
  color: var(--ds-text);
  font-size: var(--font-size-xs, 12px);
  line-height: 1.5;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.be-outline-item.is-h3 {
  padding-left: 18px;
  color: var(--ds-text-2);
}

.be-outline-item:hover {
  color: var(--color-primary-text);
  border-left-color: var(--color-primary, #3b82f6);
  background: var(--color-bg-hover, #f1f5f9);
}

/* ===== 顶栏保存状态 ===== */
.be-save-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border-radius: var(--radius-full, 9999px);
  font-size: var(--font-size-xs, 12px);
  color: var(--ds-text-2);
  background: var(--color-bg-hover, #f1f5f9);
  white-space: nowrap;
}

.be-save-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.75;
}

.be-save-state.is-unsaved {
  color: var(--color-warning-text);
  background: var(--color-warning-soft, #fef3c7);
}

.be-save-state.is-saving {
  color: var(--color-primary-text);
  background: var(--color-primary-soft, rgba(59, 130, 246, 0.1));
}

.be-save-state.is-saved {
  color: var(--color-success-text);
  background: var(--color-success-soft, #d1fae5);
}

/* ===== 公众号效果预览（白底固定 375px，模拟手机正文，不随暗色反转） ===== */
.be-wx-preview {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.be-wx-tip {
  margin: 0;
  font-size: var(--font-size-xs, 12px);
  line-height: 1.6;
  color: var(--ds-text-2);
}

.be-wx-phone {
  max-height: 62vh;
  overflow-y: auto;
  padding: 16px 14px;
  background: #ffffff;
  border: 1px solid var(--ds-line, #ececf0);
  border-radius: var(--ds-radius-ctrl, 8px);
}

.be-wx-body {
  width: 375px;
  max-width: 100%;
  margin: 0 auto;
  font-size: var(--fs-lg, 16px);
  line-height: 1.75;
  color: var(--color-text);
  word-wrap: break-word;
  word-break: break-word;
}

@media (max-width: 768px) {
  .be-body { flex-direction: column; }
  .be-editor-wrap { flex-direction: column; min-height: 320px; }
  /* 工具栏快捷操作窄屏独占一行，与底部操作条同款拉伸，避免溢出/重叠 */
  .be-md-actions { width: 100%; margin-left: 0; justify-content: flex-end; }
  .be-md-actions .ui-btn {flex: 1 1 auto;
  height: 36px;}
}
</style>
