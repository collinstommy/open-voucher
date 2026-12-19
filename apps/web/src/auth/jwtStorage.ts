import {
	type DeploymentTarget,
	getActiveDeploymentTarget,
	getDeploymentEndpoints,
} from "@/lib/deployment";
import {
	clearStoredJwtToken,
	getJwtStorageKey,
	isJwtExpired as isSessionJwtExpired,
	readStoredJwtToken,
	validateJwtForTarget,
	writeStoredJwtToken,
} from "@open-voucher/backend/src/lib/authSession";

export function getJwtKey(
	target: DeploymentTarget = getActiveDeploymentTarget(),
) {
	return getJwtStorageKey(target);
}

export function readStoredJwt(
	target: DeploymentTarget = getActiveDeploymentTarget(),
): string | null {
	if (typeof window === "undefined") return null;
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

function getSiteUrl(target: DeploymentTarget) {
	return getDeploymentEndpoints(target).siteUrl;
}

export function isJwtExpired(jwt: string): boolean {
	return isSessionJwtExpired(jwt);
}

/** Fetch JWT from HTTP (Telegram or dev). Persists to localStorage. */
export async function fetchJwt(
	target: DeploymentTarget = getActiveDeploymentTarget(),
): Promise<string> {
	const existing = readStoredJwt(target);
	if (existing) return existing;

	const siteUrl = getSiteUrl(target);

	if (window.location.hostname === "localhost") {
		const res = await fetch(`${siteUrl}/api/dev-auth`, { method: "POST" });
		const data = await res.json();
		if (!res.ok) throw new Error(data.error ?? "Dev auth failed");
		const validation = validateJwtForTarget(data.jwt, target);
		if (!validation.ok) {
			throw new Error(`Authentication token mismatch: ${validation.reason}`);
		}
		writeStoredJwt(data.jwt, target);
		return data.jwt;
	}

	const tg = (
		window as Window & { Telegram?: { WebApp?: { initData?: string } } }
	).Telegram?.WebApp;
	if (!tg?.initData) {
		throw new Error("Open this page in Telegram");
	}

	const res = await fetch(`${siteUrl}/api/telegram-auth`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ initData: tg.initData }),
	});
	const data = await res.json();
	if (!res.ok) throw new Error(data.error ?? "Authentication failed");

	const validation = validateJwtForTarget(data.jwt, target);
	if (!validation.ok) {
		throw new Error(`Authentication token mismatch: ${validation.reason}`);
	}
	writeStoredJwt(data.jwt, target);
	return data.jwt;
}
