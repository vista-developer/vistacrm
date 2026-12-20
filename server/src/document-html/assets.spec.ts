import {
  brandImageIdsIn,
  brandImageToken,
  fillSlots,
  fontToken,
  inlineAssets,
  PAY_NOW_SLOT,
  SIGNATURE_SLOT,
} from './assets';
import { SafeHtml } from './safe-html';

const A = '5b1f7c52-3d1e-4c0a-9a41-6f0d2b7e8a01';
const B = '6c2a8d63-4e2f-4d1b-8b52-7a1e3c8f9b02';

describe('inlineAssets', () => {
  const doc = `<style>@font-face{src:url(${fontToken('noto-sans-regular')})}</style><p>x</p><img class="a" src="${brandImageToken(A)}" alt=""><img src="${brandImageToken(B)}">`;

  it('replaces image and font tokens with what the resolver gives', () => {
    const out = inlineAssets(doc, (ref) =>
      ref.kind === 'font'
        ? 'data:font/ttf;base64,AA'
        : `data:image/png;base64,${ref.id.slice(0, 4)}`,
    );
    expect(out).toContain('url(data:font/ttf;base64,AA)');
    expect(out).toContain('src="data:image/png;base64,5b1f"');
    expect(out).toContain('src="data:image/png;base64,6c2a"');
    expect(out).not.toContain('asset:');
  });

  it('leaves out the whole <img> of an image it cannot resolve, and nothing else', () => {
    const out = inlineAssets(doc, (ref) =>
      ref.kind === 'font' ? 'F' : ref.id === A ? 'data:A' : null,
    );
    expect(out).toContain('src="data:A"');
    expect(out).not.toContain(B);
    expect(out).toContain('<p>x</p>');
  });

  it('only reads tokens where the renderer puts them: typed text stays text', () => {
    const typed = `<p>asset:brand-image/${A} and asset:font/noto-sans-bold</p>`;
    expect(inlineAssets(typed, () => 'LEAK')).toBe(typed);
  });

  it('lists the brand images a document refers to, once each', () => {
    expect(brandImageIdsIn(`${doc}${doc}`).sort()).toEqual([A, B].sort());
    expect(brandImageIdsIn('<p>no images</p>')).toEqual([]);
  });
});

describe('fillSlots', () => {
  const doc = `<p>a</p>${SIGNATURE_SLOT}<p>b</p>${PAY_NOW_SLOT}`;

  it('fills the two exact slots with SafeHtml', () => {
    const out = fillSlots(doc, {
      signature: SafeHtml.raw('<i>sig</i>'),
      payNow: SafeHtml.raw('<b>pay</b>'),
    });
    expect(out).toBe(
      '<p>a</p><div data-slot="signature"><i>sig</i></div><p>b</p><div data-slot="pay-now"><b>pay</b></div>',
    );
  });

  it('changes nothing when no slot is given', () => {
    expect(fillSlots(doc, {})).toBe(doc);
  });

  it('refuses a plain string, so no text can reach the document unescaped', () => {
    expect(() =>
      fillSlots(doc, { signature: '<script>' as unknown as SafeHtml }),
    ).toThrow(TypeError);
  });

  it('takes a "$&" in the fill literally', () => {
    const out = fillSlots(doc, { signature: SafeHtml.raw('$& $1') });
    expect(out).toContain('<div data-slot="signature">$& $1</div>');
  });
});
