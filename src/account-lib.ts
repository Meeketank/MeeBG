export interface Profile { displayName?: string | null; email?: string | null; phone?: string | null; organization?: string | null; jobTitle?: string | null; banned?: boolean }

/** A banned MeeBuilds account, as MeeSite or an admin marks it: banned = true, the name "banned", or an all-zero phone number. Same test as MeeBI and MeeForms. */
export function isBanned(p: { banned?: unknown; displayName?: unknown; phone?: unknown } | null | undefined): boolean {
  if (!p) return false
  if (p.banned === true) return true
  if (typeof p.displayName === 'string' && p.displayName.trim().toLowerCase() === 'banned') return true
  if (typeof p.phone === 'string') {
    const digits = p.phone.trim().replace(/^\+\d{1,4}[\s-]+/, '').replace(/\D/g, '')
    if (digits.length >= 4 && /^0+$/.test(digits)) return true
  }
  return false
}

const ERRORS: Record<string, string> = {
  'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.',
  'auth/unauthorized-domain': 'This website address is not allowed for MeeBuilds sign-in yet. Add it in Firebase under Authentication, Settings, Authorized domains.',
  'auth/network-request-failed': "Couldn't reach Google. Check your connection and try again.",
  'auth/operation-not-allowed': 'Google sign-in is not turned on in Firebase yet (Authentication, Sign-in method, Google).',
  'auth/internal-error': 'Google sign-in failed. Try again in a moment.',
}
/** The message to show for a sign-in error, or '' when the person simply closed the window. */
export function signInMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? ''
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return ''
  return ERRORS[code] || (e as Error)?.message || 'Google sign-in failed. Try again.'
}
