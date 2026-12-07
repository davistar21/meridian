import { IncidentQueue } from "@/components/incidents/IncidentQueue";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";

export const metadata = { title: "Incidents" };

export default async function IncidentsPage() {
  await requireStaff();
  const t = getMessages().queue;
  return (
    <div className="flex flex-col gap-5 px-7 py-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold">{t.title}</h1>
        <p className="mt-1 text-sm text-ink-2">{t.subtitle}</p>
      </div>
      <IncidentQueue />
    </div>
  );
}
