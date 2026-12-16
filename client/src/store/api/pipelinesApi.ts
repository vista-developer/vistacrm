import { baseApi } from "@/store/api/baseApi";
import type {
  CreateStageRequest,
  Pipeline,
  PipelineStage,
  StageRef,
  UpdateStageRequest,
} from "@/types";

const PIPELINE_DEFAULT = { type: "Pipeline", id: "DEFAULT" } as const;
const PIPELINE_OPTIONS = { type: "Pipeline", id: "OPTIONS" } as const;
/** Cards and rows show stage names, and a stage rename or removal changes them. */
const DEALS = { type: "Deal" } as const;

export const pipelinesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** The one pipeline, whole, removed stages left out, in display order. */
    getDefaultPipeline: builder.query<Pipeline, void>({
      query: () => "/pipelines/default",
      providesTags: (result) => [
        PIPELINE_DEFAULT,
        ...(result ? [{ type: "Pipeline" as const, id: result.id }] : []),
      ],
    }),
    /** Current stages in order, for the deals board and the stage menus. Needs only DEALS view. */
    listStageOptions: builder.query<StageRef[], void>({
      query: () => "/pipelines/default/stages",
      providesTags: [PIPELINE_OPTIONS],
    }),
    createStage: builder.mutation<
      PipelineStage,
      { pipelineId: string } & CreateStageRequest
    >({
      query: ({ pipelineId, ...body }) => ({
        url: `/pipelines/${pipelineId}/stages`,
        method: "POST",
        body,
      }),
      invalidatesTags: [PIPELINE_DEFAULT, PIPELINE_OPTIONS, DEALS],
    }),
    updateStage: builder.mutation<
      PipelineStage,
      { pipelineId: string; stageId: string } & UpdateStageRequest
    >({
      query: ({ pipelineId, stageId, ...body }) => ({
        url: `/pipelines/${pipelineId}/stages/${stageId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: [
        PIPELINE_DEFAULT,
        PIPELINE_OPTIONS,
        DEALS,
        { type: "DealStageHistory" },
      ],
    }),
    removeStage: builder.mutation<
      { id: string },
      { pipelineId: string; stageId: string }
    >({
      query: ({ pipelineId, stageId }) => ({
        url: `/pipelines/${pipelineId}/stages/${stageId}`,
        method: "DELETE",
      }),
      invalidatesTags: [PIPELINE_DEFAULT, PIPELINE_OPTIONS, DEALS],
    }),
    /** `ids` are the movable stages only, in the new order. */
    orderStages: builder.mutation<
      Pipeline,
      { pipelineId: string; ids: string[] }
    >({
      query: ({ pipelineId, ids }) => ({
        url: `/pipelines/${pipelineId}/stages/order`,
        method: "PUT",
        body: { ids },
      }),
      // The list shows the new order at once; it goes back if saving fails.
      async onQueryStarted({ ids }, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          pipelinesApi.util.updateQueryData(
            "getDefaultPipeline",
            undefined,
            (draft) => {
              const movable = draft.stages.filter((s) => s.actions.move);
              const byId = new Map(movable.map((s) => [s.id, s]));
              const ordered = ids.flatMap((id) => {
                const item = byId.get(id);
                return item ? [item] : [];
              });
              // Only reorder when the ids match the movable stages; otherwise leave it to the refetch.
              if (ordered.length !== movable.length) return;
              draft.stages = [
                ...ordered,
                ...draft.stages.filter((s) => !s.actions.move),
              ];
            },
          ),
        );
        try {
          // The response is the saved pipeline, so it replaces the guess and no refetch is needed.
          const { data } = await queryFulfilled;
          dispatch(
            pipelinesApi.util.updateQueryData(
              "getDefaultPipeline",
              undefined,
              (draft) => {
                draft.stages = data.stages;
              },
            ),
          );
        } catch {
          patch.undo();
        }
      },
      // A failure (a stale order is a 409) refetches the real list.
      // On success only the options and the deals change: adding `PIPELINE_DEFAULT` would make the
      // settings list jump after the response already replaced it.
      invalidatesTags: (_result, error) =>
        error ? [PIPELINE_DEFAULT] : [PIPELINE_OPTIONS, DEALS],
    }),
  }),
});

export const {
  useGetDefaultPipelineQuery,
  useListStageOptionsQuery,
  useCreateStageMutation,
  useUpdateStageMutation,
  useRemoveStageMutation,
  useOrderStagesMutation,
} = pipelinesApi;
