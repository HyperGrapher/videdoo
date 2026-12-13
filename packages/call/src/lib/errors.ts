/** The `code` of a ConvexError thrown by a mutation, if the error is one. */
export function errorCode(error: unknown): string | undefined {
  const data = (error as { data?: unknown } | null)?.data;
  if (typeof data === 'object' && data !== null && 'code' in data) {
    return String((data as { code: unknown }).code);
  }
  return undefined;
}

/** Any field of the data of a ConvexError (for example `reason`). */
export function errorData(error: unknown): Record<string, unknown> {
  const data = (error as { data?: unknown } | null)?.data;
  return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
}
