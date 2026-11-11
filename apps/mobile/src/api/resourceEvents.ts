const listeners = new Set<{ path: string; reload(): Promise<void> }>();
export function subscribeResource(path: string, reload: () => Promise<void>) {
  const listener = { path, reload };
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export async function invalidateResource(prefix: string) {
  await Promise.all(
    [...listeners]
      .filter((item) => item.path.startsWith(prefix))
      .map((item) => item.reload()),
  );
}
