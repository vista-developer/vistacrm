import { escapeHtml } from './escape';
import { renderMarks } from './marks';
import { html, isSafeHtml, SafeHtml } from './safe-html';

const none = {};
const text = (value: string, placeholders = none): string =>
  renderMarks(value, placeholders).toString();

describe('escapeHtml', () => {
  it('escapes the five characters that matter', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});

describe('SafeHtml and the html tag', () => {
  it('escapes interpolated strings and keeps nested SafeHtml as is', () => {
    const inner = SafeHtml.raw('<b>x</b>');
    expect(html`<p>${'<script>'}${inner}</p>`.toString()).toBe(
      '<p>&lt;script&gt;<b>x</b></p>',
    );
  });

  it('joins arrays, and recognises only its own instances', () => {
    expect(html`${['<', SafeHtml.raw('<i>')]}`.toString()).toBe('&lt;<i>');
    expect(isSafeHtml(SafeHtml.raw('x'))).toBe(true);
    expect(isSafeHtml('x')).toBe(false);
    expect(isSafeHtml({ toString: () => 'x' })).toBe(false);
  });
});

describe('renderMarks', () => {
  it('turns **bold** and ==highlight== into tags', () => {
    expect(text('a **b** c ==d== e')).toBe(
      'a <strong>b</strong> c <span class="hl">d</span> e',
    );
  });

  it('nests marks properly and leaves crossing marks literal', () => {
    expect(text('**a ==b== c**')).toBe(
      '<strong>a <span class="hl">b</span> c</strong>',
    );
    // The inner == would cross the **: it stays literal text.
    expect(text('**a ==b** c==')).not.toMatch(/<\/span>.*<\/strong>.*<\/span>/);
  });

  it('leaves unmatched and empty markers literal', () => {
    expect(text('a ** b')).toBe('a ** b');
    expect(text('a **** b')).toBe('a **** b');
    expect(text('a == b')).toBe('a == b');
  });

  it('never lets text become a tag or an attribute', () => {
    const out = text('<img src=x onerror=alert(1)> **<b>**');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('<b>');
    expect(out).toContain('&lt;img');
    expect(text('"><script>alert(1)</script>')).toBe(
      '&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;',
    );
  });

  it('fills the known placeholders with escaped values, after the marks', () => {
    expect(
      text('Dear {client}, see {number}', {
        client: 'A & <B>',
        number: 'VAT/2026/12/204',
      }),
    ).toBe('Dear A &amp; &lt;B&gt;, see VAT/2026/12/204');
    // A value that contains marks is not read for marks.
    expect(text('{client}', { client: '**x**' })).toBe('**x**');
  });

  it('leaves unknown placeholders as typed and fills a missing value with nothing', () => {
    expect(text('{unknown} {client}')).toBe('{unknown} ');
  });

  it('turns line breaks into <br> and keeps marks within a line', () => {
    expect(text('a\nb **c\nd**')).toBe('a<br>b **c<br>d**');
  });

  it('cannot produce an asset token or a slot', () => {
    const out = text('asset:brand-image/abc <div data-slot="signature"></div>');
    expect(out).not.toContain('<div');
  });
});
