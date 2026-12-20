import { expect, test } from "bun:test";
import { communities, telegramPage } from "../apps/web/src/lib/publicWebsite";

test("public links retain the Irish path and use a separate NI path", () => {
	expect(communities.map(({ routes }) => routes.telegram)).toEqual([
		"/telegram",
		"/telegram/ni",
	]);
});

for (const [region, environment, handle, url] of [
	["ie", "production", "DunnesVoucherBot", "https://openvouchers.org/telegram"],
	[
		"ni",
		"production",
		"DunnesVoucherNIBot",
		"https://openvouchers.org/telegram/ni",
	],
	[
		"ni",
		"development",
		"DunnesVoucherNIDevBot",
		"https://dev.openvouchers.org/telegram/ni",
	],
] as const) {
	test(`${region} ${environment} fallback, refresh and sharing URL agree`, () => {
		const { href, meta } = telegramPage(region, environment);
		expect(href).toBe(`https://t.me/${handle}`);
		expect(meta).toContainEqual({
			"http-equiv": "refresh",
			content: `0;url=${href}`,
		});
		expect(meta).toContainEqual({ property: "og:url", content: url });
	});
}

test("Irish development never falls back to the public bot", () => {
	const { href, meta } = telegramPage("ie", "development");
	expect(href).not.toBe("https://t.me/DunnesVoucherBot");
	if (!href) expect(meta.some((tag) => "http-equiv" in tag)).toBe(false);
});
