import type { AuthConfig } from "convex/server";
import { resolveAuthConfig } from "../src/lib/deploymentConfig";

// Convex resolves auth configuration variables by name. Spreading process.env
// loses these values, so read the variables we need explicitly.
export default resolveAuthConfig({
	REGION: process.env.REGION,
	ENVIRONMENT: process.env.ENVIRONMENT,
	CONVEX_CLOUD_URL: process.env.CONVEX_CLOUD_URL,
	CONVEX_SITE_URL: process.env.CONVEX_SITE_URL,
	JWT_JWKS: process.env.JWT_JWKS,
}) satisfies AuthConfig;
