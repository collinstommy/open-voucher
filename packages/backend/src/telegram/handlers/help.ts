import { internal } from "../../../convex/_generated/api";
import type { ActionCtx } from "../../../convex/_generated/server";
import type { ResolvedDeployment } from "../../../src/lib/regionalConfig";
import { faqMenuKeyboard, appWebAppKeyboard } from "../keyboards";
import {
	formatClaimDenominations,
	getTelegramShareUrl,
	resolveTelegramDeployment,
} from "../regional";
import { on } from "../router";

export async function getShareMessage(
	ctx: ActionCtx,
	deployment: ResolvedDeployment = resolveTelegramDeployment(),
): Promise<string> {
	const bonus = await ctx.runQuery(internal.settings.getSignupBonus, {});
	const link = `🔗 Swap and share Dunnes Stores vouchers:\n${getTelegramShareUrl(deployment)}`;
	if (bonus === 0) return link;
	return `${link}\n\nNew members receive a <b>${bonus}-coin welcome bonus</b>.`;
}

on("help", async (c, event, bot) => {
	await bot.answerCallback(c.callbackId);

	const user = await c.ctx.runQuery(internal.users.getUserByTelegramChatId, {
		telegramChatId: c.chatId,
	});

	if (!user) {
		return;
	}

	switch (event.action) {
		case "balance": {
			await bot.sendMessage(c.chatId, `💰 You have ${user.coins} coins.`);
			break;
		}
		case "faq": {
			await bot.sendMessage(
				c.chatId,
				"Choose a FAQ question below",
				faqMenuKeyboard(c.deployment),
			);
			break;
		}
		case "app": {
			await bot.sendMessage(
				c.chatId,
				"📱 <b>My Account</b>\n\nView your balance, transactions, and voucher availability.",
				appWebAppKeyboard(c.deployment),
			);
			break;
		}
		case "upload": {
			await bot.sendMessage(
				c.chatId,
				"📸 To upload a voucher, simply send a screenshot of your voucher. Make sure the screenshot shows the barcode clearly.",
			);
			break;
		}
		case "claim": {
			await bot.sendMessage(
				c.chatId,
				`💳 To claim a voucher, send ${formatClaimDenominations(c.deployment.profile)} depending on the voucher value you want.`,
			);
			break;
		}
		case "donate": {
			await bot.sendMessage(
				c.chatId,
				"☕ <b>Support Open Vouchers</b>\n\nThe service is free, but servers and AI-powered OCR aren't. Your support helps keep the lights on!\n\nhttps://buymeacoffee.com/openvouchers",
			);
			break;
		}
		case "share": {
			await bot.sendMessage(
				c.chatId,
				await getShareMessage(c.ctx, c.deployment),
			);
			break;
		}
		// "balance" is handled above, remaining cases have no action:
		default:
			break;
	}
});
