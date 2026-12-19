import type { Id } from "../../../convex/_generated/dataModel";

export interface MockGeminiParams {
	type: number;
	spend?: number | null;
	currency?: string | null;
	regionRestriction?: string | null;
	validFromDay?: number | null;
	validFromMonth?: number | null;
	expiryDate?: string | null;
	expiryDay?: number | null;
	expiryMonth?: number | null;
	expiryYear?: number | null;
	barcode?: string | null;
	isThreePlus?: boolean;
}

export function mockGeminiResponse(params: MockGeminiParams) {
	const {
		type,
		spend = null,
		currency = null,
		regionRestriction = "NONE",
		validFromDay = null,
		validFromMonth = null,
		expiryDate = null,
		expiryDay = null,
		expiryMonth = null,
		expiryYear = null,
		barcode = null,
		isThreePlus = false,
	} = params;

	const dateParts = expiryDate ? expiryDate.split("-") : null;
	const parsedExpiryYear =
		expiryYear ?? (dateParts ? Number.parseInt(dateParts[0], 10) : null);
	const parsedExpiryMonth =
		expiryMonth ?? (dateParts ? Number.parseInt(dateParts[1], 10) : null);
	const parsedExpiryDay =
		expiryDay ?? (dateParts ? Number.parseInt(dateParts[2], 10) : null);

	return {
		candidates: [
			{
				content: {
					parts: [
						{
							text: JSON.stringify({
								type,
								spend,
								currency,
								regionRestriction,
								validFromDay,
								validFromMonth,
								expiryDay: parsedExpiryDay,
								expiryMonth: parsedExpiryMonth,
								expiryYear: parsedExpiryYear,
								barcode,
								isThreePlus,
							}),
						},
					],
				},
			},
		],
	};
}

export function mockTelegramResponse() {
	return { ok: true, result: { message_id: 123 } };
}

export interface CreateTelegramMessageParams {
	text: string;
	chatId?: string;
	username?: string;
}

export function createTelegramMessage(params: CreateTelegramMessageParams): any;
export function createTelegramMessage(
	text: string,
	chatId?: string,
	username?: string,
): any;
export function createTelegramMessage(
	textOrParams: string | CreateTelegramMessageParams,
	chatIdOrUndefined?: string,
	usernameOrUndefined?: string,
): any {
	let text: string;
	let chatId: string;
	let username: string;

	if (typeof textOrParams === "object") {
		text = textOrParams.text;
		chatId = textOrParams.chatId ?? "123456";
		username = textOrParams.username ?? "testuser";
	} else {
		text = textOrParams;
		chatId = chatIdOrUndefined ?? "123456";
		username = usernameOrUndefined ?? "testuser";
	}

	const numericChatId = isNaN(Number(chatId)) ? chatId : Number(chatId);
	return {
		message_id: Math.floor(Math.random() * 100000),
		chat: { id: numericChatId },
		from: { id: numericChatId, username, first_name: "Test" },
		text,
		date: Math.floor(Date.now() / 1000),
	};
}

export interface CreateTelegramPhotoMessageParams {
	chatId?: string;
}

export function createTelegramPhotoMessage(
	params?: CreateTelegramPhotoMessageParams,
): any {
	const chatId = params?.chatId ?? "123456";
	const numericChatId = isNaN(Number(chatId)) ? chatId : Number(chatId);
	return {
		message_id: Math.floor(Math.random() * 100000),
		chat: { id: numericChatId },
		from: { id: numericChatId, username: "testuser", first_name: "Test" },
		photo: [
			{ file_id: "small_photo_id", width: 100, height: 100 },
			{ file_id: "large_photo_id", width: 800, height: 600 },
		],
		date: Math.floor(Date.now() / 1000),
	};
}

export interface CreateTelegramCallbackParams {
	data: string;
	chatId?: string;
}

export function createTelegramCallback(
	params: CreateTelegramCallbackParams,
): any;
export function createTelegramCallback(data: string, chatId?: string): any;
export function createTelegramCallback(
	dataOrParams: string | CreateTelegramCallbackParams,
	chatIdOrUndefined?: string,
): any {
	let data: string;
	let chatId: string;

	if (typeof dataOrParams === "object") {
		data = dataOrParams.data;
		chatId = dataOrParams.chatId ?? "123456";
	} else {
		data = dataOrParams;
		chatId = chatIdOrUndefined ?? "123456";
	}

	const numericChatId = isNaN(Number(chatId)) ? chatId : Number(chatId);
	return {
		id: "callback_id_" + Math.floor(Math.random() * 100000),
		data,
		message: {
			message_id: Math.floor(Math.random() * 100000),
			chat: { id: numericChatId },
		},
		from: { id: numericChatId, username: "testuser", first_name: "Test" },
	};
}

export interface CreateUserParams {
	telegramChatId: string | number;
	username?: string;
	firstName?: string;
	coins?: number;
	isBanned?: boolean;
	bannedAt?: number;
	flaggedForReviewAt?: number;
	createdAt?: number;
	lastActiveAt?: number;
}

export async function createUser(
	t: any,
	params: CreateUserParams,
): Promise<Id<"users">> {
	const chatId =
		typeof params.telegramChatId === "string"
			? params.telegramChatId
			: String(params.telegramChatId);
	return await t.run(async (ctx: any) => {
		return await ctx.db.insert("users", {
			telegramChatId: chatId,
			username: params.username,
			firstName: params.firstName,
			coins: params.coins ?? 0,
			isBanned: params.isBanned ?? false,
			bannedAt: params.bannedAt,
			flaggedForReviewAt: params.flaggedForReviewAt,
			createdAt: params.createdAt ?? Date.now(),
			lastActiveAt: params.lastActiveAt ?? Date.now(),
		});
	});
}

export interface CreateVoucherParams {
	type: string;
	uploaderId: Id<"users">;
	currency?: "EUR" | "GBP";
	spend?: number;
	status?:
		| "available"
		| "claimed"
		| "processing"
		| "expired"
		| "uploader_admitted_used"
		| "uploader_denied"
		| "reported";
	imageStorageId?: Id<"_storage">;
	expiryDate?: number;
	validFrom?: number;
	barcodeNumber?: string;
	claimedAt?: number;
	claimerId?: Id<"users">;
	createdAt?: number;
}

export async function createVoucher(
	t: any,
	params: CreateVoucherParams,
): Promise<Id<"vouchers">> {
	return await t.run(async (ctx: any) => {
		return await ctx.db.insert("vouchers", {
			type: params.type,
			currency: params.currency,
			spend: params.spend,
			status: params.status ?? "available",
			imageStorageId:
				params.imageStorageId ?? (await ctx.storage.store(new Blob(["test"]))),
			uploaderId: params.uploaderId,
			expiryDate: params.expiryDate ?? Date.now() + 7 * 24 * 60 * 60 * 1000,
			validFrom: params.validFrom ?? Date.now() - 24 * 60 * 60 * 1000,
			barcodeNumber: params.barcodeNumber,
			claimedAt: params.claimedAt,
			claimerId: params.claimerId,
			createdAt: params.createdAt ?? Date.now(),
		});
	});
}

export async function adminLogin(
	t: any,
	password = "test-admin-password",
): Promise<{ token: string; expiresAt: number }> {
	return t.run(async (ctx: any) => {
		const adminPassword = process.env.ADMIN_PASSWORD;
		if (!adminPassword || password !== adminPassword) {
			throw new Error("Invalid password");
		}

		const token = crypto.randomUUID();
		const now = Date.now();
		const expiresAt = now + 24 * 60 * 60 * 1000;

		await ctx.db.insert("adminSessions", {
			token,
			createdAt: now,
			expiresAt,
		});

		return { token, expiresAt };
	});
}

export type OCRScenario =
	| "valid_10"
	| "valid_5"
	| "valid_20"
	| "expired"
	| "invalid_type"
	| "missing_valid_from"
	| "invalid_valid_from"
	| "missing_expiry"
	| "missing_barcode"
	| "too_late_today"
	| "three_plus"
	| "gemini_api_error";
