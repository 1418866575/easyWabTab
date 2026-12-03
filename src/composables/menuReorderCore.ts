/**
 * 通用菜单拖拽重排纯函数（零 vue/pinia/DOM 依赖）。
 *
 * 背景：7 个工作台的菜单顺序此前只有「相邻上移/下移」方法，拖动到指定位置需要
 * 「取两键下标 → splice 移动」的重复逻辑。各视图在自己的 core 里再包一层守卫
 * （home 锁定、教师同分组、角色门控等），本模块只负责最基础的数组重排，
 * 便于 node --experimental-strip-types 单测。
 *
 * 契约：
 * - 不改入参；即使无需移动也返回一个新数组（便于 store 直接赋值）。
 * - fromKey / toKey 不存在、相同、或任一为空 → 原样返回新数组。
 * - 把 fromKey 从原位置摘出，插入到 toKey 当前所在下标（即「放到目标位置」）。
 */
export function reorderKey(
  order: readonly string[],
  fromKey: string,
  toKey: string
): string[] {
  const out = [...order]
  if (!fromKey || !toKey || fromKey === toKey) return out
  const from = out.indexOf(fromKey)
  const to = out.indexOf(toKey)
  if (from < 0 || to < 0) return out
  const [moved] = out.splice(from, 1)
  out.splice(to, 0, moved)
  return out
}

/**
 * 按「可见项下标」重排：把 fromIndex 位置的项移动到 toIndex 位置。
 * 用于智能工作台这类已经有完整 reorderMenu(data,from,to) 的场景之外的简单列表。
 * 越界或同位置返回新数组，不改入参。
 */
export function reorderIndex(order: readonly string[], fromIndex: number, toIndex: number): string[] {
  const out = [...order]
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)) return out
  if (fromIndex < 0 || fromIndex >= out.length || toIndex < 0 || toIndex >= out.length) return out
  if (fromIndex === toIndex) return out
  const [moved] = out.splice(fromIndex, 1)
  out.splice(toIndex, 0, moved)
  return out
}

/**
 * 带「锁定首项」的重排：lockKey 恒居 index 0，不可拖动、不可被跨越。
 * 用于个人工作台（home）/学生台（home）——把 fromKey 移到 toKey 位置，
 * 但锁定项与其占位不受影响，且任何重排后 lockKey 仍在 index 0。
 */
export function reorderKeyLockFirst(
  order: readonly string[],
  fromKey: string,
  toKey: string,
  lockKey: string
): string[] {
  const out = [...order]
  if (!fromKey || !toKey || fromKey === toKey || fromKey === lockKey || toKey === lockKey) return out
  const from = out.indexOf(fromKey)
  const to = out.indexOf(toKey)
  if (from < 1 || to < 1) return out
  const [moved] = out.splice(from, 1)
  out.splice(to, 0, moved)
  // 兜底：锁定项若被挤走则复位到 index 0（正常路径下不会触发）
  const lockIdx = out.indexOf(lockKey)
  if (lockIdx > 0) {
    const [locked] = out.splice(lockIdx, 1)
    out.unshift(locked)
  }
  return out
}
