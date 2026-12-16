import { buildAuditRows } from '../audit/audit.service';
import {
  fixedProbability,
  isExactMovableSet,
  isMovable,
  isSameOrder,
  stageActions,
  toPipeline,
  type StageFacts,
} from './stage-rules';

const stage = (
  id: string,
  type: StageFacts['type'] = 'OPEN',
  systemKey: StageFacts['systemKey'] = null,
): StageFacts => ({
  id,
  name: id,
  type,
  systemKey,
  probability: type === 'WON' ? 100 : type === 'LOST' ? 0 : 50,
});

const proposal = stage('proposal');
const negotiation = stage('negotiation');
const awaiting = stage('awaiting', 'OPEN', 'AWAITING_PAYMENT');
const won = stage('won', 'WON');
const lost = stage('lost', 'LOST');

describe('stageActions', () => {
  it('lets movable stages move, edit and (with others left) be removed', () => {
    expect(stageActions(proposal, 2)).toEqual({
      move: true,
      editProbability: true,
      remove: true,
    });
  });

  it('refuses to remove the last movable stage', () => {
    expect(stageActions(proposal, 1)).toEqual({
      move: true,
      editProbability: true,
      remove: false,
    });
  });

  it('fixes Awaiting Payment but keeps its chance editable', () => {
    expect(stageActions(awaiting, 3)).toEqual({
      move: false,
      editProbability: true,
      remove: false,
    });
  });

  it('fixes Won and Lost completely', () => {
    for (const fixed of [won, lost]) {
      expect(stageActions(fixed, 3)).toEqual({
        move: false,
        editProbability: false,
        remove: false,
      });
    }
  });

  it('computes actions per stage in toPipeline from the movable count', () => {
    const pipeline = toPipeline({ id: 'p', name: 'Sales pipeline' }, [
      proposal,
      awaiting,
      won,
      lost,
    ]);
    expect(pipeline.stages.map((s) => s.actions.remove)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    const two = toPipeline({ id: 'p', name: 'Sales pipeline' }, [
      proposal,
      negotiation,
      awaiting,
      won,
      lost,
    ]);
    expect(two.stages[0].actions.remove).toBe(true);
    expect(two.stages[2].actions.remove).toBe(false);
  });
});

describe('isMovable and fixedProbability', () => {
  it('finds movable stages by type and key, never by name', () => {
    expect(isMovable(proposal)).toBe(true);
    const renamed: StageFacts = { ...proposal, name: 'Awaiting Payment' };
    expect(isMovable(renamed)).toBe(true);
    expect(isMovable(awaiting)).toBe(false);
    expect(isMovable(won)).toBe(false);
    expect(isMovable(lost)).toBe(false);
  });

  it('fixes Won at 100 and Lost at 0', () => {
    expect(fixedProbability('WON')).toBe(100);
    expect(fixedProbability('LOST')).toBe(0);
    expect(fixedProbability('OPEN')).toBeNull();
  });
});

describe('isExactMovableSet', () => {
  const current = ['a', 'b', 'c'];

  it('accepts the same stages in any order', () => {
    expect(isExactMovableSet(current, ['c', 'a', 'b'])).toBe(true);
  });

  it('refuses a missing id', () => {
    expect(isExactMovableSet(current, ['a', 'b'])).toBe(false);
  });

  it('refuses an extra id', () => {
    expect(isExactMovableSet(current, ['a', 'b', 'c', 'd'])).toBe(false);
  });

  it('refuses a duplicate id', () => {
    expect(isExactMovableSet(current, ['a', 'a', 'b'])).toBe(false);
    expect(isExactMovableSet(current, ['a', 'b', 'c', 'c'])).toBe(false);
  });

  it('refuses a fixed stage id in place of a movable one', () => {
    expect(isExactMovableSet(current, ['a', 'b', 'awaiting'])).toBe(false);
  });
});

describe('isSameOrder', () => {
  it('detects an unchanged order', () => {
    expect(isSameOrder(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(isSameOrder(['a', 'b'], ['b', 'a'])).toBe(false);
  });
});

describe('buildAuditRows for deal stages', () => {
  const actor = { id: 'actor', companyId: 'tenant' };

  it('keeps the probability number on pipelinestage.updated', () => {
    const [row] = buildAuditRows(actor, [
      {
        action: 'pipelinestage.updated',
        entityId: 's',
        before: { name: 'Old', probability: 30 },
        after: { name: 'New', probability: 75 },
      },
    ]);
    expect(row).toMatchObject({
      action: 'pipelinestage.updated',
      entity: 'PIPELINE_STAGE',
      before: { name: 'Old', probability: 30 },
      after: { name: 'New', probability: 75 },
    });
  });

  it('keeps a probability of 0', () => {
    const [row] = buildAuditRows(actor, [
      {
        action: 'pipelinestage.updated',
        entityId: 's',
        before: { probability: 30 },
        after: { probability: 0 },
      },
    ]);
    expect(row).toMatchObject({ after: { probability: 0 } });
  });

  it('writes no row for an update with no changed fields', () => {
    expect(
      buildAuditRows(actor, [
        {
          action: 'pipelinestage.updated',
          entityId: 's',
          before: {},
          after: {},
        },
      ]),
    ).toEqual([]);
  });

  it('writes created and removed rows with name and probability', () => {
    const rows = buildAuditRows(actor, [
      {
        action: 'pipelinestage.created',
        entityId: 's',
        after: { name: 'Contract review', probability: 75 },
      },
      {
        action: 'pipelinestage.removed',
        entityId: 's',
        before: { name: 'Contract review', probability: 75 },
      },
    ]);
    expect(rows[0]).toMatchObject({
      entity: 'PIPELINE_STAGE',
      after: { name: 'Contract review', probability: 75 },
    });
    expect(rows[1]).toMatchObject({
      entity: 'PIPELINE_STAGE',
      before: { name: 'Contract review', probability: 75 },
    });
  });
});
