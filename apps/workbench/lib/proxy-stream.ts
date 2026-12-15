const MAX_QUESTION_LENGTH = 2_000;
const REQUEST_TIMEOUT_MS = 90_000;

function errorResponse(message: string, status: number) {
  return Response.json({ error: { message } }, { status });
}

export async function readQuestion(
  request: Request,
): Promise<{ question: string } | { error: Response }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { error: errorResponse("Invalid request body.", 400) };
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("question" in body) ||
    typeof body.question !== "string"
  ) {
    return {
      error: errorResponse("Please provide a question between 1 and 2,000 characters.", 400),
    };
  }
  const question = body.question.trim();
  if (!question || question.length > MAX_QUESTION_LENGTH) {
    return {
      error: errorResponse("Please provide a question between 1 and 2,000 characters.", 400),
    };
  }
  return { question };
}

type ProxyConfig = {
  name: string;
  backendUrl: string | undefined;
  apiKey: string | undefined;
  path: string;
  question: string;
  requestSignal: AbortSignal;
};

export async function proxyStream({
  name,
  backendUrl,
  apiKey,
  path,
  question,
  requestSignal,
}: ProxyConfig): Promise<Response> {
  if (!backendUrl || !apiKey) {
    console.error(`[${name}] config error:`, !backendUrl ? "URL missing" : "key missing");
    return errorResponse("Something went wrong on our end. Please try again later.", 500);
  }

  let url: URL;
  try {
    url = new URL(path, backendUrl);
    url.searchParams.set("q", question);
  } catch (error) {
    console.error(`[${name}] invalid backend URL configuration:`, error);
    return errorResponse("Something went wrong on our end. Please try again later.", 500);
  }

  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), REQUEST_TIMEOUT_MS);
  const signal = AbortSignal.any([requestSignal, timeoutController.signal]);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { "X-API-Key": apiKey, Accept: "text/event-stream" },
      signal,
      cache: "no-store",
    });

    if (response.status === 401) {
      console.error(`[${name}] authentication failed.`);
      return errorResponse("Something went wrong on our end. Please try again later.", 502);
    }
    if (response.status === 429) {
      return errorResponse("Our AI service is temporarily busy. Please try again shortly.", 429);
    }
    if (!response.ok || !response.body) {
      console.error(`[${name}] backend returned HTTP ${response.status}.`);
      return errorResponse("Our AI service is temporarily unavailable. Please try again.", 502);
    }

    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    if (requestSignal.aborted) return new Response(null, { status: 499 });
    if (timeoutController.signal.aborted) {
      console.error(`[${name}] request timed out after 90 seconds.`);
      return errorResponse("The request took too long. Please try again.", 504);
    }
    console.error(`[${name}] streaming request failed:`, error);
    return errorResponse("Unable to connect to our AI service. Please try again shortly.", 503);
  } finally {
    clearTimeout(timeoutId);
  }
}
