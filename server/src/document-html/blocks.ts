/** Block HTML (plan 19a, 5.3 and 5.4). Every text goes through `renderMarks` or the `html` tag. */
import type { TemplateBlock } from './content';
import { renderMarks, type Placeholders } from './marks';
import { html, SafeHtml } from './safe-html';

const HEADING_CLASS = { 1: 'blk-h1', 2: 'blk-h2', 3: 'blk-h3' } as const;

export function renderBlock(
  block: TemplateBlock,
  placeholders: Placeholders,
): SafeHtml {
  const marks = (text: string): SafeHtml => renderMarks(text, placeholders);
  switch (block.type) {
    case 'heading':
      return html`<div class="${HEADING_CLASS[block.level]}">
        ${marks(block.text)}
      </div>`;
    case 'paragraph':
      return html`<p class="blk-p">${marks(block.text)}</p>`;
    case 'bullets':
      return html`<ul class="blk-list">
        ${block.items.map((item) => html`<li>${marks(item)}</li>`)}
      </ul>`;
    case 'numbered':
      return html`<ol class="blk-list" start="${block.start}">
        ${block.items.map((item) => html`<li>${marks(item)}</li>`)}
      </ol>`;
    case 'labelled':
      return html`${block.items.map(
        (item) =>
          html`<div class="lab">
            <div class="lab-label">${marks(item.label)}</div>
            <p class="lab-text">${marks(item.text)}</p>
          </div>`,
      )}`;
    case 'table':
      return html`<table class="data">
        <thead>
          <tr>
            ${block.numbered ? html`<th class="n">#</th>` : ''}${block.columns.map((column) => html`<th>${column}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${block.rows.map(
            (row, index) =>
              html`<tr>
                ${block.numbered ? html`<td class="n">${index + 1}</td>` : ''}${row.map((cell) => html`<td>${marks(cell)}</td>`)}
              </tr>`,
          )}
        </tbody>
      </table>`;
    case 'pageBreak':
      return html`<div class="pb"></div>`;
    default: {
      const unreachable: never = block;
      return unreachable;
    }
  }
}

export function renderBlocks(
  blocks: readonly TemplateBlock[],
  placeholders: Placeholders,
): SafeHtml {
  return html`${blocks.map((block) => renderBlock(block, placeholders))}`;
}
