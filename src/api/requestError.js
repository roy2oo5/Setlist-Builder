import { toSentence } from '../utils/messages';

const FALLBACK_MESSAGE = 'Something went wrong on the server. Try again in a moment.';

/** Stable codes the API sends beside an error message (backend httpapi/json.go). */
export const ERROR_CODES = Object.freeze({
  // Join band refused: the number is the band's Leader or an Admin, who sign
  // in with a password on Log in.
  passwordSignIn: 'password_sign_in',
});

/**
 * The Error a failed API call throws: the server's message as a sentence,
 * plus the HTTP status and the server's error code (empty when it sent none),
 * so a screen can react to one failure without matching on its wording.
 * @param {number} status
 * @param {unknown} body
 * @returns {Error & { status: number, code: string }}
 */
export function apiRequestError(status, body) {
  const serverMessage = typeof body?.error === 'string' ? toSentence(body.error) : '';
  const code = typeof body?.code === 'string' ? body.code : '';
  return Object.assign(new Error(serverMessage || FALLBACK_MESSAGE), { status, code });
}
