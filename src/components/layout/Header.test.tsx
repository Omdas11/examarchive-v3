import { render, screen } from "@testing-library/react";
import Header from "./Header";

describe("Header", () => {
  it("associates the desktop search input with an accessible label", () => {
    render(<Header showSearch={true} />);
    expect(
      screen.getByLabelText("Search papers and courses"),
    ).toBeInTheDocument();
  });
});

it("submits a named query to the paper archive without a search callback", () => {
  render(<Header showSearch />);
  const form = screen.getByRole("search");
  expect(form).toHaveAttribute("action", "/browse");
  expect(form).toHaveAttribute("method", "get");
  expect(screen.getByLabelText("Search papers and courses")).toHaveAttribute("name", "q");
  expect(screen.getByRole("button", { name: "Search papers" })).toHaveAttribute("type", "submit");
});
