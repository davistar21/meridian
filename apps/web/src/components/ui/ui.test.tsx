import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  Banner,
  Button,
  HashText,
  MockOutline,
  SelectField,
  StatusBadge,
  TextField,
  shortHash,
} from "./index";

describe("Button", () => {
  it("is a plain button by default, so it never submits a form by accident", () => {
    render(<Button>Send report</Button>);
    expect(screen.getByRole("button", { name: "Send report" })).toHaveAttribute("type", "button");
  });

  it("announces loading and ignores clicks while busy, but stays focusable", async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Send report
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Send report" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("fields", () => {
  it("label is always attached to the control", () => {
    render(<TextField label="Enrolment code" />);
    expect(screen.getByLabelText("Enrolment code")).toBeInTheDocument();
  });

  it("errors are announced with the field", () => {
    render(
      <TextField label="Enrolment code" hint="From your officer" error="That code has expired" />,
    );
    const input = screen.getByLabelText("Enrolment code");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("From your officer That code has expired");
  });

  it("select fields work the same way", () => {
    render(
      <SelectField label="Ward">
        <option>Demo Ward 3</option>
      </SelectField>,
    );
    expect(screen.getByLabelText("Ward")).toHaveDisplayValue("Demo Ward 3");
  });
});

describe("StatusBadge", () => {
  it("always shows a word, not just a colour", () => {
    render(<StatusBadge kind="flag">Possible screen replay</StatusBadge>);
    expect(screen.getByText("Possible screen replay")).toBeInTheDocument();
  });

  it("uses the default word for each status", () => {
    render(<StatusBadge kind="duress" />);
    expect(screen.getByText("Duress")).toBeInTheDocument();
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
  it("errors interrupt screen readers, info doesn't", () => {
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
