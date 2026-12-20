import type { AuthConfig } from "convex/server";
import { resolveAuthConfig } from "../src/lib/deploymentConfig";

// Convex resolves auth configuration variables by name. Spreading process.env
// loses these values and can silently select the legacy Irish public key.
export default resolveAuthConfig({
	REGION: process.env.REGION,
	ENVIRONMENT: process.env.ENVIRONMENT,
	CONVEX_CLOUD_URL: process.env.CONVEX_CLOUD_URL,
	CONVEX_SITE_URL: process.env.CONVEX_SITE_URL,
	JWT_JWKS: process.env.JWT_JWKS,
}) satisfies AuthConfig;
