import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { reportOutcome } from "../src/lib/reportOutcome";

export const wrappedStats = v.object({
	claimed: v.number(),
	value: v.number(),
	shared: v.number(),
	sharedValue: v.number(),
});

export const broadcastStatus = v.union(
	v.literal("queued"),
	v.literal("sending"),
	v.literal("sent"),
	v.literal("skipped"),
	v.literal("failed"),
	v.literal("unknown"),
);

export default defineSchema({
	broadcasts: defineTable({
		key: v.string(),
		name: v.string(),
		type: v.string(),
	}).index("by_key", ["key"]),

	broadcastRecipients: defineTable({
		broadcastId: v.id("broadcasts"),
		userId: v.id("users"),
		chatId: v.string(),
		status: broadcastStatus,
		payload: v.optional(v.any()),
	})
		.index("by_broadcast_user", ["broadcastId", "userId"])
		.index("by_broadcast_chat", ["broadcastId", "chatId"])
		.index("by_broadcast_status", ["broadcastId", "status"]),

	wrapped2026: defineTable({
		userId: v.id("users"),
		chatId: v.string(),
		stats: wrappedStats,
		cutoff: v.number(),
		status: broadcastStatus,
	}).index("by_chat", ["chatId"]),

	inviteCodes: defineTable({
		code: v.string(),
		label: v.optional(v.string()),
		maxUses: v.number(),
		usedCount: v.number(),
		expiresAt: v.optional(v.number()),
		createdAt: v.number(),
	}),

	// Users table - stores Telegram users
	users: defineTable({
		telegramChatId: v.string(),
		username: v.optional(v.string()),
		firstName: v.optional(v.string()),
		coins: v.number(),
		isBanned: v.boolean(),
		inviteCode: v.optional(v.string()),
		createdAt: v.number(),
		lastActiveAt: v.number(),
		bannedAt: v.optional(v.number()),
		uploadCount: v.optional(v.number()),
		claimCount: v.optional(v.number()),
		uploadReportCount: v.optional(v.number()),
		claimReportCount: v.optional(v.number()),
		lastReportAt: v.optional(v.number()),
		flaggedForReviewAt: v.optional(v.number()),
		onboardingStep: v.optional(v.number()),
		telegramState: v.optional(
			v.union(
				v.literal("waiting_for_support_message"),
				v.literal("waiting_for_ban_appeal"),
				v.literal("onboarding_tutorial"),
			),
		),
	})
		.index("by_chat_id", ["telegramChatId"])
		.index("by_is_banned", ["isBanned"]),

	messages: defineTable({
		telegramMessageId: v.number(),
		telegramChatId: v.string(),
		direction: v.union(v.literal("inbound"), v.literal("outbound")),
		messageType: v.union(v.literal("text"), v.literal("image")),
		text: v.optional(v.string()),
		mediaGroupId: v.optional(v.string()),
		imageStorageId: v.optional(v.id("_storage")),
		isAdminMessage: v.optional(v.boolean()),
		// Stored as string; validated on write via messageIntentValidator in mutations.
		intent: v.optional(v.string()),
		classifiedIntent: v.optional(v.string()),
		classifiedConfidence: v.optional(v.number()),
		createdAt: v.number(),
	})
		.index("by_admin_message", ["isAdminMessage", "telegramChatId"])
		.index("by_direction", ["direction"])
		.index("by_classified_intent", ["classifiedIntent"]),

	vouchers: defineTable({
		type: v.union(
			v.literal("5"),
			v.literal("10"),
			v.literal("20"),
			v.literal("0"),
		),
		status: v.union(
			v.literal("processing"),
			v.literal("available"),
			v.literal("claimed"),
			v.literal("reported"),
			v.literal("expired"),
			v.literal("uploader_admitted_used"),
			v.literal("uploader_denied"),
			v.literal("invalidated"),
			v.literal("removed"),
		),
		imageStorageId: v.id("_storage"),
		barcodeNumber: v.optional(v.string()),
		expiryDate: v.number(),
		validFrom: v.optional(v.number()),
		uploaderId: v.id("users"),
		claimerId: v.optional(v.id("users")),
		claimedAt: v.optional(v.number()),
		createdAt: v.number(),
		ocrRawResponse: v.optional(v.string()),
		imageMarkedForDeletionAt: v.optional(v.number()),
		imageDeletedAt: v.optional(v.number()),
	})
		.index("by_status_type", ["status", "type"])
		.index("by_status_created", ["status", "createdAt"])
		.index("by_claimed_at", ["claimedAt"])
		.index("by_uploader", ["uploaderId"])
		.index("by_uploader_created", ["uploaderId", "createdAt"])
		.index("by_uploader_claimed", ["uploaderId", "claimedAt"])
		.index("by_claimer_claimed_at", ["claimerId", "claimedAt"])
		.index("by_barcode", ["barcodeNumber"])
		.index("by_image_storage", ["imageStorageId"]),

	reports: defineTable({
		voucherId: v.id("vouchers"),
		reporterId: v.id("users"),
		uploaderId: v.id("users"),
		reason: v.string(),
		replacementVoucherId: v.optional(v.id("vouchers")),
		createdAt: v.number(),
		outcome: v.optional(reportOutcome),
		resolvedAt: v.optional(v.number()),
	})
		.index("by_voucher", ["voucherId"])
		.index("by_replacement", ["replacementVoucherId"])
		.index("by_uploader", ["uploaderId"])
		.index("by_reporterId", ["reporterId"]),

	transactions: defineTable({
		userId: v.id("users"),
		type: v.union(
			v.literal("signup_bonus"),
			v.literal("upload_reward"),
			v.literal("claim_spend"),
			v.literal("refund"),
			v.literal("report_refund"),
			v.literal("uploader_refund"),
			v.literal("uploader_denied"),
			v.literal("admin_expiry_deduction"),
			v.literal("admin_manual_deduction"),
			v.literal("admin_report_deduction"),
			v.literal("claim_reversed"),
			v.literal("self_invalidated"),
			v.literal("claim_returned"),
			v.literal("replacement_received"),
			v.literal("admin_removed"),
		),
		amount: v.number(),
		voucherId: v.optional(v.id("vouchers")),
		createdAt: v.number(),
	})
		.index("by_user", ["userId"])
		.index("by_voucher", ["voucherId"]),

	failedUploads: defineTable({
		userId: v.id("users"),
		imageStorageId: v.id("_storage"),
		failureType: v.union(v.literal("validation"), v.literal("system")),
		failureReason: v.string(),
		errorMessage: v.optional(v.string()),
		// OCR data (partial/missing for system errors)
		rawOcrResponse: v.optional(v.string()),
		extractedType: v.optional(v.string()),
		extractedBarcode: v.optional(v.string()),
		extractedExpiryDate: v.optional(v.string()),
		extractedValidFrom: v.optional(v.string()),
	})
		.index("by_userId", ["userId"])
		.index("by_image_storage", ["imageStorageId"]),
	feedback: defineTable({
		userId: v.id("users"),
		text: v.string(),
		createdAt: v.number(),
		status: v.string(), // "new", "read", "archived"
		type: v.optional(v.string()), // "feedback", "support"
	}).index("by_user", ["userId"]),

	analytics: defineTable({
		action: v.string(),
		userId: v.optional(v.id("users")),
		createdAt: v.number(),
	})
		.index("by_action", ["action"])
		.index("by_created", ["createdAt"]),

	settings: defineTable({
		key: v.string(),
		value: v.string(),
	}).index("by_key", ["key"]),

	adminSessions: defineTable({
		token: v.string(),
		createdAt: v.number(),
		expiresAt: v.number(),
	}).index("by_token", ["token"]),

	dunnesSessions: defineTable({
		username: v.string(),
		accessToken: v.string(),
		refreshToken: v.optional(v.string()),
		expiresAtMs: v.number(),
	}).index("by_username", ["username"]),

	voucherChecks: defineTable({
		voucherId: v.id("vouchers"),
		userId: v.id("users"),
		result: v.union(
			v.literal("claimed"),
			v.literal("redeemed"),
			v.literal("unlinked"),
			v.literal("other"),
		),
		rawJson: v.string(),
		createdAt: v.number(),
	})
		.index("by_voucher", ["voucherId"])
		.index("by_user", ["userId"]),

	errors: defineTable({
		errorType: v.string(),
		text: v.string(),
	}),
});
