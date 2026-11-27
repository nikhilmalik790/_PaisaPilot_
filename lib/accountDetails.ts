export function readAccountDetails(user: {
  id: string;
  email?: string;
  phone?: string;
  user_metadata: Record<string, unknown>;
}) {
  const { full_name, name, phone, business_name } = user.user_metadata;
  return {
    id: user.id,
    email: user.email ?? '',
    businessName: typeof business_name === 'string' ? business_name.trim() : '',
    name: typeof full_name === 'string' && full_name ? full_name : typeof name === 'string' ? name : '',
    phone: typeof phone === 'string' ? phone : user.phone ?? '',
  };
}

export type AccountDetails = ReturnType<typeof readAccountDetails>;
