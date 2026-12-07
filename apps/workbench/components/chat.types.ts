import type { MessageProps, StepListStep } from "@frost/ui";

export type AskOutcome = "answered" | "rejected" | "degraded";

export type MessageItem = MessageProps & {
  id: string;
  replyTo?: string;
  steps?: StepListStep[];
  sources?: string[];
  outcome?: AskOutcome;
  cached?: boolean;
};
