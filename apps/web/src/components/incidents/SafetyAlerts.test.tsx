import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/endpoints";
import { SafetyAlerts } from "./SafetyAlerts";

const alert = {
  id: "00000000-0000-4000-8000-0000000000f1",
  wardName: "Demo Ward 3",
  openedAt: "2027-01-16T09:00:00.000Z",
};
const list = vi.spyOn(api.safetyAlerts, "list");
const handled = vi.spyOn(api.safetyAlerts, "handled");

beforeEach(() => {
  list.mockResolvedValue({ data: { items: [alert] }, mocked: false });
  handled.mockResolvedValue({ data: { ok: true }, mocked: false });
});
afterEach(() => vi.clearAllMocks());

describe("SafetyAlerts", () => {
  it("interrupts with the ward, and says nobody knows who it is", async () => {
    render(<SafetyAlerts canHandle={false} />);
    const banner = await screen.findByRole("alert");
    expect(banner).toHaveTextContent("An observer in Demo Ward 3 may be at risk.");
    expect(banner).toHaveTextContent("Meridian doesn't know who they are.");
    expect(screen.queryByRole("button", { name: "Mark as handled" })).toBeNull();
  });

  it("goes away once someone handles it", async () => {
    render(<SafetyAlerts canHandle />);
    await userEvent.click(await screen.findByRole("button", { name: "Mark as handled" }));
    expect(handled).toHaveBeenCalledWith(alert.id);
    await vi.waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("says when it couldn't check, instead of looking all clear", async () => {
    list.mockRejectedValue(new Error("down"));
    render(<SafetyAlerts canHandle />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't check for safety alerts.");
  });
});
