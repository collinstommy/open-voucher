import { describe, expect, test } from "vitest";
import {
	getJwtStorageKey,
	readStoredJwtToken,
	writeStoredJwtToken,
	clearStoredJwtToken,
	type SessionStorage,
} from "../../src/lib/authSession";
import {
	buildMiniAppHref,
	getMiniAppBasePath,
	getRouteTargetKey,
	resolveMiniAppPath,
	resolveWebRoute,
} from "../../src/lib/miniAppRouting";
import {
	getAvailabilitySummary,
	getCoinsLabel,
	getInvalidateUploadPrompt,
	getMiniAppAvailability,
	getMiniAppFaqEntries,
	getMiniAppShareContent,
	getReturnClaimPrompt,
	getVoucherImageAlt,
	getVoucherTitle,
} from "../../src/lib/miniAppContent";
import { requestMiniAppJwt } from "../../src/lib/miniAppAuth";
import {
	IE_PROFILE,
	NI_PROFILE,
} from "../../src/lib/regionalConfig";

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

function makeToken(claims: Record<string, unknown>): string {
	return `${encodeSegment({ alg: "RS256", typ: "JWT" })}.${encodeSegment(claims)}.signature`;
}

const FUTURE = Math.floor(Date.now() / 1000) + 3600;
const IE_DEV = { region: "ie", environment: "development" } as const;
const NI_DEV = { region: "ni", environment: "development" } as const;

const IE_TOKEN = makeToken({
	exp: FUTURE,
	region: "ie",
	environment: "development",
});
const NI_TOKEN = makeToken({
	exp: FUTURE,
	region: "ni",
	environment: "development",
});

function response(
	status: number,
	body: unknown,
): { ok: boolean; status: number; json(): Promise<unknown> } {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => body,
	};
}

describe("Mini App route resolution", () => {
	test("dev routes map IE and NI nested links to their own deployment", () => {
		const ie = resolveWebRoute({
			pathname: "/app/availability",
			environment: "development",
		});
		const ni = resolveWebRoute({
			pathname: "/ni/app/my-claims",
			environment: "development",
		});

		expect(ie).toMatchObject({
			kind: "mini-app",
			region: "ie",
			environment: "development",
			basePath: "/app",
			screen: "availability",
			target: IE_DEV,
			profile: IE_PROFILE,
			endpoints: {
				cloudUrl: "https://fastidious-okapi-116.convex.cloud",
				siteUrl: "https://fastidious-okapi-116.convex.site",
			},
		});
		expect(ni).toMatchObject({
			kind: "mini-app",
			region: "ni",
			environment: "development",
			basePath: "/ni/app",
			screen: "my-claims",
			screenPath: "/my-claims",
			target: NI_DEV,
			profile: NI_PROFILE,
			endpoints: {
				cloudUrl: "https://unique-hamster-81.convex.cloud",
				siteUrl: "https://unique-hamster-81.convex.site",
			},
		});
	});

	test("NI deep links and return navigation stay NI while legacy /app stays IE", () => {
		const niDeepLink = resolveWebRoute({
			pathname: "/ni/app/my-claims?item=how-to-upload",
			environment: "development",
		});
		expect(niDeepLink.kind).toBe("mini-app");
		if (niDeepLink.kind !== "mini-app") return;

		expect(buildMiniAppHref(niDeepLink.region, "home")).toBe("/ni/app");
		expect(buildMiniAppHref(niDeepLink.region, "my-uploads")).toBe(
			"/ni/app/my-uploads",
		);
		expect(getMiniAppBasePath(niDeepLink.region)).toBe("/ni/app");

		const legacyIrish = resolveWebRoute({
			pathname: "/app/my-claims",
			environment: "development",
		});
		expect(legacyIrish).toMatchObject({
			kind: "mini-app",
			region: "ie",
			basePath: "/app",
			target: IE_DEV,
		});
		if (legacyIrish.kind === "mini-app") {
			expect(buildMiniAppHref(legacyIrish.region, "home")).toBe("/app");
		}
	});

	test("normalizes trailing slashes and preserves nested paths", () => {
		expect(resolveMiniAppPath("/ni/app/")).toMatchObject({
			kind: "mini-app",
			region: "ni",
			screen: "home",
		});
		expect(resolveMiniAppPath("/ni/app/faq/")).toMatchObject({
			kind: "mini-app",
			region: "ni",
			screen: "faq",
		});
		expect(resolveMiniAppPath("/app/feedback")).toMatchObject({
			kind: "mini-app",
			region: "ie",
			screen: "feedback",
		});
	});

	test("unknown targets stop instead of falling back to another deployment", () => {
		expect(
			resolveWebRoute({
				pathname: "/ni/app/unknown",
				environment: "development",
			}),
		).toMatchObject({ kind: "unknown" });
		expect(
			resolveWebRoute({
				pathname: "/ni/other",
				environment: "development",
			}),
		).toMatchObject({ kind: "unknown" });
		expect(
			resolveWebRoute({
				pathname: "/unknown",
				environment: "development",
			}),
		).toMatchObject({
			kind: "unknown",
			reason: expect.stringContaining("/unknown"),
		});
		expect(
			resolveWebRoute({
				pathname: "/ni/app",
				environment: "production",
			}),
		).toMatchObject({
			kind: "unknown",
			reason: expect.stringMatching(/No NI production deployment/),
		});
		expect(
			resolveWebRoute({
				pathname: "/app",
				environment: "production",
			}),
		).toMatchObject({
			kind: "mini-app",
			region: "ie",
			environment: "production",
			endpoints: {
				cloudUrl: "https://whimsical-kudu-895.convex.cloud",
			},
		});
	});

	test("site routes keep their legacy IE deployment and distinct target keys", () => {
		expect(
			resolveWebRoute({
				pathname: "/admin/vouchers",
				environment: "development",
			}),
		).toMatchObject({
			kind: "site",
			region: "ie",
			target: IE_DEV,
		});
		expect(getRouteTargetKey(IE_DEV)).not.toBe(getRouteTargetKey(NI_DEV));
	});
});

describe("Mini App sessions and mismatched auth", () => {
	test("same device stores distinct IE and NI sessions", () => {
		const storage = new MemoryStorage();
		writeStoredJwtToken(storage, IE_DEV, IE_TOKEN);
		writeStoredJwtToken(storage, NI_DEV, NI_TOKEN);

		expect(getJwtStorageKey(IE_DEV)).toBe("jwt-ie-development");
		expect(getJwtStorageKey(NI_DEV)).toBe("jwt-ni-development");
		expect(readStoredJwtToken(storage, IE_DEV)).toBe(IE_TOKEN);
		expect(readStoredJwtToken(storage, NI_DEV)).toBe(NI_TOKEN);

		clearStoredJwtToken(storage, NI_DEV);
		expect(readStoredJwtToken(storage, NI_DEV)).toBeNull();
		expect(readStoredJwtToken(storage, IE_DEV)).toBe(IE_TOKEN);
	});

	test("NI auth request uses only the NI site and accepts an NI token", async () => {
		const calls: { url: string; init?: RequestInit }[] = [];
		const result = await requestMiniAppJwt({
			target: NI_DEV,
			mode: "telegram",
			initData: "ni-init-data",
			fetchImpl: async function (
				this: unknown,
				url: string,
				init?: RequestInit,
			) {
				if (this !== undefined) {
					throw new TypeError("Illegal invocation");
				}
				calls.push({ url, init });
				return response(200, { jwt: NI_TOKEN });
			},
		});

		expect(result).toEqual({ ok: true, token: NI_TOKEN });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe(
			"https://unique-hamster-81.convex.site/api/telegram-auth",
		);
		expect(calls[0]?.url).not.toContain("fastidious-okapi-116");
		expect(calls[0]?.init?.body).toBe(
			JSON.stringify({ initData: "ni-init-data" }),
		);
	});

	test("a token from the other region is rejected without another request", async () => {
		let callCount = 0;
		const result = await requestMiniAppJwt({
			target: NI_DEV,
			mode: "telegram",
			initData: "ni-init-data",
			fetchImpl: async () => {
				callCount += 1;
				return response(200, { jwt: IE_TOKEN });
			},
		});

		expect(callCount).toBe(1);
		expect(result).toMatchObject({
			ok: false,
			error: {
				kind: "token-mismatch",
				message: expect.stringMatching(/not for the "ni" region/),
			},
		});
	});

	test("signed data from the other bot explains how to open the matching app", async () => {
		const ieCalls: string[] = [];
		const ieResult = await requestMiniAppJwt({
			target: IE_DEV,
			mode: "telegram",
			initData: "ni-signed-init-data",
			fetchImpl: async (url) => {
				ieCalls.push(url);
				return response(403, { error: "Invalid initData hash" });
			},
		});

		expect(ieCalls).toEqual([
			"https://fastidious-okapi-116.convex.site/api/telegram-auth",
		]);
		expect(ieResult).toMatchObject({
			ok: false,
			error: {
				kind: "bot-mismatch",
				message: expect.stringContaining("@DunnesVoucherNIDevBot"),
				otherApp: {
					region: "ni",
					href: "/ni/app",
					label: "Open the Northern Ireland app",
					botHandle: "DunnesVoucherNIDevBot",
				},
			},
		});

		const niCalls: string[] = [];
		const niResult = await requestMiniAppJwt({
			target: NI_DEV,
			mode: "telegram",
			initData: "ie-signed-init-data",
			fetchImpl: async (url) => {
				niCalls.push(url);
				return response(403, { error: "Invalid initData hash" });
			},
		});
		expect(niCalls).toEqual([
			"https://unique-hamster-81.convex.site/api/telegram-auth",
		]);
		expect(niResult).toMatchObject({
			ok: false,
			error: {
				kind: "bot-mismatch",
				otherApp: {
					region: "ie",
					href: "/app",
					label: "Open the Ireland app",
				},
			},
		});
	});

	test("missing Telegram init data and expired sessions fail clearly", async () => {
		let calls = 0;
		const missing = await requestMiniAppJwt({
			target: NI_DEV,
			mode: "telegram",
			fetchImpl: async () => {
				calls += 1;
				return response(200, { jwt: NI_TOKEN });
			},
		});
		expect(calls).toBe(0);
		expect(missing).toMatchObject({
			ok: false,
			error: {
				kind: "open-in-telegram",
				message: expect.stringContaining("@DunnesVoucherNIDevBot"),
			},
		});

		const expired = await requestMiniAppJwt({
			target: NI_DEV,
			mode: "telegram",
			initData: "expired",
			fetchImpl: async () =>
				response(400, { error: "initData expired" }),
		});
		expect(expired).toMatchObject({
			ok: false,
			error: { kind: "expired" },
		});
	});
});

describe("Mini App regional screen data", () => {
	test("availability renders offered profile currency and offers", () => {
		const ni = getMiniAppAvailability(NI_PROFILE, {
			"5": 7,
			"10": 12,
			"20": 2,
		});
		expect(ni).toHaveLength(1);
		expect(ni[0]).toMatchObject({
			denomination: "10",
			label: "£10",
			offerSummary: "£10 off £50",
			count: 12,
			status: "green",
			statusLabel: "Good availability",
		});

		const ie = getMiniAppAvailability(IE_PROFILE, {
			"5": 0,
			"10": 4,
			"20": 11,
		});
		expect(ie.map((item) => item.label)).toEqual(["€5", "€10", "€20"]);
		expect(ie[1]).toMatchObject({
			label: "€10",
			status: "yellow",
			statusLabel: "Low · 4",
		});
		expect(getAvailabilitySummary(NI_PROFILE)).toBe("£10");
		expect(getAvailabilitySummary(IE_PROFILE)).toBe("€5 · €10 · €20");
	});

	test("upload, claim and return copy format money separately from coins", () => {
		const voucher = {
			type: "10",
			barcodeNumber: "2707338326999",
			coinValue: 10,
		};
		const niReturn = getReturnClaimPrompt(NI_PROFILE, voucher);
		const ieReturn = getReturnClaimPrompt(IE_PROFILE, voucher);

		expect(niReturn).toContain("£10 · 2707338326999");
		expect(niReturn).toContain("You'll get 10 coins back.");
		expect(niReturn).not.toContain("€");
		expect(niReturn).not.toContain("£10 coins");
		expect(ieReturn).toContain("€10 · 2707338326999");
		expect(ieReturn).toContain("You'll get 10 coins back.");

		const niUpload = getInvalidateUploadPrompt(NI_PROFILE, voucher);
		expect(niUpload).toContain("£10 voucher");
		expect(niUpload).toContain("deduct 10 coins");
		expect(niUpload).not.toContain("€");

		expect(getVoucherTitle(NI_PROFILE, voucher)).toBe("£10 voucher");
		expect(getVoucherImageAlt(NI_PROFILE, voucher)).toBe("£10 voucher");
		expect(getVoucherTitle(IE_PROFILE, voucher)).toBe("€10 voucher");
		expect(getCoinsLabel(10)).toBe("10 coins");
		expect(getCoinsLabel(1)).toBe("1 coin");
	});

	test("share links and descriptions come from the regional profile", () => {
		expect(getMiniAppShareContent(NI_PROFILE, "development")).toEqual({
			url: "https://dev.openvouchers.org/telegram/ni",
			text: "Swap and share Northern Ireland Dunnes Vouchers using this Telegram bot",
			description: "openvouchers.org/telegram/ni",
		});
		expect(getMiniAppShareContent(IE_PROFILE, "production")).toEqual({
			url: "https://openvouchers.org/telegram",
			text: "Swap and share Dunnes Vouchers using this Telegram bot",
			description: "openvouchers.org/telegram",
		});
	});

	test("FAQ copy uses regional currency, offers and time rules", () => {
		const niText = getMiniAppFaqEntries(NI_PROFILE)
			.flatMap((entry) => [entry.question, ...entry.paragraphs, ...(entry.bullets ?? [])])
			.join("\n");
		expect(niText).toContain("£10 off £50");
		expect(niText).not.toContain("€");
		expect(niText).not.toMatch(/£5(?!0)/);
		expect(niText).not.toMatch(/£20/);
		expect(niText).toContain("UK time");

		const ieText = getMiniAppFaqEntries(IE_PROFILE)
			.flatMap((entry) => [entry.question, ...entry.paragraphs, ...(entry.bullets ?? [])])
			.join("\n");
		expect(ieText).toContain("€10 off €50");
		expect(ieText).toContain("Irish time");
		expect(ieText).not.toContain("£");
	});
});
