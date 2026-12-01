import type { Meta, StoryObj } from "@storybook/react-vite";
import { StepList } from "./step-list";

const meta = {
  title: "Components/StepList",
  component: StepList,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
  },
} satisfies Meta<typeof StepList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const MixedStates: Story = {
  args: {
    "aria-label": "Processing steps",
    steps: [
      {
        id: "retrieve",
        label: "Retrieve",
        status: "completed",
        detail: "Searched 30 candidates",
      },
      {
        id: "check-question",
        label: "Check question",
        status: "completed",
        outcome: "passed",
      },
      {
        id: "generate",
        label: "Generate",
        status: "started",
      },
      {
        id: "check-answer",
        label: "Check answer",
        status: "pending",
      },
    ],
  },
};

export const AllStatuses: Story = {
  args: {
    "aria-label": "Example workflow",
    steps: [
      { id: "1", label: "Pending step", status: "pending" },
      { id: "2", label: "Running step", status: "started" },
      { id: "3", label: "Completed step", status: "completed" },
      {
        id: "4",
        label: "Passed check",
        status: "completed",
        outcome: "passed",
      },
      {
        id: "5",
        label: "Rejected check",
        status: "completed",
        outcome: "rejected",
      },
      { id: "6", label: "Failed step", status: "failed" },
      { id: "7", label: "Stopped step", status: "stopped" },
      { id: "8", label: "Skipped step", status: "skipped" },
    ],
  },
};

export const RejectedQuestion: Story = {
  args: {
    "aria-label": "Question processing steps",
    steps: [
      {
        id: "retrieve",
        label: "Retrieve",
        status: "completed",
        detail: "Searched 30 candidates",
      },
      {
        id: "check-question",
        label: "Check question",
        status: "completed",
        outcome: "rejected",
        detail: "The question was outside the supported topic.",
      },
      { id: "generate", label: "Generate", status: "skipped" },
      { id: "check-answer", label: "Check answer", status: "skipped" },
    ],
  },
};

export const GenerationStopped: Story = {
  args: {
    "aria-label": "Question processing steps",
    steps: [
      {
        id: "retrieve",
        label: "Retrieve",
        status: "completed",
        detail: "Searched 30 candidates",
      },
      {
        id: "check-question",
        label: "Check question",
        status: "completed",
        outcome: "passed",
      },
      {
        id: "generate",
        label: "Generate",
        status: "stopped",
      },
      { id: "check-answer", label: "Check answer", status: "skipped" },
    ],
  },
};
