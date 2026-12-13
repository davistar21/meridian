import { AccessLog } from "@/components/admin/AccessLog";
import { Banner } from "@/components/meridian";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";

export const metadata = { title: "Access log" };

export default async function AccessLogPage() {
  const user = await requireStaff();
  const t = getMessages().accessLog;
  return (
    <PageBody>
      <PageHeader title={t.title} description={t.subtitle} />
      {/* The API checks the role again. */}
      {user.role === "admin" ? (
        <AccessLog />
      ) : (
        <Banner tone="info">{getMessages().users.notAdmin}</Banner>
      )}
    </PageBody>
  );
}
