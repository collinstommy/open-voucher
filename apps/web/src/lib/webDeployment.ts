import { createIsomorphicFn } from "@tanstack/react-start";
import {
	normalizeWebPathname,
	resolveWebRoute,
	type WebRouteResolution,
} from "@/lib/routing";
import type {
	DeploymentTarget,
	Environment,
	Region,
} from "@open-voucher/backend/src/lib/regionalConfig";

export type { DeploymentTarget };
export type WebDeployment = "dev" | "prod";
export type Deployment = WebDeployment;

const DEV_HOSTNAMES = new Set([
	"localhost",
	"127.0.0.1",
	"dev.openvouchers.org",
	"open-voucher-web-dev.tomascollins.workers.dev",
]);

const PRODUCTION_HOSTNAMES = new Set([
	"openvouchers.org",
	"www.openvouchers.org",
]);

export type WebDeploymentResolution = {
	readonly deployment: WebDeployment;
	readonly locked: boolean;
};

export function resolveWebDeployment(input: {
	readonly viteDeployment?: string | null;
	readonly devMode?: boolean;
	readonly productionBuild?: boolean;
	readonly isServer?: boolean;
	readonly hostname?: string | null;
	readonly storedDeployment?: string | null;
}): WebDeploymentResolution {
	if (input.viteDeployment?.trim().toLowerCase() === "dev" || input.devMode) {
		return { deployment: "dev", locked: true };
	}

	if (input.isServer) {
		return input.productionBuild
			? { deployment: "prod", locked: false }
			: { deployment: "dev", locked: true };
	}

	const hostname = input.hostname?.trim().toLowerCase();
	if (!hostname || DEV_HOSTNAMES.has(hostname)) {
		return { deployment: "dev", locked: true };
	}

	if (!PRODUCTION_HOSTNAMES.has(hostname)) {
		return { deployment: "dev", locked: true };
	}

	const stored = input.storedDeployment?.trim();
	if (stored === "dev" || stored === "prod") {
		return { deployment: stored, locked: false };
	}
	return { deployment: "prod", locked: false };
}

export function deploymentToEnvironment(
	deployment: WebDeployment,
): Environment {
	return deployment === "dev" ? "development" : "production";
}

function getRegionFromPathname(pathname: string | undefined): Region {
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

export function getDeployment(): WebDeployment {
	return resolveCurrentWebDeployment().deployment;
}

export function getActiveDeploymentTarget(): DeploymentTarget {
	const region =
		typeof window === "undefined"
			? "ie"
			: getRegionFromPathname(window.location.pathname);
	return {
		region,
		environment: deploymentToEnvironment(getDeployment()),
	};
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
