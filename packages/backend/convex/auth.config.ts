import type { AuthConfig } from "convex/server";
import { resolveAuthConfig } from "../src/lib/deploymentConfig";

// Snapshot process.env so optional vars (REGION, JWT_JWKS on existing IE
// deployments) are not reported as required Convex auth config variables.
const env = { ...process.env };

export default resolveAuthConfig(env) satisfies AuthConfig;
