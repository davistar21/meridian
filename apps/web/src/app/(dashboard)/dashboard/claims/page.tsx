import { VoterClaims } from "@/components/admin/VoterClaims";
import { Banner } from "@/components/meridian";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";

export const metadata = { title: "Voter claims" };

export default async function ClaimsPage() {
  const user = await requireStaff();
  const t = getMessages().voterClaims;
  const allowed = user.role === "vetted_analyst" || user.role === "admin";
  return (
    <PageBody>
      <PageHeader title={t.title} description={t.subtitle} />
      {allowed ? (
        <VoterClaims canReview={user.role === "vetted_analyst"} />
      ) : (
        <Banner tone="info">{t.notAllowed}</Banner>
      )}
    </PageBody>
  );
}
