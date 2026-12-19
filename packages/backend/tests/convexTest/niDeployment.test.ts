import { describe, expect, test } from "vitest";
import {
	clearStoredAdminToken,
	clearStoredJwtToken,
	getAdminStorageKey,
	getJwtStorageKey,
	getLegacyJwtStorageKey,
	readStoredAdminToken,
	readStoredJwtToken,
	validateJwtForTarget,
	writeStoredAdminToken,
	writeStoredJwtToken,
	type JwtSessionClaims,
	type SessionStorage,
} from "../../src/lib/authSession";
import {
	assertTokenClaimsMatchRuntimeDeployment,
	DEPLOYMENT_ENDPOINTS,
	resolveDeploymentEndpoints,
	resolveRuntimeDeployment,
	resolveRuntimeDeploymentEndpoints,
	resolveRuntimeDeploymentForTarget,
} from "../../src/lib/deploymentConfig";
import { resolveWebDeployment } from "../../src/lib/webDeployment";

class MemoryStorage implements SessionStorage {
	private readonly values = new Map<string, string>();

	getItem(key: string) {
		return this.values.has(key) ? (this.values.get(key) as string) : null;
	}

	setItem(key: string, value: string) {
		this.values.set(key, value);
	}

	removeItem(key: string) {
		this.values.delete(key);
	}
}

function encodeSegment(value: unknown): string {
	return btoa(JSON.stringify(value))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
}

function makeToken(claims: JwtSessionClaims): string {
	return `${encodeSegment({ alg: "RS256", typ: "JWT" })}.${encodeSegment(claims)}.signature`;
}

const FUTURE = Math.floor(Date.now() / 1000) + 3600;
const PAST = Math.floor(Date.now() / 1000) - 60;

const IE_DEV = { region: "ie", environment: "development" } as const;
const NI_DEV = { region: "ni", environment: "development" } as const;

describe("deployment endpoint mapping", () => {
	test("maps each development region to its own Convex endpoints", () => {
		const ie = resolveDeploymentEndpoints({
			region: "ie",
			environment: "development",
		});
		const ni = resolveDeploymentEndpoints({
			region: "ni",
			environment: "development",
		});

		expect(ie).toMatchObject({
			project: "open-voucher",
			deploymentName: "fastidious-okapi-116",
			cloudUrl: "https://fastidious-okapi-116.convex.cloud",
			siteUrl: "https://fastidious-okapi-116.convex.site",
		});
		expect(ni).toMatchObject({
			project: "open-voucher-ni",
			deploymentName: "unique-hamster-81",
			cloudUrl: "https://unique-hamster-81.convex.cloud",
			siteUrl: "https://unique-hamster-81.convex.site",
		});
		expect(ie.cloudUrl).not.toBe(ni.cloudUrl);
		expect(ie.siteUrl).not.toBe(ni.siteUrl);
	});

	test("keeps legacy IE defaults and rejects unconfigured NI production", () => {
		expect(resolveDeploymentEndpoints({ environment: "development" })).toBe(
			DEPLOYMENT_ENDPOINTS.ie.development,
		);
		expect(
			resolveDeploymentEndpoints({ region: "ie", environment: "production" }),
		).toMatchObject({
			deploymentName: "whimsical-kudu-895",
			cloudUrl: "https://whimsical-kudu-895.convex.cloud",
			siteUrl: "https://whimsical-kudu-895.convex.site",
		});
		expect(() =>
			resolveDeploymentEndpoints({ region: "ni", environment: "production" }),
		).toThrow(/No NI production deployment is configured/);
	});

	test("guards runtime deployment settings before use", () => {
		expect(
			resolveRuntimeDeployment({
				ENVIRONMENT: "development",
			}),
		).toMatchObject({ region: "ie", environment: "development" });
		expect(
			resolveRuntimeDeployment({
				REGION: "ni",
				ENVIRONMENT: "development",
			}),
		).toMatchObject({ region: "ni", environment: "development" });
		expect(resolveRuntimeDeployment({})).toMatchObject({
			region: "ie",
			environment: "development",
		});
		expect(
			resolveRuntimeDeployment({
				REGION: "ni",
			}),
		).toMatchObject({ region: "ni", environment: "development" });
		expect(() =>
			resolveRuntimeDeployment({
				CONVEX_SITE_URL: "https://fastidious-okapi-116.convex.site",
			}),
		).toThrow(/Missing deployment environment/);
		expect(() =>
			resolveRuntimeDeployment({ REGION: "gb", ENVIRONMENT: "development" }),
		).toThrow(/Unknown region "gb"/);
		expect(() =>
			resolveRuntimeDeploymentForTarget(NI_DEV, {
				REGION: "ie",
				ENVIRONMENT: "development",
			}),
		).toThrow(/does not match the ni deployment target/);
		expect(() =>
			resolveRuntimeDeploymentForTarget(NI_DEV, {
				ENVIRONMENT: "development",
			}),
		).toThrow(/explicit REGION="ni"/);
	});

	test("validates built-in Convex URLs against the resolved deployment", () => {
		const ieUrls = {
			CONVEX_CLOUD_URL: "https://fastidious-okapi-116.convex.cloud",
			CONVEX_SITE_URL: "https://fastidious-okapi-116.convex.site/",
		};
		expect(
			resolveRuntimeDeployment({
				REGION: "ie",
				ENVIRONMENT: "development",
				...ieUrls,
			}),
		).toMatchObject({ region: "ie", environment: "development" });
		expect(
			resolveRuntimeDeploymentEndpoints({
				REGION: "ni",
				ENVIRONMENT: "development",
				CONVEX_CLOUD_URL: "https://unique-hamster-81.convex.cloud",
				CONVEX_SITE_URL: "https://unique-hamster-81.convex.site",
			}),
		).toMatchObject({ deploymentName: "unique-hamster-81" });

		expect(() =>
			resolveRuntimeDeployment({
				REGION: "ie",
				ENVIRONMENT: "development",
				...ieUrls,
				CONVEX_CLOUD_URL: "https://unique-hamster-81.convex.cloud",
			}),
		).toThrow(/CONVEX_CLOUD_URL/);
		expect(() =>
			resolveRuntimeDeployment({
				REGION: "ie",
				ENVIRONMENT: "development",
				...ieUrls,
				CONVEX_SITE_URL: "https://unique-hamster-81.convex.site",
			}),
		).toThrow(/CONVEX_SITE_URL/);
	});

	test("validates URLs before the legacy IE claim bypass", () => {
		expect(() =>
			assertTokenClaimsMatchRuntimeDeployment(
				{},
				{
					REGION: "ie",
					ENVIRONMENT: "development",
					CONVEX_CLOUD_URL: "https://unique-hamster-81.convex.cloud",
					CONVEX_SITE_URL: "https://unique-hamster-81.convex.site",
				},
			),
		).toThrow(/CONVEX_CLOUD_URL/);
		expect(() =>
			assertTokenClaimsMatchRuntimeDeployment(
				{},
				{
					ENVIRONMENT: "development",
				},
			),
		).not.toThrow();
		expect(() =>
			assertTokenClaimsMatchRuntimeDeployment(
				{},
				{
					REGION: "ni",
				},
			),
		).toThrow(/token region does not match "ni"/);
	});

	test("keeps NI production disabled even with a matching URL pair", () => {
		expect(() =>
			resolveRuntimeDeployment({
				REGION: "ni",
				ENVIRONMENT: "production",
			}),
		).toThrow(/No NI production deployment is configured/);
		expect(() =>
			resolveRuntimeDeploymentEndpoints({
				REGION: "ni",
				ENVIRONMENT: "production",
				CONVEX_CLOUD_URL: "https://unique-hamster-81.convex.cloud",
				CONVEX_SITE_URL: "https://unique-hamster-81.convex.site",
			}),
		).toThrow(/No NI production deployment is configured/);
	});
});

describe("web deployment resolution", () => {
	test("locks development builds, localhost, unknown hosts and dev SSR to dev", () => {
		expect(
			resolveWebDeployment({
				viteDeployment: "dev",
				productionBuild: true,
				isServer: true,
				storedDeployment: "prod",
			}),
		).toEqual({ deployment: "dev", locked: true });
		expect(
			resolveWebDeployment({
				devMode: true,
				productionBuild: false,
				isServer: true,
				storedDeployment: "prod",
			}),
		).toEqual({ deployment: "dev", locked: true });
		expect(
			resolveWebDeployment({
				hostname: "localhost",
				storedDeployment: "prod",
			}),
		).toEqual({ deployment: "dev", locked: true });
		expect(
			resolveWebDeployment({
				hostname: "127.0.0.1",
				productionBuild: true,
				storedDeployment: "prod",
			}),
		).toEqual({ deployment: "dev", locked: true });
		expect(
			resolveWebDeployment({
				hostname: "dev.openvouchers.org",
				storedDeployment: "prod",
			}),
		).toEqual({ deployment: "dev", locked: true });
		expect(
			resolveWebDeployment({
				hostname: "unknown-preview.workers.dev",
				productionBuild: true,
				storedDeployment: "prod",
			}),
		).toEqual({ deployment: "dev", locked: true });
	});

	test("allows production only on production hosts or production SSR builds", () => {
		expect(
			resolveWebDeployment({
				hostname: "openvouchers.org",
				productionBuild: true,
			}),
		).toEqual({ deployment: "prod", locked: false });
		expect(
			resolveWebDeployment({
				hostname: "www.openvouchers.org",
				storedDeployment: "dev",
			}),
		).toEqual({ deployment: "dev", locked: false });
		expect(
			resolveWebDeployment({
				hostname: "unknown.example",
				productionBuild: true,
			}),
		).toEqual({ deployment: "dev", locked: true });
		expect(
			resolveWebDeployment({
				isServer: true,
				productionBuild: true,
				devMode: false,
			}),
		).toEqual({ deployment: "prod", locked: false });
	});
});

describe("regional browser session storage", () => {
	test("scopes JWT and admin keys to region and environment", () => {
		expect(getJwtStorageKey(IE_DEV)).toBe("jwt-ie-development");
		expect(getJwtStorageKey(NI_DEV)).toBe("jwt-ni-development");
		expect(getJwtStorageKey({ region: "ni", environment: "production" })).toBe(
			"jwt-ni-production",
		);
		expect(getAdminStorageKey(IE_DEV)).toBe("admin-token-ie-development");
		expect(getAdminStorageKey(NI_DEV)).toBe("admin-token-ni-development");
		expect(getLegacyJwtStorageKey("development")).toBe("jwt-dev");
	});

	test("valid token matches only its region and environment", () => {
		const niToken = makeToken({
			exp: FUTURE,
			region: "ni",
			environment: "development",
		});
		const ieToken = makeToken({
			exp: FUTURE,
			region: "ie",
			environment: "development",
		});

		expect(validateJwtForTarget(niToken, NI_DEV).ok).toBe(true);
		expect(validateJwtForTarget(ieToken, IE_DEV).ok).toBe(true);
		expect(validateJwtForTarget(ieToken, NI_DEV)).toMatchObject({
			ok: false,
			reason: expect.stringMatching(/not for the "ni" region/),
		});
		expect(validateJwtForTarget(niToken, IE_DEV)).toMatchObject({
			ok: false,
			reason: expect.stringMatching(/not for the "ie" region/),
		});
		expect(
			validateJwtForTarget(niToken, {
				region: "ni",
				environment: "production",
			}),
		).toMatchObject({
			ok: false,
			reason: expect.stringMatching(/not for the "production" environment/),
		});
	});

	test("expired and malformed tokens are rejected", () => {
		const expired = makeToken({
			exp: PAST,
			region: "ni",
			environment: "development",
		});
		expect(validateJwtForTarget(expired, NI_DEV)).toMatchObject({
			ok: false,
			reason: "Session token expired",
		});
		expect(validateJwtForTarget("not-a-jwt", NI_DEV)).toMatchObject({
			ok: false,
			reason: "Invalid session token",
		});
	});

	test("switching region never restores another region's token", () => {
		const storage = new MemoryStorage();
		const ieToken = makeToken({
			exp: FUTURE,
			region: "ie",
			environment: "development",
		});
		const niToken = makeToken({
			exp: FUTURE,
			region: "ni",
			environment: "development",
		});

		writeStoredJwtToken(storage, IE_DEV, ieToken);
		expect(readStoredJwtToken(storage, IE_DEV)).toBe(ieToken);

		// NI storage is separate and has no IE fallback.
		expect(readStoredJwtToken(storage, NI_DEV)).toBeNull();
		expect(storage.getItem(getJwtStorageKey(IE_DEV))).toBe(ieToken);

		writeStoredJwtToken(storage, NI_DEV, niToken);
		expect(readStoredJwtToken(storage, NI_DEV)).toBe(niToken);
		expect(readStoredJwtToken(storage, IE_DEV)).toBe(ieToken);

		clearStoredJwtToken(storage, NI_DEV);
		expect(readStoredJwtToken(storage, NI_DEV)).toBeNull();
		expect(readStoredJwtToken(storage, IE_DEV)).toBe(ieToken);
	});

	test("a mismatched token is rejected before returning an account token", () => {
		const storage = new MemoryStorage();
		const ieToken = makeToken({
			exp: FUTURE,
			region: "ie",
			environment: "development",
		});
		const niKey = getJwtStorageKey(NI_DEV);
		storage.setItem(niKey, ieToken);

		expect(readStoredJwtToken(storage, NI_DEV)).toBeNull();
		expect(storage.getItem(niKey)).toBeNull();

		expect(() => writeStoredJwtToken(storage, NI_DEV, ieToken)).toThrow(
			/Refusing to store mismatched session token/,
		);
		expect(storage.getItem(niKey)).toBeNull();
	});

	test("migrates compatible legacy IE sessions but never into NI", () => {
		const storage = new MemoryStorage();
		const legacyIeToken = makeToken({ exp: FUTURE });
		storage.setItem("jwt-dev", legacyIeToken);

		expect(readStoredJwtToken(storage, NI_DEV)).toBeNull();
		expect(storage.getItem("jwt-dev")).toBe(legacyIeToken);

		expect(readStoredJwtToken(storage, IE_DEV)).toBe(legacyIeToken);
		expect(storage.getItem("jwt-dev")).toBeNull();
		expect(storage.getItem("jwt-ie-development")).toBe(legacyIeToken);

		expect(validateJwtForTarget(legacyIeToken, NI_DEV).ok).toBe(false);
	});

	test("scopes admin tokens and migrates only legacy IE admin sessions", () => {
		const storage = new MemoryStorage();
		writeStoredAdminToken(storage, NI_DEV, "ni-admin");
		expect(readStoredAdminToken(storage, IE_DEV)).toBeNull();

		const legacyStorage = new MemoryStorage();
		legacyStorage.setItem("admin-token-dev", "legacy-ie-admin");
		expect(readStoredAdminToken(legacyStorage, NI_DEV)).toBeNull();
		expect(legacyStorage.getItem("admin-token-dev")).toBe("legacy-ie-admin");

		expect(readStoredAdminToken(legacyStorage, IE_DEV)).toBe("legacy-ie-admin");
		expect(legacyStorage.getItem("admin-token-dev")).toBeNull();
		expect(legacyStorage.getItem("admin-token-ie-development")).toBe(
			"legacy-ie-admin",
		);

		clearStoredAdminToken(storage, NI_DEV);
		expect(readStoredAdminToken(storage, NI_DEV)).toBeNull();
		clearStoredAdminToken(legacyStorage, IE_DEV);
		expect(readStoredAdminToken(legacyStorage, IE_DEV)).toBeNull();
	});
});
