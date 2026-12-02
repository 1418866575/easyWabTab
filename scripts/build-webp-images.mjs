/**
 * 把 public/recipes 与 public/fitness 的展示图批量转成 WebP。
 *
 * 为什么需要这个脚本：
 *   健康页菜谱 321 张、健身 72 张，原图多为 800~1300px 宽 JPEG，但实际展示尺寸只有
 *   卡片 230~280px、弹框 640~720px，等于每次都多传 1.5~3 倍像素。
 *   实测 WebP q82 + 限宽 900：菜谱 44.8MB → ~26MB、健身 11.4MB → ~2.2MB。
 *
 * 为什么用 Playwright 而不是 sharp/imagemin：
 *   本项目不引入图片处理依赖（Node 侧无 WebP 编码器，System.Drawing 只有 JPEG）。
 *   Playwright 已是一等依赖，浏览器 canvas 的 toDataURL('image/webp') 就是原生 WebP 编码器，
 *   一次加载常驻页面、逐张 drawImage 即可，且零新增依赖。
 *
 * 用法：
 *   node scripts/build-webp-images.mjs             # 全量转换（跳过已存在且更新的）
 *   node scripts/build-webp-images.mjs --force     # 强制重建
 *   node scripts/build-webp-images.mjs --dry-run   # 只统计不写盘
 *
 * 产物：同目录同名 .webp（jpg 原图保留，作为老浏览器/回退与源材料）。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { chromium } from 'playwright'

const ROOT = path.resolve(import.meta.dirname, '..')
const TARGET_DIRS = [
  { dir: path.join(ROOT, 'public', 'recipes'), maxEdge: 900, quality: 0.82 },
  { dir: path.join(ROOT, 'public', 'fitness'), maxEdge: 900, quality: 0.82 }
]
const FORCE = process.argv.includes('--force')
const DRY = process.argv.includes('--dry-run')

function findChromium() {
  const root = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright')
  if (!fs.existsSync(root)) return undefined
  for (const d of fs.readdirSync(root).filter((x) => x.startsWith('chromium-')).sort().reverse()) {
    const p = path.join(root, d, 'chrome-win64', 'chrome.exe')
    if (fs.existsSync(p)) return p
  }
  return undefined
}
function findLocalBrowser() {
  for (const p of [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe'
  ]) if (fs.existsSync(p)) return p
  return undefined
}

const MB = (n) => (n / 1048576).toFixed(2)
const KB = (n) => Math.round(n / 1024)

const browser = await chromium.launch({
  executablePath: findChromium() || findLocalBrowser(),
  headless: true
})
const page = await browser.newPage()
await page.goto('about:blank')

let grandBefore = 0
let grandAfter = 0
let grandSkipped = 0
let grandFailed = 0

for (const { dir, maxEdge, quality } of TARGET_DIRS) {
  if (!fs.existsSync(dir)) {
    console.log(`[skip] 目录不存在：${dir}`)
    continue
  }
  const files = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png)$/i.test(f))
  console.log(`\n=== ${path.relative(ROOT, dir)} : ${files.length} 张（上限 ${maxEdge}px q${Math.round(quality * 100)}）===`)

  let before = 0
  let after = 0
  let skipped = 0
  let failed = 0
  const rows = []

  for (const file of files) {
    const src = path.join(dir, file)
    const dst = src.replace(/\.(jpe?g|png)$/i, '.webp')
    const srcStat = fs.statSync(src)
    before += srcStat.size

    // 已有且比源文件新 → 跳过（增量构建，日常改图后重跑只处理新图）
    if (!FORCE && fs.existsSync(dst)) {
      const dstStat = fs.statSync(dst)
      if (dstStat.mtimeMs >= srcStat.mtimeMs) {
        after += dstStat.size
        skipped++
        continue
      }
    }
    if (DRY) {
      after += srcStat.size
      continue
    }

    try {
      const b64 = fs.readFileSync(src).toString('base64')
      const mime = /\.png$/i.test(file) ? 'image/png' : 'image/jpeg'
      const out = await page.evaluate(
        async ({ b64, mime, maxEdge, quality }) => {
          const res = await fetch(`data:${mime};base64,${b64}`)
          const blob = await res.blob()
          const bitmap = await createImageBitmap(blob)
          const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
          const w = Math.max(1, Math.round(bitmap.width * scale))
          const h = Math.max(1, Math.round(bitmap.height * scale))
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext('2d')
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          // 透明 PNG 先铺白底，避免转 WebP 后出现黑边
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, w, h)
          ctx.drawImage(bitmap, 0, 0, w, h)
          bitmap.close()
          const dataUrl = canvas.toDataURL('image/webp', quality)
          return { dataUrl, w, h, sameSize: w === 0 }
        },
        { b64, mime, maxEdge, quality }
      )
      const comma = out.dataUrl.indexOf(',')
      const buf = Buffer.from(out.dataUrl.slice(comma + 1), 'base64')
      fs.writeFileSync(dst, buf)
      after += buf.length
      if (buf.length < srcStat.size) {
        rows.push({ file, from: KB(srcStat.size), to: KB(buf.length), w: out.w, h: out.h })
      }
    } catch (e) {
      failed++
      after += srcStat.size
      console.error(`  [fail] ${file}: ${e.message}`)
    }
  }

  // 只打印降幅最大的前 5 张，避免刷屏
  rows.sort((a, b) => b.from - b.to - (a.from - a.to)).slice(0, 5).forEach((r) => {
    console.log(`  ${r.file.padEnd(42)} ${String(r.from).padStart(5)}KB -> ${String(r.to).padStart(4)}KB  (${r.w}x${r.h})`)
  })
  console.log(
    `  小计：${MB(before)} MB -> ${MB(after)} MB (${Math.round((after / before) * 100)}%)` +
    `  跳过 ${skipped}  失败 ${failed}`
  )

  grandBefore += before
  grandAfter += after
  grandSkipped += skipped
  grandFailed += failed
}

console.log(
  `\n总计：${MB(grandBefore)} MB -> ${MB(grandAfter)} MB ` +
  `(省 ${MB(grandBefore - grandAfter)} MB，${Math.round((1 - grandAfter / grandBefore) * 100)}%)` +
  `  跳过 ${grandSkipped}  失败 ${grandFailed}` +
  (DRY ? '  [DRY RUN 未写盘]' : '')
)

await browser.close()
