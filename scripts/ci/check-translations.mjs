// Every line the customer app can show in English must exist in Kannada and Hindi, with the same {blanks}.
// Usage: node scripts/ci/check-translations.mjs [--list]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { SERVER_LINES } from './server-lines.mjs';

const app = resolve('apps/customer');
const ts = createRequire(join(app, 'package.json'))('typescript');
const keys = new Map();
const add = (k, where) => keys.has(k) || keys.set(k, where);
const files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [join(d, f)] : []));
const text = (n) => (n && ts.isStringLiteralLike(n) ? n.text : null);
// Tables whose words reach t() through a variable carry this mark on the line above.
const MARK = /@translated/;

for (const file of [...files(join(app, 'src')), ...files(resolve('packages/ui/src'))].filter((f) => !f.includes('/i18n/'))) {
  const src = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const strings = (n, all) => {
    const s = text(n);
    if (s !== null && !(ts.isPropertyAssignment(n.parent) && n.parent.name === n)) {
      const prop = ts.isPropertyAssignment(n.parent) ? n.parent.name.getText() : '';
      if ((all || /[A-Z ]/.test(s)) && !/^(key|icon|tone|kind|className|href|path)$/.test(prop)) add(s, file);
    }
    ts.forEachChild(n, (c) => strings(c, all));
  };
  const branches = (n, out) => {
    if (ts.isParenthesizedExpression(n)) branches(n.expression, out);
    else if (ts.isConditionalExpression(n)) [n.whenTrue, n.whenFalse].forEach((x) => branches(x, out));
    else if (ts.isBinaryExpression(n)) [n.left, n.right].forEach((x) => branches(x, out));
    else if (text(n)) out.push(text(n));
  };
  (function visit(n) {
    if (ts.isCallExpression(n) && /^(t|word)$/.test(n.expression.getText()) && n.arguments[0]) {
      const out = [];
      branches(n.arguments[0], out);
      out.forEach((k) => add(k, file));
    }
    if (ts.isCallExpression(n) && n.expression.getText() === 'count') n.arguments.slice(1).forEach((a) => text(a) && add(`{n} ${text(a)}`, file));
    if (ts.isVariableStatement(n) && MARK.test(src.slice(n.getFullStart(), n.getStart()))) n.declarationList.declarations.forEach((d) => d.initializer && strings(d.initializer, true));
    ts.forEachChild(n, visit);
  })(sf);
}
// Words that come from the shared package.
const shared = createRequire(join(app, 'package.json'))('@foodcourt/shared');
for (const table of [shared.ALLERGENS, shared.MEAL_LABELS, shared.LEGAL_LABELS]) Object.values(table).forEach((v) => add(v, 'packages/shared'));
['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].forEach((d) => add(d, 'packages/shared'));
// What the server says, and that it still says it: the longest piece without a blank must be in the code that sends it.
const sent = ['functions/src', 'packages/shared/src'].flatMap((d) => files(resolve(d))).map((f) => readFileSync(f, 'utf8').replace(/\\'/g, "'")).join('\n');
let stale = 0;
for (const line of SERVER_LINES) {
  add(line, 'the server');
  const piece = line.split(/\{\w+\}/).sort((x, y) => y.length - x.length)[0].split(/minutes?|is sold|are sold|It opens/)[0].trim();
  if (sent.includes(piece)) continue;
  console.error(`the server no longer says ${JSON.stringify(line)}`);
  stale++;
}

if (process.argv.includes('--list')) {
  for (const [k, f] of keys) console.log(`${JSON.stringify(k)}\t${f.replace(app, '')}`);
  process.exit(0);
}
const blanks = (s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
let bad = stale;
for (const lang of ['kn', 'hi']) {
  const js = ts.transpileModule(readFileSync(join(app, `src/i18n/${lang}.ts`), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const dict = (await import(`data:text/javascript,${encodeURIComponent(js)}`)).default;
  const missing = [...keys.keys()].filter((k) => !dict[k]);
  const wrong = Object.entries(dict).filter(([k, v]) => blanks(k) !== blanks(v));
  const unused = Object.keys(dict).filter((k) => !keys.has(k));
  missing.forEach((k) => console.error(`${lang}: missing ${JSON.stringify(k)} (${keys.get(k).replace(app, '')})`));
  wrong.forEach(([k]) => console.error(`${lang}: different blanks in ${JSON.stringify(k)}`));
  unused.forEach((k) => console.error(`${lang}: no longer used ${JSON.stringify(k)}`));
  bad += missing.length + wrong.length + unused.length;
}
console.log(bad ? `${bad} translation problems` : `${keys.size} lines, all in Kannada and Hindi`);
process.exit(bad ? 1 : 0);
