import type { AuthConfig } from "convex/server";
import type { Environment, Region } from "./regionalConfig";

// Public JWT configuration shared by signing and verification. Private keys
// stay in the Convex deployment environment as JWT_PRIVATE_KEY and are never
// read by auth.config.ts or bundled into the web app.
export const JWT_ISSUER = "https://www.openvouchers.org";
export const JWT_AUDIENCE = "open-voucher";
export const JWT_ALGORITHM = "RS256";
export const JWT_KEY_ID_ENV = "JWT_KEY_ID";
export const JWT_JWKS_ENV = "JWT_JWKS";
export const JWT_PRIVATE_KEY_ENV = "JWT_PRIVATE_KEY";
export const LEGACY_IE_JWT_KID = "open-voucher-key-1";

// Existing IE deployment verification key. When REGION is absent/ie and the
// runtime target is validated as IE, auth config falls back to this key so
// existing deployments without JWT_JWKS keep working. NI never uses it.
export const LEGACY_IE_JWKS_BASE64 =
	"eyJrZXlzIjpbeyJlIjoiQVFBQiIsImt0eSI6IlJTQSIsIm4iOiJ0TDNBRGI3bC13S0tRRE5PTlNDczJHOFZrM3RfQjNVOVliUnYwS3hFREdSV08wWGVUcHBxcE1xaGg5MjF0TDB0NEkxQlQ5dmw5UGNCX1A3c3VzOWYySWQtckhpaWRSRWJWWXZJVk5YSWozYlo4Z0JsRU10SFZnMkJ4MG5xdC13eU56bVdkbVpvYktLSTlPUUFFb3VXRElqWGZQMGFXanNESHk1bjJuY3YtUjVPTU1wTnBqakNNYUZBRlFkRW5UQV90aXRVWVZHcG1wb25HcmRPemRlelBBekRKMzJBaU1UeEgtRzZQdFBfRkhLQi1NSmdzNk5lUDRFVFV1ZWpPWUcza3NEekE3THBZNlA4UFI0dWZqR2hpRUFTdG5YbGVXejJoaUd1bS1IWXFpUEM2Z1dUOUJad0dFQXlFOWpOaEx2aVA0bkVBeGdDTHdEcGhwQ0ltQUVmTnciLCJraWQiOiJvcGVuLXZvdWNoZXIta2V5LTEiLCJhbGciOiJSUzI1NiIsInVzZSI6InNpZyJ9XX0=";
export const LEGACY_IE_JWKS = `data:application/json;base64,${LEGACY_IE_JWKS_BASE64}`;

export type JwtRuntimeEnv = Readonly<Record<string, string | null | undefined>>;

export type JwtVerificationConfig = {
	readonly issuer: string;
	readonly audience: string;
	readonly algorithm: typeof JWT_ALGORITHM;
	readonly jwks: string;
};

export type JwtSigningConfig = JwtVerificationConfig & {
	readonly region: Region;
	readonly environment: Environment;
	readonly kid: string;
	readonly privateKey: string;
};

export type ParsedJwks = {
	keys: Record<string, unknown>[];
};

function base64Encode(value: string): string {
	return btoa(value);
}

function base64Decode(value: string): string {
	return atob(value);
}

export function resolveJwtJwks(value: string | null | undefined): string {
	const jwks = value?.trim();
	if (!jwks) {
		throw new Error(
			`${JWT_JWKS_ENV} is not configured for this deployment. Set it to the deployment's public JWKS data URI or URL.`,
		);
	}
	if (jwks.startsWith("{") || jwks.startsWith("[")) {
		return `data:application/json;base64,${base64Encode(jwks)}`;
	}
	return jwks;
}

export function parseJwtJwks(jwks: string): ParsedJwks {
	const normalized = resolveJwtJwks(jwks);
	let json: string;
	if (normalized.startsWith("data:application/json;base64,")) {
		json = base64Decode(
			normalized.slice("data:application/json;base64,".length),
		);
	} else if (normalized.startsWith("data:application/json,")) {
		json = decodeURIComponent(
			normalized.slice("data:application/json,".length),
		);
	} else if (normalized.startsWith("{")) {
		json = normalized;
	} else {
		throw new Error(
			`${JWT_JWKS_ENV} must be a local JSON Web Key Set for key id resolution. Set ${JWT_KEY_ID_ENV} when using a remote JWKS URL.`,
		);
	}

	try {
		const parsed = JSON.parse(json) as { keys?: unknown };
		if (!Array.isArray(parsed.keys)) {
			throw new Error("missing keys array");
		}
		return { keys: parsed.keys as Record<string, unknown>[] };
	} catch {
		throw new Error(`${JWT_JWKS_ENV} is not a valid JSON Web Key Set.`);
	}
}

function jwkIdentity(key: Record<string, unknown>): string | null {
	if (typeof key.kty !== "string") return null;
	if (
		key.kty === "RSA" &&
		typeof key.n === "string" &&
		typeof key.e === "string"
	) {
		return `RSA:${key.n}:${key.e}`;
	}
	if (
		key.kty === "EC" &&
		key.crv !== undefined &&
		key.x !== undefined &&
		key.y !== undefined
	) {
		return `EC:${String(key.crv)}:${String(key.x)}:${String(key.y)}`;
	}
	return null;
}

function jwksKeyIdentities(jwks: string): string[] {
	return parseJwtJwks(jwks)
		.keys.map(jwkIdentity)
		.filter((identity): identity is string => identity !== null)
		.sort();
}

export function usesLegacyIeJwks(jwks: string): boolean {
	try {
		const legacyIdentities = jwksKeyIdentities(LEGACY_IE_JWKS);
		if (legacyIdentities.length === 0) return false;
		const identities = new Set(jwksKeyIdentities(jwks));
		return legacyIdentities.some((identity) => identities.has(identity));
	} catch {
		return false;
	}
}

export function getJwtJwksKid(jwks: string): string | undefined {
	try {
		const parsed = parseJwtJwks(jwks);
		return parsed.keys
			.map((key) => key.kid)
			.find((kid): kid is string => typeof kid === "string" && kid !== "");
	} catch {
		return undefined;
	}
}

export function resolveJwtKid(
	configuredKeyId: string | null | undefined,
	jwks: string,
): string {
	const explicit = configuredKeyId?.trim();
	if (explicit) return explicit;
	return getJwtJwksKid(jwks) ?? LEGACY_IE_JWT_KID;
}

export function resolveJwtJwksForDeployment(
	deployment: { readonly region: Region; readonly environment: Environment },
	env: JwtRuntimeEnv,
): string {
	const configured = env.JWT_JWKS?.trim();
	if (!configured) {
		if (deployment.region === "ie") return LEGACY_IE_JWKS;
		throw new Error(
			`${JWT_JWKS_ENV} is not configured for the ni ${deployment.environment} deployment. Set it to the NI deployment's own public JWKS data URI or URL.`,
		);
	}

	const jwks = resolveJwtJwks(configured);
	if (deployment.region === "ni" && usesLegacyIeJwks(jwks)) {
		throw new Error(
			`${JWT_JWKS_ENV} for the NI deployment must be the NI deployment's own key set, not the legacy IE key set.`,
		);
	}
	return jwks;
}

export function buildAuthConfig(jwks: string): AuthConfig {
	return {
		providers: [
			{
				type: "customJwt",
				applicationID: JWT_AUDIENCE,
				issuer: JWT_ISSUER,
				jwks: resolveJwtJwks(jwks),
				algorithm: JWT_ALGORITHM,
			},
		],
	};
}

export function assertTokenMatchesDeployment(
	claims: {
		readonly region?: unknown;
		readonly environment?: unknown;
		readonly [key: string]: unknown;
	},
	target: { readonly region: Region; readonly environment: Environment },
): void {
	if (target.region === "ni") {
		if (claims.region !== "ni") {
			throw new Error('Unauthorized: token region does not match "ni"');
		}
		if (claims.environment !== target.environment) {
			throw new Error(
				`Unauthorized: token environment does not match "${target.environment}"`,
			);
		}
		return;
	}

	if (claims.region !== undefined && claims.region !== "ie") {
		throw new Error('Unauthorized: token region does not match "ie"');
	}
	if (
		claims.environment !== undefined &&
		claims.environment !== target.environment
	) {
		throw new Error(
			`Unauthorized: token environment does not match "${target.environment}"`,
		);
	}
}
