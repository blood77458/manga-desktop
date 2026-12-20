import test from 'node:test'
import assert from 'node:assert/strict'
import { categoryStore } from '../desktop/models/lora-categories.mjs'
import { Store } from '../desktop/storage/store.mjs'
const file = 'model.safetensors'
const layer = { file, weight: 0.5, trigger: 'tag' }
const status = { moss: [file], loras: [file] }
function setup(t, docs = []) {
  const store = new Store(':memory:')
  t.after(() => store.db.close())
  for (const [i, d] of docs.entries())
    store.db.prepare('insert into books(id,doc) values(?,?)').run(String(i), JSON.stringify(d))
  return store
}
test('migration reads saved styles, character and object bindings without editing books', (t) => {
  const docs = [
    { savedIL: { styles: [layer] }, props: [{ mossLora: layer }] },
    { cast: [{ lora: { file: 'other' } }] },
  ]
  const store = setup(t, docs)
  const c = categoryStore(store).catalog({ ...status, loras: [file, 'other'] }).categories
  assert.deepEqual(c, { loras: { [file]: '画风', other: '角色' }, moss: { [file]: '物品' } })
  docs.forEach((d, i) => assert.deepEqual(store.open(String(i)), d))
})
test('conflicts and unknown files stay unclassified', (t) => {
  const store = setup(t, [
    { il: { artist: layer }, mossLoras: [layer] },
    { props: [{ lora: layer }], cast: [{ mossLora: layer }] },
  ])
  const c = categoryStore(store).catalog({ ...status, moss: [file, 'unknown'] }).categories
  assert.deepEqual(c, { loras: { [file]: '待分类' }, moss: { [file]: '待分类', unknown: '待分类' } })
})
test('manual classification survives reopening, independent of engine and filename case', (t) => {
  const store = setup(t, [{ cast: [{ lora: layer }] }])
  const a = categoryStore(store)
  a.set('loras', file.toUpperCase(), '物品')
  a.set('moss', file, '画风')
  assert.deepEqual(categoryStore(store).catalog(status).categories, {
    loras: { [file]: '物品' },
    moss: { [file]: '画风' },
  })
  assert.throws(() => a.set('loras', file, 'other'))
  assert.throws(() => a.set('other', file, '角色'))
})
test('new files follow import entry, existing models require explicit reclassification', (t) => {
  const a = categoryStore(setup(t))
  const known = 'hxink.safetensors'
  a.assign('loras', known, '角色', true)
  a.assign('loras', known, '角色')
  assert.throws(() => a.assign('loras', known, '画风'), /已属于/)
  a.assign('moss', file, '物品')
  assert.equal(a.catalog({ ...status, loras: [known] }).categories.loras[known], '角色')
  assert.equal(a.catalog(status).categories.moss[file], '物品')
})
