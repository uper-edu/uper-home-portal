// Static Bible chapter only: no runtime settings, records, database or external calls.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourcePath = 'docs/development/consultation-recommendation-policy.md';
const outputPath = path.join(root, 'src/components/crm/marketingPlaybook.json');
// Normalize repository text line endings, so Windows and Unix generate identical HTML and hashes.
const source = fs.readFileSync(path.join(root, sourcePath), 'utf8').replace(/\r\n?/g, '\n');
const body = source.replace(/^# [^\n]+\n/, '');
const prefix = 'crm-guide-marketing-playbook-consultation-';
const anchors = new Set();
const headings = [];
const localLinks = new Map([
  ['unified-consultation-v3.md', '#crm-guide-marketing-playbook-consultation-unified-leads'],
  ['../operations/whatsapp-cloud-api.md', '#crm-guide-marketing-playbook-sec-13'],
  ['whatsapp-multichannel-attribution-plan.html#paths', '#crm-guide-marketing-playbook-sec-7'],
  ['../crm/marketing-crm-playbook.md', '#crm-guide-marketing-playbook'],
]);
function policyHeadings() {
  return tree => {
    let section = 0;
    const visit = node => {
      if (node.type === 'heading') {
        if (node.depth !== 2 && node.depth !== 3) throw Error('Unsupported policy heading depth');
        const last = node.children.at(-1);
        const match = last?.type === 'text' && last.value.match(/\s+\{#([a-z][a-z0-9-]*)\}$/);
        if (!match || anchors.has(match[1])) throw Error('Every policy heading needs a unique stable anchor');
        anchors.add(match[1]);
        last.value = last.value.slice(0, match.index);
        const title = node.children.map(child => child.value || '').join('');
        node.data = {hProperties: {id: prefix + match[1], tabIndex: -1}};
        if (node.depth === 2) {
          section++;
          headings.push({title, anchor: match[1]});
          node.children.unshift({type: 'text', value: `14.${section} `});
        }
        node.depth += 3;
      }
      for (const child of node.children || []) visit(child);
    };
    visit(tree);
  };
}
const components = {
  table: ({children}) => React.createElement('div', {className: 'table-wrap', tabIndex: 0, 'aria-label': '可横向滚动的数据表'},
    React.createElement('table', {className: 'crm-doc-table'}, children)),
  th: ({children}) => React.createElement('th', {scope: 'col'}, children),
  a: ({href, children}) => {
    const target = localLinks.get(href) || href;
    if (!target || !/^(?:https:\/\/|#crm-guide-marketing-playbook)/.test(target)) throw Error('Unmapped policy link: ' + href);
    return React.createElement('a', {href: target, ...(target.startsWith('https:') ? {target: '_blank', rel: 'noopener noreferrer'} : {})}, children);
  },
};
const html = renderToStaticMarkup(React.createElement(Markdown, {
  remarkPlugins: [remarkGfm, policyHeadings], components, skipHtml: true,
}, body));
const toc = renderToStaticMarkup(React.createElement('p', null,
  React.createElement('strong', null, '本章内容：'),
  headings.map((heading, index) => React.createElement(React.Fragment, {key: heading.anchor},
    index ? ' · ' : '', React.createElement('a', {href: '#' + prefix + heading.anchor}, heading.title)))));
const chapter = {
  key: 'marketing-playbook-sec-14',
  title: '课程咨询、推荐与报名衔接规范',
  source: {
    path: sourcePath,
    sha256: createHash('sha256').update(source).digest('hex'),
    contractVersion: source.match(/合同版本：`([^`]+)`/)?.[1],
    generator: 'scripts/crm-consultation-policy.mjs',
  },
  html: toc + '\n' + html + '\n',
};
if (!chapter.source.contractVersion || !headings.length) throw Error('Policy metadata or headings missing');
const content = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
const index = content.sections.findIndex(section => section.key === chapter.key);
if (process.argv.includes('--check')) {
  if (index < 0 || JSON.stringify(content.sections[index]) !== JSON.stringify(chapter))
    throw Error('Bible consultation chapter is stale. Run node scripts/crm-consultation-policy.mjs');
} else {
  if (index < 0) content.sections.push(chapter);
  else content.sections[index] = chapter;
  fs.writeFileSync(outputPath, JSON.stringify(content, null, 2) + '\n');
}
console.log(JSON.stringify({chapter: 14, sections: headings.length, source: sourcePath, check: process.argv.includes('--check')}));
