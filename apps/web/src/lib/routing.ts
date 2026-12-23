import {
	resolveDeploymentEndpoints,
	type DeploymentEndpoints,
} from "@open-voucher/backend/src/lib/deploymentConfig";
import {
	resolveDeployment,
	type DeploymentTarget,
	type Environment,
	type Region,
	type RegionalProfile,
} from "@open-voucher/backend/src/lib/regionalConfig";

export const MINI_APP_SCREEN_SEGMENTS = {
	home: "",
	availability: "/availability",
	"my-uploads": "/my-uploads",
	"my-claims": "/my-claims",
	transactions: "/transactions",
	faq: "/faq",
	feedback: "/feedback",
	wrapped: "/wrapped",
} as const;

export type MiniAppScreen = keyof typeof MINI_APP_SCREEN_SEGMENTS;
export type MiniAppBasePath = "/app" | "/ni/app";
export type AdminBasePath = "/admin" | "/ni/admin";
export type MiniAppScreenPath =
	(typeof MINI_APP_SCREEN_SEGMENTS)[MiniAppScreen];
export type MiniAppHref = Exclude<`${MiniAppBasePath}${MiniAppScreenPath}`, "/ni/app/wrapped">;

export function getMiniAppBasePath(region: Region): MiniAppBasePath {
	return region === "ni" ? "/ni/app" : "/app";
}

export function buildMiniAppHref(
	region: Region,
	screen: MiniAppScreen = "home",
): MiniAppHref {
	if (screen === "wrapped") {
		if (region !== "ie") throw new Error("Wrapped is only available in Ireland.");
		return "/app/wrapped";
	}
	return `${getMiniAppBasePath(region)}${MINI_APP_SCREEN_SEGMENTS[screen]}`;
}

export function getAdminBasePath(region: Region): AdminBasePath {
	return region === "ni" ? "/ni/admin" : "/admin";
}

export function normalizeWebPathname(
	pathname: string | null | undefined,
): string {
	const raw = (pathname ?? "/").split(/[?#]/, 1)[0] || "/";
	const withLeadingSlash = raw.startsWith("/") ? raw : `/${raw}`;
	const collapsed = withLeadingSlash.replace(/\/{2,}/g, "/");
	if (collapsed.length > 1) return collapsed.replace(/\/+$/, "");
	return collapsed;
}

export type AdminPathResolution = {
	readonly kind: "admin";
	readonly pathname: string;
	readonly region: Region;
	readonly basePath: AdminBasePath;
	readonly restPath: string;
};

export function resolveAdminPath(
	pathname: string | null | undefined,
): AdminPathResolution | null {
	const normalized = normalizeWebPathname(pathname);
	for (const region of ["ni", "ie"] as const) {
		const basePath = getAdminBasePath(region);
		if (normalized === basePath || normalized.startsWith(`${basePath}/`)) {
			return {
				kind: "admin",
				pathname: normalized,
				region,
				basePath,
				restPath: normalized.slice(basePath.length),
			};
		}
	}
	return null;
}

export type WebRouteResolution =
	| {
			readonly kind: "mini-app";
			readonly pathname: string;
			readonly region: Region;
			readonly environment: Environment;
			readonly profile: RegionalProfile;
			readonly basePath: MiniAppBasePath;
			readonly screen: MiniAppScreen;
			readonly screenPath: MiniAppScreenPath;
			readonly target: DeploymentTarget;
			readonly endpoints: DeploymentEndpoints;
	  }
	| {
			readonly kind: "site";
			readonly pathname: string;
			readonly region: Region;
			readonly environment: Environment;
			readonly profile: RegionalProfile;
			readonly target: DeploymentTarget;
			readonly endpoints: DeploymentEndpoints;
	  }
	| {
			readonly kind: "unknown";
			readonly pathname: string;
			readonly reason: string;
	  };

const SCREEN_ENTRIES = Object.entries(MINI_APP_SCREEN_SEGMENTS) as Array<
	[MiniAppScreen, MiniAppScreenPath]
>;

type MiniAppMatch =
	| {
			readonly kind: "mini-app";
			readonly region: Region;
			readonly basePath: MiniAppBasePath;
			readonly screen: MiniAppScreen;
			readonly screenPath: MiniAppScreenPath;
	  }
	| {
			readonly kind: "unknown";
			readonly pathname: string;
			readonly reason: string;
	  };

function resolveMiniApp(pathname: string): MiniAppMatch | null {
	for (const region of ["ni", "ie"] as const) {
		const basePath = getMiniAppBasePath(region);
		if (pathname !== basePath && !pathname.startsWith(`${basePath}/`)) {
			continue;
		}
		const remainder = pathname.slice(basePath.length);
		const match = SCREEN_ENTRIES.find(([, segment]) => segment === remainder);
		if (!match || (region === "ni" && match[0] === "wrapped")) {
			return {
				kind: "unknown",
				pathname,
				reason: `Unknown Mini App screen "${remainder || "/"}" for ${region.toUpperCase()}.`,
			};
		}
		return {
			kind: "mini-app",
			region,
			basePath,
			screen: match[0],
			screenPath: match[1],
		};
	}
	return null;
}

function resolveRegionForPath(
	pathname: string,
	admin: AdminPathResolution | null,
): Region {
	if (admin) return admin.region;
	if (pathname === "/telegram/ni") return "ni";
	return "ie";
}

function isKnownSitePath(pathname: string): boolean {
	return (
		pathname === "/" ||
		pathname === "/telegram" ||
		pathname === "/telegram/ni" ||
		pathname === "/updates" ||
		resolveAdminPath(pathname) !== null
	);
}

export function resolveWebRoute(input: {
	readonly pathname: string | null | undefined;
	readonly environment: Environment;
}): WebRouteResolution {
	const pathname = normalizeWebPathname(input.pathname);
	const admin = resolveAdminPath(pathname);
	const miniApp = resolveMiniApp(pathname);

	if (miniApp?.kind === "unknown") return miniApp;
	if (!miniApp && !isKnownSitePath(pathname)) {
		const reason =
			pathname === "/ni" || pathname.startsWith("/ni/")
				? 'Unknown Northern Ireland target. Use "/ni/app" for the Northern Ireland Mini App.'
				: `Unknown app route "${pathname}".`;
		return { kind: "unknown", pathname, reason };
	}

	const region =
		miniApp?.kind === "mini-app"
			? miniApp.region
			: resolveRegionForPath(pathname, admin);
	try {
		const deployment = resolveDeployment({
			region,
			environment: input.environment,
		});
		const endpoints = resolveDeploymentEndpoints({
			region,
			environment: input.environment,
		});
		const target: DeploymentTarget = {
			region,
			environment: input.environment,
		};
		if (miniApp?.kind === "mini-app") {
			return {
				kind: "mini-app",
				pathname,
				region,
				environment: input.environment,
				profile: deployment.profile,
				basePath: miniApp.basePath,
				screen: miniApp.screen,
				screenPath: miniApp.screenPath,
				target,
				endpoints,
			};
		}
		return {
			kind: "site",
			pathname,
			region,
			environment: input.environment,
			profile: deployment.profile,
			target,
			endpoints,
		};
	} catch (error) {
		return {
			kind: "unknown",
			pathname,
			reason:
				error instanceof Error ? error.message : "Unknown deployment target.",
		};
	}
}

export function getRouteTargetKey(target: DeploymentTarget): string {
	return `${target.region}:${target.environment}`;
}
