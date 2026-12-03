/**
 * 探针：五个工作台的「侧栏收起/展开」按钮是否同一套外观
 *
 * 目的：教师工作台（/teacher）是基准，其余四台（销售 /business、学生 /student、
 *      智能 /smart、博客后台 /blog/admin）的收起按钮外观与字体必须与之一致。
 *      ⚠️ 个人工作台 /workbench 自 2026-11-06 布局改版后不再参与：
 *      顶栏移除，折叠入口收进「设置」弹窗（settings-toggle-sidebar）以及
 *      「日常」分组标题右端的轻量图标钮（wb-sidebar-toggle）；两者都不再复用
 *      .tw-btn/.tw-btn-sm，折叠宽度也从 56px 改为 60px，与教师台外观基准不可比。
 *      它的新版布局由 qa-workbench-layout-v2.mjs（S2-10/11、S3-5/6）与
 *      qa-workbench-mobile-overlap.mjs 的 S4 组单独守卫。
 *      2026-12-03 起六个台（含个人台）的收起按钮统一用「面板折叠图标」
 *      panel-left-close（展开态）/ panel-left-open（收起态），替代原 chevron 箭头；
 *      侧栏宽度加 --motion-duration/--motion-ease 平滑过渡。下方图标断言守此约定。
 *      —— 模板上都用 .tw-btn + .tw-btn-sm，各自只保留布局类
 *      （.wb- / .bs- / .st- sidebar-toggle、.ba- / .sv- nav-collapse）。
 *      本脚本实测各边的计算样式并截图（含收起态）。判定口径：结构皮肤项（字重/字族/
 *      内边距/间距/圆角/边框/底色/文字/图标尺寸）五边相等；尺寸项（高度/字号/胶囊宽）
 *      因博客后台 2026-11 的触控优化刻意抬到 40px/14px，不强求五边相等，只守同一台
 *      在展开↔收起↔暗色之间不漂移。
 *
 * 用法：node scripts/probe-sidebar-collapse.mjs
 *      SHOT_DIR=d:/tmp/collapse node scripts/probe-sidebar-collapse.mjs
 */
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = process.env.SHOT_DIR || join(os.tmpdir(), 'sidebar-collapse')
fs.mkdirSync(OUT, { recursive: true })

function findChromium() {
  const root = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright')
  if (fs.existsSync(root)) {
    for (const d of fs.readdirSync(root).filter((x) => x.startsWith('chromium-')).sort().reverse()) {
      const p = path.join(root, d, 'chrome-win64', 'chrome.exe')
      if (fs.existsSync(p)) return p
    }
  }
  // 无 Playwright 缓存时回退到系统浏览器（本机常未下载 playwright chromium）
  const candidates = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe'
  ]
  return candidates.find((p) => fs.existsSync(p)) || undefined
}
async function waitForServer(url, timeoutMs = 40000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try { if ((await fetch(url)).ok) return true } catch { }
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}
async function isViteDevAt(port) {
  try {
    const res = await fetch('http://localhost:' + port + '/src/composables/useIdb.ts')
    if (!res.ok) return false
    if ((res.headers.get('content-type') || '').includes('text/html')) return false
    return (await res.text()).includes('idbExportAll')
  } catch { return false }
}
async function isPortFree(port) {
  try { const r = await fetch('http://localhost:' + port + '/', { signal: AbortSignal.timeout(1500) }); return !r.ok } catch { return true }
}
let server = null
async function ensureDevServer() {
  for (let p = 16718; p <= 16726; p++) if (await isViteDevAt(p)) return 'http://localhost:' + p
  for (let p = 16718; p <= 16726; p++) {
    if (!(await isPortFree(p))) continue
    server = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(p), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
    server.stdout.on('data', () => {})
    server.stderr.on('data', () => {})
    if (await waitForServer('http://localhost:' + p)) if (await isViteDevAt(p)) return 'http://localhost:' + p
    server.kill(); server = null
  }
  throw new Error('no free port')
}

/** 采样按钮的计算样式（只取能体现「同一套外观」的那几项） */
const MEASURE = (sel) => {
  const el = document.querySelector(sel)
  if (!el) return null
  const s = getComputedStyle(el)
  const r = el.getBoundingClientRect()
  return {
    text: (el.innerText || '').trim(),
    fontSize: s.fontSize,
    fontWeight: s.fontWeight,
    fontFamily: s.fontFamily.split(',')[0].replace(/["']/g, ''),
    height: Math.round(r.height * 100) / 100,
    width: Math.round(r.width * 100) / 100,
    paddingLeft: s.paddingLeft,
    gap: s.gap,
    borderRadius: s.borderRadius,
    borderWidth: s.borderWidth,
    borderColor: s.borderTopColor,
    background: s.backgroundColor,
    color: s.color,
    iconSize: (() => {
      const svg = el.querySelector('svg')
      return svg ? `${svg.getAttribute('width')}x${svg.getAttribute('height')}` : null
    })(),
    // 侧栏折叠图标：展开态 panel-left-close / 收起态 panel-left-open。
    // 取 path 的 d 全文用于断言图标是否按状态正确切换（两个图标仅箭头朝向不同）。
    iconPath: (() => {
      const p = el.querySelector('svg path')
      return p ? p.getAttribute('d') : null
    })()
  }
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${name}${detail ? '  ' + detail : ''}`)
}

/**
 * 五个台子的入口配置。teacher 为基准，其余逐一比对（个人台已改版，见文件头说明）。
 * ready = 根容器（引导表单阶段就已存在，可安全早等）；side = 侧栏；btn = 收起按钮。
 */
const VIEWS = [
  { key: 'teacher', label: '教师', route: '/teacher', ready: '.tv-shell', btn: '.tv-nav-collapse', side: '.tv-sidebar', idx: 1 },
  { key: 'business', label: '销售', route: '/business', ready: '.bs-shell', btn: '[data-testid="bs-sidebar-toggle"]', side: '[data-testid="bs-menu"]', idx: 5 },
  { key: 'student', label: '学生', route: '/student', ready: '.st-shell', btn: '.st-sidebar-toggle', side: '.st-menu', idx: 7 },
  { key: 'smart', label: '智能', route: '/smart', ready: '.sv-shell', btn: '[data-testid="smart-collapse-sidebar"]', side: '.sv-sidebar', idx: 9 },
  { key: 'blog', label: '博客后台', route: '/blog/admin', ready: '.ba-shell', btn: '[data-testid="blog-collapse-sidebar"]', side: '.ba-sidebar', idx: 11 }
]

const browser = await chromium.launch({ executablePath: findChromium() })
try {
  // 允许复用已构建好的静态服务（低内存下 dev server 反复 OOM 时很有用）
  const base = process.env.BASE_URL || await ensureDevServer()
  console.log('[probe] base =', base)
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: { cookies: [], origins: [] } })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 120)))

  const shot = async (name, sel) => {
    const box = await page.locator(sel).first().boundingBox()
    if (!box) return
    await page.screenshot({ path: join(OUT, name), clip: { x: 0, y: 0, width: 300, height: Math.max(320, box.y + box.height + 160) } })
  }

  const expanded = {}
  const collapsed = {}
  const dark = {}
  const collapsedCapsule = {}

  for (const v of VIEWS) {
    await page.goto(base + v.route, { waitUntil: 'commit', timeout: 120000 })
    await page.waitForSelector(v.ready, { timeout: 120000 })
    // 首次进入的引导弹窗（教师 / 销售有 help-dialog，学生台有 onboarding-mask）：关掉，免得挡住侧栏
    if (await page.locator('.help-dialog .close-btn').count()) {
      await page.click('.help-dialog .close-btn')
      await page.waitForTimeout(300)
    }
    if (await page.locator('.onboarding-mask').count()) {
      await page.click('.onboarding-mask .ob-btn-secondary')
      await page.waitForTimeout(400)
    }
    if (v.key === 'teacher') {
      // 教师台首次进入是引导表单，需先注入演示数据才会出现侧栏
      const demoBtn = page.locator('button:has-text("用演示数据快速体验")')
      if (await demoBtn.count()) { await demoBtn.first().click(); await page.waitForTimeout(2500) }
      await page.waitForSelector('.tv-content', { timeout: 60000 })
    }
    if (v.key === 'business') {
      // 销售台有建账门控：走「快速开始」建一份空账套
      if (await page.locator('[data-testid="bs-gate-submit"]').count()) {
        await page.click('[data-testid="bs-gate-submit"]')
        await page.waitForTimeout(1500)
      }
      await page.waitForSelector('[data-testid="bs-content"]', { timeout: 60000 })
    }
    await page.waitForSelector(v.btn, { timeout: 60000 })
    await page.waitForTimeout(700)

    expanded[v.key] = await page.evaluate(MEASURE, v.btn)
    await shot(`${String(v.idx).padStart(2, '0')}-${v.key}-expanded.png`, v.side)

    await page.click(v.btn)
    await page.waitForTimeout(650)
    collapsed[v.key] = await page.evaluate(MEASURE, v.btn)
    await shot(`${String(v.idx + 1).padStart(2, '0')}-${v.key}-collapsed.png`, v.side)
    // 收起态胶囊宽度：用外层容器宽度减去两侧留白与按钮左右 margin，
    // 避免 border 取整（44 vs 43.5）干扰比对
    collapsedCapsule[v.key] = await page.evaluate(([sideSel, btnSel]) => {
      const side = document.querySelector(sideSel)
      const btn = document.querySelector(btnSel)
      if (!side || !btn) return null
      const cs = getComputedStyle(side)
      const cu = getComputedStyle(btn)
      const inner = side.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0)
        - parseFloat(cu.marginLeft || 0) - parseFloat(cu.marginRight || 0)
      return { side: Math.round(side.getBoundingClientRect().width), capsule: Math.round(inner * 100) / 100 }
    }, [v.side, v.btn])

    await page.click(v.btn)
    await page.waitForTimeout(350)

    // 暗色：颜色全部靠 .tw-btn 的 token 翻转，各台不该再写自定暗色覆盖
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await page.waitForTimeout(350)
    dark[v.key] = await page.evaluate(MEASURE, v.btn)
    await shot(`${String(v.idx + 12).padStart(2, '0')}-${v.key}-dark.png`, v.side)
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
    await page.waitForTimeout(200)
  }

  const table = {}
  for (const v of VIEWS) table[v.label] = expanded[v.key]
  console.log('\n[probe] 五边实测（展开态）：')
  console.table(table)

  // ---------- 断言：能体现「同一套结构皮肤」的项必须与教师台相等 ----------
  // 注意：fontSize / height 不再列入「五边相等」——博客后台 2026-11 的视觉优化
  // （styles/blog-admin.css `html .ba-shell .tw-btn.tw-btn-sm`）刻意把收起按钮抬到
  // 40px / 14px 以满足触控目标（tooSmallHit 15→0），拉回 36/12 会破坏该成果。
  // 这两项改为下方「逐台状态切换不漂移」守卫——真正需要防的是同一台在展开/收起/
  // 暗色之间尺寸跳变，而不是各台必须一模一样。
  const keys = ['fontWeight', 'fontFamily', 'paddingLeft', 'gap', 'borderRadius', 'borderWidth', 'background', 'color', 'iconSize']
  for (const k of keys) {
    const vals = VIEWS.map((v) => expanded[v.key]?.[k])
    check(`等教师台 · ${k}`, vals.every((v) => v === vals[0] && v != null), vals.join(' | '))
  }
  check('五边都渲染出收起按钮', VIEWS.every((v) => !!expanded[v.key]))
  check('五边文案都是「收起」', VIEWS.every((v) => expanded[v.key]?.text === '收起'),
    VIEWS.map((v) => `${v.label}:${expanded[v.key]?.text}`).join(' '))

  // 侧栏折叠图标：展开态与收起态必须是两个不同的图标（箭头朝向相反），
  // 且五边完全一致——防止某台又退回 chevron 或图标方向不随状态切换。
  const expPaths = VIEWS.map((v) => expanded[v.key]?.iconPath)
  check('展开态图标五边一致', expPaths.every((p) => p === expPaths[0] && !!p))
  const colPaths = VIEWS.map((v) => collapsed[v.key]?.iconPath)
  check('收起态图标五边一致', colPaths.every((p) => p === colPaths[0] && !!p))
  check('展开/收起图标不同（方向随状态切换）',
    VIEWS.every((v) => expanded[v.key]?.iconPath !== collapsed[v.key]?.iconPath))

  // 收起态：侧栏 56px。高度/字号/胶囊宽度都不写死、也不要求五边相等——
  // 各台侧栏 padding 与视觉优化档位不同（博客 40px/14px、其余 36px/12px），
  // 真正要防的是「同一台在展开↔收起之间尺寸跳变」。
  check('收起态 · 高度各台不漂移（与本台展开态一致）',
    VIEWS.every((v) => collapsed[v.key]?.height != null && collapsed[v.key]?.height === expanded[v.key]?.height),
    VIEWS.map((v) => `${v.label}:${expanded[v.key]?.height}→${collapsed[v.key]?.height}`).join(' '))
  check('收起态 · 侧栏宽度都 56px',
    VIEWS.every((v) => collapsedCapsule[v.key]?.side === 56),
    VIEWS.map((v) => `${v.label}:${collapsedCapsule[v.key]?.side}`).join(' '))
  check('收起态 · 胶囊宽度为正（各台 padding 基线不同，不强求相等）',
    VIEWS.every((v) => collapsedCapsule[v.key]?.capsule > 0),
    VIEWS.map((v, i) => `${v.label}:${collapsedCapsule[v.key]?.capsule}`).join(' '))
  check('收起态 · 字号不漂移（与本台展开态一致）',
    VIEWS.every((v) => collapsed[v.key]?.fontSize != null && collapsed[v.key]?.fontSize === expanded[v.key]?.fontSize),
    VIEWS.map((v) => `${v.label}:${expanded[v.key]?.fontSize}→${collapsed[v.key]?.fontSize}`).join(' '))

  // 暗色：底色/描边/文字全部由 token 翻转，五边也必须相等
  // （个人 / 销售曾各自写了一套 html.dark 覆盖，把文字压成 secondary、hover 改色，
  //   与教师台不一致 —— 那两条已删，这里守住不许再长回来）
  for (const k of ['background', 'color', 'borderColor']) {
    const vals = VIEWS.map((v) => dark[v.key]?.[k])
    check(`暗色等教师台 · ${k}`, vals.every((v) => v === vals[0] && v != null), vals.join(' | '))
  }
  // 暗色高度同理：只守「与本台展开态一致」，不要求五边相等（博客台 40px 是刻意的触控档位）
  check('暗色 · 高度不漂移（与本台展开态一致）',
    VIEWS.every((v) => dark[v.key]?.height != null && dark[v.key]?.height === expanded[v.key]?.height),
    VIEWS.map((v) => `${v.label}:${expanded[v.key]?.height}→${dark[v.key]?.height}`).join(' '))

  check('无页面 JS 异常', errs.length === 0, errs.slice(0, 2).join(' | '))

  const failed = results.filter((r) => !r.ok)
  console.log(`\n[probe] ${results.length - failed.length}/${results.length} passed；截图目录 = ${OUT}`)
  if (failed.length) process.exitCode = 1
} finally {
  await browser.close()
  if (server) server.kill()
}
