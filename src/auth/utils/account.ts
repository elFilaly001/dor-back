import type { PrismaService } from '../../prisma/services/prisma.service';

type State = { isActive: boolean; deletedAt: Date | null };

// Neither the user nor their business is switched off or deleted.
export const isAccountActive = (user: State & { business: State }): boolean =>
  [user, user.business].every((row) => row.isActive && !row.deletedAt);

// The same check for the holder of an access token. The session must still
// exist too, so logout and a password change take effect at once.
export const isSessionActive = async (
  prisma: PrismaService,
  { sub, sid }: { sub: string; sid: string },
): Promise<boolean> => {
  const state = { isActive: true, deletedAt: true } as const;
  const session = await prisma.refreshToken.findFirst({
    where: { id: sid, userId: sub, expiresAt: { gt: new Date() } },
    select: {
      user: { select: { ...state, business: { select: state } } },
    },
  });
  return !!session && isAccountActive(session.user);
};
