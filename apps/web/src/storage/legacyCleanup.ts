type LegacyStorage = Pick<Storage, "length" | "key" | "removeItem">;
export function removeLegacyRecords(getStorage: () => LegacyStorage): number {
  try {
    const storage = getStorage();
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (key?.startsWith("track-it-") && key.toLowerCase().includes("demo"))
        keys.push(key);
    }
    keys.forEach((key) => storage.removeItem(key));
    return keys.length;
  } catch {
    return 0;
  }
}
