"use client";

import type { ChatStatus } from "@frost/ui";
import { Button, Composer, Message, StepList, type StepListStep } from "@frost/ui";
import { useEffect, useRef, useState } from "react";
import * as agentSteps from "@/lib/agent-steps";
import {
  AskStreamConnectionError,
  AskStreamHttpError,
  AskStreamInterruptedError,
  streamAsk,
} from "@/lib/ask-stream";
import type { StepTermination } from "@/lib/rag-steps";
import * as ragSteps from "@/lib/rag-steps";
import { type StepEvent, StreamProtocolError } from "@/lib/stream-events";
import type { MessageItem } from "./chat.types";

type AssistantMessageItem = Extract<MessageItem, { author: "assistant" }>;

type ChatVariant = "rag" | "agent";

type StepMapping = {
  getStepLabel: (id: string) => string;
  applyStepEvent: (steps: StepListStep[] | undefined, event: StepEvent) => StepListStep[];
  finalizeSteps: (
    steps: StepListStep[] | undefined,
    t: StepTermination,
  ) => StepListStep[] | undefined;
};

type ChatCopy = {
  welcomeTitle: string;
  welcomeDescription: string;
  examples: string[];
  placeholder: string;
};

const VARIANTS: Record<ChatVariant, { endpoint: string; steps: StepMapping; copy: ChatCopy }> = {
  rag: {
    endpoint: "/api/ask/stream",
    steps: ragSteps,
    copy: {
      welcomeTitle: "Welcome to The Frost Arena",
      welcomeDescription:
        "Ask a question about The Frost Arena, and I'll help you find the information you need.",
      examples: [
        "What time does happy hour start?",
        "When are children allowed?",
        "What's the Wi-Fi password?",
      ],
      placeholder: "Ask about The Frost Arena...",
    },
  },
  agent: {
    endpoint: "/api/agent/stream",
    steps: agentSteps,
    copy: {
      welcomeTitle: "GitHub Repos Agent",
      welcomeDescription:
        "Ask about your repositories. A supervisor plans the work, routes to specialists, and shows each step as it runs.",
      examples: [
        "How many repositories do I have?",
        "Analyze my most popular repository",
        "Which language do I use most?",
      ],
      placeholder: "Ask about your repositories...",
    },
  },
};

export function Chat({ variant = "rag" }: { variant?: ChatVariant } = {}) {
  const { endpoint, steps, copy } = VARIANTS[variant];
  const { getStepLabel, applyStepEvent, finalizeSteps } = steps;

  function getStepAnnouncement(event: StepEvent): string | null {
    const label = getStepLabel(event.agent ?? event.id);
    if (event.status === "started") return `${label} started.`;
    if (event.status === "failed") return `${label} failed.`;
    if (event.outcome === "rejected") return `${label} rejected the result.`;
    return null;
  }

  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [draft, setDraft] = useState("");
  const [chatStatus, setChatStatus] = useState<ChatStatus>("idle");
  const [isWakingUp, setIsWakingUp] = useState(false);

  const wakeUpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [currentStepLabel, setCurrentStepLabel] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();

      if (wakeUpTimerRef.current !== null) {
        clearTimeout(wakeUpTimerRef.current);
      }
    };
  }, []);

  async function sendQuestion(question: string, userMessageId: string, assistantMessageId: string) {
    if (abortControllerRef.current !== null) return;

    setChatStatus("submitting");
    setAnnouncement("Sending your question.");

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsWakingUp(false);
    setCurrentStepLabel(null);

    if (wakeUpTimerRef.current !== null) {
      clearTimeout(wakeUpTimerRef.current);
    }

    wakeUpTimerRef.current = setTimeout(() => {
      setIsWakingUp(true);
      setAnnouncement("The server is taking longer than usual.");
    }, 5000);

    function clearWakeUpTimer() {
      if (wakeUpTimerRef.current !== null) {
        clearTimeout(wakeUpTimerRef.current);
        wakeUpTimerRef.current = null;
      }

      setIsWakingUp(false);
    }

    function updateAssistant(updater: (message: AssistantMessageItem) => AssistantMessageItem) {
      setMessages((prev) =>
        prev.map((message) => {
          if (message.id === assistantMessageId && message.author === "assistant") {
            return updater(message);
          }

          return message;
        }),
      );
    }

    function setAssistantError(errorMessage: string, finalizeStatus: StepTermination = "error") {
      setAnnouncement(errorMessage);

      updateAssistant((message) => ({
        ...message,
        steps: finalizeSteps(message.steps, finalizeStatus),
        errorMessage,
        status: "error",
      }));
    }

    try {
      for await (const event of streamAsk(question, {
        signal: controller.signal,
        endpoint,
      })) {
        clearWakeUpTimer();

        if (event.type === "step") {
          if (event.status === "started") {
            setCurrentStepLabel(`${getStepLabel(event.agent ?? event.id)}...`);
          }

          const stepAnnouncement = getStepAnnouncement(event);

          if (stepAnnouncement) {
            setAnnouncement(stepAnnouncement);
          }

          updateAssistant((message) => ({
            ...message,
            steps: applyStepEvent(message.steps, event),
          }));

          continue;
        }

        if (event.type === "answer") {
          setChatStatus("streaming");

          updateAssistant((message) => ({
            ...message,
            content: event.outcome === "degraded" ? "" : event.answer,
            errorMessage: event.outcome === "degraded" ? event.answer : undefined,
            sources: event.sources,
            outcome: event.outcome,
            cached: event.cached,
            status: event.outcome === "degraded" ? "error" : "streaming",
          }));

          continue;
        }

        if (event.type === "done") {
          const isDegraded = event.outcome === "degraded";
          const degradedMessage =
            variant === "agent"
              ? "The agent stopped before finishing."
              : "The response could not be fully verified.";
          setAnnouncement(
            isDegraded
              ? degradedMessage
              : event.outcome === "rejected"
                ? "The question was rejected."
                : "Response complete.",
          );

          updateAssistant((message) => ({
            ...message,
            steps: finalizeSteps(message.steps, "done"),
            status: isDegraded ? "error" : "done",
          }));

          continue;
        }

        if (event.type === "error") {
          setAssistantError("The AI service encountered an error while processing your question.");

          continue;
        }

        if (event.type === "stopped") {
          setAnnouncement("Generation stopped.");

          updateAssistant((message) => ({
            ...message,
            steps: finalizeSteps(message.steps, "stopped"),
            status: "stopped",
          }));
        }
      }
    } catch (error) {
      if (error instanceof AskStreamConnectionError) {
        const message = "Couldn't connect to the server. Check your connection and try again.";

        setAnnouncement(message);

        setMessages((prev) =>
          prev.map((item) => {
            if (item.id === userMessageId && item.author === "user") {
              return {
                ...item,
                status: "failed",
              };
            }

            if (item.id === assistantMessageId && item.author === "assistant") {
              return {
                ...item,
                errorMessage: message,
                status: "error",
              };
            }

            return item;
          }),
        );

        return;
      }

      if (error instanceof AskStreamHttpError) {
        setAssistantError(error.message);
        return;
      }

      if (error instanceof AskStreamInterruptedError || error instanceof StreamProtocolError) {
        setAssistantError(
          "The response was interrupted before it could finish. Please try again.",
          "interrupted",
        );

        return;
      }

      setAssistantError("The request could not be completed. Please try again.", "interrupted");
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }

      clearWakeUpTimer();
      setCurrentStepLabel(null);
      setChatStatus("idle");
    }
  }

  async function handleSubmit(text: string) {
    if (abortControllerRef.current !== null) return;

    if (editingMessageId !== null) {
      await handleEditSubmit(text);
      return;
    }

    const userMessageId = crypto.randomUUID();
    const assistantMessageId = crypto.randomUUID();

    const userMessage: MessageItem = {
      id: userMessageId,
      author: "user",
      content: text,
      status: "sent",
    };

    const assistantMessage: MessageItem = {
      id: assistantMessageId,
      author: "assistant",
      content: "",
      status: "waiting",
      replyTo: userMessageId,
    };

    setMessages((prev) => [...prev, userMessage, assistantMessage]);
    setDraft("");

    await sendQuestion(text, userMessageId, assistantMessageId);
  }

  async function handleRetry(assistantMessageId: string) {
    if (abortControllerRef.current !== null) return;

    const assistantMessage = messages.find(
      (message) => message.id === assistantMessageId && message.author === "assistant",
    );

    if (assistantMessage?.status !== "error") return;

    const userMessage = messages.find(
      (message) => message.id === assistantMessage.replyTo && message.author === "user",
    );

    if (!userMessage) return;

    setMessages((prev) =>
      prev.map((message) => {
        if (message.id === userMessage.id && message.author === "user") {
          return {
            ...message,
            status: "sent",
          };
        }

        if (message.id === assistantMessageId && message.author === "assistant") {
          return {
            ...message,
            content: "",
            errorMessage: undefined,
            steps: undefined,
            sources: undefined,
            outcome: undefined,
            cached: undefined,
            status: "waiting",
          };
        }

        return message;
      }),
    );

    await sendQuestion(userMessage.content, userMessage.id, assistantMessageId);
  }

  function handleEdit(messageId: string) {
    if (abortControllerRef.current !== null) return;

    const userMessage = messages.find(
      (message) => message.id === messageId && message.author === "user",
    );

    if (!userMessage || userMessage.status === "failed") return;

    setDraft(userMessage.content);
    setEditingMessageId(userMessage.id);
  }

  async function handleEditSubmit(text: string) {
    if (editingMessageId === null || abortControllerRef.current !== null) {
      return;
    }

    const userMessage = messages.find(
      (message) => message.id === editingMessageId && message.author === "user",
    );

    if (userMessage?.author !== "user") return;

    const assistantMessage = messages.find(
      (message) => message.author === "assistant" && message.replyTo === editingMessageId,
    );

    if (assistantMessage?.author !== "assistant") return;

    const userIndex = messages.findIndex((message) => message.id === userMessage.id);

    const assistantIndex = messages.findIndex((message) => message.id === assistantMessage.id);

    if (userIndex === -1 || assistantIndex <= userIndex) return;

    setMessages((prev) => [
      ...prev.slice(0, userIndex),
      {
        ...userMessage,
        content: text,
        status: "sent",
      },
      {
        ...assistantMessage,
        content: "",
        errorMessage: undefined,
        steps: undefined,
        sources: undefined,
        outcome: undefined,
        cached: undefined,
        status: "waiting",
      },
    ]);

    setDraft("");
    setEditingMessageId(null);

    await sendQuestion(text, userMessage.id, assistantMessage.id);
  }

  function handleCancelEdit() {
    setEditingMessageId(null);
    setDraft("");
  }

  function handleStop() {
    abortControllerRef.current?.abort();
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-6">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4">
        {messages.length === 0 && (
          <div className="flex flex-1 flex-col justify-center gap-4 py-12">
            <h1 className="text-2xl font-semibold">{copy.welcomeTitle}</h1>

            <p className="text-fg-muted">{copy.welcomeDescription}</p>

            <div className="mt-2 space-y-3">
              <p className="text-sm font-medium">Try asking:</p>

              <ul className="space-y-2 text-sm text-fg-muted">
                {copy.examples.map((example) => (
                  <li key={example}>{example}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {messages.map((message) => {
          if (message.author === "user") {
            return (
              <Message
                key={message.id}
                author="user"
                content={message.content}
                status={message.status}
                onEdit={message.status === "sent" ? () => handleEdit(message.id) : undefined}
              />
            );
          }

          return (
            <div key={message.id} className="space-y-4">
              {message.steps && message.steps.length > 0 && !message.cached && (
                <details
                  className="rounded-lg border border-line p-4"
                  open={variant === "agent" || message.outcome !== "answered"}
                >
                  <summary className="cursor-pointer text-sm font-medium">Processing steps</summary>

                  <div className="mt-4">
                    <StepList steps={message.steps} aria-label="AI response processing steps" />
                  </div>
                </details>
              )}

              <Message
                author="assistant"
                content={message.content}
                status={message.status}
                waitingLabel={
                  isWakingUp ? "Waking up the server..." : (currentStepLabel ?? "Thinking...")
                }
                errorMessage={message.errorMessage}
                onRetry={() => handleRetry(message.id)}
              />

              {message.cached && <p className="text-xs text-fg-muted">Answered from cache</p>}

              {message.outcome === "answered" && message.sources && message.sources.length > 0 && (
                <details className="rounded-lg border border-line p-4">
                  <summary className="cursor-pointer text-sm font-medium">
                    Sources ({message.sources.length})
                  </summary>

                  <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-fg-muted">
                    {message.sources.map((source, index, sources) => {
                      const occurrence = sources
                        .slice(0, index)
                        .filter((item) => item === source).length;

                      return <li key={`${message.id}-source-${source}-${occurrence}`}>{source}</li>;
                    })}
                  </ol>
                </details>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-2">
        {editingMessageId !== null && (
          <div className="flex items-center justify-between">
            <p className="text-sm text-fg-muted">Editing your message</p>

            <Button variant="ghost" size="sm" onClick={handleCancelEdit}>
              Cancel
            </Button>
          </div>
        )}

        <Composer
          value={draft}
          onValueChange={setDraft}
          status={chatStatus}
          onSubmit={handleSubmit}
          onStop={handleStop}
          placeholder={copy.placeholder}
        />
      </div>
    </div>
  );
}
