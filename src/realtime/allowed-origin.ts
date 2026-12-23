// A browser always says which site opened a websocket. No Origin means it is
// not a browser, so there are no cookies of a visitor to abuse.
export const isAllowedOrigin = (origin: string | undefined): boolean => {
  if (origin === undefined) return true;
  try {
    return origin === new URL(process.env.FRONTEND_URL ?? '').origin;
  } catch {
    return false;
  }
};
