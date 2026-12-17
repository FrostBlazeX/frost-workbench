import { describe, expect, it } from "vitest";
import { applyStepEvent, getStepLabel } from "./agent-steps";
import type { StepEvent } from "./stream-events";

function step(fields: Omit<StepEvent, "type">): StepEvent {
  return { type: "step", ...fields };
}

describe("getStepLabel", () => {
  it("maps known agent step ids to labels", () => {
    expect(getStepLabel("check_question")).toBe("Check your question");
    expect(getStepLabel("retriever")).toBe("Retrieve from repositories");
    expect(getStepLabel("analyst")).toBe("Analyze repository");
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

  it("keeps the earlier detail when a later update has none (detail)", () => {
    let steps = applyStepEvent(
      undefined,
      step({ id: "retriever-1", agent: "retriever", status: "started", detail: "finding repos" }),
    );
    steps = applyStepEvent(
      steps,
      step({ id: "retriever-1", agent: "retriever", status: "completed", outcome: "passed" }),
    );
    expect(steps[0]).toMatchObject({
      id: "retriever-1",
      status: "completed",
      outcome: "passed",
      detail: "finding repos",
    });
  });
});
