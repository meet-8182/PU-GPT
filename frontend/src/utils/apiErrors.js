/**
 * Normalizes the backend error envelope into a displayable message plus
 * field-specific messages. Backend validation responses look like:
 *   { error: 'Validation failed', details: [{ field, message }] }
 * AppError responses look like `{ error: '...' }`.
 *
 * Only client-safe messages from the API are used; stack traces are never read.
 */
export function parseApiError(error, fallback = 'Something went wrong') {
  const data = error?.response?.data;
  const fields = {};

  if (Array.isArray(data?.details)) {
    for (const detail of data.details) {
      if (!detail?.field || !detail?.message) continue;
      if (!fields[detail.field]) fields[detail.field] = detail.message;
    }
  }

  const backendMessage = typeof data?.error === 'string' ? data.error : '';
  const message = backendMessage || fallback;

  return { message, fields };
}
