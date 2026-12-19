import {
	resolveDeploymentEndpoints,
	type DeploymentEndpoints,
} from "@open-voucher/backend/src/lib/deploymentConfig";
import type {
	DeploymentTarget,
	Environment,
	Region,
} from "@open-voucher/backend/src/lib/regionalConfig";
import {
	resolveWebDeployment,
	type WebDeployment,
} from "@open-voucher/backend/src/lib/webDeployment";

export type { DeploymentTarget, Environment, Region };
export type Deployment = WebDeployment;

export function deploymentToEnvironment(deployment: Deployment): Environment {
	return deployment === "dev" ? "development" : "production";
}

export function getRegionFromPathname(pathname: string | undefined): Region {
	if (!pathname) return "ie";
	return pathname === "/ni" || pathname.startsWith("/ni/") ? "ni" : "ie";
}

function resolveCurrentWebDeployment() {
	const isServer = typeof window === "undefined";
	return resolveWebDeployment({
		viteDeployment: import.meta.env.VITE_DEPLOYMENT,
		devMode: import.meta.env.DEV,
		productionBuild: import.meta.env.PROD,
		isServer,
		hostname: isServer ? undefined : window.location.hostname,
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
