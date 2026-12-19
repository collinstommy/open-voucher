import { convexTest } from "./fixtures/convexTest";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import { resolveRuntimeDeployment } from "../../src/lib/deploymentConfig";
import {
	registerTelegramBotCommands,
	registerTelegramWebhook,
	type TelegramBotCommand,
	type TelegramGetMeResult,
	type TelegramMenuButton,
	type TelegramRegistrationClient,
	type TelegramWebhookRegistration,
} from "../../src/telegram/registration";
import { helpData } from "../../src/telegram/router";
import { modules } from "../test.setup";
import {
	createTelegramCallback,
	createTelegramMessage,
	createUser,
	createVoucher,
	mockTelegramResponse,
} from "./fixtures/testHelpers";

const NI_TOKEN = "ni-secret-bot-token";
const IE_TOKEN = "ie-secret-bot-token";

type CapturedRequest = {
	url: string;
	body: Record<string, unknown>;
};

let sentMessages: { chatId: string; text?: string; replyMarkup?: string }[] =
	[];
let sentPhotos: { chatId: string; caption?: string; replyMarkup?: string }[] =
	[];
let editedMessages: { chatId: string; text?: string }[] = [];
let capturedRequests: CapturedRequest[] = [];

function parseBody(options?: RequestInit): Record<string, unknown> {
	if (options?.body instanceof FormData) {
		return Object.fromEntries(options.body as any);
	}
	if (typeof options?.body === "string") {
		try {
			return JSON.parse(options.body);
		} catch {
			return {};
		}
	}
	return {};
}

function setupFetchMock() {
	sentMessages = [];
	sentPhotos = [];
	editedMessages = [];
	capturedRequests = [];

	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, options?: RequestInit) => {
			if (url.includes("api.telegram.org")) {
				const body = parseBody(options);
				capturedRequests.push({ url, body });
				if (url.includes("/sendMessage")) {
					sentMessages.push({
						chatId: String(body.chat_id),
						text: body.text as string | undefined,
						replyMarkup: body.reply_markup as string | undefined,
					});
				} else if (url.includes("/sendPhoto")) {
					sentPhotos.push({
						chatId: String(body.chat_id),
						caption: body.caption as string | undefined,
						replyMarkup: body.reply_markup as string | undefined,
					});
				} else if (
					url.includes("/editMessageText") ||
					url.includes("/editMessageCaption")
				) {
					editedMessages.push({
						chatId: String(body.chat_id),
						text: (body.text ?? body.caption) as string | undefined,
					});
				}
				if (
					url.includes("/getMe") &&
					(url.includes(`/bot${NI_TOKEN}/`) || url.includes(`/bot${IE_TOKEN}/`))
				) {
					// Let registration tests override this explicitly.
				}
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

function stubNiEnv(token = NI_TOKEN) {
	vi.stubEnv("REGION", "ni");
	vi.stubEnv("ENVIRONMENT", "development");
	vi.stubEnv("TELEGRAM_BOT_TOKEN", token);
	vi.stubEnv("MINI_APP_URL", "https://dev.openvouchers.org/app");
}

function stubIeEnv(token = IE_TOKEN) {
	vi.stubEnv("REGION", "ie");
	vi.stubEnv("ENVIRONMENT", "development");
	vi.stubEnv("TELEGRAM_BOT_TOKEN", token);
	vi.stubEnv("MINI_APP_URL", "https://openvouchers.org/app");
}

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe("NI Telegram messages and links", () => {
	test("£10 NI claim uses the NI bot token, sterling text and NI links", async () => {
		stubNiEnv();
		setupFetchMock();
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-claim-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-claim-claimer",
			coins: 10,
		});
		await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "available",
		});

		await t.action(internal.telegram.handleTelegramMessage, {
			message: createTelegramMessage({
				text: "10",
				chatId: "ni-claim-claimer",
			}),
		});

		expect(sentPhotos).toHaveLength(1);
		expect(
			capturedRequests.some((request) =>
				request.url.includes(`/bot${NI_TOKEN}/sendPhoto`),
			),
		).toBe(true);
		expect(sentPhotos[0]?.caption).toContain("Here is your £10 voucher");
		expect(sentPhotos[0]?.caption).not.toContain("€");
		const claimer = await t.run((ctx) => ctx.db.get(claimerId));
		expect(claimer?.coins).toBe(0);

		await t.action(internal.telegram.handleTelegramMessage, {
			message: createTelegramMessage({
				text: "help",
				chatId: "ni-claim-claimer",
			}),
		});
		const helpMenu = sentMessages.find((message) =>
			message.text?.includes("Choose an option"),
		);
		const helpMarkup = JSON.parse(helpMenu?.replyMarkup ?? "{}");
		expect(helpMarkup.inline_keyboard.flat()[1]?.web_app?.url).toBe(
			"https://dev.openvouchers.org/ni/app",
		);
	});

	test("NI claim rejects a denomination that is not offered", async () => {
		stubNiEnv();
		setupFetchMock();
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-unsupported-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-unsupported-claimer",
			coins: 50,
		});
		await createVoucher(t, {
			type: "5",
			currency: "GBP",
			spend: 20,
			uploaderId,
			status: "available",
		});

		await t.action(internal.telegram.handleTelegramMessage, {
			message: createTelegramMessage({
				text: "5",
				chatId: "ni-unsupported-claimer",
			}),
		});

		expect(sentPhotos).toHaveLength(0);
		expect(
			sentMessages.some((message) =>
				message.text?.includes("only offers <b>10</b> vouchers"),
			),
		).toBe(true);
		const claimer = await t.run((ctx) => ctx.db.get(claimerId));
		expect(claimer?.coins).toBe(50);
	});

	test("matched IE claim fixture retains euro text and IE token", async () => {
		stubIeEnv();
		setupFetchMock();
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ie-claim-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ie-claim-claimer",
			coins: 10,
		});
		await createVoucher(t, {
			type: "10",
			currency: "EUR",
			spend: 50,
			uploaderId,
			status: "available",
		});

		await t.action(internal.telegram.handleTelegramMessage, {
			message: createTelegramMessage({
				text: "10",
				chatId: "ie-claim-claimer",
			}),
		});

		expect(
			capturedRequests.some((request) =>
				request.url.includes(`/bot${IE_TOKEN}/sendPhoto`),
			),
		).toBe(true);
		expect(sentPhotos[0]?.caption).toContain("Here is your €10 voucher");
		expect(sentPhotos[0]?.caption).not.toContain("£");
		const claimer = await t.run((ctx) => ctx.db.get(claimerId));
		expect(claimer?.coins).toBe(0);
	});

	test("NI replacement reply uses NI sender and sterling value", async () => {
		stubNiEnv();
		setupFetchMock();
		vi.useFakeTimers({ now: Date.now() });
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
		await createVoucher(t, {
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
		sentMessages = [];
		sentPhotos = [];
		capturedRequests = [];

		await t.action(internal.telegram.handleTelegramCallback, {
			callbackQuery: createTelegramCallback({
				data: JSON.stringify({
					k: "rpy",
					v: String(originalVoucherId),
				}),
				chatId: "ni-replacement-claimer",
			}),
		});

		expect(
			capturedRequests.some((request) =>
				request.url.includes(`/bot${NI_TOKEN}/sendPhoto`),
			),
		).toBe(true);
		expect(sentPhotos[0]?.caption).toContain(
			"Here is a replacement £10 voucher",
		);
		expect(sentPhotos[0]?.caption).not.toContain("€");
	});

	test("NI uploader report reply uses sterling value", async () => {
		stubNiEnv();
		setupFetchMock();
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-uploader-report",
			coins: 0,
		});
		const voucherId = await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "reported",
			barcodeNumber: "2707338326999",
		});
		const imageStorageId = await t.run(async (ctx) => {
			const voucher = await ctx.db.get(voucherId);
			return voucher!.imageStorageId;
		});

		await t.action(internal.telegram.sendUploaderReportMessage, {
			uploaderChatId: "ni-uploader-report",
			voucherId,
			voucherType: "10",
			imageStorageId,
			barcodeNumber: "2707338326999",
		});

		expect(
			capturedRequests.some((request) =>
				request.url.includes(`/bot${NI_TOKEN}/sendPhoto`),
			),
		).toBe(true);
		expect(sentPhotos[0]?.caption).toContain("£10 voucher (ending in 6999)");
		expect(sentPhotos[0]?.caption).not.toContain("€");
	});

	test("already_settled and not_eligible report replies are accurate", async () => {
		stubNiEnv();
		setupFetchMock();
		vi.useFakeTimers({ now: Date.now() });
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-status-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ni-status-claimer",
			coins: 10,
		});
		const voucherId = await createVoucher(t, {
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
			voucherId,
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		await t.mutation(internal.vouchers.refundReportedVoucher, {
			userId: claimerId,
			voucherId,
		});
		await t.run(async (ctx) => {
			const claimer = await ctx.db.get(claimerId);
			if (!claimer) throw new Error("claimer missing");
		});
		sentMessages = [];
		sentPhotos = [];
		capturedRequests = [];

		await t.action(internal.telegram.handleTelegramCallback, {
			callbackQuery: createTelegramCallback({
				data: JSON.stringify({ k: "rpy", v: String(voucherId) }),
				chatId: "ni-status-claimer",
			}),
		});
		expect(
			sentMessages.some((message) =>
				message.text?.includes("already settled. Your coins were refunded"),
			),
		).toBe(true);
		expect(
			sentMessages.some((message) =>
				message.text?.includes("No replacement vouchers available"),
			),
		).toBe(false);
		expect(sentPhotos).toHaveLength(0);

		sentMessages = [];
		await t.action(internal.telegram.handleTelegramCallback, {
			callbackQuery: createTelegramCallback({
				data: JSON.stringify({ k: "rpn", v: String(voucherId) }),
				chatId: "ni-status-claimer",
			}),
		});
		expect(
			sentMessages.some((message) =>
				message.text?.includes("already refunded for this voucher"),
			),
		).toBe(true);
		const claimer = await t.run((ctx) => ctx.db.get(claimerId));
		expect(claimer?.coins).toBe(20);

		const notEligibleVoucherId = await createVoucher(t, {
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
			voucherId: notEligibleVoucherId,
		});
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		await t.run(async (ctx) => {
			const reports = await ctx.db.query("reports").collect();
			const report = reports.find(
				(candidate) => candidate.voucherId === notEligibleVoucherId,
			);
			if (!report) throw new Error("report missing");
			await ctx.db.patch(report._id, { outcome: "admin_cleared" });
		});

		sentMessages = [];
		sentPhotos = [];
		await t.action(internal.telegram.handleTelegramCallback, {
			callbackQuery: createTelegramCallback({
				data: JSON.stringify({
					k: "rpy",
					v: String(notEligibleVoucherId),
				}),
				chatId: "ni-status-claimer",
			}),
		});
		expect(
			sentMessages.some((message) =>
				message.text?.includes("not eligible for a replacement or refund"),
			),
		).toBe(true);
		expect(sentPhotos).toHaveLength(0);

		sentMessages = [];
		await t.action(internal.telegram.handleTelegramCallback, {
			callbackQuery: createTelegramCallback({
				data: JSON.stringify({
					k: "rpn",
					v: String(notEligibleVoucherId),
				}),
				chatId: "ni-status-claimer",
			}),
		});
		expect(
			sentMessages.some((message) =>
				message.text?.includes("not eligible for a refund"),
			),
		).toBe(true);
		const claimerAfterNotEligible = await t.run((ctx) => ctx.db.get(claimerId));
		expect(claimerAfterNotEligible?.coins).toBe(20);
	});

	test("NI onboarding uses the NI sample voucher and permitted denominations", async () => {
		stubNiEnv();
		setupFetchMock();
		const t = convexTest(schema, modules);
		await t.mutation(internal.settings.setSetting, {
			key: "signup-bonus",
			value: "25",
		});
		const sampleStorageId = await t.run((ctx) =>
			ctx.storage.store(new Blob(["ni-sample"], { type: "image/jpeg" })),
		);
		await t.mutation(internal.settings.setSetting, {
			key: "sample-voucher-image-ni",
			value: sampleStorageId,
		});

		await t.action(internal.telegram.handleTelegramMessage, {
			message: createTelegramMessage({
				text: "/start",
				chatId: "ni-onboarding",
			}),
		});

		expect(
			sentMessages.some((message) =>
				message.text?.includes("Welcome to Dunnes Voucher NI Bot"),
			),
		).toBe(true);
		expect(
			sentMessages.some((message) =>
				message.text?.includes("Let's show you how to use the bot"),
			),
		).toBe(true);

		sentMessages = [];
		sentPhotos = [];
		capturedRequests = [];

		await t.action(internal.telegram.handleTelegramMessage, {
			message: createTelegramMessage({
				text: "10",
				chatId: "ni-onboarding",
			}),
		});

		expect(sentPhotos).toHaveLength(1);
		expect(
			capturedRequests.some((request) =>
				request.url.includes(`/bot${NI_TOKEN}/sendPhoto`),
			),
		).toBe(true);
		const complete = sentMessages.find((message) =>
			message.text?.includes("You are now ready to go"),
		);
		expect(complete?.text).toContain("welcome bonus of <b>25 coins</b>");
		expect(complete?.text).toContain("£10 voucher = 10 coins");
		expect(complete?.text).not.toContain("€");
		expect(complete?.text).not.toContain("€5");
		expect(complete?.text).not.toContain("€20");
		expect(complete?.text).toContain("Reply with just <b>10</b>");
	});

	test("NI reminder filters mismatched vouchers and includes sterling link", async () => {
		stubNiEnv();
		setupFetchMock();
		vi.useFakeTimers();
		const now = Date.now();
		const dayMs = 24 * 60 * 60 * 1000;
		const yesterday = now - dayMs;
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ni-reminder-uploader",
			coins: 0,
		});
		const niClaimerId = await createUser(t, {
			telegramChatId: "ni-reminder-claimer",
			coins: 10,
		});
		const mismatchedClaimerId = await createUser(t, {
			telegramChatId: "ni-mismatched-claimer",
			coins: 10,
		});
		await createVoucher(t, {
			type: "10",
			currency: "GBP",
			spend: 50,
			uploaderId,
			status: "claimed",
			claimerId: niClaimerId,
			claimedAt: yesterday,
			createdAt: yesterday,
		});
		await createVoucher(t, {
			type: "10",
			currency: "EUR",
			spend: 50,
			uploaderId,
			status: "claimed",
			claimerId: mismatchedClaimerId,
			claimedAt: yesterday,
			createdAt: yesterday,
		});

		const chatIds = await t.query(
			internal.reminders.getUsersWhoClaimedYesterday,
			{},
		);
		expect(chatIds).toEqual(["ni-reminder-claimer"]);

		sentMessages = [];
		capturedRequests = [];
		await t.action(internal.reminders.sendDailyUploadReminders, {});
		vi.runAllTimers();
		await t.finishInProgressScheduledFunctions();

		expect(sentMessages).toHaveLength(1);
		expect(sentMessages[0]?.chatId).toBe("ni-reminder-claimer");
		expect(
			capturedRequests.some((request) =>
				request.url.includes(`/bot${NI_TOKEN}/sendMessage`),
			),
		).toBe(true);
		expect(sentMessages[0]?.text).toContain("Upload your new vouchers");
		expect(sentMessages[0]?.text).toContain("Claimed yesterday: £10");
		expect(sentMessages[0]?.text).not.toContain("€");
		expect(sentMessages[0]?.text).toContain(
			"https://dev.openvouchers.org/ni/app/my-uploads",
		);
		const mismatchedClaimer = await t.run((ctx) =>
			ctx.db.get(mismatchedClaimerId),
		);
		expect(mismatchedClaimer).not.toBeNull();
	});

	test("matched IE reminder fixture retains euro text and /app link", async () => {
		stubIeEnv();
		setupFetchMock();
		vi.useFakeTimers();
		const now = Date.now();
		const dayMs = 24 * 60 * 60 * 1000;
		const yesterday = now - dayMs;
		const t = convexTest(schema, modules);
		const uploaderId = await createUser(t, {
			telegramChatId: "ie-reminder-uploader",
			coins: 0,
		});
		const claimerId = await createUser(t, {
			telegramChatId: "ie-reminder-claimer",
			coins: 10,
		});
		await createVoucher(t, {
			type: "10",
			currency: "EUR",
			spend: 50,
			uploaderId,
			status: "claimed",
			claimerId,
			claimedAt: yesterday,
			createdAt: yesterday,
		});

		sentMessages = [];
		capturedRequests = [];
		await t.action(internal.reminders.sendDailyUploadReminders, {});
		vi.runAllTimers();
		await t.finishInProgressScheduledFunctions();

		expect(sentMessages).toHaveLength(1);
		expect(
			capturedRequests.some((request) =>
				request.url.includes(`/bot${IE_TOKEN}/sendMessage`),
			),
		).toBe(true);
		expect(sentMessages[0]?.text).toContain("Claimed yesterday: €10");
		expect(sentMessages[0]?.text).not.toContain("£");
		expect(sentMessages[0]?.text).toContain(
			"https://dev.openvouchers.org/app/my-uploads",
		);
	});
});

describe("share commands and regional keyboards", () => {
	test("both share paths show configured 25-coin bonus and omit it at zero", async () => {
		stubNiEnv();
		setupFetchMock();
		const t = convexTest(schema, modules);
		await createUser(t, {
			telegramChatId: "ni-share",
			coins: 25,
		});
		await t.mutation(internal.settings.setSetting, {
			key: "signup-bonus",
			value: "25",
		});

		await t.action(internal.telegram.handleTelegramMessage, {
			message: createTelegramMessage({ text: "share", chatId: "ni-share" }),
		});
		await t.action(internal.telegram.handleTelegramCallback, {
			callbackQuery: createTelegramCallback({
				data: helpData("share"),
				chatId: "ni-share",
			}),
		});

		const shareMessages = sentMessages.filter((message) =>
			message.text?.includes("Swap and share Dunnes Stores vouchers"),
		);
		expect(shareMessages).toHaveLength(2);
		for (const message of shareMessages) {
			expect(message.text).toContain("25-coin welcome bonus");
			expect(message.text).toContain(
				"https://dev.openvouchers.org/telegram/ni",
			);
		}
		expect(
			capturedRequests.every((request) =>
				request.url.includes(`/bot${NI_TOKEN}/`),
			),
		).toBe(true);

		await t.mutation(internal.settings.setSetting, {
			key: "signup-bonus",
			value: "0",
		});
		sentMessages = [];
		await t.action(internal.telegram.handleTelegramMessage, {
			message: createTelegramMessage({ text: "share", chatId: "ni-share" }),
		});
		await t.action(internal.telegram.handleTelegramCallback, {
			callbackQuery: createTelegramCallback({
				data: helpData("share"),
				chatId: "ni-share",
			}),
		});
		const zeroShareMessages = sentMessages.filter((message) =>
			message.text?.includes("Swap and share Dunnes Stores vouchers"),
		);
		expect(zeroShareMessages).toHaveLength(2);
		for (const message of zeroShareMessages) {
			expect(message.text).not.toContain("bonus");
			expect(message.text).not.toContain("0-coin");
			expect(message.text).toContain(
				"https://dev.openvouchers.org/telegram/ni",
			);
		}
	});

	test("NI FAQ and help links are generated from the regional profile", async () => {
		stubNiEnv();
		setupFetchMock();
		const t = convexTest(schema, modules);
		await createUser(t, { telegramChatId: "ni-faq", coins: 10 });

		await t.action(internal.telegram.handleTelegramCallback, {
			callbackQuery: createTelegramCallback({
				data: JSON.stringify({ k: "f", a: "return_cancel" }),
				chatId: "ni-faq",
			}),
		});
		const faqMessage = sentMessages.find((message) =>
			message.text?.includes("To return a voucher"),
		);
		const faqMarkup = JSON.parse(faqMessage?.replyMarkup ?? "{}");
		expect(faqMarkup.inline_keyboard[0][0].web_app.url).toBe(
			"https://dev.openvouchers.org/ni/app/my-claims",
		);

		await t.action(internal.telegram.handleTelegramCallback, {
			callbackQuery: createTelegramCallback({
				data: helpData("claim"),
				chatId: "ni-faq",
			}),
		});
		const claimHelp = sentMessages.find((message) =>
			message.text?.includes("To claim a voucher"),
		);
		expect(claimHelp?.text).toContain("<b>10</b>");
		expect(claimHelp?.text).not.toContain("<b>5</b>");
		expect(claimHelp?.text).not.toContain("<b>20</b>");
	});
});

describe("Telegram registration guards", () => {
	class FakeRegistrationClient implements TelegramRegistrationClient {
		calls: string[] = [];
		commands: readonly TelegramBotCommand[] | undefined;
		menuButton: TelegramMenuButton | undefined;
		webhook: TelegramWebhookRegistration | undefined;

		constructor(private readonly username: string | undefined) {}

		async getMe(token: string): Promise<TelegramGetMeResult> {
			this.calls.push(`getMe:${token}`);
			return { id: 123, username: this.username };
		}

		async setMyCommands(
			token: string,
			commands: readonly TelegramBotCommand[],
		): Promise<void> {
			this.calls.push(`setMyCommands:${token}`);
			this.commands = commands;
		}

		async setChatMenuButton(
			token: string,
			menuButton: TelegramMenuButton,
		): Promise<void> {
			this.calls.push(`setChatMenuButton:${token}`);
			this.menuButton = menuButton;
		}

		async setWebhook(
			token: string,
			webhook: TelegramWebhookRegistration,
		): Promise<void> {
			this.calls.push(`setWebhook:${token}`);
			this.webhook = webhook;
		}
	}

	const niEnv = {
		REGION: "ni",
		ENVIRONMENT: "development",
		TELEGRAM_BOT_TOKEN: NI_TOKEN,
		MINI_APP_URL: "https://dev.openvouchers.org/app",
		TELEGRAM_WEBHOOK_SECRET: "webhook-secret-value",
	} as const;

	test("NI dev command registration checks identity before mutating Telegram", async () => {
		const deployment = resolveRuntimeDeployment(niEnv);
		const client = new FakeRegistrationClient("DunnesVoucherNIDevBot");
		const result = await registerTelegramBotCommands({
			client,
			env: niEnv,
			deployment,
		});

		expect(result.username).toBe("DunnesVoucherNIDevBot");
		expect(client.calls).toEqual([
			`getMe:${NI_TOKEN}`,
			`setMyCommands:${NI_TOKEN}`,
			`setChatMenuButton:${NI_TOKEN}`,
		]);
		expect(client.menuButton?.web_app.url).toBe(
			"https://dev.openvouchers.org/ni/app",
		);
	});

	test("mismatched bot identity aborts registration before any write", async () => {
		const deployment = resolveRuntimeDeployment(niEnv);
		const client = new FakeRegistrationClient("DunnesVoucherBot");
		let error: unknown;
		try {
			await registerTelegramBotCommands({
				client,
				env: niEnv,
				deployment,
			});
		} catch (caught) {
			error = caught;
		}
		expect(error).toBeInstanceOf(Error);
		expect((error as Error).message).toMatch(/identity mismatch/i);
		expect((error as Error).message).not.toContain(NI_TOKEN);
		expect(client.calls).toEqual([`getMe:${NI_TOKEN}`]);
		expect(client.commands).toBeUndefined();
		expect(client.menuButton).toBeUndefined();
	});

	test("IE dev requires an independently configured expected username", async () => {
		const ieEnv = {
			REGION: "ie",
			ENVIRONMENT: "development",
			TELEGRAM_BOT_TOKEN: IE_TOKEN,
			MINI_APP_URL: "https://dev.openvouchers.org/app",
		} as const;
		const deployment = resolveRuntimeDeployment(ieEnv);
		const client = new FakeRegistrationClient("SomeGuessedBot");
		await expect(
			registerTelegramBotCommands({ client, env: ieEnv, deployment }),
		).rejects.toThrow(/No confirmed Telegram bot username/);
		expect(client.calls).toEqual([]);

		const configuredClient = new FakeRegistrationClient("ConfirmedIEBot");
		const result = await registerTelegramBotCommands({
			client: configuredClient,
			env: ieEnv,
			deployment,
			expectedUsername: "@ConfirmedIEBot",
		});
		expect(result.username).toBe("ConfirmedIEBot");
		expect(configuredClient.calls[0]).toBe(`getMe:${IE_TOKEN}`);
	});

	test("production registration is refused before contacting Telegram", async () => {
		const prodEnv = {
			REGION: "ie",
			ENVIRONMENT: "production",
			TELEGRAM_BOT_TOKEN: IE_TOKEN,
		} as const;
		const client = new FakeRegistrationClient("DunnesVoucherBot");
		await expect(
			registerTelegramBotCommands({ client, env: prodEnv }),
		).rejects.toThrow(/only allowed for development/);
		await expect(
			registerTelegramWebhook({ client, env: prodEnv }),
		).rejects.toThrow(/only allowed for development/);
		expect(client.calls).toEqual([]);
	});

	test("webhook registration checks identity and secret before setting webhook", async () => {
		const deployment = resolveRuntimeDeployment(niEnv);
		const mismatchClient = new FakeRegistrationClient("OtherBot");
		await expect(
			registerTelegramWebhook({
				client: mismatchClient,
				env: niEnv,
				deployment,
			}),
		).rejects.toThrow(/identity mismatch/);
		expect(mismatchClient.calls).toEqual([`getMe:${NI_TOKEN}`]);
		expect(mismatchClient.webhook).toBeUndefined();

		const missingSecretClient = new FakeRegistrationClient(
			"DunnesVoucherNIDevBot",
		);
		await expect(
			registerTelegramWebhook({
				client: missingSecretClient,
				env: { ...niEnv, TELEGRAM_WEBHOOK_SECRET: "" },
				deployment,
			}),
		).rejects.toThrow(/TELEGRAM_WEBHOOK_SECRET is not configured/);
		expect(missingSecretClient.calls).toEqual([]);

		const client = new FakeRegistrationClient("DunnesVoucherNIDevBot");
		const result = await registerTelegramWebhook({
			client,
			env: niEnv,
			deployment,
		});
		expect(result.url).toBe(
			"https://unique-hamster-81.convex.site/telegram/webhook",
		);
		expect(client.calls).toEqual([
			`getMe:${NI_TOKEN}`,
			`setWebhook:${NI_TOKEN}`,
		]);
		expect(client.webhook).toEqual({
			url: "https://unique-hamster-81.convex.site/telegram/webhook",
			secretToken: "webhook-secret-value",
		});
	});

	test("registerBotCommands action aborts when getMe identity mismatches", async () => {
		stubNiEnv();
		capturedRequests = [];
		vi.stubGlobal(
			"fetch",
			vi.fn(async (url: string, options?: RequestInit) => {
				capturedRequests.push({
					url,
					body: parseBody(options),
				});
				return {
					ok: true,
					status: 200,
					json: async () => ({
						ok: true,
						result: { id: 1, is_bot: true, username: "WrongBot" },
					}),
				} as Response;
			}),
		);
		const t = convexTest(schema, modules);

		await expect(
			t.action(internal.telegram.registerBotCommands, {}),
		).rejects.toThrow(/identity mismatch/);
		expect(capturedRequests).toHaveLength(1);
		expect(capturedRequests[0]?.url).toContain(`/bot${NI_TOKEN}/getMe`);
		expect(
			capturedRequests.some((request) => request.url.includes("setMyCommands")),
		).toBe(false);
		expect(
			capturedRequests.some((request) =>
				request.url.includes("setChatMenuButton"),
			),
		).toBe(false);
	});
});

describe("Telegram webhook secret guard", () => {
	test("missing or wrong webhook secret makes no user or inventory writes", async () => {
		stubNiEnv();
		setupFetchMock();
		vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "expected-webhook-secret");
		const t = convexTest(schema, modules);
		const updateBody = JSON.stringify({
			update_id: 1,
			message: createTelegramMessage({
				text: "/start",
				chatId: "webhook-guard-chat",
			}),
		});

		const missingHeader = await t.fetch("/telegram/webhook", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: updateBody,
		});
		expect(missingHeader.status).toBe(403);

		const wrongHeader = await t.fetch("/telegram/webhook", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-telegram-bot-api-secret-token": "wrong-secret",
			},
			body: updateBody,
		});
		expect(wrongHeader.status).toBe(403);

		vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "");
		const missingConfiguredSecret = await t.fetch("/telegram/webhook", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-telegram-bot-api-secret-token": "expected-webhook-secret",
			},
			body: updateBody,
		});
		expect(missingConfiguredSecret.status).toBe(500);

		await t.run(async (ctx) => {
			expect(await ctx.db.query("users").collect()).toEqual([]);
			expect(await ctx.db.query("messages").collect()).toEqual([]);
			expect(await ctx.db.query("vouchers").collect()).toEqual([]);
			expect(await ctx.db.query("transactions").collect()).toEqual([]);
		});
		expect(capturedRequests).toEqual([]);
	});
});
