import type { StepListStep } from "@frost/ui";
import type { StepEvent } from "./stream-events";

export type StepTermination = "done" | "error" | "stopped" | "interrupted";

const PIPELINE_STEPS: StepListStep[] = [
  {
    id: "retrieve",
    label: "Retrieve relevant information",
    status: "pending",
  },
  {
    id: "check_question",
    label: "Check question relevance",
    status: "pending",
  },
  {
    id: "generate",
    label: "Generate answer",
    status: "pending",
  },
  {
    id: "check_answer",
    label: "Verify answer",
    status: "pending",
  },
];

const STEP_LABELS: Record<string, string> = {
  retrieve: "Retrieve relevant information",
  check_question: "Check question relevance",
  generate: "Generate answer",
  check_answer: "Verify answer",
};

export function getStepLabel(id: string): string {
  return (
    STEP_LABELS[id] ??
    id.replace(/[_-]+/g, " ").replace(/\b\w/g, (character) => character.toUpperCase())
  );
}

function getStepDetail(event: StepEvent): string | undefined {
  if (event.passages !== undefined) {
    return `Searched ${event.passages} candidates`;
  }

  switch (event.reason) {
    case "off_topic":
      return "Question is outside the assistant's scope";

    case "injection":
      return "Request was blocked by the security guardrail";

    case "generation_error":
      return "The AI service couldn't generate a response";
  }

  if (event.id === "check_answer" && event.status === "completed" && event.outcome === "rejected") {
    return "Answer could not be verified against the available information";
  }

  return undefined;
}

function toStepListStep(event: StepEvent): StepListStep {
  const detail = getStepDetail(event);

  const common = {
    id: event.id,
    label: getStepLabel(event.id),
    ...(detail ? { detail } : {}),
  };

  if (event.status === "completed") {
    return {
      ...common,
      status: "completed",
      ...(event.outcome ? { outcome: event.outcome } : {}),
    };
  }

  return {
    ...common,
    status: event.status,
  };
}

/**
 * Applies a backend step event to the current step list.
 *
 * The known pipeline is initialised only when the first step event arrives.
 * Unknown steps are appended and retained.
 */
export function applyStepEvent(
  currentSteps: StepListStep[] | undefined,
  event: StepEvent,
): StepListStep[] {
  const steps = currentSteps ? [...currentSteps] : PIPELINE_STEPS.map((step) => ({ ...step }));

  const updatedStep = toStepListStep(event);
  const index = steps.findIndex((step) => step.id === event.id);

  if (index === -1) {
    return [...steps, updatedStep];
  }

  steps[index] = updatedStep;

  return steps;
}

/**
 * Finalizes unfinished steps when the stream terminates.
 *
 * Completed and already-failed steps are preserved.
 */
export function finalizeSteps(
  currentSteps: StepListStep[] | undefined,
  termination: StepTermination,
): StepListStep[] | undefined {
  if (!currentSteps) {
    return undefined;
  }

  return currentSteps.map((step): StepListStep => {
    if (step.status === "pending") {
      return {
        ...step,
        status: "skipped",
      };
    }

    if (step.status !== "started") {
      return step;
    }

    return {
      ...step,
      status: termination === "stopped" ? "stopped" : "failed",
    };
  });
}
