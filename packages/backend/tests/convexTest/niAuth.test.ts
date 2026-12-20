import { sign } from "@telegram-apps/init-data-node/web";
import * as jose from "jose";
import { beforeAll, describe, expect, test, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import {
	assertTokenClaimsMatchRuntimeDeployment,
	resolveAuthConfig,
	resolveRuntimeDeployment,
} from "../../src/lib/deploymentConfig";
import { issueJwt, verifyJwt } from "../../src/lib/jwt";
import {
	assertTokenMatchesDeployment,
	buildAuthConfig,
	JWT_ALGORITHM,
	JWT_AUDIENCE,
	JWT_ISSUER,
	LEGACY_IE_JWKS,
	resolveJwtJwks,
} from "../../src/lib/jwtConfig";
import { resolveDeployment } from "../../src/lib/regionalConfig";
import { authenticateTelegramMiniApp } from "../../src/lib/telegramMiniAppAuth";

const IE_BOT_TOKEN = "111111:ie-mock-bot-token";
const NI_BOT_TOKEN = "222222:ni-mock-bot-token";

let ieEnv: {
	REGION: string;
	ENVIRONMENT: string;
	JWT_PRIVATE_KEY: string;
	JWT_JWKS: string;
};
let niEnv: {
	REGION: string;
	ENVIRONMENT: string;
	JWT_PRIVATE_KEY: string;
	JWT_JWKS: string;
};
let ieJwks: string;
let niJwks: string;

async function makeTestKey(kid: string) {
	const { publicKey, privateKey } = await jose.generateKeyPair(JWT_ALGORITHM, {
		extractable: true,
	});
	const privatePem = await jose.exportPKCS8(privateKey);
	const publicJwk = await jose.exportJWK(publicKey);
	const jwks = `data:application/json;base64,${btoa(
		JSON.stringify({
			keys: [
				{
					...publicJwk,
					kid,
					alg: JWT_ALGORITHM,
					use: "sig",
				},
			],
		}),
	)}`;
	return { privatePem, jwks };
}

function signedInitData(
	userId: number,
	botToken: string,
	authDate = new Date(),
): Promise<string> {
	return sign(
		{
			query_id: "AAHdF6IQAAAAAN0XohDhrOrc",
			user: {
				id: userId,
				first_name: "Test",
				username: "testuser",
			},
		},
		botToken,
		authDate,
	);
}

beforeAll(async () => {
	const ie = await makeTestKey("ie-test-key");
	const ni = await makeTestKey("ni-test-key");
	ieJwks = ie.jwks;
	niJwks = ni.jwks;
	ieEnv = {
		REGION: "ie",
		ENVIRONMENT: "development",
		JWT_PRIVATE_KEY: ie.privatePem,
		JWT_JWKS: ie.jwks,
	};
	niEnv = {
		REGION: "ni",
		ENVIRONMENT: "development",
		JWT_PRIVATE_KEY: ni.privatePem,
		JWT_JWKS: ni.jwks,
	};
});

describe("deployment-specific JWT signing and verification", () => {
	test("Convex auth reads named variables even when they cannot be enumerated", async () => {
		const env = Object.create(null, {
			REGION: { value: "ni" },
			ENVIRONMENT: { value: "development" },
			JWT_JWKS: { value: niJwks },
		});
		vi.stubGlobal("process", { ...process, env });
		try {
			const { default: config } = await import("../../convex/auth.config");
			expect(config.providers).toMatchObject([{ jwks: niJwks }]);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	test("issues NI tokens with NI claims and rejects them on IE and vice versa", async () => {
		const userId = "user-1" as Id<"users">;
		const niToken = await issueJwt(userId, niEnv);
		const ieToken = await issueJwt(userId, ieEnv);

		const niPayload = await verifyJwt(niToken, {
			jwks: niJwks,
			target: { region: "ni", environment: "development" },
		});
		expect(niPayload).toMatchObject({
			sub: userId,
			region: "ni",
			environment: "development",
		});
		const niHeader = jose.decodeProtectedHeader(niToken);
		expect(niHeader).toMatchObject({ alg: "RS256", kid: "ni-test-key" });

		const iePayload = await verifyJwt(ieToken, {
			jwks: ieJwks,
			target: { region: "ie", environment: "development" },
		});
		expect(iePayload).toMatchObject({
			sub: userId,
			region: "ie",
			environment: "development",
		});
		expect(jose.decodeProtectedHeader(ieToken).kid).toBe("ie-test-key");

		await expect(
			verifyJwt(ieToken, {
				jwks: niJwks,
				target: { region: "ni", environment: "development" },
			}),
		).rejects.toThrow();
		await expect(
			verifyJwt(niToken, {
				jwks: ieJwks,
				target: { region: "ie", environment: "development" },
			}),
		).rejects.toThrow();
	});

	test("preserves legacy IE tokens without region claims on IE only", async () => {
		const legacyPrivateKey = await jose.importPKCS8(
			ieEnv.JWT_PRIVATE_KEY,
			JWT_ALGORITHM,
		);
		const legacyToken = await new jose.SignJWT({})
			.setProtectedHeader({ alg: JWT_ALGORITHM, kid: "ie-test-key" })
			.setSubject("legacy-user")
			.setIssuer(JWT_ISSUER)
			.setAudience(JWT_AUDIENCE)
			.setIssuedAt()
			.setExpirationTime("30d")
			.sign(legacyPrivateKey);

		await expect(
			verifyJwt(legacyToken, {
				jwks: ieJwks,
				target: { region: "ie", environment: "development" },
			}),
		).resolves.toMatchObject({ sub: "legacy-user" });
		await expect(
			verifyJwt(legacyToken, {
				jwks: niJwks,
				target: { region: "ni", environment: "development" },
			}),
		).rejects.toThrow();
		assertTokenMatchesDeployment(
			{},
			{
				region: "ie",
				environment: "development",
			},
		);
		expect(() =>
			assertTokenMatchesDeployment(
				{},
				{ region: "ni", environment: "development" },
			),
		).toThrow(/token region does not match "ni"/);
	});

	test("rejects a token from the wrong environment even with a valid signature", async () => {
		const niToken = await issueJwt("user-2" as Id<"users">, niEnv);
		await expect(
			verifyJwt(niToken, {
				jwks: niJwks,
				target: { region: "ni", environment: "production" },
			}),
		).rejects.toThrow(/token environment does not match "production"/);
	});

	test("fails clearly when signing or verification keys are missing", async () => {
		const userId = "user-3" as Id<"users">;
		await expect(
			issueJwt(userId, { ...ieEnv, JWT_PRIVATE_KEY: undefined }),
		).rejects.toThrow(/JWT_PRIVATE_KEY is not configured/);
		await expect(
			issueJwt(userId, { ...niEnv, JWT_JWKS: undefined }),
		).rejects.toThrow(/JWT_JWKS is not configured/);
		expect(() => resolveJwtJwks(undefined)).toThrow(
			/JWT_JWKS is not configured/,
		);
		expect(() => buildAuthConfig("")).toThrow(/JWT_JWKS is not configured/);
		expect(buildAuthConfig(niJwks)).toMatchObject({
			providers: [
				{
					type: "customJwt",
					issuer: JWT_ISSUER,
					applicationID: JWT_AUDIENCE,
					jwks: niJwks,
					algorithm: "RS256",
				},
			],
		});
	});

	test("honors existing JWT_KEY_ID and falls back to the JWKS kid", async () => {
		const token = await issueJwt("user-key-id" as Id<"users">, {
			...niEnv,
			JWT_KEY_ID: "existing-key-id",
		});
		expect(jose.decodeProtectedHeader(token).kid).toBe("existing-key-id");
	});

	test("uses legacy IE verification fallback only for validated IE targets", async () => {
		const ieConfig = resolveAuthConfig({
			ENVIRONMENT: "development",
		});
		expect(ieConfig).toMatchObject({
			providers: [
				{
					type: "customJwt",
					jwks: LEGACY_IE_JWKS,
				},
			],
		});
		const explicitIe = resolveAuthConfig(ieEnv);
		expect((explicitIe.providers[0] as { jwks: string }).jwks).toBe(ieJwks);

		const fallbackToken = await issueJwt("user-ie-legacy" as Id<"users">, {
			REGION: "ie",
			ENVIRONMENT: "development",
			JWT_PRIVATE_KEY: ieEnv.JWT_PRIVATE_KEY,
		});
		expect(jose.decodeProtectedHeader(fallbackToken).kid).toBe(
			"open-voucher-key-1",
		);

		expect(() =>
			resolveAuthConfig({
				REGION: "ni",
				ENVIRONMENT: "development",
			}),
		).toThrow(/JWT_JWKS is not configured/);
		expect(() =>
			resolveAuthConfig({
				REGION: "ni",
				ENVIRONMENT: "development",
				JWT_JWKS: LEGACY_IE_JWKS,
			}),
		).toThrow(/must be the NI deployment's own key set/);
		expect(resolveAuthConfig(niEnv)).toMatchObject({
			providers: [
				{
					type: "customJwt",
					jwks: niJwks,
				},
			],
		});
	});

	test("rejects mismatched Convex URLs before using the IE fallback", () => {
		expect(() =>
			resolveAuthConfig({
				ENVIRONMENT: "development",
				CONVEX_CLOUD_URL: "https://unique-hamster-81.convex.cloud",
				CONVEX_SITE_URL: "https://unique-hamster-81.convex.site",
			}),
		).toThrow(/CONVEX_CLOUD_URL/);
		expect(() =>
			resolveAuthConfig({
				REGION: "ni",
				ENVIRONMENT: "development",
				CONVEX_CLOUD_URL: "https://unique-hamster-81.convex.cloud",
				CONVEX_SITE_URL: "https://fastidious-okapi-116.convex.site",
			}),
		).toThrow(/CONVEX_SITE_URL/);
	});

	test("guards identity claims against the receiving deployment", () => {
		expect(() =>
			assertTokenClaimsMatchRuntimeDeployment(
				{ region: "ni", environment: "development" },
				{ REGION: "ni", ENVIRONMENT: "development" },
			),
		).not.toThrow();
		expect(() =>
			assertTokenClaimsMatchRuntimeDeployment(
				{ region: "ie", environment: "development" },
				{ REGION: "ni", ENVIRONMENT: "development" },
			),
		).toThrow(/token region does not match "ni"/);
		expect(() =>
			assertTokenClaimsMatchRuntimeDeployment(
				{},
				{ REGION: "ni", ENVIRONMENT: "development" },
			),
		).toThrow(/token region does not match "ni"/);
		expect(() =>
			assertTokenClaimsMatchRuntimeDeployment(
				{},
				{ REGION: "ie", ENVIRONMENT: "development" },
			),
		).not.toThrow();
	});
});

describe("Telegram Mini App auth per deployment", () => {
	test("valid NI init data resolves only the verified NI user", async () => {
		const deployment = resolveDeployment({
			region: "ni",
			environment: "development",
		});
		const initData = await signedInitData(123456, NI_BOT_TOKEN);
		const result = await authenticateTelegramMiniApp({
			initData,
			botToken: NI_BOT_TOKEN,
			deployment,
			// UI-supplied fields must never override the verified identity.
			region: "ie",
			userId: 999999,
		} as Parameters<typeof authenticateTelegramMiniApp>[0]);

		expect(result).toMatchObject({
			success: true,
			telegramChatId: "123456",
			region: "ni",
			environment: "development",
			user: { id: 123456, username: "testuser" },
		});
	});

	test("tampered, expired and IE-signed init data fail NI authentication", async () => {
		const deployment = resolveDeployment({
			region: "ni",
			environment: "development",
		});
		const valid = await signedInitData(123456, NI_BOT_TOKEN);
		const tampered = valid.replace("123456", "654321");
		await expect(
			authenticateTelegramMiniApp({
				initData: tampered,
				botToken: NI_BOT_TOKEN,
				deployment,
			}),
		).resolves.toMatchObject({
			success: false,
			status: 403,
			error: "Invalid initData hash",
		});

		const expired = await signedInitData(
			123456,
			NI_BOT_TOKEN,
			new Date(Date.now() - 2 * 60 * 60 * 1000),
		);
		await expect(
			authenticateTelegramMiniApp({
				initData: expired,
				botToken: NI_BOT_TOKEN,
				deployment,
			}),
		).resolves.toMatchObject({
			success: false,
			status: 400,
			error: "initData expired",
		});

		const ieSigned = await signedInitData(123456, IE_BOT_TOKEN);
		await expect(
			authenticateTelegramMiniApp({
				initData: ieSigned,
				botToken: NI_BOT_TOKEN,
				deployment,
			}),
		).resolves.toMatchObject({
			success: false,
			status: 403,
			error: "Invalid initData hash",
		});
	});

	test("missing bot token is a clear configuration error", async () => {
		const deployment = resolveRuntimeDeployment({
			REGION: "ni",
			ENVIRONMENT: "development",
		});
		const initData = await signedInitData(123456, NI_BOT_TOKEN);
		await expect(
			authenticateTelegramMiniApp({
				initData,
				botToken: undefined,
				deployment,
			}),
		).resolves.toEqual({
			success: false,
			error: "Server configuration error",
			status: 500,
		});
	});
});
