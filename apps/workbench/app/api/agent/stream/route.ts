import { proxyStream, readQuestion } from "@/lib/proxy-stream";

export const maxDuration = 100;

export async function POST(request: Request) {
  const parsed = await readQuestion(request);
  if ("error" in parsed) return parsed.error;

  return proxyStream({
    name: "agent",
    backendUrl: process.env.AGENT_API_URL,
    apiKey: process.env.AGENT_API_KEY,
    path: "/agent/graph/stream",
    question: parsed.question,
    requestSignal: request.signal,
  });
}
