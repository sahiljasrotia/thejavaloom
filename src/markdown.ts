import { Marked } from 'marked';
import hljs from 'highlight.js/lib/core';
import java from 'highlight.js/lib/languages/java';
import yaml from 'highlight.js/lib/languages/yaml';
import bash from 'highlight.js/lib/languages/bash';
import sql from 'highlight.js/lib/languages/sql';
import json from 'highlight.js/lib/languages/json';
import xml from 'highlight.js/lib/languages/xml';

hljs.registerLanguage('java', java);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('json', json);
hljs.registerLanguage('xml', xml);

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const marked = new Marked({
  gfm: true,
  renderer: {
    code({ text, lang }) {
      const language = (lang ?? '').trim();
      if (!language) {
        return `<pre class="diagram" tabindex="0"><code>${escape(text)}</code></pre>`;
      }
      const html = hljs.getLanguage(language)
        ? hljs.highlight(text, { language }).value
        : escape(text);
      return `<div class="code-block"><div class="code-head"><span>${escape(language)}</span><button class="copy-btn" type="button">Copy</button></div><pre tabindex="0"><code class="hljs">${html}</code></pre></div>`;
    },
    heading({ tokens, depth }) {
      const inner = this.parser.parseInline(tokens);
      const id = slugify(inner);
      return `<h${depth} id="${id}">${inner}</h${depth}>`;
    },
    table(token) {
      const header = token.header.map((c) => `<th>${this.parser.parseInline(c.tokens)}</th>`).join('');
      const rows = token.rows
        .map((r) => `<tr>${r.map((c) => `<td>${this.parser.parseInline(c.tokens)}</td>`).join('')}</tr>`)
        .join('');
      return `<div class="table-wrap"><table><thead><tr>${header}</tr></thead><tbody>${rows}</tbody></table></div>`;
    },
  },
});

const cache = new Map<string, string>();

export function renderMarkdown(src: string): string {
  let html = cache.get(src);
  if (html === undefined) {
    html = marked.parse(src, { async: false }) as string;
    cache.set(src, html);
  }
  return html;
}

export function renderInline(src: string): string {
  return marked.parseInline(src, { async: false }) as string;
}

export interface TocEntry {
  id: string;
  text: string;
  depth: number;
}

export function extractToc(src: string): TocEntry[] {
  const out: TocEntry[] = [];
  let inFence = false;
  for (const line of src.split('\n')) {
    if (line.startsWith('```')) inFence = !inFence;
    if (inFence) continue;
    const m = /^(##|###) (.+)$/.exec(line);
    if (m) {
      const text = m[2].replace(/`/g, '');
      out.push({ id: slugify(renderInline(m[2])), text, depth: m[1].length });
    }
  }
  return out;
}
