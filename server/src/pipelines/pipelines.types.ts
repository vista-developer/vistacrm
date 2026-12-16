export type PipelineStageType = 'OPEN' | 'WON' | 'LOST';

/** What a deal shows of its stage. Mirrored in client/src/types/index.ts. */
export type StageRef = {
  id: string;
  name: string;
  type: PipelineStageType;
  systemKey: 'AWAITING_PAYMENT' | null;
};

/** A stage row read under a lock, for deal writes. */
export type LockedStage = StageRef & {
  pipelineId: string;
  archivedAt: Date | null;
};

/** Mirrored in client/src/types/index.ts. */
export type PipelineStage = {
  id: string;
  name: string;
  type: PipelineStageType;
  systemKey: 'AWAITING_PAYMENT' | null;
  probability: number;
  /**
   * move and remove: false on the three fixed stages; remove is also false on
   * the last movable stage. editProbability: false on Won and Lost.
   */
  actions: { move: boolean; editProbability: boolean; remove: boolean };
};

/** Stages: removed ones left out, in display order. The first is where new deals start. */
export type Pipeline = { id: string; name: string; stages: PipelineStage[] };
