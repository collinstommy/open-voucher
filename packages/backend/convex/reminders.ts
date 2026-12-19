import dayjs from "dayjs";
import { isVoucherEligibleInDeployment } from "../src/lib/voucherCurrency";
import {
	buildUploadReminderMessage,
	resolveTelegramDeployment,
} from "../src/telegram/regional";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
	internalAction,
	internalQuery,
	type QueryCtx,
} from "./_generated/server";

type ReminderRecipient = {
	telegramChatId: string;
	claimedTypes: string[];
};

async function loadReminderRecipients(
	ctx: QueryCtx,
): Promise<ReminderRecipient[]> {
	const { profile } = resolveTelegramDeployment(process.env);

	const startOfYesterday = dayjs().subtract(1, "day").startOf("day").valueOf();
	const startOfToday = dayjs().startOf("day").valueOf();
	const startOfTomorrow = dayjs().add(1, "day").startOf("day").valueOf();

	const vouchers = (
		await ctx.db
			.query("vouchers")
			.withIndex("by_claimed_at", (q) =>
				q.gte("claimedAt", startOfYesterday).lt("claimedAt", startOfToday),
			)
			.collect()
	).filter((voucher) => isVoucherEligibleInDeployment(voucher, profile));

	const claimsByClaimer = new Map<Id<"users">, Set<string>>();
	for (const voucher of vouchers) {
		if (!voucher.claimerId) continue;
		const types = claimsByClaimer.get(voucher.claimerId) ?? new Set<string>();
		types.add(voucher.type);
		claimsByClaimer.set(voucher.claimerId, types);
	}

	const recipients: ReminderRecipient[] = [];
	for (const [claimerId, claimedTypes] of claimsByClaimer) {
		const recentUploads = (
			await ctx.db
				.query("vouchers")
				.withIndex("by_uploader_created", (q) =>
					q.eq("uploaderId", claimerId).gte("createdAt", startOfYesterday),
				)
				.collect()
		).filter(
			(voucher) =>
				voucher.createdAt < startOfTomorrow &&
				isVoucherEligibleInDeployment(voucher, profile),
		);

		if (recentUploads.length > 0) continue;

		const user = await ctx.db.get(claimerId);
		if (!user) continue;
		recipients.push({
			telegramChatId: user.telegramChatId,
			claimedTypes: [...claimedTypes],
		});
	}

	return recipients;
}

/**
 * Daily cron job that sends upload reminders to users who claimed vouchers yesterday.
 * Runs at 10am UTC.
 */
export const sendDailyUploadReminders = internalAction({
	args: {},
	handler: async (ctx) => {
		const deployment = resolveTelegramDeployment(process.env);
		const recipients = await ctx.runQuery(
			internal.reminders.getUploadReminderRecipients,
			{},
		);

		for (const recipient of recipients) {
			await ctx.scheduler.runAfter(0, internal.telegram.sendMessageAction, {
				chatId: recipient.telegramChatId,
				text: buildUploadReminderMessage(deployment, recipient.claimedTypes),
			});
		}
	},
});

/**
 * Query users who claimed at least one voucher yesterday and have not uploaded
 * since the start of yesterday. Returns deduplicated telegram chat IDs.
 */
export const getUsersWhoClaimedYesterday = internalQuery({
	args: {},
	handler: async (ctx) => {
		const recipients = await loadReminderRecipients(ctx);
		return recipients.map((recipient) => recipient.telegramChatId);
	},
});

export const getUploadReminderRecipients = internalQuery({
	args: {},
	handler: loadReminderRecipients,
});
