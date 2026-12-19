import { describe, expect, test } from "vitest";
import {
	formatMoney,
	getRegionalHour,
	IE_PROFILE,
	isEligibleOffer,
	NI_PROFILE,
	REGIONAL_PROFILES,
	resolveDeployment,
} from "../../src/lib/regionalConfig";

describe("regional deployment resolver", () => {
	test("resolves IE and NI in development to their own profiles", () => {
		const ie = resolveDeployment({
			region: "ie",
			environment: "development",
		});
		const ni = resolveDeployment({
			region: "ni",
			environment: "development",
		});

		expect(ie.region).toBe("ie");
		expect(ie.environment).toBe("development");
		expect(ie.profile).toBe(IE_PROFILE);
		expect(ie.botHandle).toBeNull();
		expect(ie.miniAppPath).toBe("/app");

		expect(ni.region).toBe("ni");
		expect(ni.environment).toBe("development");
		expect(ni.profile).toBe(NI_PROFILE);
		expect(ni.botHandle).toBe("DunnesVoucherNIDevBot");
		expect(ni.miniAppPath).toBe("/ni/app");
		expect(ni.telegramPath).toBe("/telegram/ni");
	});

	test("formats the same face value in each regional currency", () => {
		const ie = resolveDeployment({
			region: "ie",
			environment: "development",
		});
		const ni = resolveDeployment({
			region: "ni",
			environment: "development",
		});

		expect(formatMoney(ie.profile, 10)).toBe("€10");
		expect(formatMoney(ni.profile, 10)).toBe("£10");
	});

	test("keeps legacy Irish settings working when REGION is absent", () => {
		const deployment = resolveDeployment({
			environment: "development",
		});

		expect(deployment.region).toBe("ie");
		expect(deployment.profile).toBe(IE_PROFILE);
		expect(formatMoney(deployment.profile, 10)).toBe("€10");
	});

	test("rejects an unknown region", () => {
		expect(() =>
			resolveDeployment({
				region: "gb",
				environment: "development",
			}),
		).toThrow(/Unknown region "gb"/);
	});

	test("never defaults an ambiguous target to production", () => {
		expect(() => resolveDeployment()).toThrow(/Missing deployment environment/);
	});

	test("rejects an unknown environment", () => {
		expect(() =>
			resolveDeployment({
				region: "ni",
				environment: "staging",
			}),
		).toThrow(/Unknown environment "staging"/);
	});

	test("requires explicit ni for an NI target", () => {
		expect(() =>
			resolveDeployment({
				environment: "development",
				target: {
					region: "ni",
					environment: "development",
				},
			}),
		).toThrow(/explicit REGION="ni"/);
	});

	test("rejects an NI target configured with IE settings", () => {
		expect(() =>
			resolveDeployment({
				region: "ie",
				environment: "development",
				target: {
					region: "ni",
					environment: "development",
				},
			}),
		).toThrow(/does not match the ni deployment target/);
	});

	test("rejects mismatched environment settings for a target", () => {
		expect(() =>
			resolveDeployment({
				region: "ie",
				environment: "production",
				target: {
					region: "ie",
					environment: "development",
				},
			}),
		).toThrow(/does not match the development deployment target/);
	});

	test("accepts matching explicit deployment settings", () => {
		const deployment = resolveDeployment({
			region: "ni",
			environment: "development",
			target: {
				region: "ni",
				environment: "development",
			},
		});

		expect(deployment.region).toBe("ni");
		expect(deployment.profile).toBe(REGIONAL_PROFILES.ni);
	});
});

describe("regional profiles", () => {
	test("keeps the existing Irish offer list", () => {
		expect(IE_PROFILE.offers).toEqual([
			{ discount: 5, threshold: 20 },
			{ discount: 5, threshold: 25 },
			{ discount: 10, threshold: 40 },
			{ discount: 10, threshold: 50 },
			{ discount: 20, threshold: 80 },
			{ discount: 20, threshold: 100 },
		]);
	});

	test("only enables the confirmed NI offer", () => {
		expect(NI_PROFILE.offers).toEqual([{ discount: 10, threshold: 50 }]);
		expect(NI_PROFILE.currency).toEqual({ code: "GBP", symbol: "£" });
		expect(NI_PROFILE.locale).toBe("en-GB");
	});

	test("keeps regional time rules with each profile", () => {
		expect(IE_PROFILE.time).toEqual({
			timeZone: "Europe/Dublin",
			sameDayCutoffHour: 21,
		});
		expect(NI_PROFILE.time).toEqual({
			timeZone: "Europe/London",
			sameDayCutoffHour: 21,
		});
		expect(
			getRegionalHour(IE_PROFILE, new Date("2026-06-01T12:00:00.000Z")),
		).toBe(13);
		expect(
			getRegionalHour(NI_PROFILE, new Date("2026-06-01T12:00:00.000Z")),
		).toBe(13);
	});

	test("keeps independent coin rules on both profiles", () => {
		expect(IE_PROFILE.coins).toEqual({
			uploadRewards: { "5": 15, "10": 10, "20": 5 },
			claimCosts: { "5": 15, "10": 10, "20": 5 },
		});
		expect(NI_PROFILE.coins).toEqual(IE_PROFILE.coins);
	});
});

describe("offer eligibility", () => {
	test("matches only the exact discount and threshold pair", () => {
		expect(isEligibleOffer(NI_PROFILE, { discount: 10, threshold: 50 })).toBe(
			true,
		);
		expect(isEligibleOffer(IE_PROFILE, { discount: 10, threshold: 50 })).toBe(
			true,
		);
	});

	test("rejects an unlisted threshold even when the discount is familiar", () => {
		expect(isEligibleOffer(NI_PROFILE, { discount: 10, threshold: 40 })).toBe(
			false,
		);
		expect(isEligibleOffer(NI_PROFILE, { discount: 10, threshold: 100 })).toBe(
			false,
		);
		expect(isEligibleOffer(IE_PROFILE, { discount: 10, threshold: 55 })).toBe(
			false,
		);
		expect(isEligibleOffer(IE_PROFILE, { discount: 5, threshold: 30 })).toBe(
			false,
		);
	});

	test("rejects unconfirmed sterling offers in NI", () => {
		expect(isEligibleOffer(NI_PROFILE, { discount: 5, threshold: 20 })).toBe(
			false,
		);
		expect(isEligibleOffer(NI_PROFILE, { discount: 5, threshold: 25 })).toBe(
			false,
		);
		expect(isEligibleOffer(NI_PROFILE, { discount: 20, threshold: 80 })).toBe(
			false,
		);
		expect(isEligibleOffer(NI_PROFILE, { discount: 20, threshold: 100 })).toBe(
			false,
		);
	});
});
