import "server-only";

/**
 * Google `sub` stored for an account that local-dev auto sign-in created
 * before any real Google sign-in. A later real sign-in with the same verified
 * email claims that account (see authService.signInWithGoogle).
 */
export const devPlaceholderSub = (email: string) => `dev:${email.toLowerCase()}`;
