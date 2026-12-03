/**
 * 菜单拖拽重排纯逻辑测试（menuReorderCore）
 * 运行：npm run test:menu-reorder
 */
import assert from 'node:assert/strict'
import {
  reorderKey,
  reorderIndex,
  reorderKeyLockFirst
} from '../src/composables/menuReorderCore.ts'

let passed = 0
function test(name: string, fn: () => void): void {
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

// ---------- reorderKey ----------

test('T1 reorderKey：把 a 拖到 c 的位置', () => {
  const out = reorderKey(['a', 'b', 'c', 'd'], 'a', 'c')
  assert.deepEqual(out, ['b', 'c', 'a', 'd'])
})

test('T2 reorderKey：把 d 拖到 a 的位置', () => {
  const out = reorderKey(['a', 'b', 'c', 'd'], 'd', 'a')
  assert.deepEqual(out, ['d', 'a', 'b', 'c'])
})

test('T3 reorderKey：不改入参', () => {
  const src = ['a', 'b', 'c']
  const copy = [...src]
  reorderKey(src, 'a', 'c')
  assert.deepEqual(src, copy)
})

test('T4 reorderKey：相同键 / 空键 / 未知键 → 原样副本', () => {
  assert.deepEqual(reorderKey(['a', 'b'], 'a', 'a'), ['a', 'b'])
  assert.deepEqual(reorderKey(['a', 'b'], '', 'b'), ['a', 'b'])
  assert.deepEqual(reorderKey(['a', 'b'], 'x', 'b'), ['a', 'b'])
  assert.deepEqual(reorderKey(['a', 'b'], 'a', 'x'), ['a', 'b'])
})

test('T5 reorderKey：即使无需移动也返回新数组（引用不同）', () => {
  const src = ['a', 'b']
  const out = reorderKey(src, 'a', 'a')
  assert.notEqual(out, src)
})

// ---------- reorderIndex ----------

test('T6 reorderIndex：0 → 2', () => {
  assert.deepEqual(reorderIndex(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd'])
})

test('T7 reorderIndex：越界 / 非整数 / 同位置 → 原样副本', () => {
  assert.deepEqual(reorderIndex(['a', 'b'], 0, 5), ['a', 'b'])
  assert.deepEqual(reorderIndex(['a', 'b'], -1, 1), ['a', 'b'])
  assert.deepEqual(reorderIndex(['a', 'b'], 0.5, 1), ['a', 'b'])
  assert.deepEqual(reorderIndex(['a', 'b'], 1, 1), ['a', 'b'])
})

test('T8 reorderIndex：不改入参', () => {
  const src = ['a', 'b', 'c']
  reorderIndex(src, 2, 0)
  assert.deepEqual(src, ['a', 'b', 'c'])
})

// ---------- reorderKeyLockFirst ----------

test('T9 锁定首项：把 c 拖到 b 的位置，home 仍在 index 0', () => {
  const out = reorderKeyLockFirst(['home', 'a', 'b', 'c'], 'c', 'b', 'home')
  assert.equal(out[0], 'home')
  assert.deepEqual(out, ['home', 'a', 'c', 'b'])
})

test('T10 锁定首项：fromKey 或 toKey 是锁定项 → 原样副本', () => {
  assert.deepEqual(reorderKeyLockFirst(['home', 'a', 'b'], 'home', 'b', 'home'), ['home', 'a', 'b'])
  assert.deepEqual(reorderKeyLockFirst(['home', 'a', 'b'], 'b', 'home', 'home'), ['home', 'a', 'b'])
})

test('T11 锁定首项：无法把非锁定项挤到 index 0 之前', () => {
  const out = reorderKeyLockFirst(['home', 'a', 'b', 'c'], 'c', 'a', 'home')
  assert.equal(out[0], 'home')
  assert.deepEqual(out, ['home', 'c', 'a', 'b'])
})

test('T12 锁定首项：不改入参 + 返回新数组', () => {
  const src = ['home', 'a', 'b']
  const out = reorderKeyLockFirst(src, 'b', 'a', 'home')
  assert.deepEqual(src, ['home', 'a', 'b'])
  assert.notEqual(out, src)
})

console.log(`\n${passed}/12 passed`)
