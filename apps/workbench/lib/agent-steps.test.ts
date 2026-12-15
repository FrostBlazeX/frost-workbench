import type { StepListStep } from "@frost/ui";
import { describe, expect, it } from "vitest";
import { applyStepEvent, finalizeSteps, getStepLabel } from "./agent-steps";
import type { StepEvent } from "./stream-events";

function step(fields: Omit<StepEvent, "type">): StepEvent {
  return { type: "step", ...fields };
}

describe("getStepLabel", () => {
  it("maps known agent step ids to labels", () => {
    expect(getStepLabel("plan")).toBe("Plan the approach");
    expect(getStepLabel("retriever")).toBe("Retrieve from repositories");
    expect(getStepLabel("analyst")).toBe("Analyze repository");
    expect(getStepLabel("synthesize")).toBe("Compose the answer");
  });

  it("humanizes an unknown id", () => {
    expect(getStepLabel("some_unknown-step")).toBe("Some Unknown Step");
  });
});

describe("applyStepEvent", () => {
  it("adds a new row for a started step", () => {
    const steps = applyStepEvent(
      undefined,
      step({
        id: "retriever-1",
        agent: "retriever",
        status: "started",
        detail: "find the top repo",
      }),
    );
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({
      id: "retriever-1",
      label: "Retrieve from repositories",
      status: "started",
      detail: "find the top repo",
    });
  });

  it("skips route bookkeeping events (no row of their own)", () => {
    const steps = applyStepEvent(
      [],
      step({ id: "route", status: "completed", specialist: "retriever", why: "x" }),
    );
    expect(steps).toHaveLength(0);
  });

  it("updates a row in place by id, replacing the detail", () => {
    let steps = applyStepEvent(
      undefined,
      step({
        id: "retriever-1",
        agent: "retriever",
        status: "started",
        detail: "find the top repo",
      }),
    );
    steps = applyStepEvent(
      steps,
      step({
        id: "retriever-1",
        agent: "retriever",
        status: "completed",
        outcome: "passed",
        detail: "Business_Talks, 0 stars",
      }),
    );
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({
      status: "completed",
      outcome: "passed",
      detail: "Business_Talks, 0 stars",
    });
  });

  it("keeps repeated runs as distinct rows via unique ids (B1)", () => {
    let steps = applyStepEvent(
      undefined,
      step({ id: "retriever-1", agent: "retriever", status: "started" }),
    );
    steps = applyStepEvent(
      steps,
      step({ id: "retriever-1", agent: "retriever", status: "completed", outcome: "passed" }),
    );
    steps = applyStepEvent(
      steps,
      step({ id: "retriever-2", agent: "retriever", status: "started" }),
    );
    steps = applyStepEvent(
      steps,
      step({ id: "retriever-2", agent: "retriever", status: "completed", outcome: "passed" }),
    );
    expect(steps.map((s) => s.id)).toEqual(["retriever-1", "retriever-2"]);
    expect(steps.every((s) => s.label === "Retrieve from repositories")).toBe(true);
  });

  it("folds tool names into the detail (B4)", () => {
    const steps = applyStepEvent(
      undefined,
      step({
        id: "retriever-1",
        agent: "retriever",
        status: "completed",
        outcome: "passed",
        detail: "18 repositories",
        tools: ["find_repos", "count_repos"],
      }),
    );
    expect(steps[0]?.detail).toBe("18 repositories · used find_repos, count_repos");
  });

  it("labels a per-run id from its agent field", () => {
    const steps = applyStepEvent(
      undefined,
      step({ id: "analyst-1", agent: "analyst", status: "started" }),
    );
    expect(steps[0]?.label).toBe("Analyze repository");
  });
});

describe("finalizeSteps", () => {
  it("skips pending, fails still-running, leaves completed", () => {
    const steps: StepListStep[] = [
      { id: "a", label: "A", status: "completed", outcome: "passed" },
      { id: "b", label: "B", status: "started" },
      { id: "c", label: "C", status: "pending" },
    ];
    const out = finalizeSteps(steps, "done");
    expect(out?.map((s) => s.status)).toEqual(["completed", "failed", "skipped"]);
  });

  it("marks a running step stopped when the run was stopped", () => {
    const out = finalizeSteps([{ id: "b", label: "B", status: "started" }], "stopped");
    expect(out?.[0]?.status).toBe("stopped");
  });

  it("returns undefined when there are no steps", () => {
    expect(finalizeSteps(undefined, "done")).toBeUndefined();
  });
});
