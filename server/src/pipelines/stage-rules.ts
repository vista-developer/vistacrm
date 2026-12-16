import type {
  Pipeline,
  PipelineStage,
  PipelineStageType,
} from './pipelines.types';

/** What the rules need to know about a stored stage. */
export type StageFacts = {
  id: string;
  name: string;
  type: PipelineStageType;
  systemKey: 'AWAITING_PAYMENT' | null;
  probability: number;
};

/** Movable = OPEN with no system key. Awaiting Payment, Won and Lost are fixed. */
export function isMovable(
  stage: Pick<StageFacts, 'type' | 'systemKey'>,
): boolean {
  return stage.type === 'OPEN' && stage.systemKey === null;
}

/** Won is always 100, Lost always 0; null for stages that take any value. */
export function fixedProbability(type: PipelineStageType): number | null {
  switch (type) {
    case 'WON':
      return 100;
    case 'LOST':
      return 0;
    case 'OPEN':
      return null;
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

/** What the page may offer on one stage, given how many movable stages are left. */
export function stageActions(
  stage: Pick<StageFacts, 'type' | 'systemKey'>,
  movableCount: number,
): PipelineStage['actions'] {
  const movable = isMovable(stage);
  return {
    move: movable,
    editProbability: fixedProbability(stage.type) === null,
    remove: movable && movableCount > 1,
  };
}

/** Rows must already be in display order (type, key nulls first, position). */
export function toStages(rows: readonly StageFacts[]): PipelineStage[] {
  const movableCount = rows.filter(isMovable).length;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    systemKey: row.systemKey,
    probability: row.probability,
    actions: stageActions(row, movableCount),
  }));
}

/** Rows already in display order become the Pipeline the API returns. */
export function toPipeline(
  pipeline: { id: string; name: string },
  rows: readonly StageFacts[],
): Pipeline {
  return { id: pipeline.id, name: pipeline.name, stages: toStages(rows) };
}

/**
 * True when `ids` is exactly the current movable stages: no missing, extra,
 * duplicate or fixed id. Order is the caller's new order and is not checked.
 */
export function isExactMovableSet(
  currentMovableIds: readonly string[],
  ids: readonly string[],
): boolean {
  const current = new Set(currentMovableIds);
  return (
    new Set(ids).size === ids.length &&
    current.size === ids.length &&
    ids.every((id) => current.has(id))
  );
}

/** True when the new order equals the stored one (nothing to write). */
export function isSameOrder(
  currentOrderedIds: readonly string[],
  ids: readonly string[],
): boolean {
  return (
    currentOrderedIds.length === ids.length &&
    currentOrderedIds.every((id, index) => id === ids[index])
  );
}
