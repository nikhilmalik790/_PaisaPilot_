const dashboardTabs = ['overview', 'customers', 'invoices', 'emailTemplates', 'notifications', 'transactions', 'bills', 'analytics', 'settings'] as const;

export type DashboardTab = (typeof dashboardTabs)[number];

export function dashboardTab(value: unknown): DashboardTab {
  return dashboardTabs.find((tab) => tab === value) ?? 'overview';
}

export function dashboardPath(tab: DashboardTab): string {
  return tab === 'overview' ? '/dashboard' : '/dashboard?tab=' + tab;
}

export function dashboardReturnPath(value: string | null): string {
  if (!value?.startsWith('/dashboard?')) return '/dashboard';

  const params = new URLSearchParams(value.slice('/dashboard?'.length));
  return dashboardPath(dashboardTab(params.get('tab')));
}
