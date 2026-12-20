import { resolveDeploymentEndpoints } from "./deploymentConfig";
import { getRegionDisplayName } from "./miniAppContent";
import {
	REGIONAL_PROFILES,
	type DeploymentTarget,
	type Environment,
	type Region,
	type RegionalProfile,
} from "./regionalConfig";
import { validateJwtForTarget } from "./authSession";

export type MiniAppAuthFailureKind =
	| "open-in-telegram"
	| "bot-mismatch"
	| "expired"
	| "start-bot-first"
	| "configuration"
	| "network"
	| "token-mismatch"
	| "failed";

export type MiniAppOtherAppAction = {
	readonly region: Region;
	readonly href: string;
	readonly label: string;
	readonly botHandle: string | null;
};

export type MiniAppAuthErrorInfo = {
	readonly kind: MiniAppAuthFailureKind;
	readonly title: string;
	readonly message: string;
	readonly otherApp?: MiniAppOtherAppAction;
};

export class MiniAppAuthError extends Error {
	readonly info: MiniAppAuthErrorInfo;

	constructor(info: MiniAppAuthErrorInfo) {
		super(info.message);
		this.name = "MiniAppAuthError";
		this.info = info;
	}
}

export type MiniAppFetchResponse = {
	readonly ok: boolean;
	readonly status: number;
	json(): Promise<unknown>;
};

export type MiniAppFetch = (
	input: string,
	init?: RequestInit,
) => Promise<MiniAppFetchResponse>;

export type MiniAppJwtResult =
	| { readonly ok: true; readonly token: string }
	| { readonly ok: false; readonly error: MiniAppAuthErrorInfo };

export type MiniAppAuthMode = "telegram" | "dev";

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function botLabel(handle: string | null, region: Region): string {
	return handle ? `@${handle}` : `the ${getRegionDisplayName(region)} bot`;
}

export function createBotMismatchError(
	profile: RegionalProfile,
	environment: Environment,
): MiniAppAuthErrorInfo {
	const otherRegion: Region = profile.region === "ni" ? "ie" : "ni";
	const otherProfile = REGIONAL_PROFILES[otherRegion];
	const regionName = getRegionDisplayName(profile.region);
	const otherRegionName = getRegionDisplayName(otherRegion);
	const currentBot = botLabel(
		profile.botHandles[environment],
		profile.region,
	);
	const otherBot = botLabel(otherProfile.botHandles[environment], otherRegion);
	const otherBotDetail = otherProfile.botHandles[environment]
		? `@${otherProfile.botHandles[environment]}`
		: otherBot;

	return {
		kind: "bot-mismatch",
		title: "This Telegram session is for a different bot",
		message:
			`This page is for the ${regionName} app, but this Telegram session does not match ${currentBot}. ` +
			`If you opened it from ${otherBot}, open the ${otherRegionName} app instead by tapping My Account in ${otherBotDetail} or using the link below. ` +
			`If you meant to use ${regionName}, open ${currentBot} and tap My Account.`,
		otherApp: {
			region: otherRegion,
			href: otherProfile.routes.miniApp,
			label: `Open the ${otherRegionName} app`,
			botHandle: otherProfile.botHandles[environment],
		},
	};
}

function openInTelegramError(
	profile: RegionalProfile,
	environment: Environment,
): MiniAppAuthErrorInfo {
	const bot = botLabel(profile.botHandles[environment], profile.region);
	return {
		kind: "open-in-telegram",
		title: "Open this page in Telegram",
		message: `This page needs Telegram sign-in. Open ${bot} and tap My Account to launch the app.`,
	};
}

function configurationError(message?: string): MiniAppAuthErrorInfo {
	return {
		kind: "configuration",
		title: "This app is not configured",
		message:
			message && !/secret|token|key/i.test(message)
				? message
				: "Sign-in is not configured for this deployment yet. No account data was loaded.",
	};
}

export function classifyMiniAppAuthFailure(input: {
	readonly profile: RegionalProfile;
	readonly environment: Environment;
	readonly status?: number;
	readonly serverError?: string;
}): MiniAppAuthErrorInfo {
	const serverError = input.serverError?.trim() ?? "";
	const lower = serverError.toLowerCase();
	const status = input.status ?? 0;

	if (lower.includes("invalid initdata hash") || status === 403) {
		const devOnly = lower.includes("dev auth is only available");
		if (devOnly) {
			return configurationError(
				"Development sign-in is not available on this deployment.",
			);
		}
		return createBotMismatchError(input.profile, input.environment);
	}
	if (lower.includes("initdata expired")) {
		return {
			kind: "expired",
			title: "Telegram session expired",
			message:
				"Close this page and reopen it from the bot's My Account button.",
		};
	}
	if (
		lower.includes("missing initdata") ||
		lower.includes("open this page in telegram")
	) {
		return openInTelegramError(input.profile, input.environment);
	}
	if (lower.includes("user not found")) {
		return {
			kind: "start-bot-first",
			title: "Start the bot first",
			message: `Send /start to ${botLabel(input.profile.botHandles[input.environment], input.profile.region)} in Telegram, then open My Account again.`,
		};
	}
	if (
		lower.includes("server configuration error") ||
		lower.includes("not configured") ||
		lower.includes("missing deployment environment") ||
		lower.includes("unknown region") ||
		lower.includes("no ni production deployment") ||
		lower.includes("dev auth is only available")
	) {
		return configurationError(serverError);
	}

	return {
		kind: "failed",
		title: "Couldn't sign in",
		message:
			serverError && serverError.length <= 160
				? serverError
				: `Sign-in failed${status ? ` (${status})` : ""}. No account data was loaded.`,
	};
}

export function getMiniAppAuthUrl(
	target: DeploymentTarget,
	mode: MiniAppAuthMode,
): string {
	const { siteUrl } = resolveDeploymentEndpoints(target);
	return `${siteUrl}/api/${mode === "dev" ? "dev-auth" : "telegram-auth"}`;
}

export async function requestMiniAppJwt(input: {
	readonly target: DeploymentTarget;
	readonly mode: MiniAppAuthMode;
	readonly initData?: string;
	readonly fetchImpl: MiniAppFetch;
	readonly now?: number;
}): Promise<MiniAppJwtResult> {
	const { fetchImpl } = input;
	const profile = REGIONAL_PROFILES[input.target.region];
	const environment = input.target.environment;

	if (input.mode === "telegram" && !input.initData?.trim()) {
		return { ok: false, error: openInTelegramError(profile, environment) };
	}

	const url = getMiniAppAuthUrl(input.target, input.mode);
	const init: RequestInit =
		input.mode === "telegram"
			? {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ initData: input.initData }),
				}
			: { method: "POST" };

	let response: MiniAppFetchResponse;
	try {
		response = await fetchImpl(url, init);
	} catch {
		return {
			ok: false,
			error: {
				kind: "network",
				title: "Couldn't reach the app",
				message: `Could not connect to the ${getRegionDisplayName(profile.region)} service. Check your connection and try again.`,
			},
		};
	}

	let payload: unknown = null;
	try {
		payload = await response.json();
	} catch {
		payload = null;
	}
	const data = isRecord(payload) ? payload : null;

	if (!response.ok) {
		return {
			ok: false,
			error: classifyMiniAppAuthFailure({
				profile,
				environment,
				status: response.status,
				serverError:
					typeof data?.error === "string" ? data.error : undefined,
			}),
		};
	}

	const token = typeof data?.jwt === "string" ? data.jwt : null;
	if (!token) {
		return {
			ok: false,
			error: classifyMiniAppAuthFailure({
				profile,
				environment,
				status: response.status,
				serverError: "Authentication response did not include a session token",
			}),
		};
	}

	const validation = validateJwtForTarget(
		token,
		input.target,
		input.now ?? Date.now(),
	);
	if (!validation.ok) {
		return {
			ok: false,
			error: {
				kind: "token-mismatch",
				title: "Session does not match this app",
				message: `${validation.reason}. No account data was loaded.`,
			},
		};
	}

	return { ok: true, token };
}
