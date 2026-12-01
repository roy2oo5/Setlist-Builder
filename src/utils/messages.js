/**
 * A count with the right noun: "1 category", "3 categories".
 * @param {number | undefined} count
 * @param {string} singular
 * @param {string} plural
 * @returns {string}
 */
export function countLabel(count, singular, plural) {
  const value = Number(count) || 0;
  return `${value} ${value === 1 ? singular : plural}`;
}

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
