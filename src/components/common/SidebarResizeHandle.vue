<script setup lang="ts">
/**
 * 侧栏右缘拖拽手柄：拖动调整侧栏宽度。
 * 由各工作台侧栏放在最右侧（position:absolute; right:0; top:0; bottom:0），
 * 通过 mousedown/mousemove/mouseup 计算宽度增量并 clamp，实时回写 store（持久化+云同步）。
 * 折叠态 / 移动端由宿主用 v-if 隐藏。
 */
import { ref } from 'vue'
import { SIDEBAR_WIDTH_MAX, SIDEBAR_WIDTH_MIN } from '@/composables/sidebarDrag'

const props = defineProps<{ width: number }>()
const emit = defineEmits<{ (e: 'resize', width: number): void }>()

const dragging = ref(false)
let startX = 0
let startW = 0

function onMouseDown(e: MouseEvent): void {
  if (e.button !== 0) return
  e.preventDefault()
  dragging.value = true
  startX = e.clientX
  startW = props.width
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onMouseUp)
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
}

function onMouseMove(e: MouseEvent): void {
  if (!dragging.value) return
  const next = Math.max(SIDEBAR_WIDTH_MIN, Math.min(SIDEBAR_WIDTH_MAX, startW + (e.clientX - startX)))
  emit('resize', next)
}

function onMouseUp(): void {
  if (!dragging.value) return
  dragging.value = false
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('mouseup', onMouseUp)
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
}
</script>

<template>
  <div
    class="sidebar-resize-handle"
    :class="{ 'is-dragging': dragging }"
    role="separator"
    aria-orientation="vertical"
    title="拖动调整侧栏宽度"
    @mousedown="onMouseDown"
  />
</template>

<style scoped>
.sidebar-resize-handle {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 6px;
  cursor: col-resize;
  z-index: 5;
  touch-action: none;
}
.sidebar-resize-handle::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 2px;
  width: 2px;
  background: transparent;
  transition: background var(--motion-duration) var(--motion-ease);
}
.sidebar-resize-handle:hover::after,
.sidebar-resize-handle.is-dragging::after {
  background: var(--color-primary);
}
.sidebar-resize-handle:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}
</style>
