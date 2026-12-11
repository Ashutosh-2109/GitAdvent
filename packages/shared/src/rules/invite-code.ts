/**
 * Season invite codes (like Advent of Code private leaderboards).
 * 8 characters from an alphabet without look-alikes (no 0/O/1/I/L), stored
 * normalized ("ABCD2345") and shown as "ABCD-2345". The migration's
 * gen_invite_code() uses the same alphabet for its backfill and column default.
 */

export const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 8;

/** Largest multiple of the alphabet size below 256: bytes at or above it are redrawn (no modulo bias). */
const BYTE_LIMIT = 256 - (256 % INVITE_CODE_ALPHABET.length);

/** Fills `n` random bytes. Injectable so tests are deterministic. */
export type RandomBytes = (n: number) => Uint8Array;

const cryptoBytes: RandomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

/** A new normalized code, e.g. "K7MQ2XRA". */
export function generateInviteCode(randomBytes: RandomBytes = cryptoBytes): string {
  let code = "";
  while (code.length < INVITE_CODE_LENGTH) {
    for (const b of randomBytes(INVITE_CODE_LENGTH * 2)) {
      if (b >= BYTE_LIMIT) continue;
      code += INVITE_CODE_ALPHABET[b % INVITE_CODE_ALPHABET.length];
      if (code.length === INVITE_CODE_LENGTH) break;
    }
  }
  return code;
}

/** What a member typed → stored form: uppercase, spaces and dashes removed. */
export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]+/g, "");
}

/** True for a normalized code of the right length and alphabet. */
export function isValidInviteCode(code: string): boolean {
  return code.length === INVITE_CODE_LENGTH && [...code].every((ch) => INVITE_CODE_ALPHABET.includes(ch));
}

/** "K7MQ2XRA" → "K7MQ-2XRA" (normalizes first, so already formatted input is fine). */
export function formatInviteCode(code: string): string {
  const c = normalizeInviteCode(code);
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}
