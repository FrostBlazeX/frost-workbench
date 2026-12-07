// @vitest-environment node

import { describe, expect, it } from "vitest";
import { interpretRAGEvent, RAGProtocolError } from "./rag-events";

describe("interpretRAGEvent", () => {
  it("interprets a started step", () => {
    expect(
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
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
      interpretRAGEvent({
        event: "future_event",
        data: "not JSON",
      }),
    ).toBeNull();
  });

  it("throws RAGProtocolError for invalid JSON", () => {
    expect(() =>
      interpretRAGEvent({
        event: "step",
        data: "not JSON",
      }),
    ).toThrow(RAGProtocolError);
  });

  it("rejects a step with a missing ID", () => {
    expect(() =>
      interpretRAGEvent({
        event: "step",
        data: '{"status":"started"}',
      }),
    ).toThrow(RAGProtocolError);
  });

  it("rejects an unsupported step status", () => {
    expect(() =>
      interpretRAGEvent({
        event: "step",
        data: '{"id":"retrieve","status":"waiting"}',
      }),
    ).toThrow(RAGProtocolError);
  });

  it("rejects an answer without sources", () => {
    expect(() =>
      interpretRAGEvent({
        event: "answer",
        data: '{"question":"Q","answer":"A","outcome":"answered"}',
      }),
    ).toThrow(RAGProtocolError);
  });

  it("rejects sources that are not strings", () => {
    expect(() =>
      interpretRAGEvent({
        event: "answer",
        data: JSON.stringify({
          question: "Q",
          answer: "A",
          sources: ["Valid source", 123],
          outcome: "answered",
        }),
      }),
    ).toThrow(RAGProtocolError);
  });

  it("rejects sources that are not an array", () => {
    expect(() =>
      interpretRAGEvent({
        event: "answer",
        data: JSON.stringify({
          question: "Q",
          answer: "A",
          sources: "Valid source",
          outcome: "answered",
        }),
      }),
    ).toThrow(RAGProtocolError);
  });

  it("rejects an unsupported answer outcome", () => {
    expect(() =>
      interpretRAGEvent({
        event: "answer",
        data: '{"question":"Q","answer":"A","sources":[],"outcome":"unknown"}',
      }),
    ).toThrow(RAGProtocolError);
  });

  it("rejects a done event with an unsupported outcome", () => {
    expect(() =>
      interpretRAGEvent({
        event: "done",
        data: '{"outcome":"unknown"}',
      }),
    ).toThrow(RAGProtocolError);
  });

  it("accepts unfamiliar error codes", () => {
    expect(
      interpretRAGEvent({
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
      interpretRAGEvent({
        event: "error",
        data: JSON.stringify(data),
      }),
    ).toThrow(RAGProtocolError);
  });
});
