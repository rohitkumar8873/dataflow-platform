// Must match IDENTIFIER_PATTERN in backend/app/schemas/catalog.py
export const IDENTIFIER_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/

export function validateIdentifier(name) {
  if (!name) return 'Name is required.'
  if (name.length > 100) return 'Name must be 100 characters or fewer.'
  if (/^[0-9]/.test(name)) return 'Name cannot start with a number.'
  if (!IDENTIFIER_PATTERN.test(name)) return 'Use only letters, numbers and underscores (no spaces or hyphens).'
  return null
}