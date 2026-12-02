/**
 * 健康页图片的 WebP 回退链。
 *
 * 背景：菜谱 321 张、健身 72 张原图多为 800~1300px 的 JPEG，
 * 由 `scripts/build-webp-images.mjs` 统一转出同目录同名的 `.webp`（限宽 900 / q82），
 * 实测 56.2MB → 24.4MB（省 57%），其中健身图降幅最大（11.4MB → 1.6MB）。
 *
 * 用法：组件里用 `<picture>`，WebP 走 `srcset`、JPEG 留在 `<img src>`：
 *   支持 WebP 的浏览器（现在几乎所有）只下载 webp；
 *   老浏览器忽略 `<source type="image/webp">`，回落到 jpg，不会白屏。
 *
 * 注意：只有 public/recipes 与 public/fitness 两个目录有 webp 产物，
 * 其它目录（backgrounds / icons 等）不要套这个函数，否则会 404。
 */

/** 把 `/recipes/foo.jpg` 映射成 `/recipes/foo.webp`；非图片或已是 webp 则原样返回。 */
export function toWebpUrl(url: string | undefined | null): string {
  if (!url) return ''
  if (/\.webp($|\?)/i.test(url)) return url
  return url.replace(/\.(jpe?g|png)($|\?)/i, '.webp$2')
}

/** 该 URL 是否属于有 WebP 产物的目录（决定要不要真的输出 `<source>`）。 */
export function hasWebpVariant(url: string | undefined | null): boolean {
  if (!url) return false
  return /^\/?(recipes|fitness)\//i.test(url)
}

/** 组合返回：有 webp 产物时给出 webp 地址，否则给空串（组件据此决定要不要渲染 source）。 */
export function webpVariantOf(url: string | undefined | null): string {
  return hasWebpVariant(url) ? toWebpUrl(url) : ''
}
