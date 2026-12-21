import type { QuotationSource } from '../quotations/quotation-source.service';
import { MSG_PENDING_QUOTATION, firstSourceProblem } from './proformas.service';

const accepted = {
  kind: 'ACCEPTED',
  id: 'q2',
  number: 'QT-2',
} as QuotationSource;

describe('firstSourceProblem', () => {
  it('refuses a draft when a quotation is pending', () => {
    expect(
      firstSourceProblem({ kind: 'PENDING', number: 'QT-1', version: 1 }, null),
    ).toBe(MSG_PENDING_QUOTATION);
  });

  it('refuses a draft made before the accepted quotation', () => {
    expect(firstSourceProblem(accepted, null)).toContain(
      'The client accepted QT-2',
    );
    expect(firstSourceProblem(accepted, 'q1')).toContain('Delete this draft');
  });

  it('lets a matching draft or a deal with no quotation through', () => {
    expect(firstSourceProblem(accepted, 'q2')).toBeNull();
    expect(firstSourceProblem({ kind: 'NONE' }, null)).toBeNull();
  });
});
