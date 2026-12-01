import { cn } from "../../lib/cn";
import type { StepListProps, StepListStep } from "./step-list.types";

type StatusIconName =
  | "pending"
  | "loading"
  | "success"
  | "rejected"
  | "failed"
  | "stopped"
  | "skipped";

type StatusConfig = {
  label: string;
  icon: StatusIconName;
  className: string;
};

function getStatus(step: StepListStep): StatusConfig {
  switch (step.status) {
    case "pending":
      return {
        label: "Not started",
        icon: "pending",
        className: "text-fg-muted",
      };

    case "started":
      return {
        label: "In progress",
        icon: "loading",
        className: "text-accent",
      };

    case "completed":
      if (step.outcome === "rejected") {
        return {
          label: "Rejected",
          icon: "rejected",
          className: "text-warning",
        };
      }

      if (step.outcome === "passed") {
        return {
          label: "Passed",
          icon: "success",
          className: "text-success",
        };
      }

      return {
        label: "Completed",
        icon: "success",
        className: "text-success",
      };

    case "failed":
      return {
        label: "Failed",
        icon: "failed",
        className: "text-danger",
      };

    case "stopped":
      return {
        label: "Stopped",
        icon: "stopped",
        className: "text-fg-muted",
      };

    case "skipped":
      return {
        label: "Skipped",
        icon: "skipped",
        className: "text-fg-muted",
      };
  }
}

function StatusIcon({ icon }: { icon: StatusIconName }) {
  const commonProps = {
    className: "size-4 shrink-0",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  switch (icon) {
    case "loading":
      return (
        <svg
          {...commonProps}
          className="size-4 shrink-0 motion-safe:animate-spin"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="12" cy="12" r="9" opacity=".25" />
          <path d="M21 12a9 9 0 0 0-9-9" />
        </svg>
      );

    case "success":
      return (
        <svg {...commonProps} aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="9" />
          <path d="m8 12 3 3 5-6" />
        </svg>
      );

    case "rejected":
      return (
        <svg {...commonProps} aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v5m0 3h.01" />
        </svg>
      );

    case "failed":
      return (
        <svg {...commonProps} aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="9" />
          <path d="m9 9 6 6m0-6-6 6" />
        </svg>
      );

    case "stopped":
    case "skipped":
      return (
        <svg {...commonProps} aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="9" />
          <path d="M9 12h6" />
        </svg>
      );

    case "pending":
      return (
        <svg {...commonProps} aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="9" />
        </svg>
      );
  }
}

function StepList({ steps, "aria-label": ariaLabel, className, ...props }: StepListProps) {
  return (
    <ol aria-label={ariaLabel} className={cn("space-y-3", className)} {...props}>
      {steps.map((step) => {
        const status = getStatus(step);

        return (
          <li key={step.id} className="flex items-start gap-3">
            <span className={cn("mt-0.5", status.className)}>
              <StatusIcon icon={status.icon} />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span>{step.label}</span>
                <span className="sr-only">: </span>
                <span className={cn("text-xs", status.className)}>{status.label}</span>
              </div>

              {step.detail && <p className="mt-1 text-sm text-fg-muted">{step.detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export { StepList };
