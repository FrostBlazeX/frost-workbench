// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AskStreamConnectionError,
  AskStreamHttpError,
  AskStreamInterruptedError,
  streamAsk,
} from "./ask-stream";

const mockFetch = vi.fn();

const stepStarted = {
  id: "retrieve",
  status: "started",
};

const stepCompleted = {
  id: "retrieve",
  status: "completed",
  passages: 30,
};

const answer = {
  question: "What are the opening hours?",
  answer: "We open at 4pm on weekdays.",
  sources: [],
  outcome: "answered",
};

const done = { outcome: "answered" };

function encodeEvents(events: Array<{ event: string; data: unknown }>) {
  return events
    .map(({ event, data }) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    .join("");
}

function createStreamResponse(chunks: Uint8Array[]) {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }

      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

function createResponseFromText(text: string) {
  return createStreamResponse([new TextEncoder().encode(text)]);
}

function createErroredStreamResponse(error: Error) {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.error(error);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

function createSignal() {
  return new AbortController();
}

async function collectEvents(question: string, signal: AbortSignal) {
  const events = [];

  for await (const event of streamAsk(question, { signal })) {
    events.push(event);
  }

  return events;
}

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  vi.restoreAllMocks();
  mockFetch.mockReset();
});

describe("streamAsk", () => {
  it("sends a POST request to the streaming route", async () => {
    mockFetch.mockResolvedValue(
      createResponseFromText(encodeEvents([{ event: "done", data: done }])),
    );

    const controller = createSignal();

    await collectEvents("Hello", controller.signal);

    expect(mockFetch).toHaveBeenCalledOnce();

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("/api/ask/stream");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    });
    expect(JSON.parse(init.body as string)).toEqual({
      question: "Hello",
    });
    expect(init.signal).toBe(controller.signal);
  });

  it("yields interpreted events in their original order", async () => {
    mockFetch.mockResolvedValue(
      createResponseFromText(
        encodeEvents([
          { event: "step", data: stepStarted },
          { event: "step", data: stepCompleted },
          { event: "answer", data: answer },
          { event: "done", data: done },
        ]),
      ),
    );

    const events = await collectEvents("What are the opening hours?", createSignal().signal);

    expect(events).toEqual([
      { type: "step", ...stepStarted },
      { type: "step", ...stepCompleted },
      { type: "answer", ...answer },
      { type: "done", ...done },
    ]);
  });

  it("handles events split across multiple byte chunks", async () => {
    const text = encodeEvents([
      { event: "step", data: stepStarted },
      { event: "answer", data: answer },
      { event: "done", data: done },
    ]);

    const bytes = new TextEncoder().encode(text);

    const chunks = Array.from(bytes).map((byte) => new Uint8Array([byte]));

    mockFetch.mockResolvedValue(createStreamResponse(chunks));

    const events = await collectEvents("Hello", createSignal().signal);

    expect(events).toHaveLength(3);
    expect(events[0]).toEqual({
      type: "step",
      ...stepStarted,
    });
    expect(events[2]).toEqual({
      type: "done",
      ...done,
    });
  });

  it("correctly decodes UTF-8 characters split between chunks", async () => {
    const text = encodeEvents([
      {
        event: "answer",
        data: {
          ...answer,
          answer: "Hello 👋",
        },
      },
      { event: "done", data: done },
    ]);

    const bytes = new TextEncoder().encode(text);

    const emojiIndex = text.indexOf("👋");
    const byteIndex = new TextEncoder().encode(text.slice(0, emojiIndex)).length;

    mockFetch.mockResolvedValue(
      createStreamResponse([
        bytes.slice(0, byteIndex + 1),
        bytes.slice(byteIndex + 1, byteIndex + 2),
        bytes.slice(byteIndex + 2),
      ]),
    );

    const events = await collectEvents("Hello", createSignal().signal);

    expect(events[0]).toMatchObject({
      type: "answer",
      answer: "Hello 👋",
    });
  });

  it("ignores unknown SSE event types", async () => {
    mockFetch.mockResolvedValue(
      createResponseFromText(
        encodeEvents([
          { event: "heartbeat", data: { alive: true } },
          { event: "done", data: done },
        ]),
      ),
    );

    const events = await collectEvents("Hello", createSignal().signal);

    expect(events).toEqual([{ type: "done", ...done }]);
  });

  it("stops processing after the done event", async () => {
    mockFetch.mockResolvedValue(
      createResponseFromText(
        encodeEvents([
          { event: "done", data: done },
          { event: "step", data: stepStarted },
        ]),
      ),
    );

    const events = await collectEvents("Hello", createSignal().signal);

    expect(events).toEqual([{ type: "done", ...done }]);
  });

  it("yields an explicit backend error without treating it as an incomplete stream", async () => {
    const error = {
      code: "internal_error",
      step: "generate",
    };

    mockFetch.mockResolvedValue(
      createResponseFromText(encodeEvents([{ event: "error", data: error }])),
    );

    const events = await collectEvents("Hello", createSignal().signal);

    expect(events).toEqual([{ type: "error", ...error }]);
  });

  it("throws AskStreamInterruptedError when the stream ends without a done or error event", async () => {
    mockFetch.mockResolvedValue(
      createResponseFromText(encodeEvents([{ event: "answer", data: answer }])),
    );

    await expect(collectEvents("Hello", createSignal().signal)).rejects.toBeInstanceOf(
      AskStreamInterruptedError,
    );
  });

  it("throws AskStreamHttpError with the status and server message when the route returns an HTTP error", async () => {
    mockFetch.mockResolvedValue(
      Response.json({ error: { message: "AI service unavailable." } }, { status: 503 }),
    );

    try {
      await collectEvents("Hello", createSignal().signal);
      throw new Error("Expected streamAsk to throw.");
    } catch (error) {
      expect(error).toBeInstanceOf(AskStreamHttpError);
      expect(error).toMatchObject({
        status: 503,
        message: "AI service unavailable.",
      });
    }
  });

  it("throws AskStreamConnectionError and preserves the fetch error as its cause", async () => {
    const cause = new TypeError("Connection refused");
    mockFetch.mockRejectedValue(cause);

    try {
      await collectEvents("Hello", createSignal().signal);
      throw new Error("Expected streamAsk to throw.");
    } catch (error) {
      expect(error).toBeInstanceOf(AskStreamConnectionError);
      expect(error).toMatchObject({ cause });
    }
  });

  it("throws AskStreamInterruptedError when the stream fails while being read", async () => {
    const cause = new TypeError("Connection lost");

    mockFetch.mockResolvedValue(createErroredStreamResponse(cause));

    try {
      await collectEvents("Hello", createSignal().signal);
      throw new Error("Expected streamAsk to throw.");
    } catch (error) {
      expect(error).toBeInstanceOf(AskStreamInterruptedError);
      expect(error).toMatchObject({ cause });
    }
  });

  it("throws AskStreamInterruptedError when the response has no body", async () => {
    mockFetch.mockResolvedValue(new Response(null, { status: 200 }));

    await expect(collectEvents("Hello", createSignal().signal)).rejects.toBeInstanceOf(
      AskStreamInterruptedError,
    );
  });

  it("yields stopped when the request is aborted during streaming", async () => {
    const controller = createSignal();

    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        streamController.enqueue(
          new TextEncoder().encode(encodeEvents([{ event: "step", data: stepStarted }])),
        );

        controller.signal.addEventListener(
          "abort",
          () => {
            streamController.error(new DOMException("Aborted", "AbortError"));
          },
          { once: true },
        );
      },
    });

    mockFetch.mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
    );

    const iterator = streamAsk("Hello", {
      signal: controller.signal,
    });

    expect(await iterator.next()).toEqual({
      value: { type: "step", ...stepStarted },
      done: false,
    });

    controller.abort();

    expect(await iterator.next()).toEqual({
      value: { type: "stopped" },
      done: false,
    });
  });
});
