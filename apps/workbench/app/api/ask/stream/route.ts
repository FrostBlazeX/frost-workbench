import { proxyStream, readQuestion } from "@/lib/proxy-stream";

export const maxDuration = 100;

export async function POST(request: Request) {
  const parsed = await readQuestion(request);
  if ("error" in parsed) return parsed.error;

  return proxyStream({
    name: "RAG",
    backendUrl: process.env.RAG_API_URL,
    apiKey: process.env.RAG_API_KEY,
    path: "/ask/stream",
    question: parsed.question,
    requestSignal: request.signal,
  });
}
