// From repository root: node --test tests/book-service-link.test.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const jsx = require('react/jsx-runtime')
const { renderToStaticMarkup } = require('react-dom/server')
const read = path => fs.readFileSync(path, 'utf8')
function compile(source) {
  const result = ts.transpileModule(source, {
    fileName: 'screen.tsx', reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  assert.equal(result.diagnostics.length, 0)
  return result.outputText
}
const js = compile(read('features/storefront/screens/BookPage.tsx'))
const source = read('features/storefront/lib/data.ts')
const start = source.indexOf('export function pickService(')
assert.ok(start >= 0)
const data = {}
vm.runInNewContext(compile(source.slice(start, source.indexOf('\n}', start) + 2)), { exports: data })

async function screen(service) {
  const exports = {}, shop = { id: 'shop', name: 'Workshop' }
  const services = [{ slug: 'oil', bookable: true, centiHours: 50 }, { slug: 'inspection', bookable: false, centiHours: 90 }]
  let form
  const modules = {
    'react/jsx-runtime': jsx, 'next/navigation': {},
    '../components/Shell': { Page: ({ children }) => children },
    '../components/BookForm': { BookForm: props => { form = props; return null } },
    '../lib/availability': { openDays: async () => [] },
    '../lib/data': { ...data, getStorefront: async () => ({ shop, shops: [shop], services }) },
  }
  vm.runInNewContext(js, { exports, require(name) { assert.ok(Object.hasOwn(modules, name)); return modules[name] } })
  const html = renderToStaticMarkup(await exports.default({ query: { service } }))
  return { html, form }
}
for (const slug of ['removed', 'inspection']) {
  test('warn about an unavailable deep link: ' + slug, async () => {
    const { html, form } = await screen(slug)
    assert.match(html, /role="alert"/)
    assert.match(html, /unavailable online/)
    assert.ok(!form.services.some(s => s.slug === slug))
  })
}
test('normal booking has no stale-link warning', async () => {
  assert.doesNotMatch((await screen()).html, /role="alert"/)
})
test('offered service remains selected without a warning', async () => {
  const { html, form } = await screen('oil')
  assert.doesNotMatch(html, /role="alert"/)
  assert.equal(form.initial.service, 'oil')
})

// Re-read the current catalog on both paths. Stop at the transaction boundary.
function bookingActions() {
  const calls = []
  const shop = { id: 'main', name: 'Main' }
  const store = { shop, shops: [shop, { id: 'east', name: 'East' }], services: [
    { slug: 'oil', name: 'Oil', shopId: 'east', bookable: true, centiHours: 50 },
    { slug: 'inspection', shopId: null, bookable: false },
    { slug: 'brakes', name: 'Brakes', shopId: null, bookable: true, centiHours: 120 },
  ] }
  const modules = {
    '@/features/keystone/lib/actor': { systemActor: () => ({}) },
    '@/features/keystone/lib/customers': { normalizeContact: (_, phone) => phone },
    '@/features/keystone/lib/errors': {},
    '@/features/keystone/lib/scheduling': { bookAppointment: (_, actor, request) => {
      calls.push(request); return { reference: 'fixture' }
    } },
    '@/features/keystone/lib/unitOfWork': { runInTransaction: (_, callback) => callback({}) },
    '../lib/availability': { openDays: async input => [input] },
    '../lib/data': { ...data, getStorefront: async () => store, storefrontDb: () => ({}) },
    '../lib/format': { dateTimeAt: date => date.toISOString() },
    '../lib/guard': { caller: async () => ({}), limited: () => false },
  }
  const actions = {}
  vm.runInNewContext(compile(read('features/storefront/actions/booking.ts')), {
    exports: actions, require(id) { assert.ok(Object.hasOwn(modules, id)); return modules[id] },
  })
  return { ...actions, calls }
}
for (const [shopId, kind, service, hours] of [
  ['removed', 'waiter', 'brakes', null], ['main', 'other', 'brakes', null],
  ['main', 'drop_off', 'removed', null], ['main', 'waiter', 'inspection', null],
  ['main', 'waiter', 'oil', null], ['east', 'waiter', 'oil', 50],
  ['main', 'drop_off', 'brakes', 120], ['east', 'drop_off', '', 100],
]) {
  test(`availability and submission agree: ${shopId} / ${kind} / ${service || 'description'}`, async () => {
    const actions = bookingActions()
    const times = await actions.loadOpenDays({ shopId, kind, serviceSlug: service })
    const form = new FormData()
    const fields = { shopId, kind, service, vehicle: 'Car', concern: 'Rattle', name: 'Sam', phone: '5550100100', startsAt: '2027-04-10T12:00:00Z' }
    for (const [key, value] of Object.entries(fields)) form.set(key, value)
    const result = await actions.bookRepair({}, form)
    if (hours === null) {
      assert.equal(actions.calls.length, 0)
      assert.equal(result.ok, false)
      assert.match(result.message, /unavailable/)
      assert.equal(times.length, 0)
    } else {
      assert.equal(result.ok, true)
      assert.equal(times[0].centiHours, hours)
      assert.equal(actions.calls.length, 1)
      assert.equal(actions.calls[0].estimatedCentiHours, hours)
      assert.equal(actions.calls[0].shopId, shopId)
      assert.equal(actions.calls[0].kind, kind)
    }
  })
}
