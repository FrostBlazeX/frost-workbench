import { render, screen } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { describe, expect, it, vi } from "vitest";
import { SiteNav } from "./site-nav";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(),
}));

const mockedUsePathname = vi.mocked(usePathname);

describe("SiteNav", () => {
  it.each([
    {
      pathname: "/agent",
      chat: null,
      agent: "page",
    },
    {
      pathname: "/chat",
      chat: "page",
      agent: null,
    },
    {
      pathname: "/",
      chat: null,
      agent: null,
    },
  ])("marks the correct link as current on $pathname", ({ pathname, chat, agent }) => {
    mockedUsePathname.mockReturnValue(pathname);

    render(<SiteNav />);

    const chatLink = screen.getByRole("link", { name: "Chat" });
    const agentLink = screen.getByRole("link", { name: "Agent" });

    expect(chatLink.getAttribute("aria-current")).toBe(chat);
    expect(agentLink.getAttribute("aria-current")).toBe(agent);
  });
});
