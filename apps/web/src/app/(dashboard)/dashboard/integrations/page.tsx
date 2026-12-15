import { PollingUnitImport } from "@/components/admin/PollingUnitImport";
import { WebhooksAdmin } from "@/components/admin/WebhooksAdmin";
import { Banner } from "@/components/meridian";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";

export const metadata = { title: "Integrations" };

export default async function IntegrationsPage() {
  const user = await requireStaff();
  const t = getMessages().integrations;
  if (user.role !== "admin") {
    return (
      <PageBody>
        <PageHeader title={t.title} description={t.subtitle} />
        <Banner tone="info">{t.notAdmin}</Banner>
      </PageBody>
    );
  }
  return (
    <PageBody>
      <PageHeader title={t.title} description={t.subtitle} />
      <section className="flex flex-col gap-4" aria-labelledby="webhooks-title">
        <div className="max-w-3xl">
          <h2 id="webhooks-title" className="font-serif text-2xl font-semibold">
            {t.webhooks.title}
          </h2>
          <p className="mt-1 text-ink-2">{t.webhooks.intro}</p>
        </div>
        <WebhooksAdmin />
      </section>
      <section className="mt-10 flex flex-col gap-4" aria-labelledby="polling-units-title">
        <div className="max-w-3xl">
          <h2 id="polling-units-title" className="font-serif text-2xl font-semibold">
            {t.pollingUnits.title}
          </h2>
          <p className="mt-1 text-ink-2">{t.pollingUnits.intro}</p>
        </div>
        <PollingUnitImport />
      </section>
    </PageBody>
  );
}
