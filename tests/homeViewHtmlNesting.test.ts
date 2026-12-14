import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
  'path',
  'circle',
  'rect',
  'line',
  'polyline',
  'polygon',
]);

const FLOW_ONLY_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'dialog',
  'div',
  'dl',
  'dt',
  'dd',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
]);

const INTERACTIVE_TAGS = new Set(['a', 'button', 'details', 'input', 'label', 'select', 'textarea']);

export function findHtmlNestingViolations(html: string): string[] {
  const violations: string[] = [];
  // Strip <script> and <style> contents so embedded JSON/JS payloads aren't tokenized as HTML tags
  const cleaned = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');

  const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*\/?>/g;
  const stack: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(cleaned)) !== null) {
    const raw = match[0];
    const tag = match[1].toLowerCase();
    const isClose = raw.startsWith('</');
    const isSelfClose = raw.endsWith('/>') || VOID_TAGS.has(tag);

    if (isClose) {
      const idx = stack.lastIndexOf(tag);
      if (idx !== -1) stack.splice(idx);
      continue;
    }

    if (stack.includes('button')) {
      if (FLOW_ONLY_TAGS.has(tag)) {
        violations.push(`Invalid <${tag}> inside <button>`);
      }
      if (INTERACTIVE_TAGS.has(tag)) {
        violations.push(`Invalid nested interactive <${tag}> inside <button>`);
      }
    }

    if (stack.includes('a') && INTERACTIVE_TAGS.has(tag)) {
      violations.push(`Invalid nested interactive <${tag}> inside <a>`);
    }

    if (stack.includes('p') && FLOW_ONLY_TAGS.has(tag)) {
      violations.push(`Invalid block <${tag}> inside <p>`);
    }

    if (!isSelfClose) {
      stack.push(tag);
    }
  }

  return violations;
}

/**
 * JSX tag-nesting scanner for React TSX components: tracks JSX opening/closing tags
 * (ignoring expression braces safely via balanced tag names) to ensure no `<button>`
 * element wraps block JSX tags or interactive JSX tags.
 */
function findJsxButtonNestingViolations(tsx: string): string[] {
  const violations: string[] = [];
  const tokenRegex = /<\/?([A-Za-z][A-Za-z0-9.]*)\b(?:"[^"]*"|'[^']*'|\{[^}]*\}|[^>])*?\/?>/g;
  const stack: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(tsx)) !== null) {
    const raw = match[0];
    const tag = match[1];
    const isClose = raw.startsWith('</');
    const isSelfClose = raw.endsWith('/>') || VOID_TAGS.has(tag);

    if (isClose) {
      const idx = stack.lastIndexOf(tag);
      if (idx !== -1) stack.splice(idx);
      continue;
    }

    if (stack.includes('button')) {
      if (FLOW_ONLY_TAGS.has(tag)) {
        violations.push(`Invalid JSX <${tag}> nested inside <button>`);
      }
      if (INTERACTIVE_TAGS.has(tag)) {
        violations.push(`Invalid interactive JSX <${tag}> nested inside <button>`);
      }
    }

    if (!isSelfClose) {
      stack.push(tag);
    }
  }

  return violations;
}

test('HTML nesting validator catches invalid button/div, button/p, button/h3, and button/button structures', () => {
  assert.deepEqual(
    findHtmlNestingViolations('<button type="button"><div><span>Bad</span></div></button>'),
    ['Invalid <div> inside <button>']
  );
  assert.deepEqual(
    findHtmlNestingViolations('<button type="button"><p>Text</p><h3>Title</h3></button>'),
    ['Invalid <p> inside <button>', 'Invalid <h3> inside <button>']
  );
  assert.deepEqual(
    findHtmlNestingViolations('<button type="button"><a href="/explore">Nested</a></button>'),
    ['Invalid nested interactive <a> inside <button>']
  );
  assert.deepEqual(
    findHtmlNestingViolations(
      '<article><img src="/x.jpg" alt="x" /><h3><button type="button">Title</button></h3><p>Sub</p></article>'
    ),
    []
  );
});

test('HomeView.tsx and SafeImage.tsx have zero block or interactive elements nested inside <button>', () => {
  const homeViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/HomeView.tsx'),
    'utf-8'
  );
  const safeImageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/SafeImage.tsx'),
    'utf-8'
  );

  assert.deepEqual(
    findJsxButtonNestingViolations(homeViewSrc),
    [],
    'HomeView.tsx must have zero block or interactive elements inside <button>'
  );
  // SafeImage may be rendered inside <button> (e.g. search autocomplete rows)
  assert.equal(
    /return\s*\(\s*<(div|p|article|section|button|a)\b/.test(safeImageSrc),
    false,
    'SafeImage.tsx must render phrasing content (<img> or <span>) so it is valid inside <button>'
  );
});

test('HomeView preserves semantic cards, keyboard-accessible buttons, headings, and navigation handlers', () => {
  const homeViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/HomeView.tsx'),
    'utf-8'
  );

  // 1. Search autocomplete uses region + ul/li/button with phrasing spans and destination click handler
  assert.match(homeViewSrc, /role="region"\s+aria-label="Matching destinations"/);
  assert.match(homeViewSrc, /navigate\(\{\s*page:\s*'destination',\s*slug:\s*d\.slug\s*\}\)/);

  // 2. Province cards use button with phrasing spans and region navigation handler
  assert.match(homeViewSrc, /navigate\(\{\s*page:\s*'explore',\s*region:\s*reg\.name\s*\}\)/);

  // 3. Curated collection cards use semantic <article>, preserve <h3>, and provide accessible <button>
  const collectionsStart = homeViewSrc.indexOf('Curated travel collections');
  const collectionsEnd = homeViewSrc.indexOf('AI Trip Planning & Live Budget Estimator');
  const collectionsBlock = homeViewSrc.slice(collectionsStart, collectionsEnd);
  assert.match(collectionsBlock, /<article\b/);
  assert.match(collectionsBlock, /<h3\b/);
  assert.match(collectionsBlock, /<button\s+type="button"\s+onClick=\{col\.onOpen\}\s+aria-label=/);

  // 4. Verified business cards use semantic <article>, preserve <h3><button>, and keep detail navigation
  const bizStart = homeViewSrc.indexOf('Verified local partners');
  const bizEnd = homeViewSrc.indexOf('Active Trail & Road Advisories');
  const bizBlock = homeViewSrc.slice(bizStart, bizEnd);
  assert.match(bizBlock, /<article\b/);
  assert.match(bizBlock, /<h3[^>]*>\s*<button\s+type="button"\s+onClick=\{\(\)\s*=>\s*navigate\(\{\s*page:\s*'businessDetail',\s*id:\s*biz\.id\s*\}\)\}/);
});
