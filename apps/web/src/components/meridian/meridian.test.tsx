import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Banner, HashText, MockOutline, StatusBadge, shortHash } from "./index";

describe("StatusBadge", () => {
  it("always shows a word, not just a colour", () => {
    render(<StatusBadge kind="flag">Possible screen replay</StatusBadge>);
    expect(screen.getByText("Possible screen replay")).toBeInTheDocument();
  });

  it("uses the default word for each status", () => {
    render(<StatusBadge kind="duress" />);
    expect(screen.getByText("Duress")).toBeInTheDocument();
  });

  it("hides its icon from screen readers", () => {
    const { container } = render(<StatusBadge kind="pass" />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("HashText", () => {
  const hash = "9f3c51e20b7a" + "0".repeat(40) + "44d1a71e2b3c";

  it("shortens for display but copies the full value", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    render(<HashText label="Chain head" value={hash} />);
    expect(screen.getByText(shortHash(hash))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy Chain head" }));
    expect(writeText).toHaveBeenCalledWith(hash);
    expect(await screen.findByRole("button", { name: "Chain head copied" })).toBeInTheDocument();
  });

  it("groups characters in fours", () => {
    expect(shortHash("abcdefgh", 0)).toBe("abcd efgh");
  });
});

describe("Banner and MockOutline", () => {
  it("errors interrupt screen readers, offline notices don't", () => {
    render(
      <>
        <Banner tone="error">Upload failed</Banner>
        <Banner tone="offline">No signal</Banner>
      </>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Upload failed");
    expect(screen.getByRole("status")).toHaveTextContent("No signal");
  });

  it("labels mocked panels and leaves real ones alone", () => {
    const { rerender } = render(
      <MockOutline mocked>
        <p>Incidents</p>
      </MockOutline>,
    );
    expect(screen.getByText("Mock data")).toBeInTheDocument();
    rerender(
      <MockOutline mocked={false}>
        <p>Incidents</p>
      </MockOutline>,
    );
    expect(screen.queryByText("Mock data")).not.toBeInTheDocument();
  });
});
