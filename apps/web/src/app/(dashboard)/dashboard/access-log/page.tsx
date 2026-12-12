import { AccessLog } from "@/components/admin/AccessLog";
import { Banner } from "@/components/meridian";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";

export const metadata = { title: "Access log" };

export default async function AccessLogPage() {
  const user = await requireStaff();
  const t = getMessages().accessLog;
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-8">
      <div>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">{t.title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">{t.subtitle}</p>
      </div>
      {/* The API checks the role again. */}
      {user.role === "admin" || user.role === "legal" ? (
        <AccessLog />
      ) : (
        <Banner tone="info">{getMessages().users.notAdmin}</Banner>
      )}
    </div>
  );
}
