import {
	DEPLOYMENT_ENDPOINTS,
	type DeploymentEndpoints,
} from "../lib/deploymentConfig";
import {
	REGIONAL_PROFILES,
	type Region,
	resolveDeployment,
} from "../lib/regionalConfig";

// Development tooling only resolves the two dev deployments. Production
// deployments are kept in DEPLOYMENT_ENDPOINTS for runtime code, but are never
// selectable here and are rejected by name as well as by alias.
export const DEV_TEAM_SLUG = "thomas-collins" as const;

export type DevRegion = Extract<Region, "ie" | "ni">;

export const DEV_BOT_TOKEN_ENV_VARS = {
	ie: "DEV_IE_TELEGRAM_BOT_TOKEN",
	ni: "DEV_NI_TELEGRAM_BOT_TOKEN",
} as const satisfies Record<DevRegion, string>;

export const DEV_BOT_USERNAME_ENV_VARS = {
	ie: "DEV_IE_TELEGRAM_BOT_USERNAME",
	ni: null,
} as const satisfies Record<DevRegion, string | null>;

export type DevTarget = {
	readonly region: DevRegion;
	readonly environment: "development";
	readonly teamSlug: typeof DEV_TEAM_SLUG;
	readonly projectSlug: string;
	readonly deploymentName: string;
	readonly deploymentRef: `dev:${string}`;
	readonly cloudUrl: string;
	readonly siteUrl: string;
	readonly botHandle: string | null;
	readonly botTokenEnvVar: string;
	readonly botUsernameEnvVar: string | null;
	readonly miniAppPath: string;
	readonly telegramPath: string;
};

function developmentEndpoints(region: DevRegion): DeploymentEndpoints {
	const endpoints = DEPLOYMENT_ENDPOINTS[region].development;
	if (!endpoints) {
		throw new Error(
			`No ${region.toUpperCase()} development deployment is configured.`,
		);
	}
	return endpoints;
}

function createDevTarget(region: DevRegion): DevTarget {
	const endpoints = developmentEndpoints(region);
	const deployment = resolveDeployment({
		region,
		environment: "development",
		target: { region, environment: "development" },
	});
	return {
		region,
		environment: "development",
		teamSlug: DEV_TEAM_SLUG,
		projectSlug: endpoints.project,
		deploymentName: endpoints.deploymentName,
		deploymentRef: `dev:${endpoints.deploymentName}`,
		cloudUrl: endpoints.cloudUrl,
		siteUrl: endpoints.siteUrl,
		botHandle: deployment.botHandle,
		botTokenEnvVar: DEV_BOT_TOKEN_ENV_VARS[region],
		botUsernameEnvVar: DEV_BOT_USERNAME_ENV_VARS[region],
		miniAppPath: deployment.miniAppPath,
		telegramPath: deployment.telegramPath,
	};
}

export const DEV_TARGETS: Readonly<Record<DevRegion, DevTarget>> = {
	ie: createDevTarget("ie"),
	ni: createDevTarget("ni"),
};

export const DEV_TARGET_ORDER: readonly DevRegion[] = ["ie", "ni"];

export function productionDeploymentNames(): string[] {
	const names: string[] = [];
	for (const region of DEV_TARGET_ORDER) {
		const production = DEPLOYMENT_ENDPOINTS[region].production;
		if (production) names.push(production.deploymentName);
	}
	return names;
}

export function productionHandles(): string[] {
	const handles: string[] = [];
	for (const profile of Object.values(REGIONAL_PROFILES)) {
		const production = profile.botHandles.production;
		if (production) handles.push(production);
	}
	return handles;
}

function productionAliases(): Set<string> {
	const aliases = new Set([
		"prod",
		"production",
		"prd",
		...productionDeploymentNames().map((name) => name.toLowerCase()),
	]);
	return aliases;
}

export function resolveDevTargets(
	selection: string | null | undefined,
): DevTarget[] {
	const raw = selection?.trim();
	if (!raw) {
		throw new Error(
			"Missing explicit dev region. Use --region ie, --region ni, or --region all.",
		);
	}
	const normalized = raw.toLowerCase();
	if (productionAliases().has(normalized)) {
		throw new Error(
			`Production target "${raw}" is not allowed for development tooling.`,
		);
	}
	if (normalized.startsWith("prod:") || normalized.startsWith("production:")) {
		throw new Error(
			`Production target "${raw}" is not allowed for development tooling.`,
		);
	}
	if (normalized === "all") {
		return [DEV_TARGETS.ie, DEV_TARGETS.ni];
	}
	if (normalized === "ie") return [DEV_TARGETS.ie];
	if (normalized === "ni") return [DEV_TARGETS.ni];
	throw new Error(
		`Unknown dev region "${raw}". Expected "ie", "ni", or "all".`,
	);
}

export function assertSafeAmbientSelection(
	selected: readonly DevTarget[],
	env: Readonly<Record<string, string | undefined>>,
): void {
	for (const key of [
		"CONVEX_DEPLOY_KEY",
		"CONVEX_DEPLOYMENT_TOKEN",
		"CONVEX_SELF_HOSTED_URL",
		"CONVEX_SELF_HOSTED_ADMIN_KEY",
	]) {
		if (env[key]?.trim()) {
			throw new Error(
				`Refusing development command with ${key} set. Each child command selects its deployment explicitly with CONVEX_DEPLOYMENT=dev:<name>.`,
			);
		}
	}
	const ambient = env.CONVEX_DEPLOYMENT?.trim();
	if (!ambient) return;
	const normalized = ambient.toLowerCase();
	const selectedRefs = new Set(
		selected.map((target) => target.deploymentRef.toLowerCase()),
	);
	if (
		normalized.startsWith("prod:") ||
		normalized.startsWith("production:") ||
		productionAliases().has(normalized) ||
		productionDeploymentNames().some((name) =>
			normalized.includes(name.toLowerCase()),
		)
	) {
		throw new Error(
			`Refusing development command with production CONVEX_DEPLOYMENT "${ambient}".`,
		);
	}
	if (!selectedRefs.has(normalized)) {
		throw new Error(
			`Ambient CONVEX_DEPLOYMENT "${ambient}" does not match the selected dev target. Unset it; child commands set CONVEX_DEPLOYMENT explicitly.`,
		);
	}
}

export function normalizeDevBotUsername(value: string): string {
	const username = value.trim().replace(/^@+/, "");
	if (!username) {
		throw new Error("Telegram bot username cannot be empty.");
	}
	if (!/^[A-Za-z0-9_]{5,32}$/.test(username)) {
		throw new Error(
			`Invalid Telegram bot username "${username}". Expected 5-32 letters, digits or underscores.`,
		);
	}
	return username;
}

export type ResolvedDevBotConfig = {
	readonly target: DevTarget;
	readonly expectedUsername: string;
	readonly token: string;
};

export function resolveDevBotConfig(
	target: DevTarget,
	env: Readonly<Record<string, string | undefined>>,
): ResolvedDevBotConfig {
	const token = env[target.botTokenEnvVar]?.trim();
	if (!token) {
		throw new Error(
			`${target.botTokenEnvVar} is not configured for ${target.region} development.`,
		);
	}

	const configuredUsername = target.botUsernameEnvVar
		? env[target.botUsernameEnvVar]?.trim()
		: undefined;
	let expectedUsername: string;
	if (target.botHandle) {
		expectedUsername = normalizeDevBotUsername(target.botHandle);
		if (
			configuredUsername &&
			normalizeDevBotUsername(configuredUsername).toLowerCase() !==
				expectedUsername.toLowerCase()
		) {
			throw new Error(
				`${target.botUsernameEnvVar} conflicts with the configured ${target.region} development bot @${expectedUsername}.`,
			);
		}
	} else {
		if (!configuredUsername) {
			throw new Error(
				`${target.botUsernameEnvVar ?? `${target.region.toUpperCase()} dev bot username`} is not configured. The ${target.region.toUpperCase()} development bot username must be configured independently before registration or preflight.`,
			);
		}
		expectedUsername = normalizeDevBotUsername(configuredUsername);
		const reserved = new Set(
			[
				...productionHandles(),
				...Object.values(DEV_TARGETS).map((candidate) => candidate.botHandle),
			]
				.filter((handle): handle is string => Boolean(handle))
				.map((handle) => normalizeDevBotUsername(handle).toLowerCase()),
		);
		if (reserved.has(expectedUsername.toLowerCase())) {
			throw new Error(
				`${target.botUsernameEnvVar} must not reuse another deployment's bot @${expectedUsername}.`,
			);
		}
	}

	return { target, expectedUsername, token };
}
