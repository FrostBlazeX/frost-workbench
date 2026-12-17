// @vitest-environment node

import { describe, expect, it } from "vitest";
import type { SSEMessage } from "./sse-parser";
import { interpretStreamEvent, StreamProtocolError } from "./stream-events";

describe("interpretStreamEvent", () => {
  it("interprets a started step", () => {
    expect(
      interpretStreamEvent({
        event: "step",
        data: '{"id":"retrieve","status":"started"}',
      }),
    ).toEqual({
      type: "step",
      id: "retrieve",
      status: "started",
    });
  });

  it("interprets a completed retrieval step with passage count", () => {
    expect(
      interpretStreamEvent({
        event: "step",
        data: '{"id":"retrieve","status":"completed","passages":30}',
      }),
    ).toEqual({
      type: "step",
      id: "retrieve",
      status: "completed",
      passages: 30,
    });
  });

  it("interprets a completed check with an outcome and reason", () => {
    expect(
      interpretStreamEvent({
        event: "step",
        data: '{"id":"check_question","status":"completed","outcome":"rejected","reason":"off_topic"}',
      }),
    ).toEqual({
      type: "step",
      id: "check_question",
      status: "completed",
      outcome: "rejected",
      reason: "off_topic",
    });
  });

  it("accepts failed steps", () => {
    expect(
      interpretStreamEvent({
        event: "step",
        data: '{"id":"generate","status":"failed"}',
      }),
    ).toEqual({
      type: "step",
      id: "generate",
      status: "failed",
    });
  });

  it("accepts unknown step IDs", () => {
    expect(
      interpretStreamEvent({
        event: "step",
        data: '{"id":"future_step","status":"started"}',
      }),
    ).toEqual({
      type: "step",
      id: "future_step",
      status: "started",
    });
  });

  it("ignores additional step payload fields", () => {
    expect(
      interpretStreamEvent({
        event: "step",
        data: '{"id":"retrieve","status":"started","future_field":{"value":1}}',
      }),
    ).toEqual({
      type: "step",
      id: "retrieve",
      status: "started",
    });
  });

  it("interprets an answered response", () => {
    expect(
      interpretStreamEvent({
        event: "answer",
        data: JSON.stringify({
          question: "What are the opening hours?",
          answer: "We open at 4pm.",
          sources: [],
          outcome: "answered",
        }),
      }),
    ).toEqual({
      type: "answer",
      question: "What are the opening hours?",
      answer: "We open at 4pm.",
      sources: [],
      outcome: "answered",
    });
  });

  it("preserves rejected answer details", () => {
    expect(
      interpretStreamEvent({
        event: "answer",
        data: JSON.stringify({
          question: "Unrelated question",
          answer: "I can only answer questions about the venue.",
          sources: [],
          outcome: "rejected",
          reason: "off_topic",
        }),
      }),
    ).toEqual({
      type: "answer",
      question: "Unrelated question",
      answer: "I can only answer questions about the venue.",
      sources: [],
      outcome: "rejected",
      reason: "off_topic",
    });
  });

  it("preserves cached answer information", () => {
    expect(
      interpretStreamEvent({
        event: "answer",
        data: JSON.stringify({
          question: "Opening hours?",
          answer: "4pm.",
          sources: [],
          outcome: "answered",
          cached: true,
        }),
      }),
    ).toEqual({
      type: "answer",
      question: "Opening hours?",
      answer: "4pm.",
      sources: [],
      outcome: "answered",
      cached: true,
    });
  });

  it("accepts extra answer payload fields", () => {
    expect(
      interpretStreamEvent({
        event: "answer",
        data: JSON.stringify({
          question: "Opening hours?",
          answer: "4pm.",
          sources: [],
          outcome: "answered",
          future_field: "ignored",
        }),
      }),
    ).toMatchObject({
      type: "answer",
      answer: "4pm.",
      outcome: "answered",
    });
  });

  it("interprets a done event", () => {
    expect(
      interpretStreamEvent({
        event: "done",
        data: '{"outcome":"answered"}',
      }),
    ).toEqual({
      type: "done",
      outcome: "answered",
    });
  });

  it("interprets an internal error event", () => {
    expect(
      interpretStreamEvent({
        event: "error",
        data: '{"code":"internal_error","step":"retrieve"}',
      }),
    ).toEqual({
      type: "error",
      code: "internal_error",
      step: "retrieve",
    });
  });

  it("skips unknown event types without parsing their data", () => {
    expect(
      interpretStreamEvent({
        event: "future_event",
        data: "not JSON",
      }),
    ).toBeNull();
  });

  it("throws StreamProtocolError for invalid JSON", () => {
    expect(() =>
      interpretStreamEvent({
        event: "step",
        data: "not JSON",
      }),
    ).toThrow(StreamProtocolError);
  });

  it("rejects a step with a missing ID", () => {
    expect(() =>
      interpretStreamEvent({
        event: "step",
        data: '{"status":"started"}',
      }),
    ).toThrow(StreamProtocolError);
  });

  it("rejects an unsupported step status", () => {
    expect(() =>
      interpretStreamEvent({
        event: "step",
        data: '{"id":"retrieve","status":"waiting"}',
      }),
    ).toThrow(StreamProtocolError);
  });

  it("rejects an answer without sources", () => {
    expect(() =>
      interpretStreamEvent({
        event: "answer",
        data: '{"question":"Q","answer":"A","outcome":"answered"}',
      }),
    ).toThrow(StreamProtocolError);
  });

  it("rejects sources that are not strings", () => {
    expect(() =>
      interpretStreamEvent({
        event: "answer",
        data: JSON.stringify({
          question: "Q",
          answer: "A",
          sources: ["Valid source", 123],
          outcome: "answered",
        }),
      }),
    ).toThrow(StreamProtocolError);
  });

  it("rejects sources that are not an array", () => {
    expect(() =>
      interpretStreamEvent({
        event: "answer",
        data: JSON.stringify({
          question: "Q",
          answer: "A",
          sources: "Valid source",
          outcome: "answered",
        }),
      }),
    ).toThrow(StreamProtocolError);
  });

  it("rejects an unsupported answer outcome", () => {
    expect(() =>
      interpretStreamEvent({
        event: "answer",
        data: '{"question":"Q","answer":"A","sources":[],"outcome":"unknown"}',
      }),
    ).toThrow(StreamProtocolError);
  });

  it("rejects a done event with an unsupported outcome", () => {
    expect(() =>
      interpretStreamEvent({
        event: "done",
        data: '{"outcome":"unknown"}',
      }),
    ).toThrow(StreamProtocolError);
  });

  it("accepts unfamiliar error codes", () => {
    expect(
      interpretStreamEvent({
        event: "error",
        data: JSON.stringify({
          code: "authentication_error",
          step: "retrieve",
        }),
      }),
    ).toEqual({
      type: "error",
      code: "authentication_error",
      step: "retrieve",
    });
  });

  it.each([
    ["missing", { step: "retrieve" }],
    ["empty", { code: "", step: "retrieve" }],
    ["non-string", { code: 123, step: "retrieve" }],
    ["null", { code: null, step: "retrieve" }],
  ])("rejects %s error codes", (_description, data) => {
    expect(() =>
      interpretStreamEvent({
        event: "error",
        data: JSON.stringify(data),
      }),
    ).toThrow(StreamProtocolError);
  });

  describe("interpretStep optional-field validation", () => {
    const stepMsg = (extra: Record<string, unknown>): SSEMessage => ({
      event: "step",
      data: JSON.stringify({ id: "retriever-1", status: "started", ...extra }),
    });

    it("throws when tools is not an array", () => {
      expect(() => interpretStreamEvent(stepMsg({ tools: "find_repos" }))).toThrow(
        StreamProtocolError,
      );
    });

    it("throws when tools has a non-string entry", () => {
      expect(() => interpretStreamEvent(stepMsg({ tools: ["find_repos", 7] }))).toThrow(
        StreamProtocolError,
      );
    });

    it("throws when detail is not a string", () => {
      expect(() => interpretStreamEvent(stepMsg({ detail: 42 }))).toThrow(StreamProtocolError);
    });

    it("throws when agent is not a string", () => {
      expect(() => interpretStreamEvent(stepMsg({ agent: true }))).toThrow(StreamProtocolError);
    });

    it("throws when reason is not a string", () => {
      expect(() => interpretStreamEvent(stepMsg({ reason: 7 }))).toThrow(StreamProtocolError);
    });

    it("throws when passages is not a non-negative integer", () => {
      expect(() => interpretStreamEvent(stepMsg({ passages: -1 }))).toThrow(StreamProtocolError);
      expect(() => interpretStreamEvent(stepMsg({ passages: 1.5 }))).toThrow(StreamProtocolError);
      expect(() => interpretStreamEvent(stepMsg({ passages: "30" }))).toThrow(StreamProtocolError);
    });

    it("passes valid tools, detail and agent through unchanged", () => {
      const event = interpretStreamEvent(
        stepMsg({
          agent: "retriever",
          detail: "18 repositories",
          tools: ["find_repos", "count_repos"],
        }),
      );
      expect(event).toMatchObject({
        type: "step",
        id: "retriever-1",
        status: "started",
        agent: "retriever",
        detail: "18 repositories",
        tools: ["find_repos", "count_repos"],
      });
    });
  });
});
