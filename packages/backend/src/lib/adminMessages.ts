import type { QueryCtx } from "../../convex/_generated/server";

export async function getAdminMessages(
	ctx: QueryCtx,
	chatId: string | null | undefined,
) {
	if (!chatId) return [];
	return ctx.db
		.query("messages")
		.withIndex("by_admin_message", (q) =>
			q.eq("isAdminMessage", true).eq("telegramChatId", chatId),
		)
		.order("desc")
		.collect();
}
