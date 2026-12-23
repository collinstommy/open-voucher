import { v } from "convex/values";
import { ensureBroadcast, recipientForUser } from "../src/lib/broadcasts";
import { parseWrappedPayload, wrappedCampaign } from "../src/lib/wrapped";
import { internalMutation } from "./_generated/server";

export const copyDevSnapshot = internalMutation({
	args: {},
	returns: v.number(),
	handler: async (ctx) => {
		if (process.env.ENVIRONMENT !== "development")
			throw new Error("Development only");
		const rows = await ctx.db.query("wrapped2026").withIndex("by_chat").take(2);
		if (rows.length !== 1 || rows[0].status !== "sent")
			throw new Error("Unexpected legacy data");
		const row = rows[0];
		const broadcastId = await ensureBroadcast(ctx, wrappedCampaign);
		if (await recipientForUser(ctx, broadcastId, row.userId)) return 0;
		await ctx.db.insert("broadcastRecipients", {
			broadcastId,
			userId: row.userId,
			chatId: row.chatId,
			status: row.status,
			payload: parseWrappedPayload({ ...row.stats, cutoff: row.cutoff }),
		});
		return 1;
	},
});
