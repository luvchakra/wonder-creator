/** What the app is called until a platform administrator renames it (Platform admin › Branding, docs/branding.md). */
export const DEFAULT_APP_NAME = "Wonder Creator";
export const DEFAULT_TAGLINE = "Ideas Become Real.";

/**
 * Our own words with the app's current name in them. Interface text is written with the default name and passed through
 * here (`useBrandText` in the browser, `brandText` on the server). Never pass what a person wrote.
 */
export const renameApp = (text: string, name: string) => (name === DEFAULT_APP_NAME ? text : text.replaceAll(DEFAULT_APP_NAME, () => name));
