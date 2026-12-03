/**
 * 博客后台左侧菜单顺序纯逻辑（零 vue/pinia/DOM 依赖）。
 * 与 workbenchMenuCore / healthMenuCore 同构；供「拖动菜单调整顺序」与云同步归一化共用。
 */
export const BLOG_ADMIN_MENU_KEYS = ['posts', 'gallery', 'trash'] as const
export type BlogAdminMenuKey = (typeof BLOG_ADMIN_MENU_KEYS)[number]
export const BLOG_ADMIN_MENU_DEFAULT_ORDER: string[] = [...BLOG_ADMIN_MENU_KEYS]

/** 归一：只保留白名单键、去重、缺失按默认序补全；非法/缺失回退默认。 */
export function normalizeBlogAdminMenu(raw: unknown): string[] {
  const valid = new Set<string>(BLOG_ADMIN_MENU_KEYS)
  const out: string[] = []
  if (Array.isArray(raw)) {
    for (const key of raw) {
      if (typeof key === 'string' && valid.has(key) && !out.includes(key)) out.push(key)
    }
  }
  for (const key of BLOG_ADMIN_MENU_KEYS) if (!out.includes(key)) out.push(key)
  return out
}
