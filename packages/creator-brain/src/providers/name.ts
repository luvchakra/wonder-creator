/** The name our instructions to a model are written with. The app can be renamed (docs/branding.md); prompts stay constants. */
const WRITTEN_AS = "Wonder Creator";

/**
 * The same provider, told the app's current name in its instructions, so it never calls the app by an old one. Only
 * `system` changes: it is ours alone. What a creator wrote is in the messages, and those pass untouched.
 */
export function underName<P extends object>(provider: P, name: string): P {
  if (name === WRITTEN_AS) return provider;
  return new Proxy(provider, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      return (first: unknown, ...rest: unknown[]) => {
        const input = first && typeof first === "object" && typeof (first as { system?: unknown }).system === "string" ? { ...first, system: (first as { system: string }).system.replaceAll(WRITTEN_AS, () => name) } : first;
        return (value as (...a: unknown[]) => unknown).call(target, input, ...rest);
      };
    },
  });
}
