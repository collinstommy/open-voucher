import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import { ensureBroadcast } from "../../src/lib/broadcasts";
import { wrappedCampaign } from "../../src/lib/campaigns";
import { modules } from "../test.setup";
import { adminLogin, createUser, createVoucher } from "./fixtures/testHelpers";

const now = Date.UTC(2026, 11, 23);
const key = wrappedCampaign.key;
const target = { mode: "all", cursor: null } as const;
const telegram = vi.fn(async (_url: string, _init: RequestInit) =>
	Response.json({ ok: true }),
);
beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(now);
	vi.stubEnv("ADMIN_PASSWORD", "test-admin-password");
	vi.stubEnv("TELEGRAM_BOT_TOKEN", "mock");
	vi.stubEnv("ENVIRONMENT", "development");
	vi.stubEnv("REGION", "ie");
	vi.stubGlobal("fetch", telegram);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	telegram.mockClear();
});

async function seed() {
	const t = convexTest(schema, modules);
	const { token } = await adminLogin(t);
	const user = await createUser(t, { telegramChatId: "123" });
	const other = await createUser(t, { telegramChatId: "456" });
	const banned = await createUser(t, { telegramChatId: "789", isBanned: true });
	const group = await createUser(t, { telegramChatId: "-55" });
	for (const claimerId of [user, other, banned, group]) {
		for (let i = 0; i < (claimerId === other ? 5 : 6); i++) {
			await createVoucher(t, {
				type: i ? "10" : "5",
				claimerId,
				uploaderId: claimerId === other ? user : other,
				status: "claimed",
				claimedAt: i ? now : Date.UTC(2026, 0, 1),
			});
		}
	}
	for (const claimedAt of [now + 1, Date.UTC(2026, 0, 1) - 1, now]) {
		await createVoucher(t, {
			type: "20",
			claimerId: other,
			uploaderId: user,
			status: claimedAt === now ? "reported" : "claimed",
			claimedAt,
		});
	}
	const page = await t.query(api.wrapped.dryRun, { token, target });
	const args = {
		token,
		mode: target.mode,
		recipients: page.rows.map((row) => row.recipient),
		cutoff: page.cutoff,
		url: page.url,
		confirmation: "SEND 1",
	};
	return { t, token, user, other, page, args };
}

test("dry run is admin-only and read-only with a strict six-claim threshold", async () => {
	const { t, token, page, args } = await seed();
	expect(page.rows).toHaveLength(1);
	expect(page.rows[0].recipient).toMatchObject({
		chatId: "123",
		stats: { claimed: 6, value: 55, shared: 5, sharedValue: 45 },
	});
	expect(page.rows[0].text).toContain("6 vouchers worth €55");
	await expect(
		t.query(api.wrapped.dryRun, { token: "invalid", target }),
	).rejects.toThrow("Unauthorized");
	await expect(
		t.mutation(api.wrapped.send, { ...args, token: "invalid" }),
	).rejects.toThrow("Unauthorized");
	await expect(
		t.mutation(api.wrapped.send, { ...args, confirmation: "" }),
	).rejects.toThrow("Confirm");
	expect(await t.query(api.broadcasts.deliveries, { token, key })).toEqual([]);
	expect(await t.run((ctx) => ctx.db.query("broadcasts").first())).toBeNull();
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(telegram).not.toHaveBeenCalled();
});

test.each([
	null,
	undefined,
])("skips a missing Telegram ID (%s) before and after queueing", async (telegramChatId) => {
	const { t, user, args, token } = await seed();
	await t.mutation(api.wrapped.send, args);
	await t.run((ctx) => ctx.db.patch("users", user, { telegramChatId }));
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(telegram).not.toHaveBeenCalled();
	expect(await t.query(api.broadcasts.deliveries, { token, key })).toEqual([
		{ chatId: "123", status: "skipped" },
	]);
	expect((await t.query(api.wrapped.dryRun, { token, target })).rows).toEqual(
		[],
	);
	expect(
		(
			await t.query(api.wrapped.dryRun, {
				token,
				target: { mode: "individual", id: user },
			})
		).rows,
	).toEqual([]);
	await expect(
		t.mutation(api.messages.sendMessageToUser, {
			token,
			userId: user,
			messageText: "test",
		}),
	).rejects.toThrow("No Telegram account");
});

test("sends the reviewed invitation once and keeps the snapshot private", async () => {
	const { t, token, page, args, user, other } = await seed();
	expect(await t.mutation(api.wrapped.send, args)).toBe(1);
	expect(await t.mutation(api.wrapped.send, args)).toBe(0);
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(telegram).toHaveBeenCalledTimes(1);
	expect(JSON.parse(String(telegram.mock.calls[0][1].body))).toEqual({
		chat_id: "123",
		text: page.rows[0].text,
		reply_markup: {
			inline_keyboard: [
				[
					{
						text: page.button,
						web_app: { url: "https://dev.openvouchers.org/app/wrapped" },
					},
				],
			],
		},
	});
	expect(await t.query(api.broadcasts.deliveries, { token, key })).toEqual([
		{ chatId: "123", status: "sent" },
	]);
	expect(
		await t.withIdentity({ subject: user }).query(api.wrapped.mine, {}),
	).toEqual(page.rows[0].recipient.stats);
	expect(
		await t.withIdentity({ subject: other }).query(api.wrapped.mine, {}),
	).toBeNull();
	await expect(t.query(api.wrapped.mine, {})).rejects.toThrow("Unauthorized");
	expect(
		(await t.query(api.wrapped.dryRun, { token, target })).rows,
	).toHaveLength(0);
});

test("bulk preview paginates and excludes a prior individual send", async () => {
	const { t, token, args, user, other } = await seed();
	const individual = await t.query(api.wrapped.dryRun, {
		token,
		target: { mode: "individual", id: user },
	});
	expect(individual.rows[0].recipient.userId).toBe(user);
	await t.mutation(api.wrapped.send, { ...args, mode: "individual" });
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	for (let i = 0; i < 40; i++)
		await createUser(t, { telegramChatId: `100${i}` });
	const last = await createUser(t, { telegramChatId: "999" });
	for (const claimerId of [other, last]) {
		for (let i = 0; i < 6; i++)
			await createVoucher(t, {
				type: "10",
				status: "claimed",
				uploaderId: user,
				claimerId,
				claimedAt: now,
			});
	}
	const first = await t.query(api.wrapped.dryRun, { token, target });
	expect(first.cursor).toBeTruthy();
	const second = await t.query(api.wrapped.dryRun, {
		token,
		target: { mode: "all", cursor: first.cursor },
		cutoff: first.cutoff,
	});
	const recipients = [...first.rows, ...second.rows].map(
		(row) => row.recipient,
	);
	expect(recipients.map((r) => r.chatId).sort()).toEqual(["456", "999"]);
	await t.mutation(api.wrapped.send, {
		...args,
		recipients,
		confirmation: "SEND 2",
	});
	await vi.advanceTimersByTimeAsync(199);
	await t.finishInProgressScheduledFunctions();
	expect(telegram).toHaveBeenCalledTimes(2);
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(telegram).toHaveBeenCalledTimes(3);
	expect(
		(await t.query(api.broadcasts.deliveries, { token, key })).every(
			(row) => row.status === "sent",
		),
	).toBe(true);
});

test("individual send permits fewer claims but rechecks bans before delivery", async () => {
	const { t, token, args, other } = await seed();
	const page = await t.query(api.wrapped.dryRun, {
		token,
		target: { mode: "individual", id: "456" },
	});
	expect(page.rows[0].recipient.stats.claimed).toBe(5);
	await t.mutation(api.wrapped.send, {
		...args,
		mode: "individual",
		recipients: [page.rows[0].recipient],
	});
	await t.run((ctx) => ctx.db.patch("users", other, { isBanned: true }));
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(telegram).not.toHaveBeenCalled();
	expect(await t.query(api.broadcasts.deliveries, { token, key })).toEqual([
		{ chatId: "456", status: "skipped" },
	]);
});

test("definite rejection can be retried, ambiguous network failure cannot", async () => {
	const { t, token, args } = await seed();
	telegram
		.mockResolvedValueOnce(Response.json({ ok: false }, { status: 429 }))
		.mockRejectedValueOnce(new Error("timeout"));
	await t.mutation(api.wrapped.send, args);
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(await t.query(api.broadcasts.deliveries, { token, key })).toEqual([
		{ chatId: "123", status: "failed" },
	]);
	expect(await t.mutation(api.wrapped.send, args)).toBe(1);
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(await t.query(api.broadcasts.deliveries, { token, key })).toEqual([
		{ chatId: "123", status: "unknown" },
	]);
	expect(await t.mutation(api.wrapped.send, args)).toBe(0);
});

test("campaigns can share a recipient without sharing payloads or delivery state", async () => {
	const { t, user, token, args } = await seed();
	const otherCampaign = {
		key: "launch",
		name: "App launch",
		type: "announcement",
	};
	await t.run(async (ctx) => {
		const broadcastId = await ensureBroadcast(ctx, otherCampaign);
		await ctx.db.insert("broadcastRecipients", {
			broadcastId,
			userId: user,
			chatId: "123",
			status: "sent",
		});
	});
	expect(
		await t.withIdentity({ subject: user }).query(api.wrapped.mine, {}),
	).toBeNull();
	expect(await t.query(api.broadcasts.deliveries, { token, key })).toEqual([]);
	expect(
		(await t.query(api.wrapped.dryRun, { token, target })).rows,
	).toHaveLength(1);
	expect(await t.mutation(api.wrapped.send, args)).toBe(1);
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(await t.mutation(api.wrapped.send, args)).toBe(0);
	expect(await t.run((ctx) => ctx.db.query("broadcasts").take(3))).toHaveLength(
		2,
	);
	expect(await t.query(api.broadcasts.deliveries, { token, key })).toHaveLength(
		1,
	);
	expect(
		await t.query(api.broadcasts.deliveries, { token, key: otherCampaign.key }),
	).toHaveLength(1);
	await expect(
		t.query(api.broadcasts.deliveries, { token: "invalid", key }),
	).rejects.toThrow("Unauthorized");
});

test("Wrapped validates payloads before writing and when reading generic records", async () => {
	const { t, args, user } = await seed();
	const item = args.recipients[0];
	await expect(
		t.mutation(api.wrapped.send, {
			...args,
			recipients: [{ ...item, stats: { ...item.stats, claimed: -1 } }],
		}),
	).rejects.toThrow("Invalid Wrapped");
	expect(
		await t.run((ctx) => ctx.db.query("broadcastRecipients").first()),
	).toBeNull();
	await t.run(async (ctx) => {
		const broadcastId = await ensureBroadcast(ctx, wrappedCampaign);
		await ctx.db.insert("broadcastRecipients", {
			broadcastId,
			userId: user,
			chatId: "123",
			status: "sent",
			payload: { claimed: "wrong" },
		});
	});
	await expect(
		t.withIdentity({ subject: user }).query(api.wrapped.mine, {}),
	).rejects.toThrow();
	expect(telegram).not.toHaveBeenCalled();
});

test("malformed queued data fails before contacting Telegram", async () => {
	const { t, token, args } = await seed();
	await t.mutation(api.wrapped.send, args);
	await t.run(async (ctx) => {
		const row = await ctx.db.query("broadcastRecipients").unique();
		if (!row) throw new Error("Missing recipient");
		await ctx.db.patch("broadcastRecipients", row._id, {
			payload: { claimed: "six" },
		});
	});
	await t.finishAllScheduledFunctions(vi.runAllTimers);
	expect(telegram).not.toHaveBeenCalled();
	expect(await t.query(api.broadcasts.deliveries, { token, key })).toEqual([
		{ chatId: "123", status: "failed" },
	]);
});
