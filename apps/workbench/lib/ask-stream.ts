import { type SSEMessage, SSEParser } from "./sse-parser";
import { interpretStreamEvent, type StreamEvent } from "./stream-events";

export type AskStreamEvent = StreamEvent | { type: "stopped" };

export class AskStreamConnectionError extends Error {
  constructor(cause: unknown) {
    super("Unable to connect to the AI service.", { cause });
    this.name = "AskStreamConnectionError";
  }
}

export class AskStreamHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AskStreamHttpError";
    this.status = status;
  }
}

export class AskStreamInterruptedError extends Error {
  constructor(cause: unknown = undefined) {
    super("The response was interrupted before it could finish.", { cause });
    this.name = "AskStreamInterruptedError";
  }
}

type StreamOptions = {
  signal: AbortSignal;
  endpoint?: string;
};

type ErrorResponse = {
  error?: {
    message?: string;
  };
};

async function getHttpErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as ErrorResponse;

    if (typeof body.error?.message === "string") {
      return body.error.message;
    }
  } catch {
    // The response may not contain JSON.
  }

  return "The AI service could not process your request.";
}

function* emitEvents(events: AskStreamEvent[]): Generator<AskStreamEvent, boolean> {
  for (const event of events) {
    yield event;

    if (event.type === "done" || event.type === "error") {
      return true;
    }
  }

  return false;
}

export async function* streamAsk(
  question: string,
  { signal, endpoint = "/api/ask/stream" }: StreamOptions,
): AsyncGenerator<AskStreamEvent> {
  let response: Response;

  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ question }),
      signal,
    });
  } catch (error) {
    if (signal.aborted) {
      yield { type: "stopped" };
      return;
    }

    throw new AskStreamConnectionError(error);
  }

  if (!response.ok) {
    throw new AskStreamHttpError(response.status, await getHttpErrorMessage(response));
  }

  if (!response.body) {
    throw new AskStreamInterruptedError(
      new Error("The AI service returned an empty response stream."),
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SSEParser();

  let reachedEOF = false;

  const processMessages = (messages: SSEMessage[]): AskStreamEvent[] => {
    const events: AskStreamEvent[] = [];

    for (const message of messages) {
      const event = interpretStreamEvent(message);

      if (event) {
        events.push(event);
      }
    }

    return events;
  };

  try {
    while (true) {
      let result: ReadableStreamReadResult<Uint8Array>;

      try {
        result = await reader.read();
      } catch (error) {
        if (signal.aborted) {
          yield { type: "stopped" };
          return;
        }

        throw new AskStreamInterruptedError(error);
      }

      if (signal.aborted) {
        yield { type: "stopped" };
        return;
      }

      if (result.done) {
        reachedEOF = true;
        break;
      }

      const chunk = decoder.decode(result.value, {
        stream: true,
      });

      const terminal = yield* emitEvents(processMessages(parser.feed(chunk)));

      if (terminal) return;
    }

    // Flush any bytes buffered by TextDecoder before finalizing the parser.
    const remainingText = decoder.decode();

    if (remainingText) {
      const terminal = yield* emitEvents(processMessages(parser.feed(remainingText)));

      if (terminal) return;
    }

    parser.finish();

    throw new AskStreamInterruptedError(
      new Error("The AI response stream ended before the done event."),
    );
  } finally {
    if (!reachedEOF) {
      try {
        await reader.cancel();
      } catch {
        // The stream may already be closed or errored.
      }
    }

    reader.releaseLock();
  }
}
