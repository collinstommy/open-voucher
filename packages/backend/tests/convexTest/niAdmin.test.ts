import { convexTest } from "./fixtures/convexTest";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import {
	buildAdminRegionTarget,
	getAdminCapabilities,
	getAdminIntentLabels,
	getAdminInventoryDenominations,
	getAdminVoucherValue,
} from "../../src/lib/adminConsole";
import {
	getAdminBasePath,
	getRouteTargetKey,
	resolveAdminPath,
	resolveWebRoute,
} from "../../src/lib/miniAppRouting";
import { IE_PROFILE, NI_PROFILE } from "../../src/lib/regionalConfig";
import {
	getSignupBonusState,
	parseSignupBonusInput,
} from "../../src/lib/signupBonus";
import {
	readStoredAdminToken,
	type SessionStorage,
	writeStoredAdminToken,
} from "../../src/lib/authSession";
import { modules } from "../test.setup";
import { adminLogin, createUser, createVoucher } from "./fixtures/testHelpers";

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

const IE_DEV = { region: "ie", environment: "development" } as const;
const NI_DEV = { region: "ni", environment: "development" } as const;

function stubEnv(region: "ie" | "ni") {
	vi.stubEnv("REGION", region);
	vi.stubEnv("ENVIRONMENT", "development");
	vi.stubEnv("ADMIN_PASSWORD", "test-admin-password");
}

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("NI admin regional targeting and capabilities", () => {
	test("IE and NI admin deep links resolve to separate development deployments", () => {
		const ie = resolveWebRoute({
			pathname: "/admin/users/123",
			environment: "development",
		});
		const ni = resolveWebRoute({
			pathname: "/ni/admin/settings",
			environment: "development",
		});

		expect(ie).toMatchObject({
			kind: "site",
			region: "ie",
			environment: "development",
			target: IE_DEV,
			profile: IE_PROFILE,
			endpoints: {
				cloudUrl: "https://fastidious-okapi-116.convex.cloud",
				siteUrl: "https://fastidious-okapi-116.convex.site",
			},
		});
		expect(ni).toMatchObject({
			kind: "site",
			region: "ni",
			environment: "development",
			target: NI_DEV,
			profile: NI_PROFILE,
			endpoints: {
				cloudUrl: "https://unique-hamster-81.convex.cloud",
				siteUrl: "https://unique-hamster-81.convex.site",
			},
		});
		expect(getRouteTargetKey(IE_DEV)).not.toBe(getRouteTargetKey(NI_DEV));
		expect(resolveAdminPath("/ni/admin/users/123")).toMatchObject({
			region: "ni",
			basePath: "/ni/admin",
			restPath: "/users/123",
		});
		expect(getAdminBasePath("ie")).toBe("/admin");
		expect(getAdminBasePath("ni")).toBe("/ni/admin");
	});

	test("NI admin stays closed in production and unknown /ni targets still stop", () => {
		expect(
			resolveWebRoute({
				pathname: "/ni/admin/settings",
				environment: "production",
			}),
		).toMatchObject({
			kind: "unknown",
			reason: expect.stringMatching(/No NI production deployment/),
		});
		expect(
			resolveWebRoute({
				pathname: "/ni/other",
				environment: "development",
			}),
		).toMatchObject({ kind: "unknown" });
	});

	test("switching region changes the admin path and uses the target session", () => {
		expect(
			buildAdminRegionTarget({
				pathname: "/admin/users/123",
				region: "ni",
			}),
		).toBe("/ni/admin/users");
		expect(buildAdminRegionTarget({pathname: "/admin/checks", region: "ni"}))
			.toBe("/ni/admin");
		expect(
			buildAdminRegionTarget({
				pathname: "/ni/admin/vouchers",
				region: "ie",
			}),
		).toBe("/admin/vouchers");
		expect(buildAdminRegionTarget({ pathname: "/admin", region: "ni" })).toBe(
			"/ni/admin",
		);

		const storage = new MemoryStorage();
		writeStoredAdminToken(storage, IE_DEV, "ie-admin-session");
		expect(readStoredAdminToken(storage, NI_DEV)).toBeNull();
		expect(readStoredAdminToken(storage, IE_DEV)).toBe("ie-admin-session");

		writeStoredAdminToken(storage, NI_DEV, "ni-admin-session");
		expect(readStoredAdminToken(storage, NI_DEV)).toBe("ni-admin-session");
		expect(readStoredAdminToken(storage, IE_DEV)).toBe("ie-admin-session");
	});

	test("NI hides retailer controls while keeping member reporting available", () => {
		expect(getAdminCapabilities("ie")).toEqual({
			retailerChecks: true,
			reporting: true,
		});
		expect(getAdminCapabilities("ni")).toEqual({
			retailerChecks: false,
			reporting: true,
		});
	});

	test("admin monetary labels follow the active regional profile", () => {
		const niLabels = getAdminIntentLabels(NI_PROFILE);
		const ieLabels = getAdminIntentLabels(IE_PROFILE);

		expect(niLabels.claim_5).toBe("Claim £5");
		expect(niLabels.claim_10).toBe("Claim £10");
		expect(niLabels.claim_20).toBe("Claim £20");
		expect(Object.values(niLabels).join(" ")).not.toContain("€");
		expect(ieLabels.claim_5).toBe("Claim €5");
		expect(ieLabels.claim_10).toBe("Claim €10");
		expect(ieLabels.claim_20).toBe("Claim €20");

		expect(getAdminInventoryDenominations(NI_PROFILE)).toEqual(["10"]);
		expect(getAdminInventoryDenominations(IE_PROFILE)).toEqual([
			"5",
			"10",
			"20",
		]);
		expect(getAdminVoucherValue(NI_PROFILE, "10")).toBe("£10");
		expect(getAdminVoucherValue(IE_PROFILE, "10")).toBe("€10");
	});

	test("NI admin checks query returns an empty page without exposing retailer rows", async () => {
		stubEnv("ni");
		const t = convexTest(schema, modules);
		const login = await adminLogin(t);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-checks-user",
			coins: 0,
		});
		const voucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
		});
		await t.run(async (ctx) => {
			await ctx.db.insert("voucherChecks", {
				voucherId,
				userId: uploaderId,
				result: "unlinked",
				rawJson: "{}",
				createdAt: Date.now(),
			});
		});

		const checks = await t.query(api.dunnesVoucherDetails.listVoucherChecks, {
			token: login.token,
			paginationOpts: { numItems: 10, cursor: null, id: 0 },
		});
		expect(checks).toEqual({
			page: [],
			isDone: true,
			continueCursor: "",
		});
	});
});

describe("admin signup bonus control", () => {
	test("setting zero then resetting returns 0 then inherited default 10", async () => {
		stubEnv("ni");
		const t = convexTest(schema, modules);
		const login = await adminLogin(t);

		const initial = await t.query(api.settings.getSignupBonusSettings, {
			token: login.token,
		});
		expect(initial).toEqual({
			key: "signup-bonus",
			defaultValue: 10,
			overrideValue: null,
			effectiveValue: 10,
			source: "default",
		});

		const zero = await t.mutation(api.settings.setSignupBonus, {
			token: login.token,
			value: 0,
		});
		expect(zero).toMatchObject({
			overrideValue: 0,
			effectiveValue: 0,
			source: "override",
		});

		const zeroUser = await t.mutation(internal.users.createUser, {
			telegramChatId: "ni-zero-bonus-user",
		});
		expect(zeroUser.coins).toBe(0);

		const reset = await t.mutation(api.settings.resetSignupBonus, {
			token: login.token,
		});
		expect(reset).toEqual({
			key: "signup-bonus",
			defaultValue: 10,
			overrideValue: null,
			effectiveValue: 10,
			source: "default",
		});

		const defaultUser = await t.mutation(internal.users.createUser, {
			telegramChatId: "ni-default-bonus-user",
		});
		expect(defaultUser.coins).toBe(10);

		const storedBonusSettings = await t.run(async (ctx) => {
			return await ctx.db
				.query("settings")
				.withIndex("by_key", (q) => q.eq("key", "signup-bonus"))
				.collect();
		});
		expect(storedBonusSettings).toEqual([]);
	});

	test("server rejects negative, fractional and invalid bonus input", async () => {
		stubEnv("ni");
		const t = convexTest(schema, modules);
		const login = await adminLogin(t);
		const invalidValues: Array<number | string> = [
			-1,
			-0.5,
			1.5,
			"-1",
			"-0",
			"1.5",
			"1e2",
			"",
			"   ",
			"not-a-number",
		];

		for (const value of invalidValues) {
			await expect(
				t.mutation(api.settings.setSignupBonus, {
					token: login.token,
					value,
				}),
			).rejects.toThrow(/whole, non-negative/);
		}

		const settings = await t.query(api.settings.getSignupBonusSettings, {
			token: login.token,
		});
		expect(settings.effectiveValue).toBe(10);
		expect(settings.source).toBe("default");

		expect(parseSignupBonusInput("0")).toBe(0);
		expect(parseSignupBonusInput("25")).toBe(25);
		expect(parseSignupBonusInput(" 25 ")).toBe(25);
		expect(parseSignupBonusInput(-1)).toBeNull();
		expect(parseSignupBonusInput(1.5)).toBeNull();
		expect(parseSignupBonusInput(Number.NaN)).toBeNull();
		expect(parseSignupBonusInput(Number.POSITIVE_INFINITY)).toBeNull();
		expect(parseSignupBonusInput("")).toBeNull();
		expect(getSignupBonusState("bad").effectiveValue).toBe(10);
	});

	test("invalid or stale admin sessions cannot read or write bonus settings", async () => {
		stubEnv("ni");
		const t = convexTest(schema, modules);
		const staleToken = "ie-or-stale-admin-token";

		await expect(
			t.query(api.settings.getSignupBonusSettings, { token: staleToken }),
		).rejects.toThrow(/Invalid session token/);
		await expect(
			t.mutation(api.settings.setSignupBonus, {
				token: staleToken,
				value: 0,
			}),
		).rejects.toThrow(/Invalid session token/);
		await expect(
			t.mutation(api.settings.resetSignupBonus, { token: staleToken }),
		).rejects.toThrow(/Invalid session token/);

		const login = await adminLogin(t);
		await t.run(async (ctx) => {
			await ctx.db
				.query("adminSessions")
				.withIndex("by_token", (q) => q.eq("token", login.token))
				.first()
				.then(async (session) => {
					if (session) {
						await ctx.db.patch(session._id, {
							expiresAt: Date.now() - 1000,
						});
					}
				});
		});
		await expect(
			t.mutation(api.settings.setSignupBonus, {
				token: login.token,
				value: 0,
			}),
		).rejects.toThrow(/Session expired/);

		const stored = await t.run(async (ctx) =>
			ctx.db.query("settings").collect(),
		);
		expect(stored).toEqual([]);
	});

	test("bonus changes preserve unrelated IE and NI settings", async () => {
		stubEnv("ni");
		const t = convexTest(schema, modules);
		const login = await adminLogin(t);

		await t.mutation(internal.settings.setSetting, {
			key: "sample-voucher-image",
			value: "ie-sample",
		});
		await t.mutation(internal.settings.setSetting, {
			key: "sample-voucher-image:ni",
			value: "ni-sample",
		});

		await t.mutation(api.settings.setSignupBonus, {
			token: login.token,
			value: 0,
		});
		await t.mutation(api.settings.resetSignupBonus, {
			token: login.token,
		});

		expect(
			await t.query(internal.settings.getSetting, {
				key: "sample-voucher-image",
			}),
		).toBe("ie-sample");
		expect(
			await t.query(internal.settings.getSetting, {
				key: "sample-voucher-image:ni",
			}),
		).toBe("ni-sample");
		const settings = await t.query(api.settings.getSignupBonusSettings, {
			token: login.token,
		});
		expect(settings).toEqual({
			key: "signup-bonus",
			defaultValue: 10,
			overrideValue: null,
			effectiveValue: 10,
			source: "default",
		});
	});

	test("cross-deployment and expired admin sessions cannot mutate users or settings", async () => {
		stubEnv("ie");
		const ie = convexTest(schema, modules);
		const ieLogin = await adminLogin(ie);

		stubEnv("ni");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "stale-admin-target",
			coins: 25,
		});
		await t.mutation(internal.settings.setSetting, {
			key: "signup-bonus",
			value: "25",
		});

		await expect(
			t.mutation(api.adminUsers.banUser, {
				token: ieLogin.token,
				userId,
			}),
		).rejects.toThrow(/Invalid session token/);
		await expect(
			t.mutation(api.adminUsers.deductUserCoins, {
				token: ieLogin.token,
				userId,
				amount: 5,
				deductionType: "admin_manual_deduction",
			}),
		).rejects.toThrow(/Invalid session token/);

		const login = await adminLogin(t);
		await t.run(async (ctx) => {
			const session = await ctx.db
				.query("adminSessions")
				.withIndex("by_token", (q) => q.eq("token", login.token))
				.first();
			if (!session) throw new Error("Admin session missing");
			await ctx.db.patch(session._id, { expiresAt: Date.now() - 1000 });
		});

		await expect(
			t.mutation(api.adminUsers.banUser, {
				token: login.token,
				userId,
			}),
		).rejects.toThrow(/Session expired/);
		await expect(
			t.mutation(api.settings.setSignupBonus, {
				token: login.token,
				value: 0,
			}),
		).rejects.toThrow(/Session expired/);

		await t.run(async (ctx) => {
			const user = await ctx.db.get(userId);
			expect(user).toMatchObject({ coins: 25, isBanned: false });
			const transactions = await ctx.db.query("transactions").collect();
			expect(transactions).toEqual([]);
			const bonus = await ctx.db
				.query("settings")
				.withIndex("by_key", (q) => q.eq("key", "signup-bonus"))
				.first();
			expect(bonus?.value).toBe("25");
		});
	});
});
