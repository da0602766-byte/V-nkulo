import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const source = (path) => read(path).toString('utf8');
function load(path, requires = {}, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(source(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require: (id) => { assert.ok(id in requires, `Unexpected import: ${id}`); return requires[id]; }, ...globals });
  return exports;
}
const moduleError = load('app/lib/module-load-error.ts');
const { isModuleLoadError } = moduleError;
const jsx = (type, props) => ({ type, props });
function findButton(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) return node.map(findButton).find(Boolean);
  if (node.type === 'button') return node;
  return findButton(node.props?.children);
}

test('public indexation files keep the existing no-index policy and only list the public home', () => {
  assert.match(source('app/layout.tsx'), /robots:\s*\{\s*index:\s*false,\s*follow:\s*false/);
  assert.match(source('public/robots.txt'), /^User-agent: \*\r?\nDisallow: \/$/m);
  const sitemap = source('public/sitemap.xml');
  assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]), ['https://vinkulo.da0602766.chatgpt.site/']);
  const favicon = read('public/favicon.ico');
  assert.equal(favicon.readUInt16LE(0), 0);
  assert.equal(favicon.readUInt16LE(2), 1);
  assert.equal(favicon.readUInt16LE(4), 2);
  for (const path of ['robots.txt', 'sitemap.xml', 'favicon.ico']) assert.deepEqual(read(`dist/client/${path}`), read(`public/${path}`));
});

test('distinguishes missing versioned modules from ordinary application errors', () => {
  for (const message of ['Failed to fetch dynamically imported module: https://example.test/assets/module-old.js', 'error loading dynamically imported module', 'Importing a module script failed.', 'Unable to preload CSS for /assets/old.css', 'Loading CSS chunk 17 failed.']) assert.equal(isModuleLoadError(new Error(message)), true);
  assert.equal(isModuleLoadError({ name: 'ChunkLoadError', message: '' }), true);
  for (const error of [null, 'failed', new Error('Failed to fetch'), new Error('Permissão negada'), new Error('Falha de validação')]) assert.equal(isModuleLoadError(error), false);
});

test('module error recovery reloads only by explicit action, and ordinary errors retain retry', () => {
  let reloads = 0;
  class Component {
    constructor(props) { this.props = props; }
    setState(value) { this.state = { ...this.state, ...value }; }
  }
  const { default: Boundary } = load('app/components/WorkspaceErrorBoundary.tsx', {
    react: { Component }, 'react/jsx-runtime': { jsx, jsxs: jsx }, '../lib/module-load-error': moduleError, '../vk/k': { k: String }, '../vk/ui': { Empty: 'div' },
  }, { window: { location: { reload: () => reloads++ } } });
  const boundary = new Boundary({ resetKey: 'one', children: 'Atual' });
  boundary.state = Boundary.getDerivedStateFromError(new Error('Failed to fetch dynamically imported module'));
  const update = findButton(boundary.render());
  assert.equal(update.props.children, 'Atualizar página');
  assert.equal(reloads, 0);
  update.props.onClick();
  assert.equal(reloads, 1);
  boundary.state = Boundary.getDerivedStateFromError(new Error('Consulta indisponível'));
  const retry = findButton(boundary.render());
  assert.equal(retry.props.children, 'Tentar novamente');
  retry.props.onClick();
  assert.equal(boundary.state.failed, false);
  assert.equal(reloads, 1);
  boundary.state = Boundary.getDerivedStateFromError(new Error('Loading chunk 12 failed'));
  boundary.props = { resetKey: 'two', children: 'Atual' };
  boundary.componentDidUpdate({ resetKey: 'one' });
  assert.equal(boundary.state.reloadRequired, false);
});

test('a screen that fails to load hands the failure over instead of waiting forever', () => {
  const { moduleWait } = load('app/vk/module-wait.tsx', { 'react/jsx-runtime': { jsx, jsxs: jsx }, './ui': { Wait: 'espera' } });
  const Loading = moduleWait('Abrindo'), failure = new Error('Failed to fetch dynamically imported module');
  assert.equal(Loading({ error: null }).type, 'espera');
  assert.throws(() => Loading({ error: failure }), (error) => error === failure);
  for (const path of ['app/components/PilotDashboard.tsx', 'app/vk/parking/More.tsx']) assert.doesNotMatch(source(path), /loading: \(\) => <Wait/);
});

test('route-level error recovery provides the same safe action', () => {
  let resets = 0, reloads = 0;
  const { default: ErrorPage } = load('app/error.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx }, './components/StableLink': { default: 'a' }, './lib/module-load-error': moduleError, './vk/k': { k: String }, './vk/open/Access': { Stopped: 'main' },
  }, { window: { location: { reload: () => reloads++ } } });
  const reset = () => resets++;
  const normal = findButton(ErrorPage({error: new Error('Falha'), reset}));
  assert.equal(normal.props.children, 'Tentar novamente'); normal.props.onClick();
  const stale = findButton(ErrorPage({error: new Error('Failed to fetch dynamically imported module'), reset}));
  assert.equal(stale.props.children, 'Atualizar página'); assert.equal(reloads, 0);
  stale.props.onClick(); assert.equal(reloads, 1); assert.equal(resets, 1);
});
