import { render, screen } from "@testing-library/react";
import React from "react";
import AboutPage from "./page";

jest.mock("next/link", () => {
  return function MockLink({
    children,
    href,
    ...rest
  }: React.ComponentProps<"a">) {
    return React.createElement("a", { href, ...rest }, children as React.ReactNode);
  };
});

jest.mock("@/lib/auth-cf", () => ({
  getServerUser: jest.fn().mockResolvedValue(null),
}));

jest.mock("@/components/layout/MainLayout", () => {
  return function MockMainLayout({
    children,
  }: {
    children: React.ReactNode;
  }) {
    return React.createElement("div", { "data-testid": "main-layout" }, children);
  };
});

jest.mock("@/lib/d1", () => ({
  getHomepageStatsD1: jest.fn().mockResolvedValue({
    papersTotal: 712, syllabusTotal: 518, usersTotal: 126,
  }),
}));

it("uses shared archive counts and explains current progression", async () => {
  render(await AboutPage());
  expect(screen.getByText("712")).toBeInTheDocument();
  expect(screen.getByText("518")).toBeInTheDocument();
  expect(screen.getByText("Registered accounts").parentElement).toHaveTextContent("126");
  expect(screen.getByText("XP & Progression")).toBeInTheDocument();
  expect(screen.getByText("Community Roles")).toBeInTheDocument();
});
