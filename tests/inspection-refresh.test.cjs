// node --test tests/inspection-refresh.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fileName = 'features/platform/inspections/screens/InspectionItem.tsx';
const { outputText, diagnostics } = ts.transpileModule(require('node:fs').readFileSync(fileName, 'utf8'), {
  fileName, reportDiagnostics: true,
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});
assert.deepEqual(diagnostics, []);

// Keep the same card mounted. Inspect its JSX and stop at the command boundary.
function card(item) {
  const cells = [], calls = [];
  let cursor, repeat, nodes;
  const hooks = {
    useState(initial) {
      const i = cursor++;
      if (!(i in cells)) cells[i] = initial;
      return [cells[i], value => {
        cells[i] = typeof value === 'function' ? value(cells[i]) : value;
        repeat = true;
      }];
    },
  };
  const imports = {
    react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'), 'next/navigation': {},
    '@/lib/utils': { cn: () => '' }, '../../components/ActionButton': {},
    '../../components/useCommand': { FormError: () => null, useCommand: () => ({
      run: ({ input }, acknowledge) => calls.push({ input, acknowledge }),
    }) },
  };
  const moduleExports = {};
  new Function('exports', 'require', outputText)(moduleExports, name => imports[name]);
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (node?.props) { nodes.push(node); visit(node.props.children); }
  }
  function draw(next = item, editable = true) {
    item = next;
    let renders = 0;
    do {
      assert.ok(++renders < 10);
      cursor = 0; repeat = false; nodes = [];
      visit(moduleExports.ItemCard({ item, editable }));
    } while (repeat);
  }
  draw();
  const get = type => nodes.find(n => n.type === type)?.props;
  const button = label => nodes.find(n => n.type === 'button' && [n.props.children].flat().includes(label)).props;
  return {
    draw, calls, get, button,
    edit(type, value) { get(type).onChange({ target: { value } }); draw(); },
    submit() { get('form').onSubmit({ preventDefault() {} }); draw(); },
  };
}

const original = { id: 'a', version: 4, notes: '', condition: 'green', derivedCondition: 'none', overrideReason: '', mediaCount: 0 };
const latest = { ...original, version: 5, condition: 'red', notes: 'Cut' };
const measured = { ...original, derivedCondition: 'green', measurements: [{ value: 8 }],
  templateItem: { measurement: { unit: '32nds', thresholds: [{ max: 3, condition: 'red' }] } } };

test('refresh cannot submit old fields under a newer version', () => {
  const c = card(original);
  c.draw(latest);
  c.submit();
  assert.deepEqual(c.calls[0].input, { resultId: 'a', expectedVersion: 5, condition: 'red', notes: 'Cut', measurements: [], overrideReason: undefined });
  assert.equal(c.button('Now')['aria-pressed'], true);
  c.draw(latest, false);
  assert.equal(c.get('form'), undefined);
});

test('a local note survives a remote finding and a photo refresh', () => {
  const c = card(original);
  c.edit('textarea', 'Local');
  c.draw({ ...latest, notes: '' });
  c.draw({ ...latest, notes: '', version: 6, mediaCount: 1 });
  c.submit();
  assert.equal(c.calls[0].input.notes, 'Local');
  assert.equal(c.calls[0].input.condition, 'red');
});

test('overlapping edits require review even on direct form submission', () => {
  for (const choice of ['Use latest', 'Keep my edits']) {
    const c = card(original);
    c.edit('textarea', 'Local');
    c.draw(latest);
    c.submit();
    assert.equal(c.calls.length, 0);
    assert.ok(c.button('Save').disabled);
    c.button(choice).onClick(); c.draw(); c.submit();
    assert.equal(c.calls[0].input.notes, choice === 'Use latest' ? 'Cut' : 'Local');
    assert.equal(c.calls[0].input.condition, 'red');
  }
});

test('automatic findings regrade; explicit overrides still need a reason', () => {
  const c = card(measured);
  c.edit('input', '2x');
  assert.equal(c.get('input').value, '2');
  assert.equal(c.button('Now')['aria-pressed'], true);
  c.submit();
  assert.equal(c.calls[0].input.condition, 'red');
  c.button('Good').onClick(); c.draw(); c.submit();
  assert.equal(c.calls.length, 1);
});

test('acknowledged save preserves typing that undoes the submitted edit', () => {
  const c = card(original);
  c.edit('textarea', 'Cut'); c.submit(); c.edit('textarea', '');
  c.calls[0].acknowledge?.({ id: 'a', version: 5 });
  c.draw({ ...original, version: 5, notes: 'Cut' });
  assert.equal(c.get('textarea').value, '');
  assert.equal(c.button('Good')['aria-pressed'], true);
});

test('a photo version bump is not a save receipt; normalized readings settle', () => {
  const c = card(measured);
  c.edit('input', '02'); c.submit();
  c.draw({ ...measured, version: 5, mediaCount: 1 });
  assert.equal(c.get('input').value, '02');
  c.draw({ ...measured, version: 6, condition: 'red', derivedCondition: 'red', measurements: [{ value: 2 }] });
  assert.equal(c.get('input').value, '2');
  c.draw({ ...measured, version: 7 });
  assert.equal(c.get('input').value, '8');
});
