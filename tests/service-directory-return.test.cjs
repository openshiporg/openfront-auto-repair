// node --test tests/service-directory-return.test.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const jsx = (type,props) => ({type,props})
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n,...nodes(n.props.children)] : []
const links = tree => nodes(tree).filter(n=>n.type==='link').map(n=>n.props)
const services = ['oil','belt-2','battery'].map(slug=>({slug,name:'Service',covers:[],bookable:slug==='oil'}))
const data = {getStorefront:async()=>({shop:{name:'Shop'},shops:[],services})}
const ports = {
  'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'next/link':{default:'link'},'next/image':{},
  'next/navigation':{notFound:()=>{throw Error('not found')}},'../components/CheckRepair':{},
  '../components/Lists':{},'../components/Shell':{Page:'page'},'../lib/data':data,
  '../lib/origin':{siteOrigin:async()=>''},'../lib/seo':{serviceJsonLd:()=>({}),jsonLdText:()=>''},
  '@/features/storefront/lib/data':data,'@/features/storefront/lib/seo':{},
}
function load(fileName) {
  const result = ts.transpileModule(fs.readFileSync(fileName,'utf8'),{fileName,reportDiagnostics:true,
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}})
  assert.deepEqual(result.diagnostics,[])
  const out = {}
  Function('exports','require',result.outputText)(out, name=>{
    assert.ok(Object.hasOwn(ports,name),name)
    return ports[name]
  })
  return out
}
const pages = load('features/storefront/screens/InfoPages.tsx')
ports['@/features/storefront/screens/InfoPages'] = pages
const route = load('app/(storefront)/services/[slug]/page.tsx').default
async function detail(slug, from) {
  const screen = await route({params:Promise.resolve({slug}),searchParams:from===undefined ? undefined : Promise.resolve({from})})
  return links(await screen.type(screen.props))
}
for (const {slug} of services) {
  test('catalog round trip returns to the exact row for '+slug,async()=>{
    const catalog = await pages.ServicesPage()
    const href = links(catalog).find(link=>link.href.split('?')[0]==='/services/'+slug).href
    const url = new URL(href,'https://example.org')
    const next = await detail(slug,url.searchParams.get('from'))
    const back = next.find(link=>link.href.startsWith('/services#'))
    assert.equal(back?.href,'/services#service-'+slug)
    const rows = nodes(catalog).filter(n=>n.props.id===back.href.split('#')[1])
    assert.equal(rows.length,1)
    assert.equal(links(rows[0])[0].href,href)
    assert.ok(next.some(link=>link.href==='/prices'))
  })
}
for (const [label,value] of [['direct',undefined],['empty',''],['other','prices'],['repeated',['services','services']],['external','https://example.org']]) {
  test(label+' link does not claim a catalog origin',async()=>{
    assert.deepEqual((await detail('battery',value)).map(l=>l.href),['/prices'])
  })
}
test('existing service action stays unchanged',async()=>{
  const actions = await detail('oil','services')
  assert.deepEqual(actions.filter(l=>l.href.startsWith('/book')).map(l=>l.href),['/book?service=oil'])
})
test('missing service still follows notFound',async()=>{
  await assert.rejects(detail('missing','services'),/not found/)
})
