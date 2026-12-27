import { AVREL_PROTOCOL_VERSION } from "@avrel/protocol";

/** Protocol version this adapter build speaks. */
export const ADAPTER_PROTOCOL_VERSION: typeof AVREL_PROTOCOL_VERSION = AVREL_PROTOCOL_VERSION;

export { LruSet } from "./store/lru.js";
export {
  createInitialState,
  DEFAULT_SEEN_EVENT_IDS_CAPACITY,
  type ArtifactState,
  type AvrelRunError,
  type AvrelRunStatus,
  type AvrelStoreState,
  type CitationState,
  type HitlRequestState,
  type HitlSubmission,
  type HitlSubmissionState,
  type MessageState,
  type PlanState,
  type ReasoningBlockState,
  type RunState,
  type SequenceGap,
  type SubagentState,
  type ThreadState,
  type ToolCallState,
  type ToolCallStatus,
  type TransportStatus,
} from "./store/state.js";
export {
  reduceAvrelEvent,
  reduceAvrelEvents,
  reduceAvrelEventWithOutcome,
  type ReduceOutcome,
  type ReduceResult,
  type ReducerOptions,
} from "./store/reducer.js";
export {
  createAvrelStore,
  type AvrelStore,
  type AvrelStoreOptions,
  type HitlFailure,
  type StoreListener,
} from "./store/store.js";

export { backoffCeiling, backoffDelay, type BackoffOptions } from "./transports/backoff.js";
export {
  AvrelHttpError,
  isConflictError,
  type AvrelTransport,
  type AvrelTransportKind,
  type HitlSubmitPayload,
  type HitlSubmitResult,
  type RunCreatePayload,
  type RunCreateResult,
  type TransportError,
  type TransportHandlers,
} from "./transports/types.js";
export {
  createSseTransport,
  SseParser,
  type SseMessage,
  type SseTransportOptions,
} from "./transports/sse.js";
export {
  createWsTransport,
  type WebSocketFactory,
  type WebSocketLike,
  type WsTransportOptions,
} from "./transports/ws.js";

export {
  AvrelContext,
  AvrelProvider,
  useAvrelContext,
  type AvrelAgentConfig,
  type AvrelContextValue,
  type AvrelProviderProps,
} from "./react/context.js";
export {
  useAvrelAgent,
  type SendMessageInput,
  type UseAvrelAgentOptions,
  type UseAvrelAgentResult,
} from "./react/useAvrelAgent.js";
export {
  useAvrelArtifacts,
  useAvrelCitations,
  useAvrelHitl,
  useAvrelMessages,
  useAvrelPlan,
  useAvrelReasoning,
  useAvrelRun,
  useAvrelSelector,
  useAvrelSubagents,
  useAvrelTools,
  useAvrelTransportStatus,
} from "./react/selectors.js";
