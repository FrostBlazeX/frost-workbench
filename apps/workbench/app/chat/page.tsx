import type { Metadata } from "next";
import { Chat } from "@/components/chat";

export const metadata: Metadata = {
  title: "RAG chat · Frost Workbench",
  description: "Ask questions and explore grounded RAG answers.",
};

export default function ChatPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Chat />
    </div>
  );
}
