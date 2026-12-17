import { Button } from "@frost/ui";
import Link from "next/link";

const views = [
  {
    name: "Chat",
    href: "/chat",
    detail: "Ask the RAG app questions and explore the sources behind its answers.",
    status: "Live",
  },
  {
    name: "Agent",
    href: "/agent",
    detail:
      "Watch a supervisor coordinate specialist agents as they use GitHub tools to complete tasks.",
    status: "Live",
  },
  {
    name: "Evals",
    detail: "Browse Promptfoo runs, filter failures and compare prompt versions.",
    status: "Weeks 8–10",
  },
];

function ViewCardContent({
  name,
  detail,
  status,
  live,
}: {
  name: string;
  detail: string;
  status: string;
  live: boolean;
}) {
  return (
    <>
      <h3 className="font-medium">{name}</h3>
      <p className="mt-1 text-sm text-fg-muted">{detail}</p>
      <p className={`mt-4 text-xs font-semibold ${live ? "text-accent" : "text-fg-muted"}`}>
        {status}
      </p>
    </>
  );
}

export default function HomePage() {
  return (
    <div className="space-y-10">
      <section className="max-w-2xl space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          One place to talk to your AI apps and see what they're doing.
        </h1>

        <p className="text-fg-muted text-pretty">
          Explore two live views built on Frost UI: a RAG-powered chat application and a tool-using
          agent with a supervisor and specialist agents.
        </p>

        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/chat">Start a chat</Link>
          </Button>

          <Button asChild variant="secondary">
            <Link href="/agent">Ask the agent</Link>
          </Button>

          <Button asChild variant="secondary">
            <a href="https://github.com/FrostBlazeX/frost-workbench">View the code</a>
          </Button>
        </div>

        <p className="text-xs text-fg-muted">
          The first question can take up to a minute while the server wakes up.
        </p>
      </section>

      <section aria-labelledby="views-heading" className="space-y-4">
        <h2 id="views-heading" className="text-sm font-medium text-fg-muted">
          Explore the workbench
        </h2>

        <ul className="grid gap-4 sm:grid-cols-3">
          {views.map((view) => {
            return (
              <li key={view.name}>
                {view.href ? (
                  <Link
                    href={view.href}
                    className="block h-full rounded-lg border border-line bg-surface p-5 transition-colors hover:border-fg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                  >
                    <ViewCardContent
                      name={view.name}
                      detail={view.detail}
                      status={view.status}
                      live={Boolean(view.href)}
                    />
                  </Link>
                ) : (
                  <div className="h-full rounded-lg border border-line bg-surface p-5">
                    <ViewCardContent
                      name={view.name}
                      detail={view.detail}
                      status={view.status}
                      live={Boolean(view.href)}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
