// node --test tests/availability-view.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fileName = 'features/storefront/components/BookForm.tsx'
const { outputText, diagnostics } = ts.transpileModule(require('node:fs').readFileSync(fileName, 'utf8'), {
  fileName, reportDiagnostics: true,
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
})
assert.deepEqual(diagnostics, [])
const iso = n => `2030-06-01T${n}:00:00Z`
const days = (...hours) => hours.length ? [{ date: '2030-06-01', label: 'Saturday', times: hours.map(n => ({ iso: iso(n), time: `${n}:00` })) }] : []

// Execute the public form with deferred reads. No booking action is executed.
function fixture() {
  const cells = [], effects = [], reads = []
  let cursor, repeat, jobs, nodes, result = { ok: false, message: '' }
  const forbidden = () => assert.fail('unexpected booking or navigation')
  const hooks = {
    useState(initial) {
      const i = cursor++
      if (!(i in cells)) cells[i] = initial
      return [cells[i], next => {
        const value = typeof next === 'function' ? next(cells[i]) : next
        if (!Object.is(value, cells[i])) repeat = true
        cells[i] = value
      }]
    },
    useRef: current => hooks.useState({ current })[0],
    useActionState: () => [result, forbidden, false],
    useTransition: () => [false, fn => { jobs.push(fn().catch(error => error)) }],
    useEffect(run, deps) {
      const i = cursor++, previous = effects[i]
      if (!previous || deps.some((x, j) => !Object.is(x, previous.deps[j]))) {
        jobs.push(() => { previous?.cleanup?.(); effects[i] = { deps, cleanup: run() } })
      }
    },
  }
  const modules = {
    react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'), 'next/link': { default: 'a' },
    'next/navigation': { useRouter: () => ({ push: forbidden }) },
    '../actions/booking': { bookRepair: forbidden, loadOpenDays: input => new Promise((resolve, reject) => reads.push({ input, resolve, reject })) },
  }
  const exports = {}
  Function('exports', 'require', outputText)(exports, id => modules[id])
  const props = {
    shops: ['a', 'b'].map(id => ({ id, name: id })),
    services: [{ slug: 'oil', name: 'Oil' }, { slug: 'wash', name: 'Wash' }, { slug: 'fixed', shopId: 'b', name: 'Fixed' }],
    initial: { shopId: 'a', service: 'oil', kind: 'waiter', vehicle: '', at: iso(12) }, initialDays: days(10, 12),
  }
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node?.props) return
    nodes.push(node.props); visit(node.props.children)
  }
  function render() {
    for (let pass = 0; pass < 10; pass++) {
      cursor = 0; repeat = false; jobs = []; nodes = []
      visit(exports.BookForm(props))
      if (repeat) continue // discard render-phase updates before committing effects
      jobs.forEach(job => job())
      if (!repeat) return
    }
    assert.fail('unstable render')
  }
  render()
  const retry = () => nodes.find(n => n.children === 'Try again')
  return {
    reads, retry, render,
    at: () => nodes.find(n => n.name === 'startsAt').value,
    disabled: () => nodes.find(n => n.type === 'submit').disabled,
    choices: () => nodes.filter(n => n.role === 'radio'),
    change(field, value) {
      const control = nodes.find(n => field === 'kind' ? n.name === field && n.value === value : n.id === `book-${field}`)
      control.onChange({ target: { value } }); render()
    },
    refuse() { result = { ok: false, field: 'startsAt', message: 'Unavailable' }; render() },
    async finish(i, data) {
      if (data instanceof Error) reads[i].reject(data)
      else reads[i].resolve(data)
      await new Promise(resolve => setImmediate(resolve)); render()
    },
  }
}

test('initial deep-linked time survives without a duplicate lookup', () => {
  const f = fixture(); assert.equal(f.at(), iso(12)); assert.equal(f.reads.length, 0)
})
for (const [field, value] of [['service', 'wash'], ['kind', 'drop_off'], ['shop', 'b']]) {
  test(`${field} change immediately removes stale options and hidden start`, async () => {
    const f = fixture(), old = f.choices()[0]
    f.change(field, value)
    assert.equal(f.at(), ''); assert.ok(f.disabled()); assert.equal(f.choices().length, 0)
    await f.finish(0, days(13, 12)); assert.equal(f.at(), iso(12))
    old.onClick(); f.render(); assert.equal(f.at(), iso(12))
  })
}
test('late success cannot replace the latest shop, service and kind', async () => {
  const f = fixture(); f.change('kind', 'drop_off'); f.change('service', 'fixed')
  assert.equal(f.reads.length, 2)
  assert.deepEqual(f.reads[1].input, { shopId: 'b', serviceSlug: 'fixed', kind: 'drop_off' })
  await f.finish(1, days(14)); await f.finish(0, days(15)); assert.equal(f.at(), iso(14))
})
test('round trip ignores earlier reads and a late rejection after confirmed empty', async () => {
  const f = fixture(); f.change('shop', 'b'); f.change('shop', 'a'); f.change('shop', 'b')
  await f.finish(2, []); await f.finish(0, days(10)); await f.finish(1, new Error('late'))
  assert.equal(f.at(), ''); assert.ok(f.disabled()); assert.ok(!f.retry())
})
test('transport failure offers a non-submit retry of the current read', async () => {
  const f = fixture(); f.change('shop', 'b'); await f.finish(0, new Error('offline'))
  assert.ok(f.retry()); assert.equal(f.retry().type, 'button'); assert.ok(f.disabled())
  f.retry().onClick(); f.render(); assert.ok(!f.retry()); assert.deepEqual(f.reads[1].input, f.reads[0].input)
  await f.finish(1, days(11)); assert.equal(f.at(), iso(11)); assert.ok(!f.disabled())
})
test('refused time cannot survive reload or silently select a replacement', async () => {
  const f = fixture(); f.refuse(); await f.finish(0, days(13))
  assert.equal(f.at(), ''); assert.ok(f.disabled()); f.choices()[0].onClick(); f.render()
  assert.equal(f.at(), iso(13)); assert.ok(!f.disabled())
})
test('refusal retry still requires explicit selection', async () => {
  const f = fixture(); f.refuse(); await f.finish(0, new Error('offline'))
  assert.ok(f.retry()); f.retry().onClick(); f.render(); await f.finish(1, days(12))
  assert.equal(f.at(), ''); assert.ok(f.disabled()); assert.equal(f.choices().length, 1)
})
