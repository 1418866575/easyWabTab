/**
 * 博客前台「代码块复制按钮」纯逻辑
 *
 * 单一职责，零依赖纯函数（可 node --experimental-strip-types 直测）：
 * injectCodeCopyButtons(html) 给正文里每个 <pre> 代码块外面包一层 .md-code 容器，
 * 并在容器右上角插入一颗复制按钮。点击逻辑走事件委托（见 BlogPostView），
 * 按钮本身不带代码文本 —— 代码从同容器的 <code> 上读，避免把整段代码塞进属性。
 *
 * 为什么用字符串替换而不是 DOMParser：
 * - 正文 HTML 已经在 renderMarkdown + decorateTypoHtml 的字符串管线里，这里是最后一步；
 * - markdown-it 的 html:false 会把代码里的 `</pre>` 转义成 `&lt;/pre&gt;`，
 *   正则不会在代码内部误配到闭合标签，边界是安全的；
 * - 纯字符串处理可在 node 下直测，不需要 JSDOM。
 */

/** 复制按钮的 class（点击委托与样式共用同一处定义，避免字符串漂移） */
export const CODE_COPY_CLASS = 'md-code-copy'

/** 代码块外层容器 class */
export const CODE_WRAP_CLASS = 'md-code'

/** 匹配 <pre ...>...</pre>，闭合标签用反向引用不适用，直接按标签名匹配 */
const PRE_RE = /<pre(\s[^>]*)?>([\s\S]*?)<\/pre>/gi

/** 去掉标签，用于判断代码块是否真的有内容（空块不给按钮） */
function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
}

export interface CodeCopyOptions {
  /** 按钮文案，默认「复制」 */
  label?: string
  /** 无障碍说明，默认「复制代码」 */
  ariaLabel?: string
}

/**
 * 给 HTML 中每个非空 <pre> 代码块包一层可定位容器并插入复制按钮。
 *
 * - 幂等：已经注入过（含容器 class）的 HTML 原样返回，重复调用不会嵌套两层；
 * - 空代码块跳过（没有可复制内容，给按钮只会误导）；
 * - 按钮带 `data-code-index` 序号，方便测试与调试定位，不含代码内容。
 */
export function injectCodeCopyButtons(html: string, options: CodeCopyOptions = {}): string {
  if (!html) return html
  // 幂等守卫：同一份 HTML 只处理一次
  if (html.includes(`${CODE_COPY_CLASS}`)) return html

  const label = options.label ?? '复制'
  const ariaLabel = options.ariaLabel ?? '复制代码'
  let index = 0

  return html.replace(PRE_RE, (full: string, _attrs: string | undefined, inner: string) => {
    // 只统计代码正文，判断空块要看 <code> 里的文字而不是标签
    if (!stripHtml(inner).trim()) return full
    const i = index++
    const btn =
      `<button type="button" class="${CODE_COPY_CLASS}" ` +
      `data-code-index="${i}" data-testid="blog-code-copy-${i}" ` +
      `title="${ariaLabel}" aria-label="${ariaLabel}">${label}</button>`
    return `<div class="${CODE_WRAP_CLASS}">${btn}${full}</div>`
  })
}
