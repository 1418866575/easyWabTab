const http = require('http')
const https = require('https')
const fs = require('fs')
const path = require('path')
const url = require('url')
const { URL } = require('url')

const PORT = Number(process.env.PORT) || 16718
const DIST_DIR = path.join(__dirname, '..', 'dist')
const PID_FILE = process.env.EWT_PID_FILE || path.join(__dirname, '..', '.server.pid')
const PROXY_PATH = '/api/webdav-proxy'
const MAX_ERROR_BYTES = 1024

// 全网访问统计：POST /api/stats/collect + GET /api/stats/summary
// 落盘在 data/stats/（gitignore），不存明文 IP；nginx 已把 /api/ 反代到本服务，无需改 nginx
const statsService = require('./statsService.cjs')

// 站点元数据同源代理（替代前端直连海外 jina.ai / allorigins.win，解决国内网络不可达 + CORS）
const PROXY_META_PATH = '/api/fetch-meta'
const MAX_META_BYTES = 512 * 1024
const META_TIMEOUT_MS = 8000
// UA 里的站点地址仅用于对方站点识别来源，部署时建议换成自己的域名
const META_UA = process.env.META_UA || 'Mozilla/5.0 (compatible; easywebtab/1.0)'
const MAX_REDIRECTS = 5

function maskAuth(h) {
  if (!h) return '(none)'
  const s = String(h)
  if (s.length <= 16) return s.slice(0, 3) + '***'
  return s.slice(0, 6) + '***' + s.slice(-6) + ' (len=' + s.length + ')'
}

const mimeTypes = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
}

/**
 * 读取请求 body 的 Promise（用于 API）
 */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8') || ''))
    req.on('error', reject)
  })
}

/**
 * WebDAV 同源代理：
 *   POST /api/webdav-proxy
 *   body = { target: string, method: string, body?: string }
 *   header X-Webdav-Auth = "Basic <b64>"
 * 服务端代发 WebDAV 请求（GET/PUT/MKCOL）以绕开浏览器 CORS 预检。
 */
/**
 * 把上游响应头写回客户端，剥离 set-cookie 与 www-authenticate：
 *   - WWW-Authenticate 必须去掉，否则浏览器遇到 401 + Basic 会强制弹原生登录框，
 *     前端 JS 就拿不到 401、无法 toast 友好提示。
 *   - 额外加 X-Upstream-Status（坚果云真实返回码，前端可以区分是代理报错
 *     还是坚果云自己返回 401/404）。
 * 返回过滤后的 headers 对象，供调用方继续写自定义诊断头后再 writeHead。
 */
function buildUpstreamHeaders(headers, statusCode) {
  const filtered = {}
  for (const [k, v] of Object.entries(headers || {})) {
    const lk = k.toLowerCase()
    if (lk === 'set-cookie') continue
    if (lk === 'www-authenticate') continue
    filtered[k] = v
  }
  filtered['X-Upstream-Status'] = String(statusCode || 502)
  return filtered
}

async function handleWebdavProxy(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Allow': 'POST' })
    res.end('Method Not Allowed')
    return
  }
  try {
    const raw = await readBody(req)
    const payload = raw ? JSON.parse(raw) : {}
    const { target, method, body } = payload
    const authHeader = req.headers['x-webdav-auth']
    if (!target || !method) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Bad Request: missing target/method')
      return
    }
    const parsed = new URL(target)
    const useHttps = parsed.protocol === 'https:'
    const client = useHttps ? https : http
    const davMethod = String(method).toUpperCase()
    const opts = {
      method: davMethod,
      hostname: parsed.hostname,
      port: parsed.port || (useHttps ? 443 : 80),
      path: parsed.pathname + parsed.search,
      headers: {}
    }
    if (authHeader) opts.headers['Authorization'] = String(authHeader)
    const bodyBytes = body === undefined ? undefined : Buffer.from(String(body), 'utf8')
    if (bodyBytes) {
      opts.headers['Content-Type'] = 'application/json'
      opts.headers['Content-Length'] = bodyBytes.length
    }

    // 诊断日志（凭证脱敏，避免完整 token 被打日志/截图带走）
    // eslint-disable-next-line no-console
    console.log(`[webdav-proxy] -> ${davMethod} ${parsed.protocol}//${parsed.hostname}${parsed.pathname} auth=${maskAuth(opts.headers.Authorization)} bodyLen=${bodyBytes ? bodyBytes.length : 0}`)

    const upstream = client.request(opts, (upRes) => {
      const statusCode = upRes.statusCode || 502
      const headers = buildUpstreamHeaders(upRes.headers, statusCode)
      const ok2xx = statusCode >= 200 && statusCode < 300
      if (ok2xx) {
        // 正常响应直接管道，避免把 2MB 的工作台同步文件全缓冲到内存
        // eslint-disable-next-line no-console
        console.log(`[webdav-proxy] <- ${statusCode} (pipe)`)
        res.writeHead(statusCode, headers)
        upRes.pipe(res)
        return
      }
      // 非 2xx：攒最多 MAX_ERROR_BYTES 字节，放 X-Upstream-Body-Snippet 里给前端
      const chunks = []
      let total = 0
      upRes.on('data', (c) => {
        if (total >= MAX_ERROR_BYTES) return
        const want = Math.min(MAX_ERROR_BYTES - total, c.length)
        chunks.push(c.slice(0, want))
        total += want
      })
      upRes.on('end', () => {
        const snippet = Buffer.concat(chunks).toString('utf8')
          .replace(/\s+/g, ' ').trim().slice(0, 512)
        if (snippet) headers['X-Upstream-Body-Snippet'] = encodeURIComponent(snippet)
        // eslint-disable-next-line no-console
        console.log(`[webdav-proxy] <- ${statusCode} snippet=${snippet || '(empty)'}`)
        res.writeHead(statusCode, headers)
        res.end()
      })
      upRes.on('error', () => {
        try { res.end() } catch { /* noop */ }
      })
    })
    upstream.on('error', (err) => {
      const headers = {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Upstream-Status': '502',
        'X-Upstream-Body-Snippet': encodeURIComponent(String(err.message || err))
      }
      // eslint-disable-next-line no-console
      console.error(`[webdav-proxy] upstream error:`, err.message)
      res.writeHead(502, headers)
      res.end(`WebDAV proxy upstream error: ${err.message}`)
    })
    if (bodyBytes) upstream.write(bodyBytes)
    upstream.end()
  } catch (e) {
    const headers = {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Upstream-Status': '500',
      'X-Upstream-Body-Snippet': encodeURIComponent(String(e?.message || e))
    }
    // eslint-disable-next-line no-console
    console.error(`[webdav-proxy] handler error:`, e?.message || e)
    res.writeHead(500, headers)
    res.end(`WebDAV proxy error: ${e?.message || e}`)
  }
}

/**
 * 站点元数据同源代理：
 *   POST /api/fetch-meta
 *   body = { url: string }
 * 服务端代发 GET 请求抓取目标网页（国内服务器出网，绕开浏览器→海外服务链路），
 * 解析 <title> / og:description / favicon 后返回 JSON。
 * 强制 Accept-Encoding: identity，避免服务端自动 gzip 导致正文乱码无法解析。
 */
// metascraper（ESM-only）在 CJS 内通过动态 import 加载，并缓存实例避免每次请求重复加载
let _metaScraper = null
async function loadMetascraper() {
  if (_metaScraper) return _metaScraper
  const metascraper = (await import('metascraper')).default
  const ruleTitle = (await import('metascraper-title')).default
  const ruleDesc = (await import('metascraper-description')).default
  _metaScraper = metascraper([ruleTitle(), ruleDesc()])
  return _metaScraper
}

// 解析 <title> / og:description 的正则兜底（metascraper 不可用或拿不到时使用）
function parseMetaRegex(html, origin) {
  let title = ''
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  if (titleMatch) title = titleMatch[1].replace(/\s+/g, ' ').trim()

  let description = ''
  const ogDesc = html.match(/property=["']og:description["'][^>]*content=["']([^"']+)["']/i)
  if (ogDesc) description = ogDesc[1].trim()
  else {
    const desc = html.match(/name=["']description["'][^>]*content=["']([^"']+)["']/i)
    if (desc) description = desc[1].trim()
  }

  return { title, description }
}

// 正则解析 favicon（比 og:image 更适合做站点图标，因此不交给 metascraper-image）
function parseIcon(html, origin) {
  const iconMatch =
    html.match(/<link[^>]+rel=["'](?:icon|shortcut icon)["'][^>]*href=["']([^"']+)["']/i) ||
    html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["'](?:icon|shortcut icon)["']/i)
  if (iconMatch) {
    const href = iconMatch[1].trim()
    // 过滤空值 / data: / javascript: 等非法协议，回退到站点 favicon
    if (!href || /^data:/i.test(href) || /^(javascript|vbscript):/i.test(href)) {
      return `${origin}/favicon.ico`
    }
    return href.startsWith('http') ? href
      : href.startsWith('//') ? 'https:' + href
      : `${origin}${href.startsWith('/') ? '' : '/'}${href}`
  }
  return `${origin}/favicon.ico`
}

async function parseMeta(html, origin) {
  let { title, description } = parseMetaRegex(html, origin)

  // 优先用 metascraper 提准（覆盖 og:title、twitter:title、<title>、h1 等优先级规则）
  try {
    const scrape = await loadMetascraper()
    const m = await scrape({ html, url: origin })
    if (m.title) title = m.title.trim()
    if (m.description) description = m.description.trim()
  } catch {
    // metascraper 未安装或异常：保留正则结果
  }

  return {
    title: title.slice(0, 200),
    description: description.slice(0, 300),
    icon: parseIcon(html, origin)
  }
}

function sendMetaError(res, msg) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify({ error: msg, title: '', description: '', icon: '' }))
}

// 递归抓取目标 URL：自动跟随 3xx 重定向与 <meta http-equiv=refresh> 软跳转
function fetchWithRedirect(targetUrl, depth) {
  return new Promise((resolve) => {
    if (depth > MAX_REDIRECTS) return resolve({ title: '', description: '', icon: '' })
    let parsed
    try {
      parsed = new URL(targetUrl)
    } catch {
      return resolve({ title: '', description: '', icon: '' })
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return resolve({ title: '', description: '', icon: '' })
    }

    const client = parsed.protocol === 'https:' ? https : http
    const opts = {
      method: 'GET',
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: (parsed.pathname || '/') + parsed.search,
      headers: { 'User-Agent': META_UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Encoding': 'identity' }
    }

    const chunks = []
    let total = 0
    let settled = false
    const timer = setTimeout(() => { try { upstream.destroy() } catch { /* noop */ } }, META_TIMEOUT_MS)

    const upstream = client.request(opts, (upRes) => {
      const status = upRes.statusCode || 0
      const ctype = (upRes.headers['content-type'] || '').toLowerCase()
      const loc = upRes.headers['location']

      // 3xx 重定向：跟随最多 MAX_REDIRECTS 跳
      if ((status === 301 || status === 302 || status === 303 || status === 307 || status === 308) && loc) {
        clearTimeout(timer)
        upRes.resume()
        const next = new URL(loc, targetUrl).href
        return resolve(fetchWithRedirect(next, depth + 1))
      }

      if (status >= 200 && status < 300 && (ctype.includes('html') || ctype.includes('text/'))) {
        upRes.on('data', (c) => {
          if (total >= MAX_META_BYTES) { try { upstream.destroy() } catch { /* noop */ } return }
          const want = Math.min(MAX_META_BYTES - total, c.length)
          chunks.push(c.slice(0, want))
          total += want
        })
        upRes.on('end', async () => {
          clearTimeout(timer)
          if (settled) return
          settled = true
          const html = Buffer.concat(chunks).toString('utf8')
          let meta
          try {
            meta = await parseMeta(html, parsed.origin)
          } catch {
            meta = { title: '', description: '', icon: `${parsed.origin}/favicon.ico` }
          }
          // 软跳转（meta refresh）：title/desc 都为空时尝试跟随一次
          if ((!meta.title && !meta.description) && depth < MAX_REDIRECTS) {
            const mr = html.match(/<meta[^>]+http-equiv=["']?refresh["']?[^>]*content=["'][^"']*url=([^"']+)["']/i) ||
                       html.match(/<meta[^>]+content=["'][^"']*url=([^"']+)["'][^>]*http-equiv=["']?refresh["']?/i)
            if (mr) {
              try {
                const next = new URL(mr[1].trim(), targetUrl).href
                const r2 = await fetchWithRedirect(next, depth + 1)
                if (r2.title || r2.description) return resolve(r2)
              } catch { /* 软跳转失败则用当前结果 */ }
            }
          }
          resolve(meta)
        })
        upRes.on('error', () => {
          clearTimeout(timer)
          if (settled) return
          settled = true
          resolve({ title: '', description: '', icon: `${parsed.origin}/favicon.ico` })
        })
      } else {
        // 非文本或异常状态码：兜底返回站点 favicon
        clearTimeout(timer)
        if (settled) return
        settled = true
        resolve({ title: '', description: '', icon: `${parsed.origin}/favicon.ico` })
      }
    })
    upstream.on('error', () => {
      clearTimeout(timer)
      if (settled) return
      settled = true
      resolve({ title: '', description: '', icon: `${parsed.origin}/favicon.ico` })
    })
    upstream.end()
  })
}

// Headless 兜底：HTTP 抓取拿不到标题/描述时，用 Playwright 执行 JS 渲染抓取（解决百度等 JS 反爬壳）
let _playwright = null
function loadPlaywright() {
  if (!_playwright) _playwright = require('playwright')
  return _playwright
}

async function fetchWithHeadless(targetUrl) {
  let browser
  try {
    const { chromium } = loadPlaywright()
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] })
    const page = await browser.newPage({ userAgent: META_UA })
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 10000 })
    await page.waitForTimeout(1200)
    const data = await page.evaluate(() => {
      const title = (document.title || '').trim()
      let description = ''
      const og = document.querySelector('meta[property="og:description"], meta[name="og:description"]')
      const desc = document.querySelector('meta[name="description"]')
      if (og && og.getAttribute('content')) description = og.getAttribute('content')
      else if (desc && desc.getAttribute('content')) description = desc.getAttribute('content')
      let icon = ''
      const link = document.querySelector('link[rel~="icon"]')
      if (link && link.href) icon = link.href
      else icon = location.origin + '/favicon.ico'
      return { title, description: description.trim(), icon }
    })
    return {
      title: data.title.slice(0, 200),
      description: data.description.slice(0, 300),
      icon: data.icon
    }
  } catch {
    return null
  } finally {
    if (browser) await browser.close().catch(() => {})
  }
}

async function handleFetchMeta(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Allow': 'POST' })
    res.end('Method Not Allowed')
    return
  }
  let payload
  try {
    const raw = await readBody(req)
    payload = raw ? JSON.parse(raw) : {}
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: 'Bad Request: invalid JSON' }))
    return
  }

  const target = payload && payload.url
  if (!target || typeof target !== 'string') {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: 'missing url' }))
    return
  }

  let parsed
  try {
    parsed = new URL(target)
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: 'invalid url' }))
    return
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: 'unsupported protocol' }))
    return
  }

  try {
    const meta = await fetchWithRedirect(target, 0)
    // 反爬站点（JS 渲染/空壳）HTTP 抓取拿不到标题/描述时，用 Headless 兜底；仅此类站点触发，正常站点走快速 HTTP
    if (!meta.title && !meta.description) {
      try {
        const h = await fetchWithHeadless(parsed.href)
        if (h && (h.title || h.description)) {
          meta.title = h.title || meta.title
          meta.description = h.description || meta.description
          if (!meta.icon && h.icon) meta.icon = h.icon
        }
      } catch { /* Headless 不可用（未装浏览器等）时忽略，保留 HTTP 结果 */ }
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(meta))
  } catch (err) {
    sendMetaError(res, err.message || 'fetch error')
  }
}

/**
 * 构建产物缺失时的友好提示页。
 * 历史事故：dist/index.html 不存在时，SPA 回退直接 createReadStream 且没挂 error 监听，
 * ENOENT 变成 Unhandled 'error' event 把整个 Node 进程带崩，表现为「一访问页面服务就死」。
 * 这里改成返回 503 提示页，服务继续存活，用户能直接看到该做什么。
 */
function sendNotBuilt(res) {
  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>EasyWebTab - 尚未构建</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
background:#0f1115;color:#e6e6e6;font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
.box{max-width:560px;padding:32px 36px;border:1px solid #2a2f3a;border-radius:12px;background:#171a21}
h1{margin:0 0 12px;font-size:20px;color:#ff7875}p{margin:8px 0;line-height:1.7;font-size:14px;color:#b8bdc7}
code{display:block;margin:14px 0;padding:10px 14px;border-radius:6px;background:#0b0d11;
color:#7ee787;font-family:Consolas,Monaco,monospace;font-size:13px}
</style></head><body><div class="box">
<h1>构建产物缺失</h1>
<p>服务已启动，但找不到 <code style="display:inline;padding:2px 6px;margin:0">dist/index.html</code>，无法返回页面。</p>
<p>请在项目根目录执行构建后刷新：</p>
<code>npm run build</code>
<p>或双击根目录的 <code style="display:inline;padding:2px 6px;margin:0">start-server.bat</code>（会自动构建）。</p>
</div></body></html>`
  res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '10' })
  res.end(html)
}

/** 图片类扩展名：这类资源体积大、内容几乎不变，值得给长缓存。 */
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.ico', '.avif'])

/**
 * 以流方式返回文件。
 * 关键：ReadStream 必须挂 error 监听，否则任何读取失败都会升级为未捕获异常并终止进程。
 *
 * 缓存策略（部署后「改了没生效」和「图片每次都重下」是两个相反方向的坑，必须分开处理）：
 *  - 构建产物 /assets/*-<hash>.js|css：文件名含 hash，内容变则文件名变 → 长缓存 immutable
 *  - 图片（/recipes、/fitness、/backgrounds、/icons …）：URL 不含 hash，不能 immutable，
 *    否则换图后要等缓存过期；但每次回源重下整张图更糟。折中 = 短 max-age + ETag，
 *    过期后浏览器发 If-None-Match，命中即 304（约 200 字节），比整图重传省几个数量级。
 *  - html / json / 其它：no-cache 保证立刻生效，但同样带 ETag，避免每次都整包重传。
 */
function sendFile(fullPath, req, res, contentType, isSpaFallback) {
  fs.stat(fullPath, (err, stats) => {
    if (err || !stats.isFile()) {
      if (isSpaFallback) {
        sendNotBuilt(res)
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Not Found')
      }
      return
    }

    const hashedAsset = /[\\/]assets[\\/][^\\/]+-[A-Za-z0-9_-]{8,}\.(js|css)$/i.test(fullPath)
    const ext = path.extname(fullPath).toLowerCase()
    const isImage = IMAGE_EXTS.has(ext)

    // 弱 ETag：mtime + size 足够区分内容，且不需要读文件内容
    const etag = `W/"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`
    const ifNoneMatch = req && req.headers && req.headers['if-none-match']

    const headers = {
      'Content-Type': contentType,
      'ETag': etag,
      'Cache-Control': hashedAsset
        ? 'public, max-age=31536000, immutable'
        : isImage
          ? 'public, max-age=604800, must-revalidate'
          : 'no-cache, must-revalidate'
    }

    // 命中协商缓存：只回 304，不传 body（大图收益最大）
    if (ifNoneMatch && ifNoneMatch.split(/\s*,\s*/).includes(etag)) {
      headers['Content-Length'] = '0'
      res.writeHead(304, headers)
      res.end()
      return
    }

    headers['Content-Length'] = String(stats.size)
    res.writeHead(200, headers)
    const stream = fs.createReadStream(fullPath)
    stream.on('error', (e) => {
      console.error(`[static] read failed: ${fullPath} -> ${e.message}`)
      if (res.headersSent) {
        try { res.end() } catch { /* noop */ }
        return
      }
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Internal Server Error')
    })
    stream.pipe(res)
  })
}

function serveStatic(filePath, req, res) {
  // Security: prevent directory traversal
  const safePath = path.normalize(filePath).replace(/^(\.\.[\/\\])+/, '')
  const fullPath = path.join(DIST_DIR, safePath)

  // Ensure path is within DIST_DIR
  if (!fullPath.startsWith(DIST_DIR)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }

  fs.stat(fullPath, (err, stats) => {
    if (!err && stats.isFile()) {
      const ext = path.extname(fullPath).toLowerCase()
      sendFile(fullPath, req, res, mimeTypes[ext] || 'application/octet-stream', false)
      return
    }
    // 目录：优先尝试目录下的 index.html
    const indexPath = path.join(fullPath, 'index.html')
    fs.stat(indexPath, (err2, stats2) => {
      if (!err2 && stats2.isFile()) {
        sendFile(indexPath, req, res, 'text/html', false)
        return
      }
      // SPA 回退：index.html 缺失时给 503 提示页，绝不裸奔 createReadStream
      sendFile(path.join(DIST_DIR, 'index.html'), req, res, 'text/html', true)
    })
  })
}

// ====== 微信公众号代理：/api/wechat/* 整体转发到独立 Node 服务（scripts/wechat-proxy.cjs，16721）======
// 通用 HTTP 转发（保留原方法/路径/请求体），与 nginx location /api/wechat 行为一致。
// wechat-proxy 未启动时返回明确 JSON 错误，避免请求落回 SPA index.html 导致前端解析 <!DOCTYPE 失败。
const WECHAT_PROXY_PATH = '/api/wechat'
const WECHAT_PROXY_PORT = Number(process.env.WECHAT_PROXY_PORT) || 16721

function handleWechatProxy(req, res) {
  const opts = {
    hostname: '127.0.0.1',
    port: WECHAT_PROXY_PORT,
    path: req.url,
    method: req.method,
    headers: Object.assign({}, req.headers, { host: `127.0.0.1:${WECHAT_PROXY_PORT}` })
  }
  const upstream = http.request(opts, (upRes) => {
    res.writeHead(upRes.statusCode || 502, upRes.headers)
    upRes.pipe(res)
  })
  upstream.on('error', () => {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({
      ok: false,
      code: 'WECHAT_PROXY_DOWN',
      error: '微信公众号代理服务未启动（端口 16721）。请运行：npm run wechat-proxy 或 pm2 start scripts/wechat-proxy.cjs --name easy-wechat-proxy'
    }))
  })
  req.pipe(upstream)
}

// ====== 博客共享发布：单篇同步到「部署机本地目录」（Node 进程直接写，无远程凭证）======
// 复用 wechat.env 范式：目录路径 / 写令牌都来自服务端环境变量，绝不进前端 bundle。
// 生产：nginx 用 alias 直出 /blog-share/ 静态；本处理器作为开发/兜底静态源 + 唯一写入口。
const BLOG_SHARE_DIR = process.env.BLOG_SHARE_DIR || path.join(__dirname, '..', 'blog-share')
const BLOG_SHARE_TOKEN = process.env.BLOG_SHARE_TOKEN || '' // 公网写保护；留空=不校验（开发）
const BLOG_SHARE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/

function blogShareWithinDir(name) {
  // 仅做目录越界防护：把名称 resolve 到 BLOG_SHARE_DIR 下，确认不逃出目录（防 ../ 穿越）。
  // 注意：调用方传入的是文件名（如 "ba_test1.json"）或子路径（如 "posts/ba_test1.json"），
  // 带 . 与 /，不能用 BLOG_SHARE_ID_RE 校验；ID 合法性由各调用点单独用正则把关。
  const dir = path.resolve(BLOG_SHARE_DIR)
  const p = path.resolve(dir, name)
  if (p === dir || p.startsWith(dir + path.sep)) return p
  return null
}

async function readBlogShareManifest() {
  try {
    const raw = await fs.promises.readFile(path.join(BLOG_SHARE_DIR, 'manifest.json'), 'utf8')
    const m = JSON.parse(raw)
    return Array.isArray(m && m.posts) ? m : { generatedAt: '', count: 0, posts: [] }
  } catch {
    return { generatedAt: '', count: 0, posts: [] }
  }
}

/**
 * 写清单：传完整 manifest 对象，保留 categories / tags 等顶层字段。
 * 分类 / 标签是全站级数据，不随单篇文章增删，只有后台再次「共享」才刷新；
 * 取消共享时原样保留（否则删掉一篇文章会让其余文章的分类导航集体消失）。
 */
async function writeBlogShareManifest(manifest) {
  const posts = Array.isArray(manifest.posts) ? manifest.posts : []
  const data = JSON.stringify({
    ...manifest,
    generatedAt: new Date().toISOString(),
    count: posts.length,
    posts
  }, null, 2)
  await fs.promises.mkdir(BLOG_SHARE_DIR, { recursive: true })
  const file = path.join(BLOG_SHARE_DIR, 'manifest.json')
  const tmp = file + '.tmp'
  await fs.promises.writeFile(tmp, data, 'utf8')
  await fs.promises.rename(tmp, file) // 原子替换，避免读到半截清单
}

// ---------------------------------------------------------------------------
// 共享封面：post 提交的是封面图 data URL，这里落成独立静态文件 covers/<id>.<ext>，
// 文章 JSON 与 manifest 只保留 /blog-share/covers/... 路径。
// 好处：访客看得到真封面，清单又不会被几十 KB~几 MB 的 base64 撑爆（清单是每次进列表都要拉的）。
// ---------------------------------------------------------------------------
const COVER_MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif'
}

/** 只允许图片白名单的 data URL，其它一律不落盘（防目录写入被滥用） */
function parseCoverDataUrl(dataUrl) {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || ''))
  if (!m) return null
  const ext = COVER_MIME_EXT[m[1].toLowerCase()]
  if (!ext) return null
  const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64')
  return buf.length ? { ext, buf } : null
}

async function writeBlogShareCover(id, dataUrl) {
  const parsed = parseCoverDataUrl(dataUrl)
  if (!parsed) return ''
  const coverDir = blogShareWithinDir('covers')
  const file = blogShareWithinDir('covers/' + id + parsed.ext)
  if (!coverDir || !file) return ''
  await fs.promises.mkdir(coverDir, { recursive: true })
  // 换过封面（jpg→png）时旧扩展名会残留，先清同 id 的旧文件；id 已被 BLOG_SHARE_ID_RE 校验过
  const prefix = id + '.'
  const old = await fs.promises.readdir(coverDir).catch(() => [])
  await Promise.all(old.filter((f) => f.startsWith(prefix) && f !== id + parsed.ext)
    .map((f) => fs.promises.unlink(path.join(coverDir, f)).catch(() => {})))
  await fs.promises.writeFile(file, parsed.buf)
  return '/blog-share/covers/' + id + parsed.ext
}

async function removeBlogShareCovers(id) {
  const coverDir = blogShareWithinDir('covers')
  if (!coverDir) return
  const prefix = id + '.'
  const files = await fs.promises.readdir(coverDir).catch(() => [])
  await Promise.all(files.filter((f) => f.startsWith(prefix))
    .map((f) => fs.promises.unlink(path.join(coverDir, f)).catch(() => {})))
}

async function handleBlogShareApi(req, res) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    res.writeHead(405, { 'Allow': 'POST, DELETE' })
    res.end('Method Not Allowed')
    return
  }
  if (BLOG_SHARE_TOKEN) {
    const clientToken = req.headers['x-blog-share-token']
    if (String(clientToken || '') !== BLOG_SHARE_TOKEN) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: false, error: 'unauthorized' }))
      return
    }
  }
  try {
    if (req.method === 'POST') {
      const raw = await readBody(req)
      const post = raw ? JSON.parse(raw) : null
      if (!post || !BLOG_SHARE_ID_RE.test(String(post.id || ''))) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: 'missing id' }))
        return
      }
      // 分类 / 标签表是全站级：只写进 manifest 顶层，不塞进单篇文章 JSON
      const sharedCategories = Array.isArray(post.categories) ? post.categories : null
      const sharedTags = Array.isArray(post.tags) ? post.tags : null
      delete post.categories
      delete post.tags
      // 封面图 data URL → 独立静态文件；post 与 manifest 只保留路径（清单不塞 base64）
      if (post.coverImageUrl && String(post.coverImageUrl).startsWith('data:')) {
        const coverUrl = await writeBlogShareCover(String(post.id), post.coverImageUrl)
        if (coverUrl) post.coverImageUrl = coverUrl
        else delete post.coverImageUrl
      }
      // 文章文件落到 posts/ 子目录，与前端读取路径 /blog-share/posts/<id>.json 及 nginx alias 结构一致
      const file = blogShareWithinDir('posts/' + String(post.id) + '.json')
      if (!file) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: 'bad id' }))
        return
      }
      await fs.promises.mkdir(path.dirname(file), { recursive: true })
      const tmp = file + '.tmp'
      await fs.promises.writeFile(tmp, JSON.stringify(post, null, 2), 'utf8')
      await fs.promises.rename(tmp, file) // 原子替换，避免读到半截文件
      const m = await readBlogShareManifest()
      const entry = {
        id: String(post.id),
        slug: String(post.slug || ''),
        title: String(post.title || ''),
        excerpt: String(post.excerpt || ''),
        authorName: String(post.authorName || ''),
        categoryId: String(post.categoryId || ''),
        categoryName: String(post.categoryName || ''),
        tagIds: Array.isArray(post.tagIds) ? post.tagIds : [],
        tagNames: Array.isArray(post.tagNames) ? post.tagNames : [],
        // 列表卡片封面：只存静态路径，旧版清单没有这些字段也能正常读
        coverKind: ['none', 'image', 'gradient', 'solid'].includes(post.coverKind) ? post.coverKind : 'none',
        coverToken: String(post.coverToken || ''),
        ...(post.coverImageUrl ? { coverImageUrl: String(post.coverImageUrl) } : {}),
        updatedAt: String(post.updatedAt || new Date().toISOString()),
        size: Buffer.byteLength(JSON.stringify(post))
      }
      // 每次共享都顺带刷新全站分类/标签（后台改名、调顺序、新增空分类都能同步过来）
      if (sharedCategories) m.categories = sharedCategories
      if (sharedTags) m.tags = sharedTags
      const idx = m.posts.findIndex((p) => p.id === entry.id)
      if (idx >= 0) m.posts[idx] = entry
      else m.posts.push(entry)
      await writeBlogShareManifest(m)
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: true }))
      return
    }
    // DELETE：取消共享（id 在路径末段）
    const id = decodeURIComponent(String(req.url.split('?')[0].split('/').pop() || ''))
    if (!BLOG_SHARE_ID_RE.test(id)) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: false, error: 'bad id' }))
      return
    }
    const file = blogShareWithinDir('posts/' + id + '.json')
    if (file) { try { await fs.promises.unlink(file) } catch { /* 不存在即视为已删 */ } }
    await removeBlogShareCovers(id) // 封面静态文件一并清理，避免目录里留孤儿图
    const m = await readBlogShareManifest()
    m.posts = m.posts.filter((p) => p.id !== id)
    await writeBlogShareManifest(m) // categories / tags 原样保留（全站级）
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ ok: true }))
    return
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ ok: false, error: String((e && e.message) || e) }))
  }
}

// GET /blog-share/* 静态（开发无 nginx 时由 Node 直出；生产由 nginx alias 托管，此处作兜底）
function handleBlogShareStatic(filePath, req, res) {
  const rel = filePath.slice('/blog-share/'.length)
  if (!rel || rel.includes('..') || rel.startsWith('/')) {
    res.writeHead(400)
    res.end('Bad Request')
    return
  }
  const full = blogShareWithinDir(rel)
  if (!full) {
    res.writeHead(400)
    res.end('Bad Request')
    return
  }
  fs.stat(full, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404)
      res.end('Not Found')
      return
    }
    const ext = path.extname(full).toLowerCase()
    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' })
    const s = fs.createReadStream(full)
    s.on('error', () => { try { res.end() } catch { /* noop */ } })
    s.pipe(res)
  })
}

const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url)
  let filePath = parsedUrl.pathname

  // ====== 云同步：WebDAV 同源代理 ======
  if (filePath === PROXY_PATH || filePath.startsWith(PROXY_PATH + '?')) {
    return handleWebdavProxy(req, res)
  }

  // ====== 站点元数据同源代理（替代前端直连海外服务）======
  if (filePath === PROXY_META_PATH || filePath.startsWith(PROXY_META_PATH + '?')) {
    return handleFetchMeta(req, res)
  }

  // ====== 微信公众号代理 ======
  if (filePath === WECHAT_PROXY_PATH || filePath.startsWith(WECHAT_PROXY_PATH + '/') || filePath.startsWith(WECHAT_PROXY_PATH + '?')) {
    return handleWechatProxy(req, res)
  }

  // ====== 博客共享发布：写接口 + 静态兜底读 ======
  if (filePath === '/api/blog-share' || filePath.startsWith('/api/blog-share/')) {
    return handleBlogShareApi(req, res)
  }
  if (filePath.startsWith('/blog-share/')) {
    return handleBlogShareStatic(filePath, req, res)
  }

  // ====== 全网访问统计（采集 + 聚合查询）======
  if (filePath === '/api/stats/collect' || filePath === '/api/stats/summary') {
    return statsService.handle(req, res, filePath)
  }

// Game rewrites - with trailing slash for proper relative path resolution
if (filePath === '/games/tetris') {
  // Redirect to index.html with trailing slash for proper relative path resolution
  res.writeHead(302, { 'Location': '/games/tetris/' })
  res.end()
  return
} else if (filePath === '/games/tetris/') {
  // Already has trailing slash, serve the index.html
  filePath = '/games/tetris/index.html'
} else if (filePath === '/games/id-generator') {
  // Redirect to index.html with trailing slash
  res.writeHead(302, { 'Location': '/games/id-generator/' })
  res.end()
  return
} else if (filePath === '/games/id-generator/') {
  // Already has trailing slash, serve the index.html
  filePath = '/games/id-generator/index.html'
} else if (filePath === '/games/cron-generator') {
  // Redirect to index.html with trailing slash
  res.writeHead(302, { 'Location': '/games/cron-generator/' })
  res.end()
  return
} else if (filePath === '/games/cron-generator/') {
  // Already has trailing slash, serve the index.html
  filePath = '/games/cron-generator/index.html'
}

  serveStatic(filePath, req, res)
})

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error('')
    console.error(`[ERROR] 端口 ${PORT} 已被占用，服务无法启动。`)
    console.error(`  换端口：   set PORT=16719 && npm run serve`)
    console.error(`  查占用：   netstat -ano | findstr :${PORT}`)
    console.error(`  停服务：   运行 stop-server.bat 或 taskkill /PID <pid> /F`)
    console.error('')
    process.exit(1)
  }
  if (err && err.code === 'EACCES') {
    console.error(`[ERROR] 无权限监听端口 ${PORT}（可能需要管理员权限或换个端口）。`)
    process.exit(1)
  }
  console.error('[ERROR] 服务异常：', (err && err.message) || err)
  process.exit(1)
})

// 最后防线：任何漏网的未捕获异常只记录不退出，避免本地服务被单个请求打死
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', (err && err.stack) || err)
})
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason)
})

// 正常退出时清理 PID 文件（taskkill /F 强杀不会触发，由 stop-server.bat 负责删除）
process.on('exit', removePidFile)
process.on('SIGINT', () => { removePidFile(); process.exit(0) })
process.on('SIGTERM', () => { removePidFile(); process.exit(0) })

// 记录 PID：无论以哪种方式启动（start-server.bat 后台 / npm run serve 前台），
// stop-server.bat 都能据此精确停止；端口反查只作兜底。
function writePidFile() {
  try {
    fs.writeFileSync(PID_FILE, String(process.pid))
  } catch { /* 无写权限时忽略，不影响服务本身 */ }
}
function removePidFile() {
  try {
    if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE)
  } catch { /* noop */ }
}

server.listen(PORT, () => {
  writePidFile()
  console.log('')
  console.log(`Server running on http://localhost:${PORT} (proxies: /api/webdav-proxy, /api/fetch-meta, /api/wechat -> 127.0.0.1:${WECHAT_PROXY_PORT}, /api/stats/*)`)
  console.log(`[stats] 全网访问统计落盘目录：${statsService.DATA_DIR}（保留 ${statsService.KEEP_DAYS} 天）`)
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.warn(`[WARN] 未检测到构建产物：${path.join(DIST_DIR, 'index.html')}`)
    console.warn('       访问页面会返回 503 提示页。请先执行： npm run build')
  }
  console.log('')
})
