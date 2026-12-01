/**
 * Turns a terse server message ("too many attempts, try again in 30 seconds")
 * into a sentence a person can read in a notice.
 * @param {unknown} message
 * @returns {string}
 */
export function toSentence(message) {
  const text = String(message ?? '').trim();
  if (!text) return '';
  const capitalized = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}
