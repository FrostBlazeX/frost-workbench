import type { StepListStep } from "@frost/ui";
import { describe, expect, it } from "vitest";
import { finalizeSteps } from "./steps";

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
