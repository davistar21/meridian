import { redirect } from "next/navigation";
import { IncidentQueue } from "@/components/incidents/IncidentQueue";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";

export const metadata = { title: "Incidents" };

export default async function IncidentsPage() {
  const user = await requireStaff();
  // Accreditation officers work on the observer desk and have no incident access.
  if (user.role === "accreditation_officer") redirect("/dashboard/observers");
  const t = getMessages().queue;
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-8">
      <div>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-2 max-w-3xl text-base text-ink-2">{t.subtitle}</p>
      </div>
      <IncidentQueue />
    </div>
  );
}
