import { convexTest } from "./fixtures/convexTest";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import { modules } from "../test.setup";
import {
	adminLogin,
	createUser,
	createVoucher,
	mockTelegramResponse,
} from "./fixtures/testHelpers";

function stubRegionalEnv(region: "ie" | "ni") {
	vi.stubEnv("REGION", region);
	vi.stubEnv("ENVIRONMENT", "development");
	vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-bot-token");
	vi.stubEnv("ADMIN_PASSWORD", "test-admin-password");
}

function mockTelegramAndStorageFetch(retailerCalls: string[]) {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string) => {
			if (url.includes("buymie.eu")) {
				retailerCalls.push(url);
				throw new Error("Retailer API must not be called");
			}
			if (url.includes("api.telegram.org")) {
				return {
					ok: true,
					status: 200,
					json: async () => mockTelegramResponse(),
				} as Response;
			}
			if (url.includes("convex.cloud") || url.includes("convex.site")) {
				return {
					ok: true,
					arrayBuffer: async () => new ArrayBuffer(100),
					blob: async () => new Blob(["voucher-image"], { type: "image/jpeg" }),
				} as Response;
			}
			return { ok: false, status: 404 } as Response;
		}),
	);
}

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe("NI business rules", () => {
	test("NI report and manual check make zero retailer API calls", async () => {
		stubRegionalEnv("ni");
		vi.stubEnv("DUNNES_USERNAME", "ni-account@example.com");
		vi.stubEnv("DUNNES_PASSWORD", "ni-password");
		vi.useFakeTimers({ now: Date.now() });
		const retailerCalls: string[] = [];
		mockTelegramAndStorageFetch(retailerCalls);
		const t = convexTest(schema, modules);
		const login = await adminLogin(t);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-claimer",
			coins: 0,
		});
		const voucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "claimed",
			claimerId,
			claimedAt: Date.now(),
			barcodeNumber: "2707338326999",
		});

		const check = await t.action(api.dunnesVoucherDetails.getVoucherDetails, {
			token: login.token,
			voucherId,
		});
		expect(check).toMatchObject({
			outcome: "disabled",
			response: null,
		});

		const report = await t.mutation(internal.vouchers.reportVoucher, {
			userId: claimerId,
			voucherId,
		});
		expect(report.status).toBe("reported");

		const repeatedReport = await t.mutation(internal.vouchers.reportVoucher, {
			userId: claimerId,
			voucherId,
		});
		expect(repeatedReport.status).toBe("already_reported");

		const refund = await t.mutation(internal.vouchers.refundReportedVoucher, {
			userId: claimerId,
			voucherId,
		});
		expect(refund).toMatchObject({ status: "refunded", refundAmount: 10 });

		const repeatedRefund = await t.mutation(
			internal.vouchers.refundReportedVoucher,
			{
				userId: claimerId,
				voucherId,
			},
		);
		expect(repeatedRefund).toMatchObject({
			status: "already_settled",
			settlement: "refunded",
		});

		await t.finishAllScheduledFunctions(vi.runAllTimers);

		expect(retailerCalls).toEqual([]);
		await t.run(async (ctx) => {
			expect(await ctx.db.query("dunnesSessions").collect()).toEqual([]);
			expect(await ctx.db.query("voucherChecks").collect()).toEqual([]);
			const reports = await ctx.db.query("reports").collect();
			expect(reports).toHaveLength(1);
			expect(reports[0]).toMatchObject({
				outcome: "open",
				settlement: "refunded",
			});
			const claimer = await ctx.db.get(claimerId);
			expect(claimer?.coins).toBe(10);
			const transactions = await ctx.db
				.query("transactions")
				.withIndex("by_user", (q) => q.eq("userId", claimerId))
				.collect();
			expect(transactions.filter((tx) => tx.type === "refund")).toHaveLength(1);
		});
	});

	test("NI internal retailer session boundaries fail closed", async () => {
		stubRegionalEnv("ni");
		const t = convexTest(schema, modules);

		const session = await t.query(internal.dunnesVoucherDetails.getSession, {
			username: "ni-account@example.com",
		});
		expect(session).toBeNull();

		await expect(
			t.mutation(internal.dunnesVoucherDetails.saveSession, {
				username: "ni-account@example.com",
				accessToken: "access",
				expiresAtMs: Date.now() + 60_000,
			}),
		).rejects.toThrow("disabled for Northern Ireland");

		const uploaderId = await createUser(t, {
			telegramChatId: "ni-boundary",
			coins: 0,
		});
		const voucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "available",
		});
		await expect(
			t.mutation(internal.dunnesVoucherDetails.saveCheck, {
				voucherId,
				userId: uploaderId,
				result: "unlinked",
				rawJson: "{}",
			}),
		).rejects.toThrow("disabled for Northern Ireland");

		await t.run(async (ctx) => {
			expect(await ctx.db.query("dunnesSessions").collect()).toEqual([]);
			expect(await ctx.db.query("voucherChecks").collect()).toEqual([]);
		});
	});

	test("IE manual check still follows the configured retailer path", async () => {
		stubRegionalEnv("ie");
		vi.stubEnv("DUNNES_USERNAME", "ie-account@example.com");
		vi.stubEnv("DUNNES_PASSWORD", "ie-password");
		const calls: string[] = [];
		vi.stubGlobal(
			"fetch",
			vi.fn(async (url: string) => {
				calls.push(url);
				if (url.endsWith("/connect/token")) {
					return {
						ok: true,
						status: 200,
						text: async () =>
							JSON.stringify({
								access_token: "ie-access",
								refresh_token: "ie-refresh",
								expires_in: 3600,
							}),
					} as Response;
				}
				if (url.endsWith("/v7/voucher/LinkVoucher")) {
					return {
						ok: true,
						status: 200,
						text: async () =>
							JSON.stringify({ message: "Voucher successfully added." }),
					} as Response;
				}
				throw new Error(`Unexpected fetch: ${url}`);
			}),
		);
		const t = convexTest(schema, modules);
		const login = await adminLogin(t);
		const uploaderId = await createUser(t, {
			telegramChatId: "ie-uploader",
			coins: 0,
		});
		const voucherId = await createVoucher(t, {
			type: "10",
			currency: "EUR",
			uploaderId,
			status: "available",
			barcodeNumber: "2707338326878",
		});

		const check = await t.action(api.dunnesVoucherDetails.getVoucherDetails, {
			token: login.token,
			voucherId,
		});
		expect(check.outcome).toBe("checked");
		expect(calls.some((url) => url.endsWith("/connect/token"))).toBe(true);
		expect(calls.some((url) => url.endsWith("/v7/voucher/LinkVoucher"))).toBe(
			true,
		);
		await t.run(async (ctx) => {
			const sessions = await ctx.db.query("dunnesSessions").collect();
			expect(sessions).toHaveLength(1);
			expect(sessions[0]).toMatchObject({
				username: "ie-account@example.com",
				accessToken: "ie-access",
			});
			const checks = await ctx.db.query("voucherChecks").collect();
			expect(checks).toHaveLength(1);
			expect(checks[0]).toMatchObject({
				voucherId,
				result: "unlinked",
			});
		});
	});

	test("signup-bonus accepts missing, invalid, zero and positive whole values", async () => {
		const t = convexTest(schema, modules);
		const cases = [
			{ value: undefined, expected: 10 },
			{ value: "not-a-number", expected: 10 },
			{ value: "0", expected: 0 },
			{ value: "25", expected: 25 },
		];
		for (const [index, entry] of cases.entries()) {
			if (entry.value !== undefined) {
				await t.mutation(internal.settings.setSetting, {
					key: "signup-bonus",
					value: entry.value,
				});
			}
			const chatId = `signup-bonus-${index}`;
			const user = await t.mutation(internal.users.createUser, {
				telegramChatId: chatId,
			});
			expect(user.coins).toBe(entry.expected);
			await t.mutation(internal.settings.setSetting, {
				key: "signup-bonus",
				value: "99",
			});
			const repeated = await t.mutation(internal.users.createUser, {
				telegramChatId: chatId,
			});
			expect(repeated).toEqual(user);
			const transactions = await t.run((ctx) =>
				ctx.db
					.query("transactions")
					.withIndex("by_user", (q) => q.eq("userId", user._id))
					.collect(),
			);
			expect(transactions).toMatchObject([
				{ userId: user._id, type: "signup_bonus", amount: entry.expected },
			]);
		}
	});

	test("a £10 NI claim selects only eligible GBP stock", async () => {
		stubRegionalEnv("ni");
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-stock-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-stock-claimer",
			coins: 50,
		});
		const now = Date.now();
		const expiresAt = now + 7 * 24 * 60 * 60 * 1000;
		const eurVoucherId = await createVoucher(t, {
			type: "10",
			currency: "EUR",
			spend: 50,
			uploaderId,
			status: "available",
			expiryDate: expiresAt,
		});
		const legacyVoucherId = await createVoucher(t, {
			type: "10",
			spend: 50,
			uploaderId,
			status: "available",
			expiryDate: expiresAt,
		});
		const gbpVoucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 40,
			uploaderId,
			status: "available",
			expiryDate: expiresAt,
		});
		const gbpWrongSpendId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 40,
			uploaderId,
			status: "available",
			expiryDate: expiresAt,
		});
		const gbpUnsupportedTypeId = await createVoucher(t, {
			type: "5",
			currency: "GBP",
			spend: 25,
			uploaderId,
			status: "available",
			expiryDate: expiresAt,
		});
		const eligibleGbpVoucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "available",
			expiryDate: expiresAt,
		});

		const result = await t.mutation(internal.vouchers.requestVoucher, {
			userId: claimerId,
			type: "10",
		});
		expect(result).toMatchObject({
			success: true,
			voucherId: eligibleGbpVoucherId,
			remainingCoins: 40,
		});

		const secondClaim = await t.mutation(internal.vouchers.requestVoucher, {
			userId: claimerId,
			type: "10",
		});
		expect(secondClaim).toMatchObject({
			success: false,
		});
		expect(secondClaim.success === false && secondClaim.error).toContain(
			"No £10 vouchers",
		);

		const unsupportedClaim = await t.mutation(
			internal.vouchers.requestVoucher,
			{
				userId: claimerId,
				type: "5",
			},
		);
		expect(unsupportedClaim).toMatchObject({ success: false });

		await t.run(async (ctx) => {
			const eurVoucher = await ctx.db.get(eurVoucherId);
			const legacyVoucher = await ctx.db.get(legacyVoucherId);
			const gbpVoucher = await ctx.db.get(gbpVoucherId);
			const gbpWrongSpend = await ctx.db.get(gbpWrongSpendId);
			const gbpUnsupportedType = await ctx.db.get(gbpUnsupportedTypeId);
			const eligibleGbpVoucher = await ctx.db.get(eligibleGbpVoucherId);
			expect(eurVoucher?.status).toBe("available");
			expect(eurVoucher?.claimerId).toBeUndefined();
			expect(legacyVoucher?.status).toBe("available");
			expect(legacyVoucher?.claimerId).toBeUndefined();
			expect(gbpVoucher?.status).toBe("available");
			expect(gbpVoucher?.claimerId).toBeUndefined();
			expect(gbpWrongSpend?.status).toBe("available");
			expect(gbpWrongSpend?.claimerId).toBeUndefined();
			expect(gbpUnsupportedType?.status).toBe("available");
			expect(gbpUnsupportedType?.claimerId).toBeUndefined();
			expect(eligibleGbpVoucher?.status).toBe("claimed");
			expect(eligibleGbpVoucher?.claimerId).toBe(claimerId);
			const claimer = await ctx.db.get(claimerId);
			expect(claimer?.coins).toBe(40);
		});
	});

	test("NI inventory counts only deployment currency stock", async () => {
		stubRegionalEnv("ni");
		const t = convexTest(schema, modules);
		const login = await adminLogin(t);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-inventory",
			coins: 0,
		});
		await createVoucher(t, {
			type: "10",
			currency: "EUR",
			uploaderId,
			status: "available",
		});
		await createVoucher(t, {
			type: "10",
			uploaderId,
			status: "available",
		});
		await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "available",
		});
		await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 40,
			uploaderId,
			status: "available",
		});
		await createVoucher(t, {
			type: "5",
			currency: "GBP",
			spend: 25,
			uploaderId,
			status: "available",
		});

		const counts = await t.run((ctx) =>
			ctx.runQuery(internal.vouchers.getAvailableVoucherCount),
		);
		expect(counts).toEqual({ "5": 0, "10": 1, "20": 0 });

		const inventory = await t.query(api.adminDashboard.getVoucherInventory, {
			token: login.token,
		});
		expect(inventory.vouchersByType).toEqual({ "5": 0, "10": 1, "20": 0 });
	});

	test("NI replacement ignores mismatched stock and refunds once when unavailable", async () => {
		stubRegionalEnv("ni");
		vi.useFakeTimers({ now: Date.now() });
		mockTelegramAndStorageFetch([]);
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-replacement-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-replacement-claimer",
			coins: 10,
		});
		const originalVoucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "claimed",
			claimerId,
			claimedAt: Date.now(),
		});
		const eurReplacementId = await createVoucher(t, {
			type: "10",
			currency: "EUR",
			uploaderId,
			status: "available",
		});
		const gbpWrongSpendReplacementId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 40,
			uploaderId,
			status: "available",
		});
		const gbpUnsupportedReplacementId = await createVoucher(t, {
			type: "5",
			currency: "GBP",
			spend: 25,
			uploaderId,
			status: "available",
		});

		await t.mutation(internal.vouchers.reportVoucher, {
			userId: claimerId,
			voucherId: originalVoucherId,
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);

		const result = await t.mutation(internal.vouchers.requestReplacement, {
			userId: claimerId,
			originalVoucherId,
		});
		expect(result.status).toBe("refunded");

		const repeated = await t.mutation(internal.vouchers.requestReplacement, {
			userId: claimerId,
			originalVoucherId,
		});
		expect(repeated).toMatchObject({
			status: "already_settled",
			settlement: "refunded",
		});

		const refundAfterReplacement = await t.mutation(
			internal.vouchers.refundReportedVoucher,
			{
				userId: claimerId,
				voucherId: originalVoucherId,
			},
		);
		expect(refundAfterReplacement).toMatchObject({
			status: "already_settled",
			settlement: "refunded",
		});

		await t.run(async (ctx) => {
			const eurReplacement = await ctx.db.get(eurReplacementId);
			expect(eurReplacement?.status).toBe("available");
			expect(eurReplacement?.claimerId).toBeUndefined();
			const gbpWrongSpendReplacement = await ctx.db.get(
				gbpWrongSpendReplacementId,
			);
			expect(gbpWrongSpendReplacement?.status).toBe("available");
			expect(gbpWrongSpendReplacement?.claimerId).toBeUndefined();
			const gbpUnsupportedReplacement = await ctx.db.get(
				gbpUnsupportedReplacementId,
			);
			expect(gbpUnsupportedReplacement?.status).toBe("available");
			expect(gbpUnsupportedReplacement?.claimerId).toBeUndefined();
			const claimer = await ctx.db.get(claimerId);
			expect(claimer?.coins).toBe(20);
			const refunds = await ctx.db
				.query("transactions")
				.withIndex("by_user", (q) => q.eq("userId", claimerId))
				.collect();
			expect(
				refunds.filter(
					(tx) => tx.type === "refund" && tx.voucherId === originalVoucherId,
				),
			).toHaveLength(1);
		});
	});

	test("NI replacement delivers only GBP stock and cannot repeat", async () => {
		stubRegionalEnv("ni");
		vi.useFakeTimers({ now: Date.now() });
		mockTelegramAndStorageFetch([]);
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-gbp-replacement-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-gbp-replacement-claimer",
			coins: 0,
		});
		const originalVoucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "claimed",
			claimerId,
			claimedAt: Date.now(),
		});
		const eurReplacementId = await createVoucher(t, {
			type: "10",
			currency: "EUR",
			uploaderId,
			status: "available",
		});
		const gbpReplacementId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "available",
		});

		await t.mutation(internal.vouchers.reportVoucher, {
			userId: claimerId,
			voucherId: originalVoucherId,
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);

		const result = await t.mutation(internal.vouchers.requestReplacement, {
			userId: claimerId,
			originalVoucherId,
		});
		expect(result).toMatchObject({
			status: "replaced",
			voucher: { _id: gbpReplacementId, type: "10" },
		});

		const repeated = await t.mutation(internal.vouchers.requestReplacement, {
			userId: claimerId,
			originalVoucherId,
		});
		expect(repeated).toMatchObject({
			status: "already_settled",
			settlement: "replaced",
		});

		await t.run(async (ctx) => {
			const eurReplacement = await ctx.db.get(eurReplacementId);
			expect(eurReplacement?.status).toBe("available");
			expect(eurReplacement?.claimerId).toBeUndefined();
			const gbpReplacement = await ctx.db.get(gbpReplacementId);
			expect(gbpReplacement?.status).toBe("claimed");
			expect(gbpReplacement?.claimerId).toBe(claimerId);
			const claimer = await ctx.db.get(claimerId);
			expect(claimer?.coins).toBe(0);
		});
	});

	test("NI report settlement requires an actual eligible reporter report", async () => {
		stubRegionalEnv("ni");
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-no-report-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-no-report-claimer",
			coins: 10,
		});
		const originalVoucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "claimed",
			claimerId,
			claimedAt: Date.now(),
		});
		const replacementVoucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "available",
		});

		const refundWithoutReport = await t.mutation(
			internal.vouchers.refundReportedVoucher,
			{
				userId: claimerId,
				voucherId: originalVoucherId,
			},
		);
		expect(refundWithoutReport).toEqual({ status: "not_reported" });

		const replacementWithoutReport = await t.mutation(
			internal.vouchers.requestReplacement,
			{
				userId: claimerId,
				originalVoucherId,
			},
		);
		expect(replacementWithoutReport).toEqual({ status: "not_reported" });

		const repeatedReplacementWithoutReport = await t.mutation(
			internal.vouchers.requestReplacement,
			{
				userId: claimerId,
				originalVoucherId,
			},
		);
		expect(repeatedReplacementWithoutReport).toEqual({
			status: "not_reported",
		});

		await t.run(async (ctx) => {
			const replacement = await ctx.db.get(replacementVoucherId);
			expect(replacement?.status).toBe("available");
			expect(replacement?.claimerId).toBeUndefined();
			const claimer = await ctx.db.get(claimerId);
			expect(claimer?.coins).toBe(10);
			const transactions = await ctx.db
				.query("transactions")
				.withIndex("by_user", (q) => q.eq("userId", claimerId))
				.collect();
			expect(transactions).toEqual([]);
		});
	});

	test("admin-cleared reports are not eligible for settlement payout", async () => {
		stubRegionalEnv("ni");
		vi.useFakeTimers({ now: Date.now() });
		mockTelegramAndStorageFetch([]);
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-cleared-report-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-cleared-report-claimer",
			coins: 10,
		});
		const originalVoucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "claimed",
			claimerId,
			claimedAt: Date.now(),
		});

		await t.mutation(internal.vouchers.reportVoucher, {
			userId: claimerId,
			voucherId: originalVoucherId,
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		await t.run(async (ctx) => {
			const report = await ctx.db.query("reports").first();
			if (!report) throw new Error("Report missing");
			await ctx.db.patch(report._id, { outcome: "admin_cleared" });
		});

		const refund = await t.mutation(internal.vouchers.refundReportedVoucher, {
			userId: claimerId,
			voucherId: originalVoucherId,
		});
		expect(refund).toEqual({ status: "not_eligible" });

		const replacement = await t.mutation(internal.vouchers.requestReplacement, {
			userId: claimerId,
			originalVoucherId,
		});
		expect(replacement).toEqual({ status: "not_eligible" });

		await t.run(async (ctx) => {
			const claimer = await ctx.db.get(claimerId);
			expect(claimer?.coins).toBe(10);
			const transactions = await ctx.db
				.query("transactions")
				.withIndex("by_user", (q) => q.eq("userId", claimerId))
				.collect();
			expect(transactions).toEqual([]);
		});
	});

	test("returns stay in the originating deployment currency", async () => {
		stubRegionalEnv("ni");
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-return-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-return-claimer",
			coins: 0,
		});
		const eurVoucherId = await createVoucher(t, {
			type: "10",
			currency: "EUR",
			uploaderId,
			status: "claimed",
			claimerId,
			claimedAt: Date.now(),
		});
		const gbpVoucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "claimed",
			claimerId,
			claimedAt: Date.now(),
		});

		await expect(
			t
				.withIdentity({
					subject: claimerId,
					region: "ni",
					environment: "development",
				})
				.mutation(api.vouchers.returnClaimedVoucher, {
					voucherId: eurVoucherId,
				}),
		).rejects.toThrow("does not belong to this deployment");

		const returned = await t
			.withIdentity({
				subject: claimerId,
				region: "ni",
				environment: "development",
			})
			.mutation(api.vouchers.returnClaimedVoucher, {
				voucherId: gbpVoucherId,
			});
		expect(returned).toMatchObject({ success: true, refundAmount: 10 });

		await t.run(async (ctx) => {
			const eurVoucher = await ctx.db.get(eurVoucherId);
			expect(eurVoucher?.status).toBe("claimed");
			const gbpVoucher = await ctx.db.get(gbpVoucherId);
			expect(gbpVoucher?.status).toBe("available");
			const claimer = await ctx.db.get(claimerId);
			expect(claimer?.coins).toBe(10);
		});
	});

	test("NI claim then return refunds once and rejects a repeated return", async () => {
		stubRegionalEnv("ni");
		vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00.000Z") });
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-claim-return-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-claim-return-claimer",
			coins: 10,
		});
		const voucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "available",
		});

		const claim = await t.mutation(internal.vouchers.requestVoucher, {
			userId: claimerId,
			type: "10",
		});
		if (!claim.success) throw new Error("Expected NI claim to succeed");
		expect(claim).toMatchObject({
			success: true,
			voucherId,
			remainingCoins: 0,
		});

		const identity = {
			subject: claimerId,
			region: "ni",
			environment: "development",
		} as const;
		const returned = await t
			.withIdentity(identity)
			.mutation(api.vouchers.returnClaimedVoucher, { voucherId });
		expect(returned).toEqual({ success: true, refundAmount: 10 });

		await expect(
			t
				.withIdentity(identity)
				.mutation(api.vouchers.returnClaimedVoucher, { voucherId }),
		).rejects.toThrow(/You did not claim this voucher/);

		await t.run(async (ctx) => {
			const voucher = await ctx.db.get(voucherId);
			expect(voucher?.status).toBe("available");
			expect(voucher?.claimerId).toBeUndefined();
			expect(voucher?.claimedAt).toBeUndefined();
			const claimer = await ctx.db.get(claimerId);
			expect(claimer?.coins).toBe(10);
			expect(claimer?.claimCount).toBe(0);
			const transactions = await ctx.db
				.query("transactions")
				.withIndex("by_user", (q) => q.eq("userId", claimerId))
				.collect();
			expect(
				transactions.map((tx) => ({ type: tx.type, amount: tx.amount })),
			).toEqual([
				{ type: "claim_spend", amount: -10 },
				{ type: "claim_returned", amount: 10 },
			]);
		});
	});

	test("NI claim, return, report, refund and replacement reject EUR vouchers without writes", async () => {
		stubRegionalEnv("ni");
		const fetchMock = vi.fn(async () => {
			throw new Error("Unexpected external request");
		});
		vi.stubGlobal("fetch", fetchMock);
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-wrong-currency-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-wrong-currency-claimer",
			coins: 20,
		});
		const eurVoucherId = await createVoucher(t, {
			type: "10",
			currency: "EUR",
			spend: 50,
			uploaderId,
			status: "claimed",
			claimerId,
			claimedAt: Date.now(),
		});
		const identity = {
			subject: claimerId,
			region: "ni",
			environment: "development",
		} as const;

		await expect(
			t
				.withIdentity(identity)
				.mutation(api.vouchers.returnClaimedVoucher, {
					voucherId: eurVoucherId,
				}),
		).rejects.toThrow(/does not belong to this deployment/);
		await expect(
			t.mutation(internal.vouchers.reportVoucher, {
				userId: claimerId,
				voucherId: eurVoucherId,
			}),
		).rejects.toThrow(/does not belong to this deployment/);
		expect(
			await t.mutation(internal.vouchers.refundReportedVoucher, {
				userId: claimerId,
				voucherId: eurVoucherId,
			}),
		).toEqual({ status: "invalid_currency" });
		expect(
			await t.mutation(internal.vouchers.requestReplacement, {
				userId: claimerId,
				originalVoucherId: eurVoucherId,
			}),
		).toEqual({ status: "invalid_currency" });

		await t.run(async (ctx) => {
			const voucher = await ctx.db.get(eurVoucherId);
			expect(voucher).toMatchObject({
				status: "claimed",
				claimerId,
				currency: "EUR",
			});
			const claimer = await ctx.db.get(claimerId);
			expect(claimer?.coins).toBe(20);
			const transactions = await ctx.db.query("transactions").collect();
			expect(transactions).toEqual([]);
			const reports = await ctx.db.query("reports").collect();
			expect(reports).toEqual([]);
		});
		expect(fetchMock).not.toHaveBeenCalled();
	});

	test("unknown regional profiles reject writes before changing stock, coins or sends", async () => {
		stubRegionalEnv("ni");
		vi.stubEnv("REGION", "gb");
		const fetchMock = vi.fn(async () => {
			throw new Error("Unexpected external request");
		});
		vi.stubGlobal("fetch", fetchMock);
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "unknown-region-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "unknown-region-claimer",
			coins: 20,
		});
		const voucherId = await createVoucher(t, {
			type: "10",
			currency: "EUR",
			spend: 50,
			uploaderId,
			status: "available",
		});

		await expect(
			t.mutation(internal.vouchers.requestVoucher, {
				userId: claimerId,
				type: "10",
			}),
		).rejects.toThrow(/Unknown region "gb"/);

		await t.run(async (ctx) => {
			const voucher = await ctx.db.get(voucherId);
			expect(voucher?.status).toBe("available");
			expect(voucher?.claimerId).toBeUndefined();
			const claimer = await ctx.db.get(claimerId);
			expect(claimer?.coins).toBe(20);
			const transactions = await ctx.db.query("transactions").collect();
			expect(transactions).toEqual([]);
		});
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
