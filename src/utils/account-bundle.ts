export interface BundleOwnership {
  user_id: string | null;
  email: string | null;
}

export interface AccountBundleStatus {
  saved: boolean;
  claimable: boolean;
}

export function accountBundleStatus(row: BundleOwnership, user: { id: string; email: string | null }): AccountBundleStatus {
  const saved = row.user_id === user.id || (!!user.email && row.email?.toLowerCase() === user.email);
  return { saved, claimable: !saved && row.user_id === null && row.email === null };
}
