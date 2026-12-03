import { computed, ref } from 'vue'
import { useAppSettingsStore } from '@/stores/settings'

/**
 * 侧栏拖拽统一基础设施（宽度调节 + 菜单项排序）。
 *
 * 设计目标（用户 m08000）：拖动侧边栏边缘可调整宽度、拖动菜单项可调整顺序，
 * 都在侧栏就地完成，不再进设置弹窗。宽度/顺序存 settings store（随 workbench.json
 * 云同步），故「持久化 + 云端同步」自动满足。
 *
 * 本模块只提供与视图无关的逻辑与状态，各视图自己负责：
 * - 根元素绑 `:style="{ '--sidebar-w': width + 'px' }"`，CSS 基础宽度改 `var(--sidebar-w, 200px)`；
 * - 在侧栏内放一个 `<SidebarResizeHandle :width="width" @resize="setWidth" />`；
 * - 菜单项加 draggable + dragstart/dragover/drop（用 createMenuDrag 返回的处理器）。
 */

export const SIDEBAR_WIDTH_MIN = 160
export const SIDEBAR_WIDTH_MAX = 360

/** 7 个工作台的宽度存储 slug（与 settings.sidebarWidths 的键一致）。 */
export type SidebarSlug = 'workbench' | 'business' | 'student' | 'health' | 'smart' | 'blog' | 'teacher'

/**
 * 侧栏宽度状态：读 settings.sidebarWidths[slug]，缺省用各页默认宽；
 * setWidth 写回 store（clamp + 持久化 + 云同步）。
 */
export function useSidebarResize(slug: SidebarSlug, defaultWidth: number) {
  const store = useAppSettingsStore()
  const width = computed<number>(() => store.sidebarWidths?.[slug] ?? defaultWidth)
  const setWidth = (w: number): void => store.setSidebarWidth(slug, w)
  const resetWidth = (): void => store.setSidebarWidth(slug, null)
  return { width, setWidth, resetWidth }
}

/** 菜单拖拽处理器（HTML5 DnD），from/to 均为菜单项的稳定 key。 */
export function createMenuDrag(onReorder: (fromKey: string, toKey: string) => void) {
  const draggingKey = ref<string | null>(null)
  const dropTargetKey = ref<string | null>(null)

  function onDragStart(key: string, e: DragEvent): void {
    draggingKey.value = key
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move'
      // Firefox 需要设置任意数据才会启动拖拽
      e.dataTransfer.setData('text/plain', key)
    }
  }
  function onDragOver(key: string, e: DragEvent): void {
    if (!draggingKey.value || draggingKey.value === key) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    dropTargetKey.value = key
  }
  function onDrop(key: string, e: DragEvent): void {
    e.preventDefault()
    const from = draggingKey.value
    if (from && from !== key) onReorder(from, key)
    draggingKey.value = null
    dropTargetKey.value = null
  }
  function onDragEnd(): void {
    draggingKey.value = null
    dropTargetKey.value = null
  }
  function isDragging(key: string): boolean {
    return draggingKey.value === key
  }
  function isDropTarget(key: string): boolean {
    return dropTargetKey.value === key
  }

  return { draggingKey, dropTargetKey, onDragStart, onDragOver, onDrop, onDragEnd, isDragging, isDropTarget }
}

/** 供视图在模板里以 `drag.draggingKey` 形式读的 ref 类型别名（避免解包疑虑）。 */
export type MenuDrag = ReturnType<typeof createMenuDrag>
