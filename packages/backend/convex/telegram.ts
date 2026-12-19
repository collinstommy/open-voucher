import { v } from "convex/values";
import dayjs from "dayjs";
import advancedFormat from "dayjs/plugin/advancedFormat";
import { assertValidSession } from "../src/lib/adminAuth";
import { classifyInboundMessage } from "../src/lib/messageIntent";
import {
	formatMoney,
	type RegionalProfile,
	type ResolvedDeployment,
} from "../src/lib/regionalConfig";
import {
	realBotAdapter,
	telegramApiUrl,
	telegramFileUrl,
} from "../src/telegram/botAdapter";
import {
	appWebAppKeyboard,
	faqMenuKeyboard,
	feedbackWebAppKeyboard,
	helpMenuKeyboard,
	webAppKeyboard,
} from "../src/telegram/keyboards";
import { reportData, uploaderData } from "../src/telegram/router";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { ActionCtx } from "./_generated/server";
import { action, internalAction } from "./_generated/server";
import "../src/telegram/handlers/report";
import { getShareMessage } from "../src/telegram/handlers/help";
import "../src/telegram/handlers/faq";
import "../src/telegram/handlers/uploader";
import type { CallbackContext } from "../src/telegram/router";
import { dispatch } from "../src/telegram/router";
import {
	registerTelegramBotCommands,
	registerTelegramWebhook,
	realTelegramRegistrationClient,
} from "../src/telegram/registration";
import {
	formatClaimDenominations,
	formatVoucherCoinValues,
	getClaimDenominations,
	getSampleVoucherSettingKey,
	getTelegramBotToken,
	getWelcomeMessage,
	resolveTelegramDeployment,
} from "../src/telegram/regional";

dayjs.extend(advancedFormat);

type TelegramUserState =
	| "waiting_for_support_message"
	| "waiting_for_ban_appeal"
	| "onboarding_tutorial";

interface User {
	_id: Id<"users">;
	telegramChatId: string;
	username?: string;
	firstName?: string;
	coins: number;
	isBanned: boolean;
	inviteCode?: string;
	createdAt: number;
	lastActiveAt: number;
	bannedAt?: number;
	uploadCount?: number;
	claimCount?: number;
	uploadReportCount?: number;
	claimReportCount?: number;
	lastReportAt?: number;
	onboardingStep?: number;
	telegramState?: TelegramUserState;
}

const TUTORIAL_VOUCHER_AMOUNT = 10;

const TUTORIAL_STEP_1_MESSAGE = `Let's show you how to use the bot. Send the number <b>${TUTORIAL_VOUCHER_AMOUNT}</b> to get a voucher.`;

const TUTORIAL_STEP_1_RETRY_MESSAGE = `Please send the number <b>${TUTORIAL_VOUCHER_AMOUNT}</b> to continue the tutorial.`;

function buildTutorialCompleteMessage(
	coins: number,
	profile: RegionalProfile,
): string {
	return `
You are now ready to go!

${coins > 0 ? `Your welcome bonus of <b>${coins} ${coins === 1 ? "coin" : "coins"}</b> is ready.` : "Share a voucher to earn coins."}

<b>How it works:</b>
• Upload a voucher → Earn coins
• Claim a voucher → Spend coins

<b>Coin Values:</b>
${formatVoucherCoinValues(profile)}

📤 <b>Got a voucher?</b> Upload a screenshot via the paperclip icon
🙏 <b>Need a voucher?</b> Reply with just ${formatClaimDenominations(profile)}
📱 <b>Check balance & get help:</b> Tap the "My Account" button below

<b>Important</b>
• Please do not use vouchers you have already uploaded. Request a voucher through the bot instead.
• Only report a voucher as not working, when it does not scan at the till. Please do not report a voucher for any other reason.
`;
}

async function getSampleVoucherImageUrl(
	ctx: ActionCtx,
	deployment: ResolvedDeployment,
): Promise<string | null> {
	const storageId = await ctx.runQuery(internal.settings.getSetting, {
		key: getSampleVoucherSettingKey(deployment.region),
	});
	if (!storageId) return null;
	return await ctx.storage.getUrl(storageId);
}

async function handleNewUser(
	ctx: ActionCtx,
	chatId: string,
	username: string | undefined,
	firstName: string,
	deployment: ResolvedDeployment,
) {
	const newUser = await ctx.runMutation(internal.users.createUser, {
		telegramChatId: chatId,
		username,
		firstName,
	});
	await sendTelegramMessage(chatId, getWelcomeMessage(deployment));
	await ctx.runMutation(internal.users.setUserOnboardingStep, {
		userId: newUser._id,
		step: 1,
	});
	await sendTelegramMessage(chatId, TUTORIAL_STEP_1_MESSAGE);
}

async function handleUserState(
	ctx: ActionCtx,
	chatId: string,
	text: string,
	user: User,
	deployment: ResolvedDeployment,
) {
	switch (user.telegramState) {
		case "waiting_for_support_message":
			await ctx.runMutation(internal.users.submitFeedback, {
				userId: user._id,
				text,
				type: "support",
			});
			await ctx.runMutation(internal.users.clearUserTelegramState, {
				userId: user._id,
			});
			await sendTelegramMessage(
				chatId,
				"✅ Your message has been received. We'll review it and get back to you.",
			);
			return true;

		case "waiting_for_ban_appeal":
			await ctx.runMutation(internal.users.submitFeedback, {
				userId: user._id,
				text,
				type: "support",
			});
			await ctx.runMutation(internal.users.clearUserTelegramState, {
				userId: user._id,
			});
			await sendTelegramMessage(
				chatId,
				"✅ Your appeal has been received. We'll review your case and get back to you.",
			);
			return true;

		case "onboarding_tutorial":
			return await handleOnboardingTutorial(
				ctx,
				chatId,
				text,
				user,
				deployment,
			);

		default:
			return false;
	}
}

async function handleOnboardingTutorial(
	ctx: ActionCtx,
	chatId: string,
	text: string,
	user: User,
	deployment: ResolvedDeployment,
) {
	const step = user.onboardingStep ?? 1;

	if (
		step === 1 &&
		text.toLowerCase().trim() === String(TUTORIAL_VOUCHER_AMOUNT)
	) {
		await ctx.runMutation(internal.users.setUserOnboardingStep, {
			userId: user._id,
			step: 2,
		});
		const imageUrl = await getSampleVoucherImageUrl(ctx, deployment);
		if (imageUrl) {
			await sendTelegramPhoto(chatId, imageUrl, "Here is your sample voucher!");
		} else {
			console.error("Sample image not found");
			await sendTelegramMessage(chatId, "Here is your sample voucher!");
		}
		await ctx.runMutation(internal.users.clearOnboardingTutorial, {
			userId: user._id,
		});
		await sendTelegramMessage(
			chatId,
			buildTutorialCompleteMessage(user.coins, deployment.profile),
		);
		return true;
	}

	if (step === 1) {
		await sendTelegramMessage(chatId, TUTORIAL_STEP_1_RETRY_MESSAGE);
		return true;
	}

	return false;
}

async function handleImageUpload(
	ctx: ActionCtx,
	chatId: string,
	message: {
		chat: { id: number };
		message_id: number;
		text?: string;
		caption?: string;
		from: { username?: string; first_name: string };
		photo?: Array<{ file_id: string }>;
		media_group_id?: string;
	},
	messageDbId: Id<"messages"> | undefined,
	user: User,
) {
	await sendTelegramMessage(chatId, "📸 Processing your voucher...");

	if (!message.photo) {
		await sendTelegramMessage(chatId, "❌ No photo found in message.");
		return;
	}

	const photo = message.photo[message.photo.length - 1];
	const fileId = photo.file_id;

	try {
		const imageUrl = await getTelegramFileUrl(fileId);
		const imageBlob = await fetch(imageUrl).then((r) => r.blob());
		const storageId = await ctx.storage.store(imageBlob);

		if (messageDbId) {
			await ctx.runMutation(internal.users.patchMessageImage, {
				messageId: messageDbId,
				imageStorageId: storageId,
			});
		}

		await ctx.runMutation(internal.vouchers.uploadVoucher, {
			userId: user._id,
			imageStorageId: storageId,
		});
	} catch (e) {
		console.error(e);
		await sendTelegramMessage(chatId, "❌ Failed to process image.");
	}
}

async function sendHelpMenu(chatId: string, deployment: ResolvedDeployment) {
	await sendTelegramMessage(
		chatId,
		"Choose an option below",
		helpMenuKeyboard(deployment),
	);
}

async function sendFaqMenu(chatId: string, deployment: ResolvedDeployment) {
	await sendTelegramMessage(
		chatId,
		"Choose a FAQ question below",
		faqMenuKeyboard(deployment),
	);
}

async function sendAppWebAppButton(
	chatId: string,
	deployment: ResolvedDeployment,
) {
	await sendTelegramMessage(
		chatId,
		"📱 <b>My Account</b>\n\nView your balance, transactions, and voucher availability.",
		appWebAppKeyboard(deployment),
	);
}

async function handleCommand(
	ctx: ActionCtx,
	chatId: string,
	lowerText: string,
	user: User,
	deployment: ResolvedDeployment,
) {
	if (lowerText === "start") {
		await sendHelpMenu(chatId, deployment);
		return true;
	}

	if (lowerText === "balance") {
		await sendTelegramMessage(chatId, `💰 You have ${user.coins} coins.`);
		return true;
	}

	if (lowerText === "help") {
		await sendHelpMenu(chatId, deployment);
		return true;
	}

	if (lowerText === "faq") {
		await sendFaqMenu(chatId, deployment);
		return true;
	}

	if (lowerText === "donate") {
		await sendTelegramMessage(
			chatId,
			"☕ <b>Support Open Vouchers</b>\n\nThe service is free, but servers and AI-powered OCR aren't. Your support helps keep the lights on!\n\nhttps://buymeacoffee.com/openvouchers",
		);
		return true;
	}

	if (lowerText === "account" || lowerText === "app") {
		await sendAppWebAppButton(chatId, deployment);
		return true;
	}

	if (lowerText === "share") {
		await sendTelegramMessage(
			chatId,
			await getShareMessage(ctx, deployment),
		);
		return true;
	}

	return false;
}

async function handleVoucherRequest(
	ctx: ActionCtx,
	chatId: string,
	lowerText: string,
	user: User,
	deployment: ResolvedDeployment,
) {
	const match = lowerText.match(/\b(5|10|20)\b/);
	if (!match) return false;

	// Only respond if message is short (< 10 chars)
	if (lowerText.length >= 10) return false;

	const type = match[1] as "5" | "10" | "20";
	const allowedTypes = getClaimDenominations(deployment.profile);
	if (!allowedTypes.includes(type)) {
		await sendTelegramMessage(
			chatId,
			`❌ This bot only offers ${formatClaimDenominations(deployment.profile)} vouchers.`,
		);
		return true;
	}
	const result = await ctx.runMutation(internal.vouchers.requestVoucher, {
		userId: user._id,
		type,
	});

	if (!result.success) {
		await sendTelegramMessage(chatId, `❌ ${result.error}`);
	} else {
		const sent = await sendTelegramPhoto(
			chatId,
			result.imageUrl!,
			`✅ <b>Here is your ${formatMoney(deployment.profile, Number(type))} voucher!</b>\n\nExpires: ${dayjs(result.expiryDate!).format("MMM Do")}\nRemaining coins: ${result.remainingCoins}`,
			{
				inline_keyboard: [
					[
						{
							text: "⚠️ Its not working",
							callback_data: reportData(
								"report_init",
								String(result.voucherId),
							),
						},
					],
				],
			},
		);

		if (!sent) {
			const refundResult = await ctx.runMutation(
				internal.vouchers.refundFailedClaimDelivery,
				{
					userId: user._id,
					voucherId: result.voucherId as Id<"vouchers">,
					type,
				},
			);

			if (refundResult.refunded) {
				await sendTelegramMessage(
					chatId,
					`⚠️ We couldn't deliver your voucher image right now. Your ${refundResult.refundAmount} coins were refunded automatically. Please try requesting again.`,
				);
			}
		}
	}
	return true;
}

export const handleTelegramMessage = internalAction({
	args: {
		message: v.any(),
	},
	handler: async (ctx, { message }) => {
		const deployment = resolveTelegramDeployment();
		const chatId = String(message.chat.id);
		const messageId = message.message_id;
		const text = message.text || message.caption || "";
		const username = message.from.username;
		const firstName = message.from.first_name;
		const isImage = !!message.photo;
		const mediaGroupId = message.media_group_id;

		const user = await ctx.runQuery(internal.users.getUserByTelegramChatId, {
			telegramChatId: chatId,
		});

		const intent = classifyInboundMessage({
			text,
			messageType: isImage ? "image" : "text",
			userState: user?.telegramState,
		});

		// 1. Idempotency Check & Storage
		const messageDbId = (await ctx.runMutation(internal.users.storeMessage, {
			telegramMessageId: messageId,
			telegramChatId: chatId,
			direction: "inbound",
			messageType: isImage ? "image" : "text",
			text: text,
			mediaGroupId,
			imageStorageId: undefined,
			intent,
		})) as Id<"messages"> | null;

		if (!messageDbId) {
			console.log(`Duplicate message ${messageId} from ${chatId}, ignoring.`);
			return;
		}

		if (!user) {
			await handleNewUser(ctx, chatId, username, firstName, deployment);
			return;
		}

		// handle user state (support, feedback, onboarding, etc.)
		const stateHandled = await handleUserState(
			ctx,
			chatId,
			text,
			user,
			deployment,
		);
		if (stateHandled) return;

		if (user.isBanned) {
			await ctx.runMutation(internal.users.setUserTelegramState, {
				userId: user._id,
				state: "waiting_for_ban_appeal",
			});
			await sendTelegramMessage(
				chatId,
				"🚫 Your account has been banned for misuse.\n\nPlease reply with a message describing if you think this is an error.",
			);
			return;
		}

		if (isImage) {
			await handleImageUpload(ctx, chatId, message, messageDbId, user);
			return;
		}

		const lowerText = text.toLowerCase().trim().replace(/^\//, "");

		if (await handleCommand(ctx, chatId, lowerText, user, deployment)) return;

		if (await handleVoucherRequest(ctx, chatId, lowerText, user, deployment))
			return;

		if (intent === "unknown") {
			await ctx.scheduler.runAfter(
				0,
				internal.telegram.classifyUnknown.classifyUnknownMessage,
				{ messageId: messageDbId },
			);
		}
	},
});

export const sendMessageAction = internalAction({
	args: {
		chatId: v.string(),
		text: v.string(),
	},
	handler: async (ctx, { chatId, text }) => {
		resolveTelegramDeployment();
		await sendTelegramMessage(chatId, text, undefined, ctx);
	},
});

export const sendWebAppMessageAction = internalAction({
	args: {
		chatId: v.string(),
		text: v.string(),
		webAppUrl: v.string(),
		buttonText: v.optional(v.string()),
	},
	handler: async (ctx, { chatId, text, webAppUrl, buttonText }) => {
		resolveTelegramDeployment();
		await sendTelegramMessage(
			chatId,
			text,
			webAppKeyboard(webAppUrl, buttonText),
			ctx,
		);
	},
});

function formatAdminTelegramMessage(messageText: string): string {
	return (
		`${messageText}\n\n` +
		"—\n" +
		"<i>Reply in the app (Feedback). Replies in this Telegram chat are not monitored.</i>"
	);
}

export const sendAdminMessageAction = internalAction({
	args: {
		chatId: v.string(),
		text: v.string(),
	},
	handler: async (_ctx, { chatId, text }) => {
		const deployment = resolveTelegramDeployment();
		await sendTelegramMessage(
			chatId,
			formatAdminTelegramMessage(text),
			feedbackWebAppKeyboard(deployment),
		);
	},
});

function formatUploaderReportCaption(
	voucherType: "5" | "10" | "20",
	barcodeNumber: string | undefined,
	profile: RegionalProfile,
): string {
	const suffix =
		barcodeNumber && barcodeNumber.length >= 4
			? barcodeNumber.slice(-4)
			: barcodeNumber;
	const voucherLabel = suffix
		? `${formatMoney(profile, Number(voucherType))} voucher (ending in ${suffix})`
		: `${formatMoney(profile, Number(voucherType))} voucher`;

	return (
		"⚠️ <b>Someone has reported one of your vouchers as not working.</b>\n\n" +
		`${voucherLabel}\n\n` +
		"Did you use this voucher already?"
	);
}

export const sendUploaderReportMessage = internalAction({
	args: {
		uploaderChatId: v.string(),
		voucherId: v.id("vouchers"),
		voucherType: v.union(v.literal("5"), v.literal("10"), v.literal("20")),
		imageStorageId: v.id("_storage"),
		barcodeNumber: v.optional(v.string()),
	},
	handler: async (
		ctx,
		{ uploaderChatId, voucherId, voucherType, imageStorageId, barcodeNumber },
	) => {
		const deployment = resolveTelegramDeployment();
		const replyMarkup = {
			inline_keyboard: [
				[
					{
						text: "I've used this voucher",
						callback_data: uploaderData("uploader_admitted", voucherId),
					},
				],
				[
					{
						text: "They're lying",
						callback_data: uploaderData("uploader_denied", voucherId),
					},
				],
			],
		};
		const caption = formatUploaderReportCaption(
			voucherType,
			barcodeNumber,
			deployment.profile,
		);
		const imageUrl = await ctx.storage.getUrl(imageStorageId);

		if (imageUrl) {
			const sent = await sendTelegramPhoto(
				uploaderChatId,
				imageUrl,
				caption,
				replyMarkup,
			);
			if (sent) {
				return;
			}
		}

		await sendTelegramMessage(uploaderChatId, caption, replyMarkup);
	},
});

async function logTelegramSendError(
	ctx: ActionCtx,
	chatId: string,
	errorText: string,
) {
	await ctx.runMutation(internal.errors.logError, {
		errorType: "telegram_send_message",
		text: `chatId=${chatId}: ${errorText}`,
	});
}

async function sendTelegramMessage(
	chatId: string,
	text: string,
	replyMarkup?: Record<string, unknown>,
	logCtx?: ActionCtx,
) {
	const token = getTelegramBotToken();
	if (!token) {
		console.error("TELEGRAM_BOT_TOKEN is not set");
		return;
	}

	const url = telegramApiUrl(token, "sendMessage");
	try {
		const body: Record<string, unknown> = {
			chat_id: chatId,
			text,
			parse_mode: "HTML",
		};
		if (replyMarkup) {
			body.reply_markup = JSON.stringify(replyMarkup);
		}
		const response = await fetch(url, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});

		if (!response.ok) {
			const errorText = await response.text();
			console.error("Failed to send Telegram message:", errorText);
			if (logCtx) {
				await logTelegramSendError(logCtx, chatId, errorText);
			}
		}
	} catch (error) {
		console.error("Network error sending Telegram message:", error);
		if (logCtx) {
			const errorText = error instanceof Error ? error.message : String(error);
			await logTelegramSendError(logCtx, chatId, errorText);
		}
	}
}

async function sendTelegramPhoto(
	chatId: string,
	photoUrl: string,
	caption?: string,
	replyMarkup?: Record<string, unknown>,
): Promise<boolean> {
	const token = getTelegramBotToken();
	if (!token) {
		return false;
	}

	if (photoUrl === "image") {
		await sendTelegramMessage(
			chatId,
			caption || "Sample image placeholder",
			replyMarkup,
		);
		return true;
	}

	const url = telegramApiUrl(token, "sendPhoto");
	try {
		const imageRes = await fetch(photoUrl);
		if (!imageRes.ok) {
			console.error(
				`Failed to fetch image from storage URL: ${photoUrl} - ${imageRes.statusText}`,
			);
			return false;
		}
		const imageBlob = await imageRes.blob();

		const formData = new FormData();
		formData.append("chat_id", chatId);
		formData.append("photo", imageBlob, "voucher.jpg");
		if (caption) {
			formData.append("caption", caption);
			formData.append("parse_mode", "HTML");
		}
		if (replyMarkup) {
			formData.append("reply_markup", JSON.stringify(replyMarkup));
		}

		// 3. Send to Telegram
		const response = await fetch(url, {
			method: "POST",
			body: formData,
		});

		if (!response.ok) {
			const errorText = await response.text();
			console.error("Failed to send Telegram photo:", errorText);
			return false;
		}

		return true;
	} catch (error) {
		console.error("Network error sending Telegram photo:", error);
		return false;
	}
}

export const registerBotCommands = internalAction({
	args: {},
	handler: async () => {
		await registerTelegramBotCommands({
			client: realTelegramRegistrationClient(),
		});
	},
});

export const registerWebhook = internalAction({
	args: {},
	handler: async () => {
		await registerTelegramWebhook({
			client: realTelegramRegistrationClient(),
		});
	},
});

export const handleTelegramCallback = internalAction({
	args: {
		callbackQuery: v.any(),
	},
	handler: async (ctx, { callbackQuery }) => {
		const deployment = resolveTelegramDeployment();
		const c: CallbackContext = {
			ctx,
			deployment,
			chatId: String(callbackQuery.message.chat.id),
			telegramUserId: String(callbackQuery.from.id),
			callbackId: callbackQuery.id,
			messageId: callbackQuery.message.message_id,
			messageText:
				callbackQuery.message.text ?? callbackQuery.message.caption ?? "",
			isPhotoMessage:
				Array.isArray(callbackQuery.message.photo) &&
				callbackQuery.message.photo.length > 0,
		};
		await dispatch(c, callbackQuery.data, realBotAdapter());
	},
});

async function getTelegramFileUrl(fileId: string): Promise<string> {
	const token = getTelegramBotToken();
	if (!token) {
		throw new Error("TELEGRAM_BOT_TOKEN is not set");
	}
	const res = await fetch(telegramApiUrl(token, `getFile?file_id=${fileId}`));
	const data = (await res.json()) as {
		ok: boolean;
		description?: string;
		result?: { file_path?: string };
	};
	if (!data.ok) {
		throw new Error(`Failed to get file path: ${data.description}`);
	}
	return telegramFileUrl(token, data.result?.file_path ?? "");
}

type HealthCheckResult = {
	ocrTest: { success: boolean; message: string };
	voucherCount: { success: boolean; count: number; message: string };
	telegramToken: { success: boolean; message: string };
};

async function performHealthCheck(ctx: ActionCtx): Promise<HealthCheckResult> {
	const currentYear = new Date().getFullYear();
	const expectedExpiry = `${currentYear}-01-29`;

	const { voucherCount, testImageSetting } = await ctx.runQuery(
		internal.adminSession.getHealthCheckMetrics,
		{},
	);

	let ocrTest: { success: boolean; message: string };
	if (!testImageSetting) {
		ocrTest = {
			success: false,
			message: "No test voucher image configured",
		};
	} else {
		const ocrResult = await ctx.runAction(internal.ocr.extractFromImage, {
			imageStorageId: testImageSetting as Id<"_storage">,
		});

		if (ocrResult.expiryDate === expectedExpiry) {
			ocrTest = {
				success: true,
				message: `Expiry date ${ocrResult.expiryDate} matches expected ${expectedExpiry}`,
			};
		} else {
			ocrTest = {
				success: false,
				message: `Expected expiry ${expectedExpiry}, got ${ocrResult.expiryDate ?? "null"}`,
			};
		}
	}

	const telegramToken = getTelegramBotToken();
	let telegramTest: { success: boolean; message: string };
	if (!telegramToken) {
		telegramTest = {
			success: false,
			message: "TELEGRAM_BOT_TOKEN not configured",
		};
	} else {
		const response = await fetch(telegramApiUrl(telegramToken, "getMe"));
		if (response.ok) {
			telegramTest = {
				success: true,
				message: "Telegram token is valid",
			};
		} else {
			telegramTest = {
				success: false,
				message: `Telegram token invalid: ${response.status} ${response.statusText}`,
			};
		}
	}

	return {
		ocrTest,
		voucherCount: {
			success: voucherCount > 20,
			count: voucherCount,
			message:
				voucherCount > 20
					? `${voucherCount} available vouchers (threshold: 20)`
					: `${voucherCount} available vouchers, need > 20`,
		},
		telegramToken: telegramTest,
	};
}

export const runHealthCheck = action({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const session = await ctx.runQuery(
			internal.adminSession.getSessionByToken,
			{
				token,
			},
		);
		assertValidSession(session);
		return performHealthCheck(ctx);
	},
});

export const runHealthCheckInternal = internalAction({
	args: {},
	handler: async (ctx) => performHealthCheck(ctx),
});

export const runOcrEvals = action({
	args: {
		token: v.string(),
		images: v.array(
			v.object({
				filename: v.string(),
				imageBase64: v.string(),
			}),
		),
		useOpenRouter: v.optional(v.boolean()),
	},
	handler: async (
		ctx,
		{ token, images, useOpenRouter },
	): Promise<{
		overallSuccess: boolean;
		passed: number;
		total: number;
		results: Array<{
			filename: string;
			testDate: string;
			success: boolean;
			expectedValidFrom: string | undefined;
			expectedExpiry: string;
			actualValidFrom?: string;
			actualExpiry?: string;
			error?: string;
		}>;
	}> => {
		const session = await ctx.runQuery(
			internal.adminSession.getSessionByToken,
			{
				token,
			},
		);
		assertValidSession(session);
		return ctx.runAction(internal.ocr.runOcrEvalsInternal, {
			images,
			useOpenRouter,
		});
	},
});

export const runSingleOcrEval = action({
	args: {
		token: v.string(),
		filename: v.string(),
		imageBase64: v.string(),
		useOpenRouter: v.optional(v.boolean()),
	},
	handler: async (
		ctx,
		{ token, filename, imageBase64, useOpenRouter },
	): Promise<{
		filename: string;
		results: Array<{
			filename: string;
			testDate: string;
			success: boolean;
			expectedValidFrom: string | undefined;
			expectedExpiry: string;
			actualValidFrom?: string;
			actualExpiry?: string;
			error?: string;
		}>;
	}> => {
		const session = await ctx.runQuery(
			internal.adminSession.getSessionByToken,
			{
				token,
			},
		);
		assertValidSession(session);
		return ctx.runAction(internal.ocr.runImageOcrEval, {
			filename,
			imageBase64,
			useOpenRouter,
		});
	},
});
