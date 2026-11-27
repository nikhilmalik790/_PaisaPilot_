
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getInvoiceEmailConfig } from "@/lib/invoiceEmailConfig.server";
import { readAccountDetails } from "@/lib/accountDetails";
import FinanceApp from "@/components/FinanceApp";
import { dashboardPath, dashboardTab } from "@/lib/dashboardNavigation";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const initialTab = dashboardTab((await searchParams).tab);
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const next = dashboardPath(initialTab);
    redirect("/login?next=" + encodeURIComponent(next));
  }

  const accountDeletionEnabled = process.env.ENABLE_ACCOUNT_DELETION === 'true' && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return <FinanceApp key={initialTab} initialTab={initialTab} initialAccount={readAccountDetails(user)} invoiceEmailEnabled={Boolean(getInvoiceEmailConfig())}
    accountDeletionEnabled={accountDeletionEnabled} />;
}
