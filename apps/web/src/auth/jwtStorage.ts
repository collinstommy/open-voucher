import {
	type DeploymentTarget,
	getActiveDeploymentTarget,
} from "@/lib/deployment";
import {
	MiniAppAuthError,
	requestMiniAppJwt,
} from "@open-voucher/backend/src/lib/miniAppAuth";
import {
	clearStoredJwtToken,
	getJwtStorageKey,
	isJwtExpired as isSessionJwtExpired,
	readStoredJwtToken,
	writeStoredJwtToken,
} from "@open-voucher/backend/src/lib/authSession";

export function getJwtKey(
	target: DeploymentTarget = getActiveDeploymentTarget(),
) {
	return getJwtStorageKey(target);
}

function telegramInitData() {
	if (typeof window === "undefined") return undefined;
	return (window as Window & { Telegram?: { WebApp?: { initData?: string } } })
		.Telegram?.WebApp?.initData;
}

export function readStoredJwt(
	target: DeploymentTarget = getActiveDeploymentTarget(),
): string | null {
	// A fresh Telegram launch must authenticate the current bot and account.
	if (typeof window === "undefined" || telegramInitData()) return null;
	return readStoredJwtToken(window.localStorage, target);
}

export function writeStoredJwt(
	jwt: string,
	target: DeploymentTarget = getActiveDeploymentTarget(),
) {
	writeStoredJwtToken(window.localStorage, target, jwt);
}

export function clearStoredJwt(
	target: DeploymentTarget = getActiveDeploymentTarget(),
) {
	if (typeof window === "undefined") return;
	clearStoredJwtToken(window.localStorage, target);
}

export function isJwtExpired(jwt: string): boolean {
	return isSessionJwtExpired(jwt);
}

/** Fetch JWT from the selected deployment only. Never retries another database. */
export async function fetchJwt(
	target: DeploymentTarget = getActiveDeploymentTarget(),
): Promise<string> {
	const existing = readStoredJwt(target);
	if (existing) return existing;

	const isLocalhost = window.location.hostname === "localhost";

	const result = await requestMiniAppJwt({
		target,
		mode: isLocalhost ? "dev" : "telegram",
		initData: telegramInitData(),
		fetchImpl: fetch,
	});
	if (!result.ok) {
		throw new MiniAppAuthError(result.error);
	}

	writeStoredJwt(result.token, target);
	return result.token;
}
