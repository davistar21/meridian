import { redirect } from "next/navigation";
import { IncidentQueue } from "@/components/incidents/IncidentQueue";
import { SafetyAlerts } from "@/components/incidents/SafetyAlerts";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";

export const metadata = { title: "Incidents" };

export default async function IncidentsPage() {
  const user = await requireStaff();
  // Accreditation officers work on the observer desk and have no incident access.
  if (user.role === "accreditation_officer") redirect("/dashboard/observers");
  const t = getMessages().queue;
  return (
    <PageBody>
      <PageHeader title={t.title} description={t.subtitle} />
      {/* The legal role works on cases sent to it, not on live safety. */}
      {user.role !== "legal" && (
        <SafetyAlerts canHandle={user.role === "vetted_analyst" || user.role === "admin"} />
      )}
      <IncidentQueue />
    </PageBody>
  );
}
