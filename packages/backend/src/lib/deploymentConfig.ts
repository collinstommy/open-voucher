import {
	assertTokenMatchesDeployment,
	buildAuthConfig,
	resolveJwtJwksForDeployment,
} from "./jwtConfig";
import {
	type DeploymentTarget,
	type Environment,
	type Region,
	type ResolvedDeployment,
	type ResolveDeploymentInput,
	resolveDeployment,
} from "./regionalConfig";

export type DeploymentEndpoints = {
	readonly region: Region;
	readonly environment: Environment;
	readonly project: string;
	readonly deploymentName: string;
	readonly cloudUrl: string;
	readonly siteUrl: string;
};

export type RuntimeDeploymentEnv = Readonly<
	Record<string, string | null | undefined>
>;

// One source of truth for deployment names and endpoints. Keep production and
// development targets separate so no region can silently fall back to another.
export const DEPLOYMENT_ENDPOINTS = {
	ie: {
		development: {
			region: "ie",
			environment: "development",
			project: "open-voucher",
			deploymentName: "fastidious-okapi-116",
			cloudUrl: "https://fastidious-okapi-116.convex.cloud",
			siteUrl: "https://fastidious-okapi-116.convex.site",
		},
		production: {
			region: "ie",
			environment: "production",
			project: "open-voucher",
			deploymentName: "whimsical-kudu-895",
			cloudUrl: "https://whimsical-kudu-895.convex.cloud",
			siteUrl: "https://whimsical-kudu-895.convex.site",
		},
	},
	ni: {
		development: {
			region: "ni",
			environment: "development",
			project: "open-voucher-ni",
			deploymentName: "unique-hamster-81",
			cloudUrl: "https://unique-hamster-81.convex.cloud",
			siteUrl: "https://unique-hamster-81.convex.site",
		},
		production: null,
	},
} as const satisfies Readonly<
	Record<Region, Readonly<Record<Environment, DeploymentEndpoints | null>>>
>;

function endpointsForDeployment(
	deployment: Pick<ResolvedDeployment, "region" | "environment">,
): DeploymentEndpoints {
	const endpoints =
		DEPLOYMENT_ENDPOINTS[deployment.region][deployment.environment];
	if (!endpoints) {
		throw new Error(
			`No ${deployment.region.toUpperCase()} ${deployment.environment} deployment is configured.`,
		);
	}
	return endpoints;
}

function usableUrl(value: string | null | undefined): string | undefined {
	const trimmed = value?.trim();
	return trimmed ? trimmed : undefined;
}

function normalizeUrl(value: string): string {
	return value.replace(/\/+$/, "");
}

function resolveRuntimeEnvironment(env: RuntimeDeploymentEnv): string {
	const explicit = env.ENVIRONMENT?.trim();
	if (explicit) return explicit;

	const hasConvexUrl =
		usableUrl(env.CONVEX_CLOUD_URL) !== undefined ||
		usableUrl(env.CONVEX_SITE_URL) !== undefined;
	// Pure unit-test environments have neither Convex URL. Never default to
	// production; local tests use development.
	if (!hasConvexUrl) return "development";
	throw new Error("Missing deployment environment");
}

function assertRuntimeDeploymentUrls(
	endpoints: DeploymentEndpoints,
	env: RuntimeDeploymentEnv,
): void {
	const cloudUrl = usableUrl(env.CONVEX_CLOUD_URL);
	if (
		cloudUrl !== undefined &&
		normalizeUrl(cloudUrl) !== normalizeUrl(endpoints.cloudUrl)
	) {
		throw new Error(
			`CONVEX_CLOUD_URL "${cloudUrl}" does not match the ${endpoints.region} ${endpoints.environment} deployment (${endpoints.cloudUrl}).`,
		);
	}
	const siteUrl = usableUrl(env.CONVEX_SITE_URL);
	if (
		siteUrl !== undefined &&
		normalizeUrl(siteUrl) !== normalizeUrl(endpoints.siteUrl)
	) {
		throw new Error(
			`CONVEX_SITE_URL "${siteUrl}" does not match the ${endpoints.region} ${endpoints.environment} deployment (${endpoints.siteUrl}).`,
		);
	}
}

export function resolveDeploymentEndpoints(
	input: ResolveDeploymentInput = {},
): DeploymentEndpoints {
	const deployment = resolveDeployment(input);
	return endpointsForDeployment(deployment);
}

export function resolveRuntimeDeployment(
	env: RuntimeDeploymentEnv = process.env,
): ResolvedDeployment {
	const deployment = resolveDeployment({
		region: env.REGION,
		environment: resolveRuntimeEnvironment(env),
	});
	const endpoints = endpointsForDeployment(deployment);
	assertRuntimeDeploymentUrls(endpoints, env);
	return deployment;
}

export function resolveRuntimeDeploymentForTarget(
	target: DeploymentTarget,
	env: RuntimeDeploymentEnv = process.env,
): ResolvedDeployment {
	const deployment = resolveDeployment({
		region: env.REGION,
		environment: resolveRuntimeEnvironment(env),
		target,
	});
	const endpoints = endpointsForDeployment(deployment);
	assertRuntimeDeploymentUrls(endpoints, env);
	return deployment;
}

export function resolveRuntimeDeploymentEndpoints(
	env: RuntimeDeploymentEnv = process.env,
): DeploymentEndpoints {
	const deployment = resolveRuntimeDeployment(env);
	return endpointsForDeployment(deployment);
}

export function resolveAuthConfig(
	env: RuntimeDeploymentEnv,
): ReturnType<typeof buildAuthConfig> {
	const deployment = resolveRuntimeDeployment(env);
	return buildAuthConfig(resolveJwtJwksForDeployment(deployment, env));
}

export function assertTokenClaimsMatchRuntimeDeployment(
	claims: {
		readonly region?: unknown;
		readonly environment?: unknown;
		readonly [key: string]: unknown;
	},
	env: RuntimeDeploymentEnv = process.env,
): void {
	// Validate target and Convex URLs before any legacy-claim allowance.
	const deployment = resolveRuntimeDeployment(env);
	assertTokenMatchesDeployment(claims, deployment);
}
