import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

/** Felder in Tabellen, deren Text auf dem Bildschirm landet. Dort steht er deutsch, übersetzt wird beim Zeichnen. */
const SHOWN = new Set(['label', 'title', 'hint', 'text', 'name', 'blurb', 'button', 'level', 'shortcut', 'key']);
/** Deutsche Wörter, die in einem Ausdruck auf dem Bildschirm landen */
const PLAIN_GERMAN = /[äöüßÄÖÜ„]|^\p{Lu}\p{Ll}+ \p{Ll}+/u;
const inScreen = (node: ts.Node): boolean => {
  let up = node.parent;
  while (ts.isConditionalExpression(up) || ts.isBinaryExpression(up) || ts.isParenthesizedExpression(up)) up = up.parent;
  return ts.isJsxExpression(up) && !(ts.isJsxAttribute(up.parent) && up.parent.name.getText() === 'className');
};
/** Tabellen, die nur aus Texten bestehen */
const TABLES = new Set(['hints', 'GROUPS', 'HINTS', 'TOOL_NAMES', 'SYNC_TEXT', 'ADJECTIVE', 'TEXTS']);
const TRANSLATES = new Set(['t', 'count', 'translate']);
/** Diese beiden setzt `stones()` selbst ein. */
const BUILT_IN = ['{n} Stein', '{n} Steine'];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
}

function tableOf(node: ts.Node): string | null {
  for (let n: ts.Node | undefined = node; n; n = n.parent) if (ts.isVariableDeclaration(n)) return n.name.getText();
  return null;
}

/** Alle Texte aus dem Quelltext, die jemand zu sehen bekommt, mit ihrer Fundstelle. */
export function shownTexts(root = join(process.cwd(), 'src')): { text: string; where: string; wrapped: boolean }[] {
  const found: { text: string; where: string; wrapped: boolean }[] = [];
  for (const file of files(root)) {
    if (/src\/lang\//.test(file)) continue;
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const add = (node: ts.Node, text: string, wrapped: boolean) => {
      if (!/\p{L}{2}/u.test(text)) return;
      found.push({ text, wrapped, where: `${file.slice(root.length + 1)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}` });
    };
    const strings = (node: ts.Node, prefix = ''): void => {
      if (ts.isStringLiteral(node)) add(node, prefix + node.text, true);
      else if (ts.isConditionalExpression(node)) [node.whenTrue, node.whenFalse].forEach((n) => strings(n, prefix));
      else if (ts.isBinaryExpression(node)) strings(node.right, prefix);
    };
    const visit = (node: ts.Node): void => {
      if (ts.isPropertyAssignment(node) && ts.isConditionalExpression(node.initializer) && node.name.getText() === 'level') strings(node.initializer);
      if (ts.isJsxText(node)) add(node, node.text.replace(/\s+/g, ' ').trim(), false);
      else if (ts.isCallExpression(node) && TRANSLATES.has(node.expression.getText())) {
        // `count` hängt die Zahl davor.
        node.arguments.forEach((a) => strings(a, node.expression.getText() === 'count' ? '{n} ' : ''));
        node.arguments.forEach((a) => !ts.isStringLiteral(a) && visit(a));
        return;
      } else if (ts.isStringLiteral(node) && ts.isJsxAttribute(node.parent)) {
        const name = node.parent.name.getText();
        // Kürzel übersetzt das Bedienelement selbst.
        if (name === 'shortcut' && /\+/.test(node.text)) add(node, node.text, true);
        else if (/^(label|title|aria-label|placeholder|alt|text)$/.test(name)) add(node, node.text, false);
      } else if (ts.isStringLiteral(node) && PLAIN_GERMAN.test(node.text) && ts.isCallExpression(node.parent) === false && inScreen(node)) {
        add(node, node.text, false);
      } else if (ts.isStringLiteral(node)) {
        const { parent } = node;
        const table = tableOf(node);
        if (table && TABLES.has(table) && !(ts.isPropertyAssignment(parent) && parent.name === node)) add(node, node.text, true);
        else if (ts.isPropertyAssignment(parent) && parent.initializer === node && SHOWN.has(parent.name.getText()) && /^\p{Lu}|[äöüß ]/u.test(node.text)) add(node, node.text, true);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return [...found, ...BUILT_IN.map((text) => ({ text, where: 'lib/i18n.ts', wrapped: true }))];
}
