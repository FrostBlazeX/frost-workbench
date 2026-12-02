// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mockFetch = vi.fn();
function stubBackendConfig() {
  vi.stubEnv("RAG_API_URL", "https://example.com");
  vi.stubEnv("RAG_API_KEY", "test-key");
}

function createRequest(body: unknown) {
  return new Request("http://localhost/api/ask/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function createResponse(body: BodyInit | null, status = 200, headers?: HeadersInit) {
  return new Response(body, { status, headers });
}

function createStreamResponse() {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('event: done\ndata: {"outcome":"answered"}\n\n'));
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("POST /api/ask/stream", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
    mockFetch.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  describe("request validation", () => {
    it("rejects invalid JSON", async () => {
      const request = new Request("http://localhost/api/ask/stream", {
        method: "POST",
        body: "{invalid",
      });

      const response = await POST(request);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: { message: "Invalid request body." },
      });
    });

    it("rejects a missing question", async () => {
      const response = await POST(createRequest({}));

      expect(response.status).toBe(400);
    });

    it("rejects a non-string question", async () => {
      const response = await POST(createRequest({ question: 123 }));

      expect(response.status).toBe(400);
    });

    it("rejects an empty question", async () => {
      const response = await POST(createRequest({ question: "   " }));

      expect(response.status).toBe(400);
    });

    it("rejects a question exceeding 2,000 characters", async () => {
      const response = await POST(createRequest({ question: "a".repeat(2_001) }));

      expect(response.status).toBe(400);
    });

    it("accepts a question containing exactly 2,000 characters", async () => {
      stubBackendConfig();

      mockFetch.mockResolvedValue(createStreamResponse());

      const response = await POST(createRequest({ question: "a".repeat(2_000) }));

      expect(response.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledOnce();
    });
  });

  describe("configuration", () => {
    it("returns 500 when RAG_API_URL is missing", async () => {
      vi.stubEnv("RAG_API_URL", "");
      vi.stubEnv("RAG_API_KEY", "test-key");

      const response = await POST(createRequest({ question: "Hello" }));

      expect(response.status).toBe(500);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalled();
    });

    it("returns 500 when RAG_API_KEY is missing", async () => {
      vi.stubEnv("RAG_API_URL", "https://example.com");
      vi.stubEnv("RAG_API_KEY", "");

      const response = await POST(createRequest({ question: "Hello" }));

      expect(response.status).toBe(500);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalled();
    });
  });

  describe("upstream request", () => {
    it("forwards the question, API key and stream headers", async () => {
      vi.stubEnv("RAG_API_URL", "https://example.com");
      vi.stubEnv("RAG_API_KEY", "test-key");

      mockFetch.mockResolvedValue(createStreamResponse());

      await POST(createRequest({ question: "  Hello  " }));

      expect(mockFetch).toHaveBeenCalledOnce();

      const [url, init] = mockFetch.mock.calls[0] as [URL, RequestInit];

      expect(url.toString()).toBe("https://example.com/ask/stream?q=Hello");

      expect(init.method).toBe("GET");
      expect(new Headers(init.headers).get("X-API-Key")).toBe("test-key");
      expect(new Headers(init.headers).get("Accept")).toBe("text/event-stream");
      expect(init.cache).toBe("no-store");
      expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it("forwards the upstream stream without parsing it", async () => {
      vi.stubEnv("RAG_API_URL", "https://example.com");
      vi.stubEnv("RAG_API_KEY", "test-key");

      const upstream = createStreamResponse();
      mockFetch.mockResolvedValue(upstream);

      const response = await POST(createRequest({ question: "Hello" }));

      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("text/event-stream");
      expect(response.headers.get("Cache-Control")).toBe("no-cache, no-transform");
      expect(response.headers.get("X-Accel-Buffering")).toBe("no");

      expect(await response.text()).toBe('event: done\ndata: {"outcome":"answered"}\n\n');
    });
  });
  describe("upstream failures", () => {
    it("returns 502 when upstream authentication fails", async () => {
      stubBackendConfig();

      mockFetch.mockResolvedValue(createResponse(null, 401));

      const response = await POST(createRequest({ question: "Hello" }));

      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({
        error: {
          message: "Something went wrong on our end. Please try again later.",
        },
      });
      expect(console.error).toHaveBeenCalled();
    });

    it("returns 429 when upstream rate limiting occurs", async () => {
      stubBackendConfig();

      mockFetch.mockResolvedValue(createResponse(null, 429));

      const response = await POST(createRequest({ question: "Hello" }));

      expect(response.status).toBe(429);
      expect(await response.json()).toEqual({
        error: {
          message: "Our AI service is temporarily busy. Please try again shortly.",
        },
      });
    });

    it("returns 502 for other upstream HTTP errors", async () => {
      stubBackendConfig();

      mockFetch.mockResolvedValue(createResponse(null, 500));

      const response = await POST(createRequest({ question: "Hello" }));

      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({
        error: {
          message: "Our AI service is temporarily unavailable. Please try again.",
        },
      });
      expect(console.error).toHaveBeenCalled();
    });

    it("returns 502 when upstream response has no body", async () => {
      stubBackendConfig();

      mockFetch.mockResolvedValue(createResponse(null, 200));

      const response = await POST(createRequest({ question: "Hello" }));

      expect(response.status).toBe(502);
    });

    it("returns 503 when the upstream connection fails", async () => {
      stubBackendConfig();

      mockFetch.mockRejectedValue(new Error("Connection refused"));

      const response = await POST(createRequest({ question: "Hello" }));

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: {
          message: "Unable to connect to our AI service. Please try again shortly.",
        },
      });
      expect(console.error).toHaveBeenCalled();
    });

    it("returns 500 for an invalid backend URL", async () => {
      stubBackendConfig();

      vi.stubEnv("RAG_API_URL", "not a valid url");

      const response = await POST(createRequest({ question: "Hello" }));

      expect(response.status).toBe(500);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalled();
    });
  });
  describe("cancellation and timeout", () => {
    it("cancels the upstream stream when the downstream body is cancelled", async () => {
      stubBackendConfig();

      const upstreamCancel = vi.fn();

      const upstreamStream = new ReadableStream({
        start() {
          // Keep the stream open.
        },
        cancel: upstreamCancel,
      });

      mockFetch.mockResolvedValue(
        new Response(upstreamStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      );

      const response = await POST(createRequest({ question: "Hello" }));

      expect(response.status).toBe(200);

      await response.body?.cancel();

      expect(upstreamCancel).toHaveBeenCalledOnce();
    });

    it("returns 499 when the client cancels before upstream headers arrive", async () => {
      stubBackendConfig();

      const controller = new AbortController();

      mockFetch.mockImplementation(
        (_url: URL, init: RequestInit) =>
          new Promise((_, reject) => {
            const signal = init.signal;

            if (signal?.aborted) {
              reject(new DOMException("Aborted", "AbortError"));
              return;
            }

            signal?.addEventListener(
              "abort",
              () => reject(new DOMException("Aborted", "AbortError")),
              { once: true },
            );
          }),
      );

      const request = new Request("http://localhost/api/ask/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: "Hello" }),
        signal: controller.signal,
      });

      const responsePromise = POST(request);

      controller.abort();

      const response = await responsePromise;

      expect(response.status).toBe(499);
    });

    it("returns 504 when the upstream request times out before headers arrive", async () => {
      stubBackendConfig();

      vi.useFakeTimers();

      let notifyFetchStarted!: () => void;

      const fetchStarted = new Promise<void>((resolve) => {
        notifyFetchStarted = resolve;
      });

      mockFetch.mockImplementation((_url: URL, init: RequestInit) => {
        notifyFetchStarted();

        return new Promise((_, reject) => {
          const signal = init.signal;

          if (signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }

          signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        });
      });

      const responsePromise = POST(createRequest({ question: "Hello" }));

      await fetchStarted;
      await vi.advanceTimersByTimeAsync(90_000);

      const response = await responsePromise;

      expect(response.status).toBe(504);
      expect(await response.json()).toEqual({
        error: {
          message: "The request took too long. Please try again.",
        },
      });
      expect(console.error).toHaveBeenCalled();
    });

    it("does not abort the upstream stream after response headers arrive", async () => {
      stubBackendConfig();

      vi.useFakeTimers();

      const upstreamStream = new ReadableStream({
        start() {
          // Keep the stream open.
        },
      });

      mockFetch.mockResolvedValue(
        new Response(upstreamStream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        }),
      );

      const response = await POST(createRequest({ question: "Hello" }));

      const [, init] = mockFetch.mock.calls[0] as [URL, RequestInit];
      const signal = init.signal;

      expect(response.status).toBe(200);
      expect(signal?.aborted).toBe(false);

      await vi.advanceTimersByTimeAsync(90_000);

      expect(signal?.aborted).toBe(false);

      await response.body?.cancel();
    });
  });
});
