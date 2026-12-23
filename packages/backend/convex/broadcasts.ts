import { type Infer, v } from "convex/values";
import {
	audience,
	eligibleDelivery,
	findBroadcast,
} from "../src/lib/broadcasts";
import { wrappedCampaign } from "../src/lib/campaigns";
import { prepareWrapped } from "../src/lib/wrapped";
import { telegramApiUrl } from "../src/telegram/botAdapter";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
	internalAction,
	internalMutation,
	type MutationCtx,
} from "./_generated/server";
import { adminQuery } from "./adminGuards";
import { broadcastStatus } from "./schema";

type Recipient = Pick<Doc<"broadcastRecipients">, "userId" | "chatId"> & {
	payload?: unknown;
};

export async function scheduleBroadcast(
	ctx: MutationCtx,
	broadcastId: Doc<"broadcasts">["_id"],
	mode: Infer<typeof audience>,
	recipients: Recipient[],
) {
	if (recipients.length > 1000)
		throw new Error("Convex can schedule at most 1,000 messages per send.");
	let queued = 0;
	for (const item of recipients) {
		const target = await eligibleDelivery(ctx, broadcastId, item);
		if (!target) continue;
		const data = { ...item, broadcastId, status: "queued" } as const;
		const id =
			target.kind === "retry"
				? target.id
				: await ctx.db.insert("broadcastRecipients", data);
		if (target.kind === "retry")
			await ctx.db.replace("broadcastRecipients", id, data);
		await ctx.scheduler.runAfter(queued * 200, internal.broadcasts.deliver, {
			id,
			mode,
		});
		queued++;
	}
	return queued;
}

const deliveryId = v.id("broadcastRecipients");
const job = { id: deliveryId, mode: audience };
const campaigns = [{ ...wrappedCampaign, prepare: prepareWrapped }];

export const reserve = internalMutation({
	args: job,
	returns: v.union(
		v.null(),
		v.object({
			chatId: v.string(),
			text: v.string(),
			button: v.optional(v.string()),
			url: v.optional(v.string()),
		}),
	),
	handler: async (ctx, { id, mode }) => {
		const row = await ctx.db.get("broadcastRecipients", id);
		if (!row || row.status !== "queued") return null;
		const [campaign, user] = await Promise.all([
			ctx.db.get("broadcasts", row.broadcastId),
			ctx.db.get("users", row.userId),
		]);
		if (
			!campaign ||
			!user ||
			user.isBanned ||
			user.telegramChatId !== row.chatId ||
			!/^[1-9]\d*$/.test(row.chatId)
		) {
			await ctx.db.patch("broadcastRecipients", id, { status: "skipped" });
			return null;
		}
		const template = campaigns.find(
			(c) => c.key === campaign.key && c.type === campaign.type,
		);
		if (!template) {
			await ctx.db.patch("broadcastRecipients", id, { status: "failed" });
			return null;
		}
		const result = await template.prepare(ctx, user, row.payload, mode);
		if (result.status !== "ready") {
			await ctx.db.patch("broadcastRecipients", id, { status: result.status });
			return null;
		}
		await ctx.db.patch("broadcastRecipients", id, { status: "sending" });
		return { chatId: row.chatId, ...result.content };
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
		await ctx.db.patch("broadcastRecipients", id, { status });
		return null;
	},
});

export const deliver = internalAction({
	args: job,
	returns: v.null(),
	handler: async (ctx, args): Promise<null> => {
		const row = await ctx.runMutation(internal.broadcasts.reserve, args);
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
						reply_markup:
							row.button && row.url
								? {
										inline_keyboard: [
											[{ text: row.button, web_app: { url: row.url } }],
										],
									}
								: undefined,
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
				// The message may already have reached Telegram.
				status = "unknown";
			}
		}
		await ctx.runMutation(internal.broadcasts.finish, { id: args.id, status });
		return null;
	},
});

export const deliveries = adminQuery({
	args: { key: v.string() },
	returns: v.array(v.object({ chatId: v.string(), status: broadcastStatus })),
	handler: async (ctx, { key }) => {
		const campaign = await findBroadcast(ctx, key);
		if (!campaign) return [];
		const rows = await ctx.db
			.query("broadcastRecipients")
			.withIndex("by_broadcast_status", (q) =>
				q.eq("broadcastId", campaign._id),
			)
			.take(2000);
		return rows.map(({ chatId, status }) => ({ chatId, status }));
	},
});
