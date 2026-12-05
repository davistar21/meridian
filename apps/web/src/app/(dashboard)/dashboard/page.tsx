import { Banner } from "@/components/meridian";
import { requireStaff } from "@/lib/auth/current-staff";

export const metadata = { title: "Incidents" };

/** Placeholder until stage 2 builds the incidents list and map. */
export default async function IncidentsPage() {
  await requireStaff();
  return (
    <div className="flex flex-col gap-4 px-7 py-6">
      <h1 className="font-serif text-3xl font-semibold">Incidents</h1>
      <Banner tone="info">The situation room is built in stage 2 (3 Dec).</Banner>
    </div>
  );
}
