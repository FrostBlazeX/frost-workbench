import type { AskOutcome } from "../components/chat.types";
import type { SSEMessage } from "./sse-parser";

export type StepStatus = "started" | "completed" | "failed";

export type StepOutcome = "passed" | "rejected";

export type StepEvent = {
  type: "step";
  id: string;
  status: StepStatus;
  passages?: number;
  outcome?: StepOutcome;
  reason?: string;
  detail?: string;
  tools?: string[];
  agent?: string;
};

export type AnswerEvent = {
  type: "answer";
  question: string;
  answer: string;
  sources: string[];
  outcome: AskOutcome;
  reason?: string;
  cached?: boolean;
};

export type DoneEvent = {
  type: "done";
  outcome: AskOutcome;
};

export type ErrorEvent = {
  type: "error";
  code: string;
  step: string;
};

export type StreamEvent = StepEvent | AnswerEvent | DoneEvent | ErrorEvent;

export class StreamProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StreamProtocolError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePayload(data: string): Record<string, unknown> {
  let parsed: unknown;

  try {
    parsed = JSON.parse(data);
  } catch {
    throw new StreamProtocolError("Event data contains invalid JSON.");
  }

  if (!isRecord(parsed)) {
    throw new StreamProtocolError("Event data must be a JSON object.");
  }

  return parsed;
}

function requiredString(payload: Record<string, unknown>, field: string): string {
  const value = payload[field];

  if (typeof value !== "string" || value.length === 0) {
    throw new StreamProtocolError(`Event field "${field}" must be a non-empty string.`);
  }

  return value;
}

function optionalString(payload: Record<string, unknown>, field: string): string | undefined {
  const value = payload[field];

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new StreamProtocolError(`Event field "${field}" must be a string.`);
  }

  return value;
}

function isAskOutcome(value: unknown): value is AskOutcome {
  return value === "answered" || value === "rejected" || value === "degraded";
}

function interpretStep(payload: Record<string, unknown>): StepEvent {
  const id = requiredString(payload, "id");
  const status = payload.status;

  if (status !== "started" && status !== "completed" && status !== "failed") {
    throw new StreamProtocolError("Step status is invalid.");
  }

  const event: StepEvent = {
    type: "step",
    id,
    status,
  };

  if (payload.passages !== undefined) {
    if (
      typeof payload.passages !== "number" ||
      !Number.isInteger(payload.passages) ||
      payload.passages < 0
    ) {
      throw new StreamProtocolError('Step field "passages" must be a non-negative integer.');
    }
    event.passages = payload.passages;
  }

  if (payload.tools !== undefined) {
    if (
      !Array.isArray(payload.tools) ||
      !payload.tools.every((t): t is string => typeof t === "string")
    ) {
      throw new StreamProtocolError('Step field "tools" must be an array of strings.');
    }
    event.tools = payload.tools;
  }

  if (payload.outcome !== undefined) {
    if (payload.outcome !== "passed" && payload.outcome !== "rejected") {
      throw new StreamProtocolError("Step outcome is invalid.");
    }
    event.outcome = payload.outcome;
  }

  const reason = optionalString(payload, "reason");
  if (reason !== undefined) event.reason = reason;

  const detail = optionalString(payload, "detail");
  if (detail !== undefined) event.detail = detail;

  const agent = optionalString(payload, "agent");
  if (agent !== undefined) event.agent = agent;

  return event;
}

function interpretAnswer(payload: Record<string, unknown>): AnswerEvent {
  const question = requiredString(payload, "question");
  const answer = requiredString(payload, "answer");

  if (
    !Array.isArray(payload.sources) ||
    !payload.sources.every((source): source is string => typeof source === "string")
  ) {
    throw new StreamProtocolError('Answer field "sources" must be an array of strings.');
  }

  if (!isAskOutcome(payload.outcome)) {
    throw new StreamProtocolError("Answer outcome is invalid.");
  }

  const event: AnswerEvent = {
    type: "answer",
    question,
    answer,
    sources: payload.sources,
    outcome: payload.outcome,
  };

  const reason = optionalString(payload, "reason");

  if (reason !== undefined) {
    event.reason = reason;
  }

  if (payload.cached !== undefined) {
    if (typeof payload.cached !== "boolean") {
      throw new StreamProtocolError('Answer field "cached" must be a boolean.');
    }

    event.cached = payload.cached;
  }

  return event;
}

function interpretDone(payload: Record<string, unknown>): DoneEvent {
  if (!isAskOutcome(payload.outcome)) {
    throw new StreamProtocolError("Done outcome is invalid.");
  }

  return {
    type: "done",
    outcome: payload.outcome,
  };
}

function interpretError(payload: Record<string, unknown>): ErrorEvent {
  return {
    type: "error",
    code: requiredString(payload, "code"),
    step: requiredString(payload, "step"),
  };
}

export function interpretStreamEvent(message: SSEMessage): StreamEvent | null {
  switch (message.event) {
    case "step":
      return interpretStep(parsePayload(message.data));

    case "answer":
      return interpretAnswer(parsePayload(message.data));

    case "done":
      return interpretDone(parsePayload(message.data));

    case "error":
      return interpretError(parsePayload(message.data));

    default:
      return null;
  }
}
