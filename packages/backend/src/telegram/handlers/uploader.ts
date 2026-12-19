import { internal } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { isVoucherEligibleInDeployment } from "../../lib/voucherCurrency";
import { on } from "../router";

on("uploader_admitted", async (c, event, bot) => {
	await bot.answerCallback(c.callbackId);

	await bot.editMessageText(c.chatId, c.messageId, c.messageText, {
		isPhoto: c.isPhotoMessage,
	});

	const voucher = await c.ctx.runQuery(
		internal.vouchers.getVoucherForUploaderConfirm,
		{
			voucherId: event.voucherId as Id<"vouchers">,
		},
	);

	if (
		!voucher ||
		!isVoucherEligibleInDeployment(voucher, c.deployment.profile)
	) {
		await bot.sendMessage(c.chatId, "Voucher not found.");
		return;
	}

	const uploader = await c.ctx.runQuery(internal.users.getUserById, {
		userId: voucher.uploaderId,
	});
	if (!uploader || uploader.telegramChatId !== c.telegramUserId) {
		return;
	}

	const reward = c.deployment.profile.coins.uploadRewards[voucher.type] ?? 0;

	await c.ctx.runMutation(internal.vouchers.confirmUploaderUsedVoucher, {
		uploaderId: voucher.uploaderId,
		voucherId: voucher._id,
		amount: reward,
	});

	await bot.sendMessage(
		c.chatId,
		"Thanks for letting us know. We've updated your coin balance",
	);
});

on("uploader_denied", async (c, event, bot) => {
	await bot.answerCallback(c.callbackId);

	await bot.editMessageText(c.chatId, c.messageId, c.messageText, {
		isPhoto: c.isPhotoMessage,
	});

	const uploadedVoucher = await c.ctx.runQuery(
		internal.vouchers.getVoucherForUploaderConfirm,
		{
			voucherId: event.voucherId as Id<"vouchers">,
		},
	);

	if (
		!uploadedVoucher ||
		!isVoucherEligibleInDeployment(uploadedVoucher, c.deployment.profile)
	) {
		return;
	}

	const uploader = await c.ctx.runQuery(internal.users.getUserById, {
		userId: uploadedVoucher.uploaderId,
	});
	if (!uploader || uploader.telegramChatId !== c.telegramUserId) {
		return;
	}

	await c.ctx.runMutation(internal.vouchers.recordUploaderDenied, {
		uploaderId: uploadedVoucher.uploaderId,
		voucherId: uploadedVoucher._id,
	});

	await bot.sendMessage(
		c.chatId,
		"Thanks for the info. We've recorded this in the system",
	);
});
