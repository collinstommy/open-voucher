import type { DeploymentTarget, Environment } from "./regionalConfig";

export interface SessionStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export type JwtSessionClaims = {
	readonly exp?: number;
	readonly region?: string;
	readonly environment?: string;
	readonly [key: string]: unknown;
};

export type JwtValidationResult =
	| { readonly ok: true; readonly claims: JwtSessionClaims }
	| { readonly ok: false; readonly reason: string };

export function getJwtStorageKey(target: DeploymentTarget): string {
	return `jwt-${target.region}-${target.environment}`;
}

export function getAdminStorageKey(target: DeploymentTarget): string {
	return `admin-token-${target.region}-${target.environment}`;
}

export function getLegacyJwtStorageKey(environment: Environment): string {
	return `jwt-${environment === "development" ? "dev" : "prod"}`;
}

export function getLegacyAdminStorageKey(environment: Environment): string {
	return `admin-token-${environment === "development" ? "dev" : "prod"}`;
}

export function parseJwtClaims(token: string): JwtSessionClaims | null {
	const parts = token.split(".");
	if (parts.length !== 3) return null;
	const encoded = parts[1];
	if (!encoded) return null;
	try {
		const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
		const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
		const binary = atob(padded);
		const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
		const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return null;
		}
		return parsed as JwtSessionClaims;
	} catch {
		return null;
	}
}

export function isJwtExpired(token: string, now: number = Date.now()): boolean {
	const claims = parseJwtClaims(token);
	if (!claims || typeof claims.exp !== "number") return true;
	return claims.exp * 1000 <= now;
}

export function validateJwtForTarget(
	token: string,
	target: DeploymentTarget,
	now: number = Date.now(),
): JwtValidationResult {
	const claims = parseJwtClaims(token);
	if (!claims) return { ok: false, reason: "Invalid session token" };
	if (typeof claims.exp !== "number") {
		return { ok: false, reason: "Session token is missing an expiry" };
	}
	if (claims.exp * 1000 <= now) {
		return { ok: false, reason: "Session token expired" };
	}

	if (target.region === "ni") {
		if (claims.region !== "ni") {
			return { ok: false, reason: 'Session token is not for the "ni" region' };
		}
		if (claims.environment !== target.environment) {
			return {
				ok: false,
				reason: `Session token is not for the "${target.environment}" environment`,
			};
		}
	} else {
		if (claims.region !== undefined && claims.region !== "ie") {
			return { ok: false, reason: 'Session token is not for the "ie" region' };
		}
		if (
			claims.environment !== undefined &&
			claims.environment !== target.environment
		) {
			return {
				ok: false,
				reason: `Session token is not for the "${target.environment}" environment`,
			};
		}
	}

	return { ok: true, claims };
}

export function readStoredJwtToken(
	storage: SessionStorage,
	target: DeploymentTarget,
	now: number = Date.now(),
): string | null {
	const key = getJwtStorageKey(target);
	const stored = storage.getItem(key);
	if (stored !== null) {
		if (validateJwtForTarget(stored, target, now).ok) return stored;
		storage.removeItem(key);
		return null;
	}

	// Only IE may inherit the pre-region storage key. NI never reads it.
	if (target.region !== "ie") return null;
	const legacyKey = getLegacyJwtStorageKey(target.environment);
	const legacy = storage.getItem(legacyKey);
	if (legacy === null) return null;

	if (validateJwtForTarget(legacy, target, now).ok) {
		storage.setItem(key, legacy);
		storage.removeItem(legacyKey);
		return legacy;
	}
	storage.removeItem(legacyKey);
	return null;
}

export function writeStoredJwtToken(
	storage: SessionStorage,
	target: DeploymentTarget,
	token: string,
	now: number = Date.now(),
): void {
	const validation = validateJwtForTarget(token, target, now);
	if (!validation.ok) {
		storage.removeItem(getJwtStorageKey(target));
		throw new Error(
			`Refusing to store mismatched session token: ${validation.reason}`,
		);
	}
	storage.setItem(getJwtStorageKey(target), token);
}

export function clearStoredJwtToken(
	storage: SessionStorage,
	target: DeploymentTarget,
): void {
	storage.removeItem(getJwtStorageKey(target));
	if (target.region === "ie") {
		storage.removeItem(getLegacyJwtStorageKey(target.environment));
	}
}

export function readStoredAdminToken(
	storage: SessionStorage,
	target: DeploymentTarget,
): string | null {
	const key = getAdminStorageKey(target);
	const stored = storage.getItem(key);
	if (stored !== null) return stored;

	if (target.region !== "ie") return null;
	const legacyKey = getLegacyAdminStorageKey(target.environment);
	const legacy = storage.getItem(legacyKey);
	if (legacy === null) return null;
	storage.setItem(key, legacy);
	storage.removeItem(legacyKey);
	return legacy;
}

export function writeStoredAdminToken(
	storage: SessionStorage,
	target: DeploymentTarget,
	token: string,
): void {
	storage.setItem(getAdminStorageKey(target), token);
}

export function clearStoredAdminToken(
	storage: SessionStorage,
	target: DeploymentTarget,
): void {
	storage.removeItem(getAdminStorageKey(target));
	if (target.region === "ie") {
		storage.removeItem(getLegacyAdminStorageKey(target.environment));
	}
}
