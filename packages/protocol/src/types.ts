import type * as z from "zod/mini";

import type {
  AvrelActionSchema,
  AttachmentRefSchema,
  HitlSubmitActionSchema,
  PingActionSchema,
  PongActionSchema,
  RunCancelActionSchema,
  RunCreateActionSchema,
  RunSteerActionSchema,
  UserMessageSchema,
} from "./actions.js";
import type {
  ArtifactDeltaEventSchema,
  ArtifactDeltaPayloadSchema,
  ArtifactOpenEventSchema,
  ArtifactOpenPayloadSchema,
  CitationAddEventSchema,
  CitationAddPayloadSchema,
  ConnectorHealthSchema,
  DraftPayloadSchema,
  HitlApprovalRequestEventSchema,
  HitlApprovalRequestPayloadSchema,
  HitlQuestionRequestEventSchema,
  HitlQuestionRequestPayloadSchema,
  HitlResponseEventSchema,
  HitlResponsePayloadSchema,
  JsonSchemaFieldSchema,
  JsonSchemaSubsetSchema,
  PlanStepSchema,
  PlanUpdateEventSchema,
  PlanUpdatePayloadSchema,
  QuestionItemSchema,
  QuestionOptionSchema,
  ReasoningDeltaEventSchema,
  ReasoningDeltaPayloadSchema,
  RunEndEventSchema,
  RunEndPayloadSchema,
  RunErrorEventSchema,
  RunErrorPayloadSchema,
  RunStartEventSchema,
  RunStartPayloadSchema,
  RunUsageSchema,
  SubagentStatusEventSchema,
  SubagentStatusPayloadSchema,
  TextDeltaEventSchema,
  TextDeltaPayloadSchema,
  ToolCallEventSchema,
  ToolCallPayloadSchema,
  ToolResultEventSchema,
  ToolResultPayloadSchema,
  AvrelEventSchema,
} from "./events.js";

export type ConnectorHealth = z.infer<typeof ConnectorHealthSchema>;
export type DraftPayload = z.infer<typeof DraftPayloadSchema>;
export type QuestionOption = z.infer<typeof QuestionOptionSchema>;
export type QuestionItem = z.infer<typeof QuestionItemSchema>;
export type JsonSchemaField = z.infer<typeof JsonSchemaFieldSchema>;
export type JsonSchemaSubset = z.infer<typeof JsonSchemaSubsetSchema>;
export type PlanStep = z.infer<typeof PlanStepSchema>;
export type RunUsage = z.infer<typeof RunUsageSchema>;

export type RunStartPayload = z.infer<typeof RunStartPayloadSchema>;
export type RunEndPayload = z.infer<typeof RunEndPayloadSchema>;
export type RunErrorPayload = z.infer<typeof RunErrorPayloadSchema>;
export type TextDeltaPayload = z.infer<typeof TextDeltaPayloadSchema>;
export type ReasoningDeltaPayload = z.infer<typeof ReasoningDeltaPayloadSchema>;
export type ToolCallPayload = z.infer<typeof ToolCallPayloadSchema>;
export type ToolResultPayload = z.infer<typeof ToolResultPayloadSchema>;
export type PlanUpdatePayload = z.infer<typeof PlanUpdatePayloadSchema>;
export type SubagentStatusPayload = z.infer<typeof SubagentStatusPayloadSchema>;
export type HitlApprovalRequestPayload = z.infer<typeof HitlApprovalRequestPayloadSchema>;
export type HitlQuestionRequestPayload = z.infer<typeof HitlQuestionRequestPayloadSchema>;
export type HitlResponsePayload = z.infer<typeof HitlResponsePayloadSchema>;
export type ArtifactOpenPayload = z.infer<typeof ArtifactOpenPayloadSchema>;
export type ArtifactDeltaPayload = z.infer<typeof ArtifactDeltaPayloadSchema>;
export type CitationAddPayload = z.infer<typeof CitationAddPayloadSchema>;

export type RunStartEvent = z.infer<typeof RunStartEventSchema>;
export type RunEndEvent = z.infer<typeof RunEndEventSchema>;
export type RunErrorEvent = z.infer<typeof RunErrorEventSchema>;
export type TextDeltaEvent = z.infer<typeof TextDeltaEventSchema>;
export type ReasoningDeltaEvent = z.infer<typeof ReasoningDeltaEventSchema>;
export type ToolCallEvent = z.infer<typeof ToolCallEventSchema>;
export type ToolResultEvent = z.infer<typeof ToolResultEventSchema>;
export type PlanUpdateEvent = z.infer<typeof PlanUpdateEventSchema>;
export type SubagentStatusEvent = z.infer<typeof SubagentStatusEventSchema>;
export type HitlApprovalRequestEvent = z.infer<typeof HitlApprovalRequestEventSchema>;
export type HitlQuestionRequestEvent = z.infer<typeof HitlQuestionRequestEventSchema>;
export type HitlResponseEvent = z.infer<typeof HitlResponseEventSchema>;
export type ArtifactOpenEvent = z.infer<typeof ArtifactOpenEventSchema>;
export type ArtifactDeltaEvent = z.infer<typeof ArtifactDeltaEventSchema>;
export type CitationAddEvent = z.infer<typeof CitationAddEventSchema>;

export type AvrelEvent = z.infer<typeof AvrelEventSchema>;
export type AvrelHitlEvent = Extract<
  AvrelEvent,
  { type: "hitl.approval_request" | "hitl.question_request" | "hitl.response" }
>;
export type AvrelEventOfType<T extends AvrelEvent["type"]> = Extract<AvrelEvent, { type: T }>;

export type AttachmentRef = z.infer<typeof AttachmentRefSchema>;
export type UserMessage = z.infer<typeof UserMessageSchema>;
export type RunCreateAction = z.infer<typeof RunCreateActionSchema>;
export type HitlSubmitAction = z.infer<typeof HitlSubmitActionSchema>;
export type RunCancelAction = z.infer<typeof RunCancelActionSchema>;
export type RunSteerAction = z.infer<typeof RunSteerActionSchema>;
export type PingAction = z.infer<typeof PingActionSchema>;
export type PongAction = z.infer<typeof PongActionSchema>;
export type AvrelAction = z.infer<typeof AvrelActionSchema>;
