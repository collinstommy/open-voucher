import { v } from "convex/values";
import {
	audience,
	eligibleDelivery,
	ensureBroadcast,
	findBroadcast,
	recipientForUser,
} from "../src/lib/broadcasts";
import { wrappedCampaign } from "../src/lib/campaigns";
import {
	appUrl,
	button,
	end,
	message,
	parseWrappedPayload,
	snapshot,
	wrappedStats,
} from "../src/lib/wrapped";
import type { Doc } from "./_generated/dataModel";
import { adminMutation, adminQuery } from "./adminGuards";
import { userQuery } from "./auth";
import { scheduleBroadcast } from "./broadcasts";

const recipient = v.object({
	userId: v.id("users"),
	chatId: v.string(),
	stats: wrappedStats,
});
const preview = v.object({ recipient, name: v.string(), text: v.string() });

export const dryRun = adminQuery({
	args: {
		target: v.union(
			v.object({ mode: v.literal("individual"), id: v.string() }),
			v.object({
				mode: v.literal("all"),
				cursor: v.union(v.null(), v.string()),
			}),
		),
		cutoff: v.optional(v.number()),
	},
	returns: v.object({
		rows: v.array(preview),
		cursor: v.union(v.null(), v.string()),
		cutoff: v.number(),
		url: v.string(),
		button: v.string(),
	}),
	handler: async (ctx, { target, cutoff }) => {
		const campaign = await findBroadcast(ctx, wrappedCampaign.key);
		const until = Math.min(end, cutoff ?? Date.now(), Date.now());
		let users: Doc<"users">[];
		let cursor: string | null = null;
		if (target.mode === "individual") {
			const id = target.id.trim();
			const userId = ctx.db.normalizeId("users", id);
			const user = userId
				? await ctx.db.get("users", userId)
				: await ctx.db
						.query("users")
						.withIndex("by_chat_id", (q) => q.eq("telegramChatId", id))
						.unique();
			if (!user) throw new Error("No matching Telegram user.");
			users = [user];
		} else {
			const page = await ctx.db
				.query("users")
				.withIndex("by_is_banned", (q) => q.eq("isBanned", false))
				.paginate({ cursor: target.cursor, numItems: 40 });
			users = page.page;
			cursor = page.isDone ? null : page.continueCursor;
		}
		const rows = await Promise.all(
			users.map(async (user) => {
				const chatId = user.telegramChatId;
				if (!chatId) return null;
				if (
					campaign &&
					!(await eligibleDelivery(ctx, campaign._id, {
						userId: user._id,
						chatId,
					}))
				)
					return null;
				const stats = await snapshot(ctx, user, until, target.mode);
				if (!stats) return null;
				return {
					recipient: { userId: user._id, chatId, stats },
					name: user.username
						? `@${user.username}`
						: (user.firstName ?? chatId),
					text: message(stats),
				};
			}),
		);
		return {
			rows: rows.filter((row) => row !== null),
			cursor,
			cutoff: until,
			url: appUrl(),
			button,
		};
	},
});

export const send = adminMutation({
	args: {
		mode: audience,
		cutoff: v.number(),
		recipients: v.array(recipient),
		confirmation: v.string(),
		url: v.string(),
	},
	returns: v.number(),
	handler: async (ctx, args) => {
		const count = args.recipients.length;
		if (
			!count ||
			new Set(args.recipients.map((r) => r.chatId)).size !== count ||
			new Set(args.recipients.map((r) => r.userId)).size !== count ||
			(args.mode === "individual" && count !== 1) ||
			args.confirmation !== `SEND ${count}`
		)
			throw new Error("Confirm the recipient count.");
		if (!process.env.TELEGRAM_BOT_TOKEN)
			throw new Error("Telegram is not configured.");
		if (
			args.url !== appUrl() ||
			!args.url.startsWith("https://") ||
			args.cutoff > Math.min(end, Date.now()) ||
			args.cutoff < Math.min(end, Date.now()) - 15 * 60_000
		)
			throw new Error("Run a fresh preview.");
		const recipients = args.recipients.map(({ userId, chatId, stats }) => ({
			userId,
			chatId,
			payload: parseWrappedPayload({ ...stats, cutoff: args.cutoff }),
		}));
		const broadcastId = await ensureBroadcast(ctx, wrappedCampaign);
		return scheduleBroadcast(ctx, broadcastId, args.mode, recipients);
	},
});

export const mine = userQuery({
	args: {},
	returns: v.union(v.null(), wrappedStats),
	handler: async (ctx, { userId }) => {
		const user = await ctx.db.get("users", userId);
		if (!user || user.isBanned) return null;
		const campaign = await findBroadcast(ctx, wrappedCampaign.key);
		if (campaign?.type !== wrappedCampaign.type) return null;
		const row = await recipientForUser(ctx, campaign._id, userId);
		if (
			!row ||
			row.chatId !== user.telegramChatId ||
			!["sending", "sent", "unknown"].includes(row.status)
		)
			return null;
		const { claimed, value, shared, sharedValue } = parseWrappedPayload(
			row.payload,
		);
		return { claimed, value, shared, sharedValue };
	},
});
