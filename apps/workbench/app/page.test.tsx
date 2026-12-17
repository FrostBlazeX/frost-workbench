import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HomePage from "./page";

describe("HomePage", () => {
  it("renders exactly three view cards", () => {
    render(<HomePage />);

    const headings = screen.getAllByRole("heading", {
      level: 3,
    });

    expect(headings).toHaveLength(3);
  });

  it("renders Chat and Agent as links to their respective pages", () => {
    render(<HomePage />);

    const chatCard = screen.getByRole("heading", { name: "Chat" }).closest("a");

    const agentCard = screen.getByRole("heading", { name: "Agent" }).closest("a");

    expect(chatCard).toHaveAttribute("href", "/chat");
    expect(agentCard).toHaveAttribute("href", "/agent");
  });

  it("does not render Evals as a link", () => {
    render(<HomePage />);

    expect(screen.queryByRole("link", { name: /evals/i })).not.toBeInTheDocument();
  });
});
