export const PK_PHONE_REGEX = /^(?:\+92|92|0)?3\d{9}$/;

export function normalizePkPhone(rawValue) {
  if (rawValue === null || rawValue === undefined) return '';
  const cleaned = String(rawValue).replace(/[\s\-().]/g, '').trim();
  if (!cleaned) return '';
  if (!PK_PHONE_REGEX.test(cleaned)) return null;

  if (cleaned.startsWith('+92')) return `0${cleaned.slice(3)}`;
  if (cleaned.startsWith('92')) return `0${cleaned.slice(2)}`;
  return cleaned;
}

export function validatePkPhoneField(rawValue, { required = false } = {}) {
  const trimmed = rawValue == null ? '' : String(rawValue).trim();
  if (!trimmed) {
    return required ? 'Phone number is required (03XXXXXXXXX or +923XXXXXXXXX)' : '';
  }
  const normalized = normalizePkPhone(trimmed);
  return normalized === null ? 'Use 03XXXXXXXXX or +923XXXXXXXXX' : '';
}