import {
	resolveDeploymentEndpoints,
	type DeploymentEndpoints,
} from "./deploymentConfig";
import {
	REGIONAL_PROFILES,
	resolveDeployment,
	type DeploymentTarget,
	type Environment,
	type Region,
	type RegionalProfile,
	type ResolvedDeployment,
} from "./regionalConfig";

export const MINI_APP_SCREEN_SEGMENTS = {
	home: "",
	availability: "/availability",
	"my-uploads": "/my-uploads",
	"my-claims": "/my-claims",
	transactions: "/transactions",
	faq: "/faq",
	feedback: "/feedback",
} as const;

export type MiniAppScreen = keyof typeof MINI_APP_SCREEN_SEGMENTS;
export type MiniAppBasePath = "/app" | "/ni/app";
export type AdminBasePath = "/admin" | "/ni/admin";
export type MiniAppScreenPath =
	(typeof MINI_APP_SCREEN_SEGMENTS)[MiniAppScreen];
export type MiniAppHref = `${MiniAppBasePath}${MiniAppScreenPath}`;

const SCREEN_ENTRIES = Object.entries(MINI_APP_SCREEN_SEGMENTS) as Array<
	[MiniAppScreen, MiniAppScreenPath]
>;

export function getMiniAppBasePath(region: Region): MiniAppBasePath {
	return REGIONAL_PROFILES[region].routes.miniApp === "/ni/app"
		? "/ni/app"
		: "/app";
}

export function buildMiniAppHref(
	region: Region,
	screen: MiniAppScreen = "home",
): MiniAppHref {
	return `${getMiniAppBasePath(region)}${MINI_APP_SCREEN_SEGMENTS[screen]}`;
}

export function getAdminBasePath(region: Region): AdminBasePath {
	return region === "ni" ? "/ni/admin" : "/admin";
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
	const roots: ReadonlyArray<{
		readonly region: Region;
		readonly basePath: AdminBasePath;
	}> = [
		{ region: "ni", basePath: "/ni/admin" },
		{ region: "ie", basePath: "/admin" },
	];
	for (const root of roots) {
		if (
			normalized === root.basePath ||
			normalized.startsWith(`${root.basePath}/`)
		) {
			return {
				kind: "admin",
				pathname: normalized,
				region: root.region,
				basePath: root.basePath,
				restPath:
					normalized === root.basePath
						? ""
						: normalized.slice(root.basePath.length),
			};
		}
	}
	return null;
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

export type MiniAppPathResolution =
	| {
			readonly kind: "mini-app";
			readonly pathname: string;
			readonly region: Region;
			readonly profile: RegionalProfile;
			readonly basePath: MiniAppBasePath;
			readonly screen: MiniAppScreen;
			readonly screenPath: MiniAppScreenPath;
	  }
	| { readonly kind: "not-mini-app"; readonly pathname: string }
	| {
			readonly kind: "unknown";
			readonly pathname: string;
			readonly reason: string;
	  };

const MINI_APP_ROOTS: ReadonlyArray<{
	readonly region: Region;
	readonly basePath: MiniAppBasePath;
}> = [
	{ region: "ni", basePath: "/ni/app" },
	{ region: "ie", basePath: "/app" },
];

export function resolveMiniAppPath(
	pathname: string | null | undefined,
): MiniAppPathResolution {
	const normalized = normalizeWebPathname(pathname);

	for (const root of MINI_APP_ROOTS) {
		if (
			normalized !== root.basePath &&
			!normalized.startsWith(`${root.basePath}/`)
		) {
			continue;
		}

		const remainder =
			normalized === root.basePath
				? ""
				: normalized.slice(root.basePath.length);
		const match = SCREEN_ENTRIES.find(([, segment]) => segment === remainder);
		const profile = REGIONAL_PROFILES[root.region];
		if (!match) {
			return {
				kind: "unknown",
				pathname: normalized,
				reason: `Unknown Mini App screen "${remainder || "/"}" for ${root.region.toUpperCase()}.`,
			};
		}
		const [screen, screenPath] = match;
		return {
			kind: "mini-app",
			pathname: normalized,
			region: root.region,
			profile,
			basePath: root.basePath,
			screen,
			screenPath,
		};
	}

	if (
		normalized === "/ni" ||
		(normalized.startsWith("/ni/") && resolveAdminPath(normalized) === null)
	) {
		return {
			kind: "unknown",
			pathname: normalized,
			reason:
				'Unknown Northern Ireland target. Use "/ni/app" for the Northern Ireland Mini App.',
		};
	}

	return { kind: "not-mini-app", pathname: normalized };
}

function isKnownSitePath(pathname: string): boolean {
	return (
		pathname === "/" ||
		pathname === "/telegram" ||
		pathname === REGIONAL_PROFILES.ni.routes.telegram ||
		pathname === "/updates" ||
		resolveAdminPath(pathname) !== null
	);
}

type ResolvedWebDeployment = {
	readonly target: DeploymentTarget;
	readonly deployment: ResolvedDeployment;
	readonly endpoints: DeploymentEndpoints;
};

export type WebRouteResolution =
	| ({
			readonly kind: "mini-app";
			readonly pathname: string;
			readonly region: Region;
			readonly environment: Environment;
			readonly profile: RegionalProfile;
			readonly basePath: MiniAppBasePath;
			readonly screen: MiniAppScreen;
			readonly screenPath: MiniAppScreenPath;
	  } & ResolvedWebDeployment)
	| ({
			readonly kind: "site";
			readonly pathname: string;
			readonly region: Region;
			readonly environment: Environment;
			readonly profile: RegionalProfile;
	  } & ResolvedWebDeployment)
	| {
			readonly kind: "unknown";
			readonly pathname: string;
			readonly reason: string;
	  };

export function resolveWebRoute(input: {
	readonly pathname: string | null | undefined;
	readonly environment: Environment;
}): WebRouteResolution {
	const pathname = normalizeWebPathname(input.pathname);
	const miniApp = resolveMiniAppPath(pathname);

	if (miniApp.kind === "unknown") {
		return { kind: "unknown", pathname, reason: miniApp.reason };
	}
	if (miniApp.kind === "not-mini-app" && !isKnownSitePath(pathname)) {
		return {
			kind: "unknown",
			pathname,
			reason: `Unknown app route "${pathname}".`,
		};
	}

	const adminPath = resolveAdminPath(pathname);
	const region: Region =
		miniApp.kind === "mini-app"
			? miniApp.region
			: adminPath !== null
				? adminPath.region
				: "ie";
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
		const profile = deployment.profile;

		if (miniApp.kind === "mini-app") {
			return {
				kind: "mini-app",
				pathname,
				region,
				environment: input.environment,
				profile,
				basePath: miniApp.basePath,
				screen: miniApp.screen,
				screenPath: miniApp.screenPath,
				target,
				deployment,
				endpoints,
			};
		}

		return {
			kind: "site",
			pathname,
			region,
			environment: input.environment,
			profile,
			target,
			deployment,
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
