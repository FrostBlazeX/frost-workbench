import type { StepListStep } from "@frost/ui";
import { describe, expect, it } from "vitest";
import { finalizeSteps, type StepTermination } from "./steps";

const pipeline = (): StepListStep[] => [
  { id: "a", label: "A", status: "completed", outcome: "passed" },
  { id: "b", label: "B", status: "failed" },
  { id: "c", label: "C", status: "started" },
  { id: "d", label: "D", status: "pending" },
];

describe("finalizeSteps", () => {
  it("returns undefined when there are no steps", () => {
    expect(finalizeSteps(undefined, "done")).toBeUndefined();
  });

  it.each(["done", "error", "interrupted"] as StepTermination[])(
    "under %s: fails the running step, skips pending, leaves the rest",
    (termination) => {
      const out = finalizeSteps(pipeline(), termination);
      expect(out?.map((s) => s.status)).toEqual(["completed", "failed", "failed", "skipped"]);
    },
  );

  it("under stopped: marks the running step stopped, skips pending, leaves the rest", () => {
    const out = finalizeSteps(pipeline(), "stopped");
    expect(out?.map((s) => s.status)).toEqual(["completed", "failed", "stopped", "skipped"]);
  });

  it("keeps an already-failed step failed under stopped (does not overwrite)", () => {
    const out = finalizeSteps([{ id: "b", label: "B", status: "failed" }], "stopped");
    expect(out?.[0]?.status).toBe("failed");
  });

  it("does not mutate the input array or its steps", () => {
    const input = pipeline();
    const snapshot = input.map((s) => ({ ...s }));
    finalizeSteps(input, "stopped");
    expect(input).toEqual(snapshot);
  });
});
