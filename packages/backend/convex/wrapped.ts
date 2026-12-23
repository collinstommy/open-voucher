import { type Infer, v } from "convex/values";
import { telegramApiUrl } from "../src/telegram/botAdapter";
import { getMiniAppUrl } from "../src/telegram/keyboards";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
	internalAction,
	internalMutation,
	type QueryCtx,
} from "./_generated/server";
import { adminMutation, adminQuery } from "./adminGuards";
import { userQuery } from "./auth";
import { wrappedStats, wrappedStatus } from "./schema";

const start = Date.UTC(2026, 0, 1);
const end = Date.UTC(2027, 0, 1) - 1;
const mode = v.union(v.literal("individual"), v.literal("all"));
const recipient = v.object({
	userId: v.id("users"),
	chatId: v.string(),
	stats: wrappedStats,
});
const preview = v.object({
	recipient,
	name: v.string(),
	text: v.string(),
});
const button = "View my 2026 Wrapped";
const appUrl = () => `${getMiniAppUrl().replace(/\/$/, "")}/wrapped`;

function message({ claimed, value }: Infer<typeof wrappedStats>) {
	return `🎁 Your 2026 Open Vouchers Wrapped is here!\n\nYou claimed ${claimed} ${claimed === 1 ? "voucher" : "vouchers"} worth €${value} this year. See your year in vouchers and how much you shared with other shoppers.`;
}

function delivery(ctx: QueryCtx, chatId: string) {
	return ctx.db
		.query("wrapped2026")
		.withIndex("by_chat", (q) => q.eq("chatId", chatId))
		.unique();
}

function canQueue(row: Doc<"wrapped2026"> | null) {
	return !row || row.status === "failed" || row.status === "skipped";
}

async function snapshot(
	ctx: QueryCtx,
	user: Doc<"users">,
	cutoff: number,
	audience: Infer<typeof mode>,
) {
	if (user.isBanned || !/^[1-9]\d*$/.test(user.telegramChatId)) return null;
	const stats = { claimed: 0, value: 0, shared: 0, sharedValue: 0 };
	const claims = ctx.db
		.query("vouchers")
		.withIndex("by_claimer_claimed_at", (q) =>
			q
				.eq("claimerId", user._id)
				.gte("claimedAt", start)
				.lte("claimedAt", cutoff),
		);
	for await (const voucher of claims) {
		if (voucher.status !== "claimed") continue;
		stats.claimed++;
		stats.value += Number(voucher.type);
	}
	if (audience === "all" && stats.claimed < 6) return null;
	const shares = ctx.db
		.query("vouchers")
		.withIndex("by_uploader_claimed", (q) =>
			q
				.eq("uploaderId", user._id)
				.gte("claimedAt", start)
				.lte("claimedAt", cutoff),
		);
	for await (const voucher of shares) {
		if (
			voucher.status !== "claimed" ||
			!voucher.claimerId ||
			voucher.claimerId === user._id
		)
			continue;
		stats.shared++;
		stats.sharedValue += Number(voucher.type);
	}
	return stats;
}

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
				if (!canQueue(await delivery(ctx, chatId))) return null;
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
		mode,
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
		// Keep the initial transaction below Convex's 1,000 scheduled function limit.
		const queued = [];
		for (let i = 0; i < count; i += 50) {
			const batch = args.recipients.slice(i, i + 50);
			const ids = await Promise.all(
				batch.map(async (item) => {
					const previous = await delivery(ctx, item.chatId);
					if (!canQueue(previous)) return null;
					const data = { ...item, cutoff: args.cutoff };
					if (!previous)
						return ctx.db.insert("wrapped2026", { ...data, status: "queued" });
					await ctx.db.patch("wrapped2026", previous._id, {
						...data,
						status: "queued",
					});
					return previous._id;
				}),
			);
			queued.push(...ids.filter((id) => id !== null));
		}
		for (let i = 0; i < queued.length; i += 25) {
			await ctx.scheduler.runAfter(i * 200, internal.wrapped.dispatchBatch, {
				ids: queued.slice(i, i + 25),
				mode: args.mode,
			});
		}
		return queued.length;
	},
});

const deliveryId = v.id("wrapped2026");
export const dispatchBatch = internalMutation({
	args: { ids: v.array(deliveryId), mode },
	returns: v.null(),
	handler: async (ctx, { ids, mode }) => {
		for (const [i, id] of ids.entries()) {
			await ctx.scheduler.runAfter(i * 200, internal.wrapped.deliver, {
				id,
				mode,
			});
		}
		return null;
	},
});
export const reserve = internalMutation({
	args: { id: deliveryId, mode },
	returns: v.union(
		v.null(),
		v.object({ chatId: v.string(), text: v.string() }),
	),
	handler: async (ctx, { id, mode }) => {
		const row = await ctx.db.get("wrapped2026", id);
		if (!row || row.status !== "queued") return null;
		const user = await ctx.db.get("users", row.userId);
		const stats =
			user?.telegramChatId === row.chatId
				? await snapshot(ctx, user, row.cutoff, mode)
				: null;
		// Never send a different summary from the one the admin reviewed.
		if (
			!stats ||
			stats.claimed !== row.stats.claimed ||
			stats.value !== row.stats.value ||
			stats.shared !== row.stats.shared ||
			stats.sharedValue !== row.stats.sharedValue
		) {
			await ctx.db.patch("wrapped2026", id, { status: "skipped" });
			return null;
		}
		await ctx.db.patch("wrapped2026", id, { status: "sending" });
		return { chatId: row.chatId, text: message(stats) };
	},
});

export const finish = internalMutation({
	args: {
		id: deliveryId,
		status: v.union(
			v.literal("sent"),
			v.literal("failed"),
			v.literal("unknown"),
		),
	},
	returns: v.null(),
	handler: async (ctx, { id, status }) => {
		await ctx.db.patch("wrapped2026", id, { status });
		return null;
	},
});

export const deliver = internalAction({
	args: { id: deliveryId, mode },
	returns: v.null(),
	handler: async (ctx, args): Promise<null> => {
		const row = await ctx.runMutation(internal.wrapped.reserve, args);
		if (!row) return null;
		const token = process.env.TELEGRAM_BOT_TOKEN;
		let status: "sent" | "failed" | "unknown" = "failed";
		if (token) {
			try {
				const response = await fetch(telegramApiUrl(token, "sendMessage"), {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						chat_id: row.chatId,
						text: row.text,
						reply_markup: {
							inline_keyboard: [[{ text: button, web_app: { url: appUrl() } }]],
						},
					}),
				});
				const result: unknown = await response.json();
				if (
					result &&
					typeof result === "object" &&
					"ok" in result &&
					typeof result.ok === "boolean"
				) {
					status = result.ok && response.ok ? "sent" : "failed";
				} else status = "unknown";
			} catch {
				// Telegram may have accepted the message before the connection failed.
				status = "unknown";
			}
		}
		await ctx.runMutation(internal.wrapped.finish, { id: args.id, status });
		return null;
	},
});

export const deliveries = adminQuery({
	args: {},
	returns: v.array(v.object({ chatId: v.string(), status: wrappedStatus })),
	handler: async (ctx) =>
		(await ctx.db.query("wrapped2026").withIndex("by_chat").take(2000)).map(
			({ chatId, status }) => ({ chatId, status }),
		),
});

export const mine = userQuery({
	args: {},
	returns: v.union(v.null(), wrappedStats),
	handler: async (ctx, { userId }) => {
		const user = await ctx.db.get("users", userId);
		if (!user || user.isBanned) return null;
		const row = await delivery(ctx, user.telegramChatId);
		return row?.userId === userId &&
			["sending", "sent", "unknown"].includes(row.status)
			? row.stats
			: null;
	},
});
