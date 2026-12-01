import type { ComponentProps } from "react";

/**
 * Each step ID must be unique within a StepList instance.
 * IDs are used as React keys, including for repeated tool calls.
 */
export type StepListStep =
  | {
      id: string;
      label: string;
      status: "pending" | "started" | "failed" | "skipped" | "stopped";
      detail?: string;
    }
  | {
      id: string;
      label: string;
      status: "completed";
      outcome?: "passed" | "rejected";
      detail?: string;
    };

export type StepListStatus = StepListStep["status"];

export type StepListProps = Omit<ComponentProps<"ol">, "children" | "aria-label"> & {
  steps: StepListStep[];
  "aria-label": string;
};
