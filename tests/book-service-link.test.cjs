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
