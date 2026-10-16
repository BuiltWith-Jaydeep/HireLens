// Kept out of ErrorBoundary.tsx so fast refresh keeps working there.

/** True when a lazy page's JavaScript file could not be fetched or parsed. */
export function isChunkLoadError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  return /dynamically imported module|importing a module script failed|loading chunk|loading css chunk|ChunkLoadError/i.test(
    text
  );
}
