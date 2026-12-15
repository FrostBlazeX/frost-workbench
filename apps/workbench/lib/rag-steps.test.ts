// @vitest-environment node

import type { StepListStep } from "@frost/ui";
import { describe, expect, it } from "vitest";
import { applyStepEvent, finalizeSteps } from "./rag-steps";
import type { StepEvent } from "./stream-events";

const pipelineIds = ["retrieve", "check_question", "generate", "check_answer"];

function getStep(steps: StepListStep[], id: string): StepListStep {
  const step = steps.find((item) => item.id === id);

  if (!step) {
    throw new Error(`Expected step "${id}" to exist.`);
  }

  return step;
}

function createPipeline(): StepListStep[] {
  return [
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
}

describe("applyStepEvent", () => {
  it("initializes the known pipeline on the first event", () => {
    const result = applyStepEvent(undefined, {
      type: "step",
      id: "retrieve",
      status: "started",
    });

    expect(result.map((step) => step.id)).toEqual(pipelineIds);
    expect(result[0]).toMatchObject({
      id: "retrieve",
      status: "started",
    });
    expect(result.slice(1).every((step) => step.status === "pending")).toBe(true);
  });

  it("does not initialize steps before receiving an event", () => {
    expect(finalizeSteps(undefined, "done")).toBeUndefined();
  });

  it("does not mutate the existing steps", () => {
    const current = createPipeline();
    const original = structuredClone(current);

    applyStepEvent(current, {
      type: "step",
      id: "retrieve",
      status: "started",
    });

    expect(current).toEqual(original);
  });

  it("updates a completed step with its outcome", () => {
    const result = applyStepEvent(createPipeline(), {
      type: "step",
      id: "check_question",
      status: "completed",
      outcome: "passed",
    });

    expect(result[1]).toMatchObject({
      id: "check_question",
      status: "completed",
      outcome: "passed",
    });
  });

  it("includes the retrieval candidate count", () => {
    const result = applyStepEvent(undefined, {
      type: "step",
      id: "retrieve",
      status: "completed",
      passages: 30,
    });

    expect(getStep(result, "retrieve").detail).toBe("Searched 30 candidates");
  });

  it.each([
    ["off_topic", "Question is outside the assistant's scope"],
    ["injection", "Request was blocked by the security guardrail"],
  ])("maps the %s reason to readable detail", (reason, detail) => {
    const result = applyStepEvent(createPipeline(), {
      type: "step",
      id: "check_question",
      status: "completed",
      outcome: "rejected",
      reason,
    });

    expect(getStep(result, "check_question").detail).toBe(detail);
  });

  it("maps generation errors to readable detail", () => {
    const result = applyStepEvent(createPipeline(), {
      type: "step",
      id: "generate",
      status: "failed",
      reason: "generation_error",
    });

    expect(result[2]).toMatchObject({
      status: "failed",
      detail: "The AI service couldn't generate a response",
    });
  });

  it("provides a generic detail for rejected grounding checks", () => {
    const result = applyStepEvent(createPipeline(), {
      type: "step",
      id: "check_answer",
      status: "completed",
      outcome: "rejected",
    });

    expect(getStep(result, "check_answer").detail).toBe(
      "Answer could not be verified against the available information",
    );
  });

  it("does not expose unknown reason codes", () => {
    const result = applyStepEvent(createPipeline(), {
      type: "step",
      id: "check_question",
      status: "completed",
      outcome: "rejected",
      reason: "some_internal_error",
    });

    expect(getStep(result, "check_question").detail).toBeUndefined();
  });

  it("appends unknown steps instead of dropping them", () => {
    const result = applyStepEvent(createPipeline(), {
      type: "step",
      id: "future_step",
      status: "started",
    });

    expect(result).toHaveLength(5);
    expect(result[4]).toEqual({
      id: "future_step",
      label: "Future Step",
      status: "started",
    });
  });

  it("updates an existing unknown step without duplicating it", () => {
    const started: StepEvent = {
      type: "step",
      id: "future_step",
      status: "started",
    };

    const completed: StepEvent = {
      type: "step",
      id: "future_step",
      status: "completed",
    };

    const first = applyStepEvent(undefined, started);
    const result = applyStepEvent(first, completed);

    expect(result.filter((step) => step.id === "future_step")).toHaveLength(1);
    expect(getStep(result, "future_step").status).toBe("completed");
  });
});

describe("finalizeSteps", () => {
  it.each([
    ["done", "failed"],
    ["error", "failed"],
    ["interrupted", "failed"],
    ["stopped", "stopped"],
  ] as const)(
    "marks a started step as %s when termination is %s",
    (termination, expectedStatus) => {
      const steps = createPipeline().map((step, index) =>
        index === 1 ? { ...step, status: "started" as const } : step,
      );

      const result = finalizeSteps(steps, termination);

      expect(result && getStep(result, "check_question").status).toBe(expectedStatus);
    },
  );

  it.each(["done", "error", "stopped", "interrupted"] as const)(
    "skips pending steps when termination is %s",
    (termination) => {
      const result = finalizeSteps(createPipeline(), termination);

      expect(result?.every((step) => step.status === "skipped")).toBe(true);
    },
  );

  it("preserves completed steps", () => {
    const steps = createPipeline().map((step, index) =>
      index === 0
        ? {
            ...step,
            status: "completed" as const,
            outcome: "passed" as const,
          }
        : step,
    );

    const result = finalizeSteps(steps, "error");

    expect(result?.[0]).toEqual({
      id: "retrieve",
      label: "Retrieve relevant information",
      status: "completed",
      outcome: "passed",
    });
  });

  it("preserves already-failed steps", () => {
    const steps = createPipeline().map((step, index) =>
      index === 1 ? { ...step, status: "failed" as const } : step,
    );

    const result = finalizeSteps(steps, "stopped");

    expect(result && getStep(result, "check_question").status).toBe("failed");
  });

  it("preserves completed and failed steps while finalizing unfinished ones", () => {
    const steps = createPipeline().map((step, index) => {
      if (index === 0) {
        return {
          ...step,
          status: "completed" as const,
          outcome: "passed" as const,
        };
      }

      if (index === 1) {
        return { ...step, status: "started" as const };
      }

      if (index === 2) {
        return { ...step, status: "failed" as const };
      }

      return step;
    });

    const result = finalizeSteps(steps, "interrupted");

    expect(result?.map((step) => step.status)).toEqual([
      "completed",
      "failed",
      "failed",
      "skipped",
    ]);
  });

  it("does not mutate the existing steps", () => {
    const steps = createPipeline();
    const original = structuredClone(steps);

    finalizeSteps(steps, "done");

    expect(steps).toEqual(original);
  });
});
