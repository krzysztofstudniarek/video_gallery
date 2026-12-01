// Quota/project failures must not be mistaken for revoked owner authorization.
export function terminalProviderAuthorization(status: number, body?: unknown): boolean {
  if (status === 401) return true;
  if (status !== 403 || !body || typeof body !== "object") return false;
  const errors = (body as { error?: { errors?: { reason?: unknown }[] } }).error?.errors;
  return Array.isArray(errors) &&
    errors.some((error) =>
      error && ["authError", "insufficientPermissions"].includes(String(error.reason))
    );
}
