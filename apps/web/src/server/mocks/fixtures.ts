import "server-only";
import type { StaffUser } from "@meridian/core";
import { DEMO_USERS } from "../db/seed/synthetic";

/** Fixed fixture users: the same five seeded roles, with demo sign-in emails. */
const EMAILS: Record<string, string> = {
  admin: "admin@demo.meridian",
  accreditation_officer: "officer@demo.meridian",
  vetted_analyst: "analyst@demo.meridian",
  volunteer: "volunteer@demo.meridian",
  legal: "legal@demo.meridian",
};

const CREATED_AT = "2026-11-20T08:00:00Z";

export function demoStaff(): StaffUser[] {
  return DEMO_USERS.map((u) => ({
    ...u,
    email: EMAILS[u.role] ?? `${u.role}@demo.meridian`,
    createdAt: CREATED_AT,
    disabledAt: null,
  }));
}

/** Plausible coordinates, used only if the geography tables are empty. */
export const FALLBACK_WARDS = [
  { id: "00000000-0000-4000-8000-000000000101", code: "DEMO-W01", lat: 6.52, lng: 3.38 },
  { id: "00000000-0000-4000-8000-000000000102", code: "DEMO-W02", lat: 6.55, lng: 3.41 },
  { id: "00000000-0000-4000-8000-000000000103", code: "DEMO-W03", lat: 6.49, lng: 3.35 },
  { id: "00000000-0000-4000-8000-000000000104", code: "DEMO-W04", lat: 9.06, lng: 7.49 },
  { id: "00000000-0000-4000-8000-000000000105", code: "DEMO-W05", lat: 9.09, lng: 7.52 },
] as const;

export const FALLBACK_LGAS = [
  {
    id: "00000000-0000-4000-8000-000000000201",
    name: "Demo LGA A1",
    stateId: "00000000-0000-4000-8000-000000000301",
    stateName: "Demo State Alpha",
  },
  {
    id: "00000000-0000-4000-8000-000000000202",
    name: "Demo LGA B1",
    stateId: "00000000-0000-4000-8000-000000000302",
    stateName: "Demo State Beta",
  },
] as const;

/** Clearly fake media URL, only handed to roles allowed to see evidence. */
export const mockMediaUrl = (reportId: string) =>
  `https://media.example.invalid/evidence/${reportId}.mp4`;
