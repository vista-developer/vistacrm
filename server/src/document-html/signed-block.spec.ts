import { fillSlots } from './assets';
import { signedBlock, type SignedBlockInput } from './signed-block';
import { trailingSignature } from './sections';
import { html, SafeHtml } from './safe-html';

const HOSTILE = '<script>alert(1)</script>"><img src=x onerror=alert(2)>';

function input(extra: Partial<SignedBlockInput> = {}): SignedBlockInput {
  return {
    name: 'Sara Khan',
    jobTitle: 'Finance Manager',
    signedAtText: '21 Dec 2026, 14:05 (Asia/Dubai)',
    ipAddress: '203.0.113.7',
    signatureId: '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f60',
    pdfSha256: 'a'.repeat(64),
    statement: 'I accept quotation QT-1 (version 1).',
    path: 'M 10 10 L 60 40',
    ...extra,
  };
}

describe('signedBlock', () => {
  it('shows who signed, when, from where and the digest', () => {
    const out = signedBlock(input()).toString();
    expect(out).toContain('Sara Khan');
    expect(out).toContain('Finance Manager');
    expect(out).toContain('21 Dec 2026, 14:05 (Asia/Dubai)');
    expect(out).toContain('203.0.113.7');
    expect(out).toContain('3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f60');
    expect(out).toContain('a'.repeat(64));
    expect(out).toContain('I accept quotation QT-1 (version 1).');
  });

  it('escapes a hostile name, job title, statement and address', () => {
    const out = signedBlock(
      input({
        name: HOSTILE,
        jobTitle: HOSTILE,
        statement: HOSTILE,
        ipAddress: HOSTILE,
        signedAtText: HOSTILE,
      }),
    ).toString();
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('onerror=alert(2)>');
    expect(out).toContain('&lt;script&gt;');
    expect(out).toContain('&quot;&gt;&lt;img');
  });

  it('draws the signature as an inline svg in a 600 x 200 box', () => {
    const out = signedBlock(input()).toString();
    expect(out).toContain('viewBox="0 0 600 200"');
    expect(out).toContain('d="M 10 10 L 60 40"');
  });

  it('has no script, link, form or remote URL', () => {
    const out = signedBlock(input()).toString();
    expect(out).not.toMatch(/<script|<a[\s>]|<form|<iframe|<link|<object/i);
    expect(out).not.toMatch(/https?:|\/\/|javascript:|url\(/i);
  });

  it('leaves out the job title and address when there are none', () => {
    const out = signedBlock(
      input({ jobTitle: null, ipAddress: null }),
    ).toString();
    expect(out).not.toContain('Job title');
    expect(out).not.toContain('IP address');
  });

  it('hides the blank paper lines of the signature section', () => {
    const out = signedBlock(input()).toString();
    expect(out.startsWith('<style>.signature .sig-grid{display:none}')).toBe(
      true,
    );
  });

  it('fills the slot at the end of a document whose Acceptance section is off', () => {
    const document = html`<html>
      <body>
        ${trailingSignature()}
      </body>
    </html>`.toString();
    const filled = fillSlots(document, { signature: signedBlock(input()) });
    expect(filled).toContain('data-slot="signature"><style>');
    expect(filled).toContain('Sara Khan');
  });

  it('only takes safe html in a slot', () => {
    expect(() =>
      fillSlots('<div data-slot="signature"></div>', {
        signature: '<b>x</b>' as unknown as SafeHtml,
      }),
    ).toThrow(TypeError);
  });
});
