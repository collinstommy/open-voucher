import { convexTest } from "./fixtures/convexTest";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import {
	formatMoney,
	IE_PROFILE,
	NI_PROFILE,
} from "../../src/lib/regionalConfig";
import { modules } from "../test.setup";
import { createUser } from "./fixtures/testHelpers";

describe("deployment currency", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.useRealTimers();
	});

	test("formats the same voucher value in each deployment's currency", () => {
		expect(formatMoney(IE_PROFILE, 10)).toBe("€10");
		expect(formatMoney(NI_PROFILE, 10)).toBe("£10");
		expect(formatMoney(NI_PROFILE, 5)).toBe("£5");
	});

	test("rejects an uploaded voucher printed in another currency", async () => {
		vi.useFakeTimers();
		vi.stubEnv("REGION", "ni");
		vi.stubEnv("ENVIRONMENT", "development");
		vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-bot-token");

		const t = convexTest(schema, modules);
		const userId = await createUser(t, { telegramChatId: "currency-user" });
		const imageStorageId = await t.run((ctx) =>
			ctx.storage.store(new Blob(["voucher-image"])),
		);
		const expiry = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

		const result = await t.mutation(internal.ocr.storeVoucherFromOcr, {
			userId,
			imageStorageId,
			type: "10",
			currency: "EUR",
			expiryDate: expiry.toISOString(),
			barcode: "1234567890001",
			rawResponse: "{}",
		});

		expect(result).toEqual({
			success: false,
			reason: "CURRENCY_MISMATCH",
		});
		const vouchers = await t.run((ctx) => ctx.db.query("vouchers").collect());
		expect(vouchers).toHaveLength(0);
	});
});
