/**
 * Extra CSS for the stored document when it is read on our page (plan 19b,
 * 5.3). The stored HTML is never changed: this is added as a second `<style>`
 * block at download time. Where the A4 page fits (794px) it keeps the printed
 * design, cover included; on anything narrower it reshapes the page to fit.
 * The running header repeats the logo of the cover, so on screen it shows only
 * in a document without a cover. Printing keeps the stored styles.
 */
export function publicScreenStyles(): string {
  return `
@media screen {
  body { margin: 0; }
  .doc:has(.cover) .run-header { display: none; }
  .doc:has(.cover) .page-body { padding-top: 10mm; }
}
@media screen and (max-width: 809px) {
  body { background: #ffffff; }
  .doc { width: auto; }
  .cover { width: auto; height: auto; }
  .cover .photo, .cover .photo-fallback { position: static; width: 100%; height: 62vw; }
  .cover .swoosh { display: none; }
  .cover .chip { top: 4mm; padding: 2mm; }
  .cover .chip.left { left: 4mm; }
  .cover .chip.right { right: 4mm; }
  .cover .chip img.logo { max-width: 44vw; max-height: 12mm; }
  .cover .chip img.qr { width: 14mm; height: 14mm; }
  .cover .details { position: static; padding: 6mm 5mm 0; }
  .run-header { padding: 4mm 5mm; }
  .page-body { padding-left: 5mm; padding-right: 5mm; overflow-x: auto; }
  .run-footer .contact { padding: 0 5mm; }
  .pkgs { flex-direction: column; }
  .totals { width: auto; max-width: 100%; }
  table.data th, table.data td { padding: 1.8mm 1.5mm; }
  table.data .n { width: 6mm; }
  .clients-box img { max-width: 100%; height: auto; }
}
`;
}
