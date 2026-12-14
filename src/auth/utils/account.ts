type State = { isActive: boolean; deletedAt: Date | null };

// Neither the user nor their business is switched off or deleted.
export const isAccountActive = (user: State & { business: State }): boolean =>
  [user, user.business].every((row) => row.isActive && !row.deletedAt);
