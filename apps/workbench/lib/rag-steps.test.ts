// @vitest-environment node
import type { StepListStep } from "@frost/ui";
import { describe, expect, it } from "vitest";
import { applyStepEvent } from "./rag-steps";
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
