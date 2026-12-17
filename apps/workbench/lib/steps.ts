import type { StepListStep } from "@frost/ui";

export type StepTermination = "done" | "error" | "stopped" | "interrupted";

export function finalizeSteps(
  currentSteps: StepListStep[] | undefined,
  termination: StepTermination,
): StepListStep[] | undefined {
  if (!currentSteps) return undefined;
  return currentSteps.map((step): StepListStep => {
    if (step.status === "pending") return { ...step, status: "skipped" };
    if (step.status !== "started") return step;
    return { ...step, status: termination === "stopped" ? "stopped" : "failed" };
  });
}
