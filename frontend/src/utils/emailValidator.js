export const EMAIL_REGEX =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

export function normalizeEmail(rawEmail) {
  return String(rawEmail ?? '').trim().toLowerCase();
}

export function validateEmail(rawEmail, { required = true } = {}) {
  const trimmed = String(rawEmail ?? '').trim();
  if (!trimmed) {
    return required ? 'Email is required' : '';
  }
  if (/\s/.test(trimmed) || trimmed.includes('..')) {
    return 'Enter a valid email address';
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return 'Enter a valid email address (e.g. student@school.edu.pk)';
  }
  return '';
}