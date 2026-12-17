import type { Metadata } from "next";
import { Chat } from "@/components/chat";

export const metadata: Metadata = {
  title: "Agent runs · Frost Workbench",
  description: "Explore supervisor-led agent runs and specialist tools.",
};

export default function AgentPage() {
  return <Chat variant="agent" />;
}
