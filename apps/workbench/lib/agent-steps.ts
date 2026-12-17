import type { StepListStep } from "@frost/ui";
import type { StepEvent } from "./stream-events";

const STEP_LABELS: Record<string, string> = {
  check_question: "Check your question",
  retriever: "Retrieve from repositories",
  analyst: "Analyze repository",
};

export function getStepLabel(id: string): string {
  return STEP_LABELS[id] ?? id.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function getStepDetail(event: StepEvent): string | undefined {
  const base =
    typeof event.detail === "string" && event.detail.length > 0 ? event.detail : undefined;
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

/** Dynamic agent timeline: rows are created as they arrive, updated in place by id. */
export function applyStepEvent(
  currentSteps: StepListStep[] | undefined,
  event: StepEvent,
): StepListStep[] {
  const steps = currentSteps ? [...currentSteps] : [];

  const updated = toStepListStep(event);
  const index = steps.findIndex((step) => step.id === event.id);
  if (index === -1) return [...steps, updated];

  const existing = steps[index];
  if (!existing) return [...steps, updated];

  steps[index] = { ...existing, ...updated, detail: updated.detail ?? existing.detail };
  return steps;
}
