import "server-only";
import { providerReadiness, selectImageProvider, selectProvider } from "@wonder/creator-brain";
import { platformEnv } from "./platform-connections";

/**
 * The app's own AI (not a creator's own key: that's `providerFor` in brain.ts). Keys come from Settings › Platform
 * connections, with the environment as the fallback, so app code asks here and never calls `selectProvider()` or
 * `selectImageProvider()` bare: those read the environment alone and would miss a key saved in the app.
 */
export const platformProvider = async () => selectProvider(await platformEnv());
export const platformReadiness = async () => providerReadiness(await platformEnv());
export const platformImageProvider = async () => selectImageProvider(await platformEnv());
