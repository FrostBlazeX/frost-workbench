import type { StepListStep } from "@frost/ui";
import type { StepEvent } from "./stream-events";

export type StepTermination = "done" | "error" | "stopped" | "interrupted";

const STEP_LABELS: Record<string, string> = {
  plan: "Plan the approach",
  retriever: "Retrieve from repositories",
  analyst: "Analyze repository",
  synthesize: "Compose the answer",
};

export function getStepLabel(id: string): string {
  return STEP_LABELS[id] ?? id.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function getStepDetail(event: StepEvent): string | undefined {
  const base =
    typeof event.detail === "string" && event.detail.length > 0
      ? event.detail
      : event.reason || undefined;
  if (event.tools && event.tools.length > 0) {
    const toolsLabel = `used ${event.tools.join(", ")}`;
    return base ? `${base} · ${toolsLabel}` : toolsLabel;
  }
  return base;
}

function toStepListStep(event: StepEvent): StepListStep {
  const detail = getStepDetail(event);
  const common = {
    id: event.id,
    label: getStepLabel(event.agent ?? event.id),
    ...(detail ? { detail } : {}),
  };
  if (event.status === "completed") {
    return { ...common, status: "completed", ...(event.outcome ? { outcome: event.outcome } : {}) };
  }
  return { ...common, status: event.status };
}

/** Dynamic agent timeline: rows are created as they arrive, updated in place by id.
 *  The "route" bookkeeping event carries no row of its own. */
export function applyStepEvent(
  currentSteps: StepListStep[] | undefined,
  event: StepEvent,
): StepListStep[] {
  const steps = currentSteps ? [...currentSteps] : [];
  if (event.id === "route") return steps;

  const updated = toStepListStep(event);
  const index = steps.findIndex((step) => step.id === event.id);
  if (index === -1) return [...steps, updated];

  const existing = steps[index];
  if (!existing) return [...steps, updated];

  steps[index] = { ...existing, ...updated, detail: updated.detail ?? existing.detail };
  return steps;
}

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
