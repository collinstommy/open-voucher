import { v } from "convex/values";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../convex/_generated/server";

type Campaign = Pick<Doc<"broadcasts">, "key" | "name" | "type">;
export const audience = v.union(v.literal("individual"), v.literal("all"));

export async function findBroadcast(ctx: QueryCtx, key: string) {
	return ctx.db
		.query("broadcasts")
		.withIndex("by_key", (q) => q.eq("key", key))
		.unique();
}

export async function ensureBroadcast(ctx: MutationCtx, campaign: Campaign) {
	const existing = await findBroadcast(ctx, campaign.key);
	if (existing && existing.type !== campaign.type)
		throw new Error("Campaign type mismatch");
	return existing?._id ?? ctx.db.insert("broadcasts", campaign);
}

export function recipientForUser(
	ctx: QueryCtx,
	broadcastId: Id<"broadcasts">,
	userId: Id<"users">,
) {
	return ctx.db
		.query("broadcastRecipients")
		.withIndex("by_broadcast_user", (q) =>
			q.eq("broadcastId", broadcastId).eq("userId", userId),
		)
		.unique();
}

// A retry must still belong to the same user and private chat.
export async function eligibleDelivery(
	ctx: QueryCtx,
	broadcastId: Id<"broadcasts">,
	{ userId, chatId }: Pick<Doc<"broadcastRecipients">, "userId" | "chatId">,
) {
	const [byUser, byChat] = await Promise.all([
		recipientForUser(ctx, broadcastId, userId),
		ctx.db
			.query("broadcastRecipients")
			.withIndex("by_broadcast_chat", (q) =>
				q.eq("broadcastId", broadcastId).eq("chatId", chatId),
			)
			.unique(),
	]);
	if (byUser?._id !== byChat?._id) return null;
	if (!byUser) return { kind: "new" } as const;
	if (byUser.status === "failed" || byUser.status === "skipped")
		return { kind: "retry", id: byUser._id } as const;
	return null;
}
