/**
 * 博客前台代码块复制按钮纯逻辑测试（blogCodeCopy）
 * 运行：npm run test:blog-code-copy
 */
import assert from 'node:assert/strict'
import {
  CODE_COPY_CLASS,
  CODE_WRAP_CLASS,
  injectCodeCopyButtons
} from '../src/composables/blogCodeCopy.ts'

let passed = 0
function test(name: string, fn: () => void): void {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

// ---------- T1 基本注入 ----------

test('T1 单个代码块：包容器 + 插按钮 + 保留原 pre 内容', () => {
  const html = '<p>说明</p><pre><code>const a = 1\n</code></pre>'
  const out = injectCodeCopyButtons(html)
  assert.ok(out.includes(`class="${CODE_WRAP_CLASS}"`))
  assert.ok(out.includes(`class="${CODE_COPY_CLASS}"`))
  assert.ok(out.includes('<pre><code>const a = 1\n</code></pre>'))
  assert.ok(out.startsWith('<p>说明</p>'), '前面的普通正文不应被改动')
})

test('T2 多个代码块：序号递增 0/1/2', () => {
  const html = '<pre><code>a</code></pre><pre><code>b</code></pre><pre><code>c</code></pre>'
  const out = injectCodeCopyButtons(html)
  assert.ok(out.includes('data-code-index="0"'))
  assert.ok(out.includes('data-code-index="1"'))
  assert.ok(out.includes('data-code-index="2"'))
  assert.ok(out.includes('data-testid="blog-code-copy-2"'))
})

test('T3 pre 带属性（class/语言标记）时属性原样保留', () => {
  const html = '<pre class="language-ts" data-x="1"><code>b</code></pre>'
  const out = injectCodeCopyButtons(html)
  assert.ok(out.includes('<pre class="language-ts" data-x="1">'), 'pre 上的属性不能丢')
})

// ---------- T4 空块 / 无代码 ----------

test('T4 空代码块不给按钮', () => {
  assert.equal(injectCodeCopyButtons('<pre><code></code></pre>'), '<pre><code></code></pre>')
  // 只有空白也算空
  assert.equal(injectCodeCopyButtons('<pre><code>   \n</code></pre>'), '<pre><code>   \n</code></pre>')
})

test('T5 没有 pre 的 HTML 原样返回', () => {
  const html = '<h2>标题</h2><p>正文</p>'
  assert.equal(injectCodeCopyButtons(html), html)
})

test('T6 空串/非约定输入不抛错', () => {
  assert.equal(injectCodeCopyButtons(''), '')
})

// ---------- T7 幂等 ----------

test('T7 重复调用幂等：不会嵌套两层容器', () => {
  const html = '<pre><code>a = 1</code></pre>'
  const once = injectCodeCopyButtons(html)
  const twice = injectCodeCopyButtons(once)
  assert.equal(twice, once)
  // 只出现一层容器
  assert.equal(twice.split(`class="${CODE_WRAP_CLASS}"`).length - 1, 1)
})

// ---------- T8 转义安全 ----------

test('T8 代码里转义过的 </pre> 不会误判为闭合标签', () => {
  // markdown-it html:false 会把代码里的 </pre> 转义成 &lt;/pre&gt;
  const html = '<pre><code>&lt;/pre&gt;&lt;pre&gt;</code></pre>'
  const out = injectCodeCopyButtons(html)
  assert.equal(out.split(`class="${CODE_WRAP_CLASS}"`).length - 1, 1, '只应包一层')
  assert.ok(out.includes('&lt;/pre&gt;&lt;pre&gt;'), '转义文本应原样保留')
})

test('T9 代码里的尖括号标签文本不破坏结构', () => {
  const html = '<pre><code>&lt;div class="x"&gt;hi&lt;/div&gt;</code></pre>'
  const out = injectCodeCopyButtons(html)
  assert.equal(out.split(`class="${CODE_WRAP_CLASS}"`).length - 1, 1)
  assert.ok(out.includes('&lt;div class="x"&gt;hi&lt;/div&gt;'))
})

// ---------- T10 自定义文案 ----------

test('T10 自定义 label / ariaLabel 生效', () => {
  const out = injectCodeCopyButtons('<pre><code>a</code></pre>', { label: 'COPY', ariaLabel: '复制这段代码' })
  assert.ok(out.includes('>COPY</button>'))
  assert.ok(out.includes('aria-label="复制这段代码"'))
  assert.ok(out.includes('title="复制这段代码"'))
})

test('T11 默认文案为「复制」', () => {
  const out = injectCodeCopyButtons('<pre><code>a</code></pre>')
  assert.ok(out.includes('>复制</button>'))
})

// ---------- T12 按钮不含代码内容 ----------

test('T12 按钮不携带代码文本（避免属性膨胀与转义问题）', () => {
  const longCode = 'x'.repeat(500)
  const out = injectCodeCopyButtons(`<pre><code>${longCode}</code></pre>`)
  const btnTag = out.slice(out.indexOf('<button'), out.indexOf('</button>') + 9)
  assert.ok(!btnTag.includes(longCode), '按钮标签里不应出现代码正文')
  assert.ok(out.includes(longCode), '代码正文本身要在 pre 里')
})

console.log(`\n${passed}/${passed} passed`)
