import { convexTest } from "./fixtures/convexTest";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import { modules } from "../test.setup";
import { createUser, mockTelegramResponse } from "./fixtures/testHelpers";

type GeminiPayload = {
	type: number;
	spend?: number | null;
	currency?: string | null;
	regionRestriction?: string | null;
	validFromDay?: number | null;
	validFromMonth?: number | null;
	expiryDay?: number | null;
	expiryMonth?: number | null;
	expiryYear?: number | null;
	barcode?: string | null;
	isThreePlus?: boolean;
};

let geminiPayload: GeminiPayload | null = null;
let geminiRequests: any[] = [];
let sentMessages: { chatId: string; text?: string }[] = [];

function setupFetchMock() {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, options?: RequestInit) => {
			if (url.includes("api.telegram.org") && url.includes("/sendMessage")) {
				let body: any = {};
				if (options?.body instanceof FormData) {
					body = Object.fromEntries(options.body as any);
				} else if (typeof options?.body === "string") {
					body = JSON.parse(options.body);
				}
				sentMessages.push({ chatId: body.chat_id, text: body.text });
				return {
					ok: true,
					json: async () => mockTelegramResponse(),
				} as Response;
			}

			if (url.includes("api.telegram.org")) {
				return {
					ok: true,
					json: async () => ({ ok: true, result: true }),
				} as Response;
			}

			if (url.includes("generativelanguage.googleapis.com")) {
				geminiRequests.push(JSON.parse(String(options?.body ?? "{}")));
				if (!geminiPayload) {
					throw new Error("Gemini mock payload not configured");
				}
				return {
					ok: true,
					json: async () => ({
						candidates: [
							{
								content: {
									parts: [{ text: JSON.stringify(geminiPayload) }],
								},
							},
						],
					}),
				} as Response;
			}

			if (
				url.includes("convex.cloud") ||
				url.includes("convex.site") ||
				url.includes("example.com")
			) {
				return {
					ok: true,
					arrayBuffer: async () => new ArrayBuffer(100),
					blob: async () => new Blob(["voucher-image"], { type: "image/jpeg" }),
				} as Response;
			}

			console.warn(`Unmocked fetch: ${url}`);
			return { ok: false, status: 404 } as Response;
		}),
	);
}

function useFixedClock(iso: string) {
	vi.useFakeTimers();
	vi.setSystemTime(new Date(iso));
}

function niVoucher(overrides: Partial<GeminiPayload> = {}): GeminiPayload {
	return {
		type: 10,
		spend: 50,
		currency: "GBP",
		regionRestriction: "NI",
		validFromDay: 3,
		validFromMonth: 10,
		expiryDay: 12,
		expiryMonth: 10,
		expiryYear: 2025,
		barcode: "1234567890123",
		...overrides,
	};
}

function ieVoucher(overrides: Partial<GeminiPayload> = {}): GeminiPayload {
	return {
		type: 10,
		spend: 50,
		currency: "EUR",
		regionRestriction: "IE",
		validFromDay: 3,
		validFromMonth: 10,
		expiryDay: 12,
		expiryMonth: 10,
		expiryYear: 2025,
		barcode: "2707338326999",
		...overrides,
	};
}

async function uploadOcrVoucher(t: any, userId: any, payload: GeminiPayload) {
	geminiPayload = payload;
	const imageStorageId = await t.run(async (ctx: any) => {
		return await ctx.storage.store(new Blob(["voucher-image"]));
	});
	await t.mutation(internal.vouchers.uploadVoucher, {
		userId,
		imageStorageId,
	});
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	return imageStorageId;
}

async function getVoucherState(t: any, userId: any) {
	return await t.run(async (ctx: any) => {
		const vouchers = await ctx.db.query("vouchers").collect();
		const failedUploads = await ctx.db.query("failedUploads").collect();
		const user = await ctx.db.get(userId);
		const transactions = await ctx.db
			.query("transactions")
			.withIndex("by_user", (q: any) => q.eq("userId", userId))
			.collect();
		return { vouchers, failedUploads, user, transactions };
	});
}

function promptFromGeminiRequest(request: any): string {
	return request?.contents?.[0]?.parts?.[0]?.text ?? "";
}

describe("NI voucher OCR validation", () => {
	beforeEach(() => {
		geminiPayload = null;
		geminiRequests = [];
		sentMessages = [];
		setupFetchMock();
		vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-bot-token");
		vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test-api-key");
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});

	test("£10 off £50 with NI footer passes NI", async () => {
		vi.stubEnv("REGION", "ni");
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "ni-pass",
			coins: 0,
		});

		await uploadOcrVoucher(t, userId, niVoucher());

		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(1);
		expect(state.vouchers[0]).toMatchObject({
			type: "10",
			currency: "GBP",
			spend: 50,
			status: "available",
		});
		expect(state.failedUploads).toHaveLength(0);
		expect(state.user?.coins).toBe(10);
		expect(state.transactions).toHaveLength(1);
		expect(state.transactions[0]).toMatchObject({
			type: "upload_reward",
			amount: 10,
		});
		expect(
			sentMessages.some(
				(message) =>
					message.text?.includes("Voucher Accepted") &&
					message.text?.includes("£10"),
			),
		).toBe(true);

		const prompt = promptFromGeminiRequest(geminiRequests[0]);
		expect(prompt).toContain("Northern Ireland");
		expect(prompt).toContain("GBP");
		expect(prompt).toContain("£10 off £50");
		expect(prompt).toContain("regionRestriction");
		expect(prompt).not.toContain("€5 off €20");
	});

	test("£10 off £50 with NI footer fails IE and suggests the NI bot", async () => {
		vi.stubEnv("REGION", "ie");
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "ie-ni-mismatch",
			coins: 0,
		});

		await uploadOcrVoucher(t, userId, niVoucher());

		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(0);
		expect(state.user?.coins).toBe(0);
		expect(state.transactions).toHaveLength(0);
		expect(state.failedUploads).toHaveLength(1);
		expect(state.failedUploads[0]).toMatchObject({
			failureReason: "CURRENCY_MISMATCH",
			extractedType: "10",
			extractedCurrency: "GBP",
			extractedSpend: 50,
			extractedRegionRestriction: "NI",
		});
		expect(
			sentMessages.some((message) =>
				message.text?.includes("DunnesVoucherNIDevBot"),
			),
		).toBe(true);

		const prompt = promptFromGeminiRequest(geminiRequests[0]);
		expect(prompt).toContain("Ireland");
		expect(prompt).toContain("EUR");
		expect(prompt).toContain("€5 off €20");
		expect(prompt).toContain("€10 off €50");
	});

	test("€10 off €50 with IE footer passes IE", async () => {
		vi.stubEnv("REGION", "ie");
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "ie-pass",
			coins: 0,
		});

		await uploadOcrVoucher(t, userId, ieVoucher());

		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(1);
		expect(state.vouchers[0]).toMatchObject({
			type: "10",
			currency: "EUR",
			spend: 50,
			status: "available",
		});
		expect(state.failedUploads).toHaveLength(0);
		expect(state.user?.coins).toBe(10);
		expect(state.transactions).toHaveLength(1);
	});

	test("€10 off €50 with IE footer fails NI and suggests the Irish bot", async () => {
		vi.stubEnv("REGION", "ni");
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "ni-eur-mismatch",
			coins: 0,
		});

		await uploadOcrVoucher(t, userId, ieVoucher());

		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(0);
		expect(state.user?.coins).toBe(0);
		expect(state.transactions).toHaveLength(0);
		expect(state.failedUploads).toHaveLength(1);
		expect(state.failedUploads[0]).toMatchObject({
			failureReason: "CURRENCY_MISMATCH",
			extractedCurrency: "EUR",
			extractedSpend: 50,
			extractedRegionRestriction: "IE",
		});
		expect(
			sentMessages.some((message) => message.text?.includes("Irish bot")),
		).toBe(true);
	});

	test("rejects unknown currency without defaulting to EUR or using barcode prefix 27", async () => {
		vi.stubEnv("REGION", "ie");
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "unknown-currency",
			coins: 0,
		});

		await uploadOcrVoucher(
			t,
			userId,
			ieVoucher({ currency: "UNKNOWN", barcode: "2707338326878" }),
		);

		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(0);
		expect(state.user?.coins).toBe(0);
		expect(state.transactions).toHaveLength(0);
		expect(state.failedUploads).toHaveLength(1);
		expect(state.failedUploads[0]).toMatchObject({
			failureReason: "UNKNOWN_CURRENCY",
			extractedCurrency: "UNKNOWN",
			extractedBarcode: "2707338326878",
		});
		expect(
			sentMessages.some((message) =>
				message.text?.includes("Please upload it to the"),
			),
		).toBe(false);
	});

	test.each([
		["IE voucher with NI footer", "ie", ieVoucher({ regionRestriction: "NI" })],
		["NI voucher with IE footer", "ni", niVoucher({ regionRestriction: "IE" })],
	])("rejects conflicting regional text: %s", async (_name, region, payload) => {
		vi.stubEnv("REGION", region);
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: `conflict-${region}`,
			coins: 0,
		});

		await uploadOcrVoucher(t, userId, payload);

		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(0);
		expect(state.user?.coins).toBe(0);
		expect(state.transactions).toHaveLength(0);
		expect(state.failedUploads).toHaveLength(1);
		expect(state.failedUploads[0]).toMatchObject({
			failureReason: "REGION_CONFLICT",
			extractedCurrency: payload.currency,
			extractedRegionRestriction: payload.regionRestriction,
		});
		expect(
			sentMessages.some((message) =>
				message.text?.includes("Please upload it to the"),
			),
		).toBe(false);
	});

	test("rejects missing threshold", async () => {
		vi.stubEnv("REGION", "ni");
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "missing-spend",
			coins: 0,
		});

		await uploadOcrVoucher(t, userId, niVoucher({ spend: null }));

		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(0);
		expect(state.user?.coins).toBe(0);
		expect(state.transactions).toHaveLength(0);
		expect(state.failedUploads).toHaveLength(1);
		expect(state.failedUploads[0]).toMatchObject({
			failureReason: "MISSING_SPEND",
			extractedCurrency: "GBP",
		});
		expect(state.failedUploads[0].extractedSpend).toBeUndefined();
	});

	test("rejects £10 off an unlisted spend on NI", async () => {
		vi.stubEnv("REGION", "ni");
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "unlisted-spend",
			coins: 0,
		});

		await uploadOcrVoucher(t, userId, niVoucher({ spend: 40 }));

		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(0);
		expect(state.user?.coins).toBe(0);
		expect(state.transactions).toHaveLength(0);
		expect(state.failedUploads).toHaveLength(1);
		expect(state.failedUploads[0]).toMatchObject({
			failureReason: "INVALID_OFFER",
			extractedCurrency: "GBP",
			extractedSpend: 40,
		});
		expect(
			sentMessages.some((message) => message.text?.includes("Accepted offers")),
		).toBe(true);
	});

	test("storage mutation independently rejects a missing observed currency", async () => {
		vi.stubEnv("REGION", "ni");
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "direct-missing-currency",
			coins: 0,
		});
		const imageStorageId = await t.run(async (ctx: any) => {
			return await ctx.storage.store(new Blob(["voucher-image"]));
		});

		const result = await t.mutation(internal.ocr.storeVoucherFromOcr, {
			userId,
			imageStorageId,
			type: "10",
			spend: 50,
			validFrom: "2025-10-03",
			expiryDate: "2025-10-12",
			barcode: "2707338326878",
			rawResponse: "{}",
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);

		expect(result).toMatchObject({
			success: false,
			reason: "MISSING_CURRENCY",
		});
		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(0);
		expect(state.user?.coins).toBe(0);
		expect(state.transactions).toHaveLength(0);
		expect(state.failedUploads).toHaveLength(1);
		expect(state.failedUploads[0]).toMatchObject({
			failureReason: "MISSING_CURRENCY",
			extractedBarcode: "2707338326878",
		});
		expect(state.failedUploads[0].extractedCurrency).toBeUndefined();
	});

	test("rejects the same NI receipt outside its validity window", async () => {
		vi.stubEnv("REGION", "ni");
		useFixedClock("2025-10-13T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "expired-ni",
			coins: 0,
		});

		await uploadOcrVoucher(t, userId, niVoucher());

		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(0);
		expect(state.user?.coins).toBe(0);
		expect(state.transactions).toHaveLength(0);
		expect(state.failedUploads).toHaveLength(1);
		expect(state.failedUploads[0]).toMatchObject({
			failureReason: "EXPIRED",
			extractedCurrency: "GBP",
			extractedSpend: 50,
		});
		expect(
			sentMessages.some((message) => message.text?.includes("expired")),
		).toBe(true);
	});

	test("a duplicate upload cannot earn twice", async () => {
		vi.stubEnv("REGION", "ni");
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		const userId = await createUser(t, {
			telegramChatId: "duplicate-ni",
			coins: 0,
		});

		await uploadOcrVoucher(t, userId, niVoucher());
		await uploadOcrVoucher(t, userId, niVoucher());

		const state = await getVoucherState(t, userId);
		expect(state.vouchers).toHaveLength(1);
		expect(state.user?.coins).toBe(10);
		expect(state.transactions).toHaveLength(1);
		expect(state.failedUploads).toHaveLength(1);
		expect(state.failedUploads[0]).toMatchObject({
			failureReason: "DUPLICATE_BARCODE",
			extractedBarcode: "1234567890123",
		});
	});

	test("same Telegram ID, face value and barcode stay isolated across IE and NI", async () => {
		useFixedClock("2025-10-08T12:00:00.000Z");
		const sharedChatId = "1234567";
		const sharedBarcode = "2707338326999";

		vi.stubEnv("REGION", "ie");
		const ie = convexTest(schema, modules);
		const ieUser = await createUser(ie, {
			telegramChatId: sharedChatId,
			coins: 0,
		});
		await uploadOcrVoucher(
			ie,
			ieUser,
			ieVoucher({ barcode: sharedBarcode }),
		);
		const ieState = await getVoucherState(ie, ieUser);
		expect(ieState.vouchers).toHaveLength(1);
		expect(ieState.vouchers[0]).toMatchObject({
			type: "10",
			spend: 50,
			currency: "EUR",
			barcodeNumber: sharedBarcode,
		});
		expect(ieState.user?.coins).toBe(10);
		expect(ieState.transactions).toHaveLength(1);

		vi.stubEnv("REGION", "ni");
		sentMessages = [];
		geminiRequests = [];
		const ni = convexTest(schema, modules);
		const niUser = await createUser(ni, {
			telegramChatId: sharedChatId,
			coins: 0,
		});
		await uploadOcrVoucher(
			ni,
			niUser,
			niVoucher({ barcode: sharedBarcode }),
		);
		const niState = await getVoucherState(ni, niUser);
		expect(niState.vouchers).toHaveLength(1);
		expect(niState.vouchers[0]).toMatchObject({
			type: "10",
			spend: 50,
			currency: "GBP",
			barcodeNumber: sharedBarcode,
		});
		expect(niState.user?.coins).toBe(10);
		expect(niState.transactions).toHaveLength(1);
		expect(niState.failedUploads).toHaveLength(0);
	});

	test("all OCR entry points include observed fields and regional prompts", async () => {
		vi.stubEnv("REGION", "ni");
		useFixedClock("2025-10-08T12:00:00.000Z");
		const t = convexTest(schema, modules);
		geminiPayload = niVoucher();

		const fromBase64 = await t.action(internal.ocr.extractFromBase64, {
			imageBase64: "ZmFrZS1pbWFnZQ==",
			currentDate: "2025-10-08",
		});
		expect(fromBase64).toMatchObject({
			type: 10,
			spend: 50,
			currency: "GBP",
			regionRestriction: "NI",
			validFrom: "2025-10-03",
			expiryDate: "2025-10-12",
		});

		const fromUrl = await t.action(internal.ocr.extractFromUrl, {
			imageUrl: "https://example.com/voucher.jpg",
			currentDate: "2025-10-08",
		});
		expect(fromUrl).toMatchObject({
			type: 10,
			spend: 50,
			currency: "GBP",
			regionRestriction: "NI",
		});

		const imageStorageId = await t.run(async (ctx: any) => {
			return await ctx.storage.store(new Blob(["voucher-image"]));
		});
		const fromImage = await t.action(internal.ocr.extractFromImage, {
			imageStorageId,
		});
		expect(fromImage).toMatchObject({
			type: 10,
			spend: 50,
			currency: "GBP",
			regionRestriction: "NI",
		});

		expect(geminiRequests).toHaveLength(3);
		for (const request of geminiRequests) {
			const prompt = promptFromGeminiRequest(request);
			expect(prompt).toContain("Northern Ireland");
			expect(prompt).toContain("GBP");
			expect(prompt).toContain("£10 off £50");
			expect(prompt).toContain("regionRestriction");
			expect(prompt).not.toContain("€5 off €20");
		}
	});

	test("evaluation paths use regional prompts and return observed fields", async () => {
		vi.stubEnv("REGION", "ni");
		const t = convexTest(schema, modules);
		geminiPayload = {
			type: 10,
			spend: 50,
			currency: "GBP",
			regionRestriction: "NI",
			validFromDay: 15,
			validFromMonth: 3,
			expiryDay: 21,
			expiryMonth: 3,
			expiryYear: 2026,
			barcode: "1234567890999",
		};

		const single = await t.action(internal.ocr.runImageOcrEval, {
			filename: "mar15-mar21.png",
			imageBase64: "ZmFrZS1pbWFnZQ==",
		});
		expect(single.results).toHaveLength(3);
		for (const result of single.results) {
			expect(result).toMatchObject({
				actualCurrency: "GBP",
				actualSpend: 50,
				actualRegionRestriction: "NI",
			});
		}

		const all = await t.action(internal.ocr.runOcrEvalsInternal, {
			images: [
				{
					filename: "mar15-mar21.png",
					imageBase64: "ZmFrZS1pbWFnZQ==",
				},
			],
		});
		expect(all.results).toHaveLength(3);
		expect(
			all.results.every(
				(result) =>
					result.actualCurrency === "GBP" &&
					result.actualSpend === 50 &&
					result.actualRegionRestriction === "NI",
			),
		).toBe(true);

		expect(geminiRequests.length).toBeGreaterThan(0);
		for (const request of geminiRequests) {
			const prompt = promptFromGeminiRequest(request);
			expect(prompt).toContain("Northern Ireland");
			expect(prompt).toContain("GBP");
			expect(prompt).toContain("£10 off £50");
			expect(prompt).not.toContain("€5 off €20");
		}
	});
});
