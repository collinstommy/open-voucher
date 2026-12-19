import { createIsomorphicFn } from "@tanstack/react-start";
import {
	resolveDeploymentEndpoints,
	type DeploymentEndpoints,
} from "@open-voucher/backend/src/lib/deploymentConfig";
import {
	normalizeWebPathname,
	resolveMiniAppPath,
	resolveWebRoute,
	type WebRouteResolution,
} from "@open-voucher/backend/src/lib/miniAppRouting";
import {
	REGIONAL_PROFILES,
	type DeploymentTarget,
	type Environment,
	type Region,
	type RegionalProfile,
} from "@open-voucher/backend/src/lib/regionalConfig";
import {
	resolveWebDeployment,
	type WebDeployment,
} from "@open-voucher/backend/src/lib/webDeployment";

export type { DeploymentTarget, Environment, Region, WebRouteResolution };
export { resolveWebRoute };
export type Deployment = WebDeployment;

export function deploymentToEnvironment(deployment: Deployment): Environment {
	return deployment === "dev" ? "development" : "production";
}

export function getRegionFromPathname(pathname: string | undefined): Region {
	const resolved = resolveMiniAppPath(pathname);
	if (resolved.kind === "mini-app") return resolved.region;
	const normalized = normalizeWebPathname(pathname);
	if (normalized === "/ni" || normalized.startsWith("/ni/")) return "ni";
	return "ie";
}

type InitialWebLocation = {
	readonly pathname: string;
	readonly hostname: string | null;
};

const getInitialWebLocation = createIsomorphicFn()
	.client((): InitialWebLocation => {
		return {
			pathname: window.location.pathname,
			hostname: window.location.hostname,
		};
	})
	.server(async (): Promise<InitialWebLocation> => {
		const { getRequest } = await import("@tanstack/react-start/server");
		const url = new URL(getRequest().url);
		return { pathname: url.pathname, hostname: url.hostname };
	});

function resolveCurrentWebDeployment(hostnameOverride?: string | null) {
	const isServer = typeof window === "undefined";
	const hostname = isServer
		? (hostnameOverride ?? null)
		: window.location.hostname;
	return resolveWebDeployment({
		viteDeployment: import.meta.env.VITE_DEPLOYMENT,
		devMode: import.meta.env.DEV,
		productionBuild: import.meta.env.PROD,
		isServer,
		hostname,
		storedDeployment: isServer
			? undefined
			: localStorage.getItem("convex-deployment"),
	});
}

export function isDeploymentLocked(): boolean {
	return resolveCurrentWebDeployment().locked;
}

export function getDeployment(): Deployment {
	return resolveCurrentWebDeployment().deployment;
}

export function getRegion(): Region {
	if (typeof window === "undefined") return "ie";
	return getRegionFromPathname(window.location.pathname);
}

export function getActiveDeploymentTarget(): DeploymentTarget {
	return {
		region: getRegion(),
		environment: deploymentToEnvironment(getDeployment()),
	};
}

export function getProfileForRegion(region: Region): RegionalProfile {
	return REGIONAL_PROFILES[region];
}

export function getActiveProfile(): RegionalProfile {
	return getProfileForRegion(getRegion());
}

export function getDeploymentEndpoints(
	target: DeploymentTarget = getActiveDeploymentTarget(),
): DeploymentEndpoints {
	return resolveDeploymentEndpoints(target);
}

export function getConvexUrl(
	target: DeploymentTarget = getActiveDeploymentTarget(),
): string {
	return getDeploymentEndpoints(target).cloudUrl;
}

export function getConvexSiteUrl(
	target: DeploymentTarget = getActiveDeploymentTarget(),
): string {
	return getDeploymentEndpoints(target).siteUrl;
}

/** Resolve the region and environment from the incoming request before creating clients. */
export async function resolveCurrentWebRoute(): Promise<WebRouteResolution> {
	const location = await getInitialWebLocation();
	const deployment = resolveCurrentWebDeployment(location.hostname);
	return resolveWebRoute({
		pathname: location.pathname,
		environment: deploymentToEnvironment(deployment.deployment),
	});
}
