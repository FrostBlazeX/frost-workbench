import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AskStreamEvent } from "@/lib/ask-stream";
import {
  AskStreamConnectionError,
  AskStreamHttpError,
  AskStreamInterruptedError,
  streamAsk,
} from "@/lib/ask-stream";
import { Chat } from "./chat";
import type { AskOutcome } from "./chat.types";

vi.mock("@/lib/ask-stream", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ask-stream")>();

  return {
    ...actual,
    streamAsk: vi.fn(),
  };
});

const visibleTextOptions = {
  ignore: "script, style, [role='status']",
};

const getVisibleText = (text: string) => screen.getByText(text, visibleTextOptions);
const findVisibleText = (text: string) => screen.findByText(text, visibleTextOptions);
const queryVisibleText = (text: string) => screen.queryByText(text, visibleTextOptions);
const getAllVisibleText = (text: string) => screen.getAllByText(text, visibleTextOptions);

const question = "What time does happy hour start?";

function answerEvent(
  answer: string,
  outcome: AskOutcome = "answered",
  sources: string[] = [],
  cached = false,
): AskStreamEvent {
  return {
    type: "answer",
    question,
    answer,
    sources,
    outcome,
    cached,
  };
}

function doneEvent(outcome: AskOutcome = "answered"): AskStreamEvent {
  return { type: "done", outcome };
}

function queueEvents(...events: AskStreamEvent[]) {
  vi.mocked(streamAsk).mockImplementationOnce(async function* () {
    yield* events;
  });
}

async function* throwStreamError(error: Error): AsyncGenerator<AskStreamEvent> {
  yield* [];
  throw error;
}

function getComposer() {
  return screen.getByRole("textbox", { name: "Message" });
}

async function submitQuestion(user: ReturnType<typeof userEvent.setup>, text: string) {
  const composer = getComposer();

  await user.type(composer, text);
  await user.keyboard("{Enter}");
}

describe("Chat", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.mocked(streamAsk).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("submits a question and displays the answer", async () => {
    let releaseStream!: () => void;

    const pendingStream = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });

    vi.mocked(streamAsk).mockImplementationOnce(async function* () {
      await pendingStream;
      yield answerEvent("Happy hour starts at 5 PM.");
      yield doneEvent();
    });

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(getVisibleText(question)).toBeInTheDocument();
    expect(await findVisibleText("Thinking...")).toBeInTheDocument();

    await act(async () => {
      releaseStream();
      await pendingStream;
    });

    expect(await findVisibleText("Happy hour starts at 5 PM.")).toBeInTheDocument();
  });

  it("shows the active processing step as the waiting label", async () => {
    let releaseStream!: () => void;

    const pendingStream = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });

    vi.mocked(streamAsk).mockImplementationOnce(async function* () {
      await pendingStream;

      yield {
        type: "step",
        id: "retrieve",
        status: "started",
      };

      await new Promise<void>(() => {});
    });

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(await findVisibleText("Thinking...")).toBeInTheDocument();

    await act(async () => {
      releaseStream();
      await pendingStream;
    });

    expect(await findVisibleText("Retrieve relevant information...")).toBeInTheDocument();
  });

  it("displays processing steps and their details", async () => {
    queueEvents(
      {
        type: "step",
        id: "retrieve",
        status: "completed",
        passages: 30,
      },
      {
        type: "step",
        id: "check_question",
        status: "completed",
        outcome: "passed",
      },
      answerEvent("Happy hour starts at 5 PM."),
      doneEvent(),
    );

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    const processingSteps = screen.getByText("Processing steps");
    expect(processingSteps).toBeInTheDocument();

    const details = processingSteps.closest("details");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");

    expect(screen.getByText("Retrieve relevant information")).toBeInTheDocument();
    expect(screen.getByText("Searched 30 candidates")).toBeInTheDocument();
    expect(screen.getByText("Check question relevance")).toBeInTheDocument();
  });

  it("displays sources for an answered response", async () => {
    queueEvents(
      answerEvent("Happy hour starts at 5 PM.", "answered", [
        "Happy hour policy",
        "Frost Arena opening hours",
      ]),
      doneEvent(),
    );

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(await findVisibleText("Sources (2)")).toBeInTheDocument();
    expect(getVisibleText("Happy hour policy")).toBeInTheDocument();
    expect(getVisibleText("Frost Arena opening hours")).toBeInTheDocument();
  });

  it("displays cached sources without showing processing steps", async () => {
    queueEvents(
      answerEvent("Happy hour starts at 5 PM.", "answered", ["Happy hour policy"], true),
      doneEvent(),
    );

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(await findVisibleText("Answered from cache")).toBeInTheDocument();
    expect(getVisibleText("Sources (1)")).toBeInTheDocument();
    expect(getVisibleText("Happy hour policy")).toBeInTheDocument();
    expect(queryVisibleText("Processing steps")).not.toBeInTheDocument();
  });

  it("keeps processing details expanded for a rejected answer", async () => {
    queueEvents(
      {
        type: "step",
        id: "check_question",
        status: "completed",
        outcome: "rejected",
        reason: "off_topic",
      },
      answerEvent("I can only help with questions about The Frost Arena.", "rejected"),
      doneEvent("rejected"),
    );

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    const processingSteps = screen.getByText("Processing steps");
    const details = processingSteps.closest("details");

    expect(details).toHaveAttribute("open");
    expect(
      getVisibleText("I can only help with questions about The Frost Arena."),
    ).toBeInTheDocument();
    expect(queryVisibleText("Sources (0)")).not.toBeInTheDocument();
    expect(getVisibleText("Question is outside the assistant's scope")).toBeInTheDocument();
  });

  it("marks an unfinished step as failed when the stream is interrupted", async () => {
    vi.mocked(streamAsk).mockImplementationOnce(async function* () {
      yield {
        type: "step",
        id: "retrieve",
        status: "started",
      };

      throw new AskStreamInterruptedError("Stream ended unexpectedly.");
    });

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(
      await findVisibleText(
        "The response was interrupted before it could finish. Please try again.",
      ),
    ).toBeInTheDocument();

    const processingSteps = screen.getByText("Processing steps");
    const details = processingSteps.closest("details");

    expect(details).toHaveAttribute("open");
    expect(getVisibleText("Retrieve relevant information")).toBeInTheDocument();
    expect(getVisibleText("Failed")).toBeInTheDocument();
  });

  it("marks the failed step and skips remaining steps on an error event", async () => {
    queueEvents(
      {
        type: "step",
        id: "generate",
        status: "started",
      },
      {
        type: "error",
        code: "internal_error",
        step: "generate",
      },
    );

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(
      await findVisibleText("The AI service encountered an error while processing your question."),
    ).toBeInTheDocument();

    const processingSteps = screen.getByText("Processing steps");
    const details = processingSteps.closest("details");

    expect(details).toHaveAttribute("open");

    expect(getVisibleText("Generate answer")).toBeInTheDocument();
    expect(getVisibleText("Failed")).toBeInTheDocument();

    expect(getVisibleText("Retrieve relevant information")).toBeInTheDocument();
    expect(getVisibleText("Check question relevance")).toBeInTheDocument();
    expect(getVisibleText("Verify answer")).toBeInTheDocument();

    expect(getAllVisibleText("Skipped")).toHaveLength(3);
  });

  it("announces a rate limit error and displays it in the message", async () => {
    vi.mocked(streamAsk).mockImplementationOnce(() =>
      throwStreamError(new AskStreamHttpError(429, "Too many requests. Please try again later.")),
    );

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(await findVisibleText("Too many requests. Please try again later.")).toBeInTheDocument();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Too many requests. Please try again later.",
    );

    expect(queryVisibleText("Not sent")).not.toBeInTheDocument();
  });

  it("marks the user message as failed when the connection is lost", async () => {
    vi.mocked(streamAsk).mockImplementationOnce(() =>
      throwStreamError(new AskStreamConnectionError(new TypeError("Failed to fetch"))),
    );

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(await findVisibleText("Not sent")).toBeInTheDocument();

    expect(
      await findVisibleText("Couldn't connect to the server. Check your connection and try again."),
    ).toBeInTheDocument();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Couldn't connect to the server. Check your connection and try again.",
    );
  });

  it("initializes the full processing pipeline when retrying after a connection loss", async () => {
    vi.mocked(streamAsk)
      .mockImplementationOnce(() =>
        throwStreamError(new AskStreamConnectionError(new TypeError("Failed to fetch"))),
      )
      .mockImplementationOnce(async function* (_question, { signal }) {
        yield {
          type: "step",
          id: "retrieve",
          status: "started",
        };

        await new Promise<void>((resolve) => {
          if (signal.aborted) {
            resolve();
            return;
          }

          signal.addEventListener("abort", () => resolve(), { once: true });
        });

        yield { type: "stopped" };
      });

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(await findVisibleText("Not sent")).toBeInTheDocument();

    expect(
      await findVisibleText("Couldn't connect to the server. Check your connection and try again."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      queryVisibleText("Couldn't connect to the server. Check your connection and try again."),
    ).not.toBeInTheDocument();

    expect(await findVisibleText("Retrieve relevant information")).toBeInTheDocument();

    expect(getVisibleText("Verify answer")).toBeInTheDocument();
    expect(getAllVisibleText("Not started")).toHaveLength(3);
    // Move past Composer's 500ms Stop guard.
    vi.setSystemTime(Date.now() + 500);

    await user.click(screen.getByRole("button", { name: "Stop generating" }));

    expect(await findVisibleText("Generation stopped")).toBeInTheDocument();
  });

  it("displays a degraded answer only once without the generic error", async () => {
    queueEvents(
      answerEvent("The catalog is temporarily unavailable.", "degraded"),
      doneEvent("degraded"),
    );

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(await findVisibleText("The catalog is temporarily unavailable.")).toBeInTheDocument();

    expect(getAllVisibleText("The catalog is temporarily unavailable.")).toHaveLength(1);
    expect(queryVisibleText("Something went wrong.")).not.toBeInTheDocument();
  });

  it("marks started steps as stopped and pending steps as skipped", async () => {
    vi.mocked(streamAsk).mockImplementationOnce(async function* (_question, { signal }) {
      yield {
        type: "step",
        id: "retrieve",
        status: "started",
      };

      await new Promise<void>((resolve) => {
        if (signal.aborted) {
          resolve();
          return;
        }

        signal.addEventListener("abort", () => resolve(), { once: true });
      });

      yield { type: "stopped" };
    });

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, question);

    expect(await findVisibleText("Retrieve relevant information")).toBeInTheDocument();

    // Move past Composer's 500ms Stop guard.
    vi.setSystemTime(Date.now() + 500);

    await user.click(screen.getByRole("button", { name: "Stop generating" }));

    expect(await findVisibleText("Generation stopped")).toBeInTheDocument();

    expect(getVisibleText("Stopped")).toBeInTheDocument();
    expect(getAllVisibleText("Skipped")).toHaveLength(3);
    expect(queryVisibleText("Not sent")).not.toBeInTheDocument();
  });

  it("removes later messages and sends the edited question", async () => {
    queueEvents(answerEvent("First answer."), doneEvent());
    queueEvents(answerEvent("Second answer."), doneEvent());
    vi.mocked(streamAsk).mockImplementationOnce(async function* (_question, { signal }) {
      yield {
        type: "step",
        id: "retrieve",
        status: "started",
      };

      await new Promise<void>((resolve) => {
        if (signal.aborted) {
          resolve();
          return;
        }

        signal.addEventListener("abort", () => resolve(), { once: true });
      });

      yield { type: "stopped" };
    });

    const user = userEvent.setup();

    render(<Chat />);

    await submitQuestion(user, "First question");

    expect(await findVisibleText("First answer.")).toBeInTheDocument();

    await submitQuestion(user, "Second question");

    expect(await findVisibleText("Second answer.")).toBeInTheDocument();

    const editButtons = screen.getAllByRole("button", { name: "Edit" });

    expect(editButtons[0]).toBeInTheDocument();
    const firstEditButton = editButtons[0];

    if (!firstEditButton) {
      throw new Error("Expected an Edit button for the first message.");
    }

    await user.click(firstEditButton);

    expect(screen.getByText("Editing your message")).toBeInTheDocument();

    const composer = getComposer();

    await user.clear(composer);
    await user.type(composer, "Edited question");
    await user.keyboard("{Enter}");

    expect(await findVisibleText("Retrieve relevant information")).toBeInTheDocument();
    expect(getVisibleText("Verify answer")).toBeInTheDocument();
    expect(getAllVisibleText("Not started")).toHaveLength(3);

    vi.setSystemTime(Date.now() + 500);

    await user.click(screen.getByRole("button", { name: "Stop generating" }));

    expect(await findVisibleText("Generation stopped")).toBeInTheDocument();
    expect(getVisibleText("Edited question")).toBeInTheDocument();

    expect(queryVisibleText("Second question")).not.toBeInTheDocument();
    expect(queryVisibleText("Second answer.")).not.toBeInTheDocument();

    expect(streamAsk).toHaveBeenCalledTimes(3);

    expect(streamAsk).toHaveBeenNthCalledWith(
      3,
      "Edited question",
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("shows the server wake-up label after five seconds", async () => {
    vi.useRealTimers();
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout"],
    });

    vi.mocked(streamAsk).mockImplementationOnce(async function* () {
      await new Promise<void>(() => {});
    });

    render(<Chat />);

    const composer = getComposer();

    fireEvent.change(composer, {
      target: { value: question },
    });

    fireEvent.keyDown(composer, {
      key: "Enter",
      code: "Enter",
      charCode: 13,
    });

    expect(screen.getByText("Thinking...")).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.getByText("Waking up the server...")).toBeInTheDocument();
  });
  it("renders the agent variant's welcome copy", () => {
    render(<Chat variant="agent" />);

    expect(screen.getByText("GitHub Repos Agent")).toBeInTheDocument();
    expect(screen.getByText("How many repositories do I have?")).toBeInTheDocument();
  });

  it("streams the agent timeline with labels and tools, kept open on an answer", async () => {
    queueEvents(
      { type: "step", id: "check_question", status: "started" },
      { type: "step", id: "check_question", status: "completed", outcome: "passed" },
      {
        type: "step",
        id: "retriever-1",
        agent: "retriever",
        status: "started",
        detail: "find the most popular repo",
      },
      {
        type: "step",
        id: "retriever-1",
        agent: "retriever",
        status: "completed",
        outcome: "passed",
        detail: "Business_Talks, 0 stars",
        tools: ["find_repos"],
      },
      answerEvent("Business_Talks is your most popular repository.", "answered"),
      doneEvent(),
    );

    const user = userEvent.setup();

    render(<Chat variant="agent" />);

    await submitQuestion(user, "analyze my most popular repository");

    expect(
      await findVisibleText("Business_Talks is your most popular repository."),
    ).toBeInTheDocument();

    // agent-specific label (from the `agent` field, not the per-run id)
    expect(getVisibleText("Retrieve from repositories")).toBeInTheDocument();
    // B4: tool names folded into the detail
    expect(getVisibleText("Business_Talks, 0 stars · used find_repos")).toBeInTheDocument();

    // check_question + retriever-1 both carry an outcome now, like the backend sends
    expect(getAllVisibleText("Passed")).toHaveLength(2);

    // C4: the agent timeline stays open even on an answered outcome
    const processingSteps = screen.getByText("Processing steps");
    expect(processingSteps.closest("details")).toHaveAttribute("open");
  });

  it("uses agent wording when the run degrades", async () => {
    queueEvents(answerEvent("Stopped: hit the turn limit.", "degraded"), doneEvent("degraded"));

    const user = userEvent.setup();

    render(<Chat variant="agent" />);

    await submitQuestion(user, "how many seven-starred repos will I have in two days?");

    expect(await findVisibleText("Stopped: hit the turn limit.")).toBeInTheDocument();
    // C3: agent degraded wording, not the RAG "could not be fully verified"
    expect(screen.getByRole("status")).toHaveTextContent("The agent stopped before finishing.");
  });
});
