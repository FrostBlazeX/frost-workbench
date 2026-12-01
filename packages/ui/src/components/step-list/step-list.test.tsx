import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StepList } from "./step-list";
import type { StepListStep } from "./step-list.types";

describe("StepList", () => {
  it.each([
    ["pending", "Not started"],
    ["started", "In progress"],
    ["failed", "Failed"],
    ["stopped", "Stopped"],
    ["skipped", "Skipped"],
  ] as const)("shows %s status text", (status, label) => {
    const step = {
      id: "step-1",
      label: "Example step",
      status,
    } as StepListStep;

    render(<StepList aria-label="Processing steps" steps={[step]} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it.each([
    [undefined, "Completed"],
    ["passed", "Passed"],
    ["rejected", "Rejected"],
  ] as const)("shows completed status with outcome %s", (outcome, label) => {
    const step: StepListStep = {
      id: "step-1",
      label: "Example step",
      status: "completed",
      ...(outcome !== undefined && { outcome }),
    };

    render(<StepList aria-label="Processing steps" steps={[step]} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("renders an ordered list with an accessible name", () => {
    render(<StepList aria-label="Question processing steps" steps={[]} />);

    expect(screen.getByRole("list", { name: "Question processing steps" })).toBeInTheDocument();
  });

  it("preserves the supplied step order", () => {
    const steps: StepListStep[] = [
      { id: "first", label: "First", status: "completed" },
      { id: "second", label: "Second", status: "started" },
      { id: "third", label: "Third", status: "pending" },
    ];

    render(<StepList aria-label="Processing steps" steps={steps} />);

    const list = screen.getByRole("list", { name: "Processing steps" });
    const items = within(list).getAllByRole("listitem");

    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("First");
    expect(items[1]).toHaveTextContent("Second");
    expect(items[2]).toHaveTextContent("Third");
  });

  it("renders detail text when supplied", () => {
    render(
      <StepList
        aria-label="Processing steps"
        steps={[
          {
            id: "retrieve",
            label: "Retrieve",
            status: "completed",
            detail: "Searched 30 candidates",
          },
        ]}
      />,
    );

    expect(screen.getByText("Searched 30 candidates")).toBeInTheDocument();
  });

  it("does not render a detail paragraph when detail is absent", () => {
    render(
      <StepList
        aria-label="Processing steps"
        steps={[
          {
            id: "retrieve",
            label: "Retrieve",
            status: "completed",
          },
        ]}
      />,
    );

    const item = screen.getByRole("listitem");

    expect(item).toHaveTextContent("Retrieve");
    expect(item).toHaveTextContent("Completed");
    expect(item.querySelectorAll("p")).toHaveLength(0);
  });

  it("marks all SVG icons as decorative", () => {
    render(
      <StepList
        aria-label="Processing steps"
        steps={[
          { id: "generate", label: "Generate", status: "started" },
          { id: "retrieve", label: "Retrieve", status: "completed" },
        ]}
      />,
    );

    const list = screen.getByRole("list", { name: "Processing steps" });
    const icons = list.querySelectorAll("svg");

    expect(icons.length).toBeGreaterThan(0);

    for (const icon of icons) {
      expect(icon).toHaveAttribute("aria-hidden", "true");
    }

    expect(within(list).getByText("In progress")).toBeInTheDocument();
  });

  it("accepts a custom className", () => {
    render(<StepList aria-label="Processing steps" steps={[]} className="custom-step-list" />);

    expect(screen.getByRole("list", { name: "Processing steps" })).toHaveClass("custom-step-list");
  });
});
