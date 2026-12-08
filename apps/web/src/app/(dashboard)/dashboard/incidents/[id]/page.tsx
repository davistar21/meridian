import { IncidentDetailView } from "@/components/incidents/IncidentDetailView";
import { requireStaff } from "@/lib/auth/current-staff";

export const metadata = { title: "Incident" };

/** Roles that may record a review; the API checks this again. */
const REVIEWERS = new Set(["vetted_analyst", "legal"]);

export default async function IncidentPage({ params }: PageProps<"/dashboard/incidents/[id]">) {
  const user = await requireStaff();
  const { id } = await params;
  return (
    <div className="px-4 py-6 sm:px-7">
      <IncidentDetailView
        id={id}
        canReview={REVIEWERS.has(user.role)}
        canBuildPack={user.role === "legal"}
      />
    </div>
  );
}
