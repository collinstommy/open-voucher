import { v } from "convex/values";
import dayjs from "dayjs";
import { firstMatchingBarcode, stripBarcodeSpaces } from "../src/lib/barcode";
import { applyCoinDelta } from "../src/lib/coinLedger";
import { resolveRuntimeDeployment } from "../src/lib/deploymentConfig";
import { callGeminiApi } from "../src/lib/gemini";
import {
	formatMoney,
	getRegionalHour,
	isEligibleOffer,
	type Region,
	REGIONAL_PROFILES,
	type RegionalProfile,
	type ResolvedDeployment,
} from "../src/lib/regionalConfig";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
	type ActionCtx,
	internalAction,
	internalMutation,
	type MutationCtx,
} from "./_generated/server";

// --- evals.ts ---
// Test configuration: image filename -> test date -> expected result
const TEST_CONFIG: Record<
	string,
	Record<
		string,
		{
			validFrom: string | undefined;
			expiry: string;
		}
	>
> = {
	"23dec-5jan.jpg": {
		"2025-12-22": { validFrom: "2025-12-23", expiry: "2026-01-05" },
		"2026-01-01": { validFrom: "2025-12-23", expiry: "2026-01-05" },
		"2026-01-03": { validFrom: "2025-12-23", expiry: "2026-01-05" },
		"2026-01-06": { validFrom: "2025-12-23", expiry: "2026-01-05" },
	},
	"29dec-7jan.jpg": {
		"2025-12-22": { validFrom: "2025-12-29", expiry: "2026-01-07" },
		"2025-12-29": { validFrom: "2025-12-29", expiry: "2026-01-07" },
		"2026-01-08": { validFrom: "2025-12-29", expiry: "2026-01-07" },
		"2026-01-20": { validFrom: "2025-12-29", expiry: "2026-01-07" },
	},
	"30Dec-8jan.jpg": {
		"2025-12-28": { validFrom: "2025-12-30", expiry: "2026-01-08" },
		"2025-12-30": { validFrom: "2025-12-30", expiry: "2026-01-08" },
		"2026-01-09": { validFrom: "2025-12-30", expiry: "2026-01-08" },
		"2026-01-20": { validFrom: "2025-12-30", expiry: "2026-01-08" },
	},
	"dec21-jan5.jpg": {
		"2025-12-20": { validFrom: "2025-12-21", expiry: "2026-01-05" },
		"2025-12-22": { validFrom: "2025-12-21", expiry: "2026-01-05" },
		"2026-01-06": { validFrom: "2025-12-21", expiry: "2026-01-05" },
	},
	"26jan-1feb.jpg": {
		"2025-01-25": { validFrom: "2025-01-26", expiry: "2025-02-01" },
		"2025-01-26": { validFrom: "2025-01-26", expiry: "2025-02-01" },
		"2025-02-02": { validFrom: "2025-01-26", expiry: "2025-02-01" },
	},
	"jan26-feb01.jpg": {
		"2025-01-25": { validFrom: "2025-01-26", expiry: "2025-02-01" },
		"2025-01-26": { validFrom: "2025-01-26", expiry: "2025-02-01" },
		"2025-02-02": { validFrom: "2025-01-26", expiry: "2025-02-01" },
	},
	"feb2nd-feb11th.jpg": {
		"2026-02-01": { validFrom: "2026-02-02", expiry: "2026-02-11" },
		"2026-02-02": { validFrom: "2026-02-02", expiry: "2026-02-11" },
		"2026-02-12": { validFrom: "2026-02-02", expiry: "2026-02-11" },
		"2026-02-25": { validFrom: "2026-02-02", expiry: "2026-02-11" },
	},
	"feb11-feb17.jpg": {
		"2026-02-10": { validFrom: "2026-02-11", expiry: "2026-02-17" },
		"2026-02-11": { validFrom: "2026-02-11", expiry: "2026-02-17" },
		"2026-08-18": { validFrom: "2026-02-11", expiry: "2026-02-17" },
	},
	"mar15-mar21.png": {
		"2026-03-14": { validFrom: "2026-03-15", expiry: "2026-03-21" },
		"2026-03-15": { validFrom: "2026-03-15", expiry: "2026-03-21" },
		"2026-03-22": { validFrom: "2026-03-15", expiry: "2026-03-21" },
	},
	"mar23-mar-29-paper.png": {
		"2026-03-22": { validFrom: "2026-03-23", expiry: "2026-03-29" },
		"2026-03-23": { validFrom: "2026-03-23", expiry: "2026-03-29" },
		"2026-03-30": { validFrom: "2026-03-23", expiry: "2026-03-29" },
	},
	"threeplus-expire-mar-31.png": {
		"2026-03-30": { validFrom: undefined, expiry: "2026-03-31" },
		"2026-03-31": { validFrom: undefined, expiry: "2026-03-31" },
		"2026-04-01": { validFrom: undefined, expiry: "2026-03-31" },
	},
	"apr23-may9": {
		"2026-05-09": { validFrom: "2026-04-23", expiry: "2026-05-09" },
	},
};

/**
 * Format ISO date (YYYY-MM-DD) to readable label
 * Example: "2025-12-22" → "Dec 22 2025"
 */
function formatDateLabel(dateStr: string): string {
	return dayjs(dateStr).format("MMM D YYYY");
}

type EvalResult = {
	filename: string;
	testDate: string;
	success: boolean;
	expectedValidFrom: string | undefined;
	expectedExpiry: string;
	actualValidFrom?: string;
	actualExpiry?: string;
	actualCurrency?: string;
	actualSpend?: number;
	actualRegionRestriction?: string;
	error?: string;
};

type EvalsResponse = {
	overallSuccess: boolean;
	passed: number;
	total: number;
	results: EvalResult[];
};

type ImageInput = { filename: string; imageBase64?: string; imageUrl?: string };

async function getImageBase64(image: ImageInput): Promise<string> {
	if (image.imageBase64) return image.imageBase64;
	if (image.imageUrl) {
		const response = await fetch(image.imageUrl);
		if (!response.ok) {
			throw new Error(`Failed to fetch image: ${response.status}`);
		}
		const buffer = await response.arrayBuffer();
		return Buffer.from(buffer).toString("base64");
	}
	throw new Error("No image data provided");
}

export const runOcrEvalsInternal = internalAction({
	args: {
		images: v.optional(
			v.array(
				v.union(
					v.object({
						filename: v.string(),
						imageBase64: v.string(),
					}),
					v.object({
						filename: v.string(),
						imageUrl: v.string(),
					}),
				),
			),
		),
		useOpenRouter: v.optional(v.boolean()),
	},
	handler: async (ctx, args): Promise<EvalsResponse> => {
		const images = args.images || [];
		const useOpenRouter = args.useOpenRouter ?? false;

		// Note: Images must be provided via frontend (web UI sends base64 data)
		// CLI support removed - only web UI is supported
		if (images.length === 0) {
			throw new Error("Images must be provided from frontend");
		}
		const results: EvalResult[] = [];

		for (const imageData of images) {
			const imageConfig = TEST_CONFIG[imageData.filename];
			if (!imageConfig) {
				results.push({
					filename: imageData.filename,
					testDate: "unknown",
					success: false,
					expectedValidFrom: "",
					expectedExpiry: "",
					error: "Unknown image filename",
				});
				continue;
			}

			const imageBase64 = await getImageBase64(imageData);

			// Run each test case defined in the config
			for (const [dateStr, expected] of Object.entries(imageConfig)) {
				const testDateLabel = formatDateLabel(dateStr);

				try {
					const ocrResult = await ctx.runAction(
						internal.ocr.extractFromBase64,
						{
							imageBase64: imageBase64,
							currentDate: dateStr,
							useOpenRouter,
						},
					);

					const success =
						ocrResult.validFrom === expected.validFrom &&
						ocrResult.expiryDate === expected.expiry;

					results.push({
						filename: imageData.filename,
						testDate: testDateLabel,
						success,
						expectedValidFrom: expected.validFrom,
						expectedExpiry: expected.expiry,
						actualValidFrom: ocrResult.validFrom,
						actualExpiry: ocrResult.expiryDate,
						actualCurrency: ocrResult.currency,
						actualSpend: ocrResult.spend,
						actualRegionRestriction: ocrResult.regionRestriction,
					});
				} catch (error) {
					results.push({
						filename: imageData.filename,
						testDate: testDateLabel,
						success: false,
						expectedValidFrom: expected.validFrom,
						expectedExpiry: expected.expiry,
						error: error instanceof Error ? error.message : String(error),
					});
				}
			}
		}

		const passedTests = results.filter((r) => r.success).length;
		const totalTests = results.length;

		return {
			overallSuccess: passedTests === totalTests,
			passed: passedTests,
			total: totalTests,
			results,
		};
	},
});

type SingleEvalResult = {
	filename: string;
	testDate: string;
	testDateRaw: string;
	success: boolean;
	expectedValidFrom: string | undefined;
	expectedExpiry: string;
	actualValidFrom?: string;
	actualExpiry?: string;
	actualCurrency?: string;
	actualSpend?: number;
	actualRegionRestriction?: string;
	error?: string;
};

type ImageEvalResults = {
	filename: string;
	results: SingleEvalResult[];
};

export const runImageOcrEval = internalAction({
	args: {
		filename: v.string(),
		imageBase64: v.string(),
		useOpenRouter: v.optional(v.boolean()),
	},
	handler: async (ctx, args): Promise<ImageEvalResults> => {
		const { filename, imageBase64, useOpenRouter } = args;

		const imageConfig = TEST_CONFIG[filename];
		if (!imageConfig) {
			throw new Error(`Unknown image filename: ${filename}`);
		}

		const testDates = Object.keys(imageConfig);

		const results = await Promise.all(
			testDates.map(async (testDate) => {
				const expected = imageConfig[testDate];

				try {
					const ocrResult = await ctx.runAction(
						internal.ocr.extractFromBase64,
						{
							imageBase64,
							currentDate: testDate,
							useOpenRouter,
						},
					);

					const success =
						ocrResult.validFrom === expected.validFrom &&
						ocrResult.expiryDate === expected.expiry;

					return {
						filename,
						testDate: formatDateLabel(testDate),
						testDateRaw: testDate,
						success,
						expectedValidFrom: expected.validFrom,
						expectedExpiry: expected.expiry,
						actualValidFrom: ocrResult.validFrom,
						actualExpiry: ocrResult.expiryDate,
						actualCurrency: ocrResult.currency,
						actualSpend: ocrResult.spend,
						actualRegionRestriction: ocrResult.regionRestriction,
					} as SingleEvalResult;
				} catch (error) {
					return {
						filename,
						testDate: formatDateLabel(testDate),
						testDateRaw: testDate,
						success: false,
						expectedValidFrom: expected.validFrom,
						expectedExpiry: expected.expiry,
						error: error instanceof Error ? error.message : String(error),
					} as SingleEvalResult;
				}
			}),
		);

		return { filename, results };
	},
});

// --- extract.ts ---
type ObservedCurrency = "EUR" | "GBP" | "UNKNOWN";
type ObservedRegionRestriction = "IE" | "NI" | "NONE" | "UNKNOWN";

type ExtractedData = {
	type: number | string | null;
	spend?: number | string | null;
	currency?: string | null;
	regionRestriction?: string | null;
	validFromDay?: number | null;
	validFromMonth?: number | null;
	expiryDay?: number | null;
	expiryMonth?: number | null;
	expiryYear?: number | null;
	barcode?: string | null;
	isThreePlus?: boolean | null;
};

type ExtractedVoucher = {
	type: number;
	spend: number | undefined;
	currency: ObservedCurrency;
	regionRestriction: ObservedRegionRestriction;
	validFrom: string | undefined;
	expiryDate: string | undefined;
	barcode: string | undefined;
	isThreePlus: boolean;
	rawResponse: string;
};

type ParsedDates = {
	validFrom: string | undefined;
	expiryDate: string | undefined;
};

function normalizeObservedCurrency(value: unknown): ObservedCurrency {
	if (typeof value !== "string") return "UNKNOWN";
	const normalized = value.trim().toUpperCase();
	if (!normalized) return "UNKNOWN";
	if (
		["EUR", "EURO", "EUROS"].includes(normalized) ||
		normalized.includes("€")
	) {
		return "EUR";
	}
	if (
		["GBP", "POUND", "POUNDS", "STERLING"].includes(normalized) ||
		normalized.includes("£")
	) {
		return "GBP";
	}
	return "UNKNOWN";
}

function parseObservedSpend(value: unknown): number | undefined {
	if (typeof value === "number") {
		return Number.isFinite(value) && value > 0 ? value : undefined;
	}
	if (typeof value === "string") {
		const trimmed = value.trim();
		if (!trimmed) return undefined;
		const numeric = Number(trimmed.replace(/^[£€]\s*/, "").replace(/,/g, ""));
		return Number.isFinite(numeric) && numeric > 0 ? numeric : undefined;
	}
	return undefined;
}

function normalizeObservedRegionRestriction(
	value: unknown,
): ObservedRegionRestriction {
	if (value === undefined || value === null) return "NONE";
	if (typeof value !== "string") return "UNKNOWN";
	const normalized = value
		.trim()
		.toUpperCase()
		.replace(/[_-]+/g, " ")
		.replace(/\s+/g, " ");
	if (!normalized) return "NONE";
	if (
		normalized === "NONE" ||
		normalized === "NO RESTRICTION" ||
		normalized === "NOT SPECIFIED"
	) {
		return "NONE";
	}
	if (
		["IE", "ROI", "IRELAND", "REPUBLIC OF IRELAND"].includes(normalized) ||
		normalized.includes("REPUBLIC OF IRELAND")
	) {
		return "IE";
	}
	if (
		["NI", "NORTHERN IRELAND", "UK", "UNITED KINGDOM", "GB"].includes(
			normalized,
		) ||
		normalized.includes("NORTHERN IRELAND")
	) {
		return "NI";
	}
	if (normalized === "UNKNOWN" || normalized === "UNCLEAR") return "UNKNOWN";
	return "UNKNOWN";
}

/**
 * Clean up Gemini response to extract valid JSON
 * Handles: markdown wrapping, conversational text, trailing text
 */
function cleanJsonResponse(text: string): string {
	let cleaned = text.trim();

	// Remove markdown code blocks
	cleaned = cleaned.replace(/^```(?:json)?\s*/i, "");
	cleaned = cleaned.replace(/```\s*$/i, "");

	// Extract JSON object - find first { and last }
	const start = cleaned.indexOf("{");
	const end = cleaned.lastIndexOf("}");

	if (start === -1 || end === -1 || end <= start) {
		throw new Error("No valid JSON object found in response");
	}

	return cleaned.slice(start, end + 1).trim();
}

/**
 * Parse raw extracted dates into actual dates
 * Uses extracted year if available, otherwise computes from test date
 */
function parseVoucherDates(
	extracted: ExtractedData,
	currentDate: string,
): ParsedDates {
	const validFromDay = Number(extracted.validFromDay);
	const validFromMonth = Number(extracted.validFromMonth);
	const expiryDay = Number(extracted.expiryDay);
	const expiryMonth = Number(extracted.expiryMonth);
	const extractedExpiryYear = Number(extracted.expiryYear);

	const hasValidFromFields =
		Number.isFinite(validFromDay) &&
		validFromDay > 0 &&
		Number.isFinite(validFromMonth) &&
		validFromMonth > 0;

	const hasExpiryFields =
		Number.isFinite(expiryDay) &&
		expiryDay > 0 &&
		Number.isFinite(expiryMonth) &&
		expiryMonth > 0;

	if (!hasValidFromFields && !hasExpiryFields) {
		return { validFrom: undefined, expiryDate: undefined };
	}

	const testDate = dayjs(currentDate);
	const testYear = testDate.year();
	const testMonth = testDate.month() + 1; // dayjs months are 0-indexed

	// Compute the year for validFrom and expiry based on test date context
	let validFromYear = testYear;
	let expiryYear =
		Number.isFinite(extractedExpiryYear) && extractedExpiryYear > 0
			? extractedExpiryYear
			: testYear;

	if (hasValidFromFields && hasExpiryFields) {
		const computedYears = computeYears(
			validFromMonth,
			expiryMonth,
			testYear,
			testMonth,
			numberOrUndefined(extractedExpiryYear),
		);
		validFromYear = computedYears.validFromYear;
		expiryYear = computedYears.expiryYear;
	}

	// Build dates
	const validFrom = hasValidFromFields
		? dayjs()
				.year(validFromYear)
				.month(validFromMonth - 1)
				.date(validFromDay)
				.startOf("day")
				.format("YYYY-MM-DD")
		: undefined;

	const expiryDate = hasExpiryFields
		? dayjs()
				.year(expiryYear)
				.month(expiryMonth - 1)
				.date(expiryDay)
				.startOf("day")
				.format("YYYY-MM-DD")
		: undefined;

	return { validFrom, expiryDate };
}

function numberOrUndefined(value: number): number | undefined {
	return Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * Compute years for validFrom and expiry dates
 *
 * Logic:
 * - If extracted expiryYear is provided, use it
 * - For year-crossing vouchers (e.g., Dec-Jan), determine appropriate years:
 *   - If validFromMonth > testMonth: validFrom is in previous year (testYear - 1)
 *   - Otherwise: validFrom is in testYear
 *   - Expiry is always validFromYear or validFromYear + 1 for year-crossing
 */
function computeYears(
	validFromMonth: number,
	expiryMonth: number,
	testYear: number,
	testMonth: number,
	extractedExpiryYear?: number,
): { validFromYear: number; expiryYear: number } {
	// If extracted year provided, derive validFromYear from it
	if (extractedExpiryYear) {
		const crossesYearBoundary = expiryMonth < validFromMonth;
		const validFromYear = crossesYearBoundary
			? extractedExpiryYear - 1
			: extractedExpiryYear;
		return { validFromYear, expiryYear: extractedExpiryYear };
	}

	// Determine validFrom year based on test date context
	const crossesYearBoundary =
		!Number.isNaN(expiryMonth) &&
		!Number.isNaN(validFromMonth) &&
		expiryMonth < validFromMonth;

	if (crossesYearBoundary) {
		// For Dec-Jan vouchers: if test is Jan and validFrom is Dec, validFrom is in previous year
		const validFromYear = validFromMonth > testMonth ? testYear - 1 : testYear;
		return { validFromYear, expiryYear: validFromYear + 1 };
	}

	// Same year voucher
	return { validFromYear: testYear, expiryYear: testYear };
}

async function callApiForExtraction(
	imageBase64: string,
	prompt: string,
	useOpenRouter: boolean,
	geminiModel = "gemini-3.1-flash-lite",
): Promise<{ text: string; raw: string }> {
	if (useOpenRouter) {
		const openRouterApiKey = process.env.OPENROUTER_API_KEY;
		if (!openRouterApiKey) {
			throw new Error("OpenRouter API key not configured");
		}
		return callOpenRouterApi(imageBase64, prompt, openRouterApiKey);
	}

	const geminiApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
	if (!geminiApiKey) {
		throw new Error("Gemini API key not configured");
	}

	try {
		return await callGeminiApi(
			[
				{ text: prompt },
				{ inlineData: { mimeType: "image/jpeg", data: imageBase64 } },
			],
			geminiApiKey,
			geminiModel,
			{ temperature: 0, maxOutputTokens: 8192 },
		);
	} catch (geminiError) {
		console.warn("Gemini extraction failed, trying OpenRouter:", geminiError);
		const openRouterApiKey = process.env.OPENROUTER_API_KEY;
		if (!openRouterApiKey) {
			throw new Error("OpenRouter API key not configured and Gemini failed");
		}
		return callOpenRouterApi(imageBase64, prompt, openRouterApiKey);
	}
}

async function extractVoucherData(
	imageBase64: string,
	currentDate: string,
	profile: RegionalProfile,
	useOpenRouter = false,
): Promise<ExtractedVoucher> {
	const currentYear = new Date(currentDate).getFullYear();
	const prompt = buildPrompt(currentYear, profile);

	for (let attempt = 0; attempt < 2; attempt++) {
		let result: { text: string; raw: string };
		try {
			if (attempt === 0) {
				result = await callApiForExtraction(imageBase64, prompt, useOpenRouter);
			} else {
				// Retry with Gemini 3.1 Flash (more capable model) for a second attempt
				result = await callApiForExtraction(
					imageBase64,
					prompt,
					false,
					"gemini-3.1-flash",
				);
			}
		} catch (apiError) {
			if (attempt < 1) {
				console.warn(
					`API call failed (attempt ${attempt + 1}), retrying:`,
					apiError,
				);
				continue;
			}
			throw apiError;
		}

		try {
			const cleanedText = cleanJsonResponse(result.text);
			const normalizedText = cleanedText.replace(/(:\s*)0+(\d)/g, "$1$2");
			const extracted: ExtractedData = JSON.parse(normalizedText);
			const parsedType = Number(extracted.type);
			const type = Number.isFinite(parsedType) ? parsedType : 0;
			const spend = parseObservedSpend(extracted.spend);
			const currency = normalizeObservedCurrency(extracted.currency);
			const regionRestriction = normalizeObservedRegionRestriction(
				extracted.regionRestriction,
			);

			console.log("Extracted (raw):", extracted);

			const { validFrom, expiryDate } = parseVoucherDates(
				extracted,
				currentDate,
			);

			// Retry if we got no useful data (type=0 or no expiry date)
			if (type === 0 || !expiryDate) {
				if (attempt < 1) {
					console.warn(
						`Attempt ${attempt + 1} returned no valid data (type=${type}, expiryDate=${expiryDate}), retrying with Gemini 2.5 Flash...`,
					);
					continue;
				}
			}

			console.log("Extracted (final):", {
				type,
				spend,
				currency,
				regionRestriction,
				validFrom,
				expiryDate,
				barcode: extracted.barcode,
			});

			return {
				type,
				spend,
				currency,
				regionRestriction,
				validFrom,
				expiryDate,
				barcode: extracted.barcode ?? undefined,
				isThreePlus: extracted.isThreePlus ?? false,
				rawResponse: result.raw,
			};
		} catch (parseError) {
			console.error(`JSON parse failed (attempt ${attempt + 1}):`, parseError);
			console.error("Raw AI text:", result.text);
			if (attempt < 1) {
				console.warn("Retrying with Gemini 2.5 Flash...");
				continue;
			}
			// All attempts exhausted — return type 0 so raw response
			// gets saved to failedUploads via storeVoucherFromOcr
			return {
				type: 0,
				spend: undefined,
				currency: "UNKNOWN",
				regionRestriction: "UNKNOWN",
				validFrom: undefined,
				expiryDate: undefined,
				barcode: undefined,
				isThreePlus: false,
				rawResponse: result.raw,
			};
		}
	}

	// Unreachable (the loop always returns or throws)
	return {
		type: 0,
		spend: undefined,
		currency: "UNKNOWN",
		regionRestriction: "UNKNOWN",
		validFrom: undefined,
		expiryDate: undefined,
		barcode: undefined,
		isThreePlus: false,
		rawResponse: "",
	};
}

function buildPrompt(currentYear: number, profile: RegionalProfile): string {
	const regionName = profile.region === "ni" ? "Northern Ireland" : "Ireland";
	const expectedOffers = profile.offers
		.map(
			(offer) =>
				`- ${profile.currency.symbol}${offer.discount} off ${profile.currency.symbol}${offer.threshold}`,
		)
		.join("\n");

	return `You are analyzing an image of a Dunnes Stores voucher for ${regionName}. The expected currency for this deployment is ${profile.currency.code} (${profile.currency.symbol}).

Expected offers for this deployment:
${expectedOffers}

Report what is actually printed on the voucher, even if the currency, regional wording or offer differs from the expected list above. Do NOT guess the currency or region from the barcode or any barcode prefix (for example, never assume a barcode starting with 27 identifies a region).

Three+ vouchers say "with Three+" or "Three+" and may have only an expiry date ("valid until X"). Never infer discount, spend, currency or region from the Three+ branding. Read each printed field independently.

The date on the voucher is relative to the voucher issue date of ${currentYear}.

The date format on the voucher can vary:
- "Valid 30 Dec - 5 Jan" (day month)
- "11/02/26 to 17/02/26" means day 11, month 02 (February), year 26 (DD/MM/YY format)
- "Valid from 11/02/26 to 17/02/26" means validFrom is day 11, month 2, and expiry is day 17, month 2
- "Valid until 31st March 2026" means ONLY an expiry date, no start date

Extract ONLY the day and month numbers from the voucher validity range:
1. **type**: The printed discount amount as digits (for example 5, 10, or 20). If the voucher says "SAVE £10" and "When you spend £50 or more", return "10". Report the printed discount even if the spend threshold is not in the expected list above. If the discount is unreadable or this is not a general spend discount voucher, return "0".
2. **spend**: The printed minimum spend threshold as a number (for example, "When you spend £50 or more" → 50). If there is no threshold or it is unreadable, return null.
3. **currency**: The currency printed on the voucher: "EUR" for euro/€ vouchers, "GBP" for sterling/£ vouchers. If the currency is missing or unreadable, return "UNKNOWN". Do not assume the expected currency.
4. **regionRestriction**: Any explicit printed regional restriction on the voucher or its footer: "IE" for Republic of Ireland/Ireland/ROI wording, "NI" for Northern Ireland (or UK wording that restricts the voucher to the UK), "NONE" if there is no explicit regional restriction, "UNKNOWN" if regional wording is present but unreadable.
5. **validFromDay**: Day of month for the START of validity range (e.g., "Valid 30 Dec - 5 Jan" → 30, "11/02/26" → 11). If there is no start date (e.g., "valid until X"), return null.
6. **validFromMonth**: Month number for the START of validity range (e.g., "Valid 30 Dec - 5 Jan" → 12, "11/02/26" → 2 for February). If there is no start date, return null.
7. **expiryDay**: Day of month for the END of validity range (e.g., "Valid 30 Dec - 5 Jan" → 5, "17/02/26" → 17, "valid until 31st March" → 31)
8. **expiryMonth**: Month number for the END of validity range (e.g., "Valid 30 Dec - 5 Jan" → 1, "17/02/26" → 2 for February, "valid until 31st March" → 3)
9. **expiryYear**: If the image shows a full date with year (e.g., "11/02/26"), extract the full year as 2026. Otherwise leave as null.
10. **barcode**: The number below the barcode. Never infer currency or region from the barcode.
11. **isThreePlus**: true if this is a Three+ voucher (says "Three+" or "with Three+"), false otherwise.

Return ONLY JSON:
{"type": "10", "spend": 50, "currency": "GBP", "regionRestriction": "NI", "validFromDay": 11, "validFromMonth": 2, "expiryDay": 17, "expiryMonth": 2, "expiryYear": 2026, "barcode": "1234567890", "isThreePlus": false}

If barcode is missing: null.
If type is unknown or invalid: "0".
If spend is missing or unknown: null.
If currency is missing or unknown: "UNKNOWN".
If regionRestriction is not explicit: "NONE".
If any date field is unknown: null.
If the voucher only has "valid until" with no start date: set validFromDay and validFromMonth to null.`;
}

async function callOpenRouterApi(
	imageBase64: string,
	prompt: string,
	apiKey: string,
): Promise<{ text: string; raw: string }> {
	const response = await fetch(
		"https://openrouter.ai/api/v1/chat/completions",
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${apiKey}`,
				"HTTP-Referer": "https://open-voucher.com",
				"X-Title": "Open Voucher",
			},
			body: JSON.stringify({
				model: "openai/gpt-5-mini",
				messages: [
					{
						role: "user",
						content: [
							{ type: "text", text: prompt },
							{
								type: "image_url",
								image_url: {
									url: `data:image/jpeg;base64,${imageBase64}`,
								},
							},
						],
					},
				],
				temperature: 0.0,
				max_tokens: 10000,
			}),
		},
	);

	if (!response.ok) {
		const error = await response.text();
		throw new Error(`OpenRouter API error: ${error}`);
	}

	const result = (await response.json()) as {
		choices?: Array<{ message?: { content?: string } }>;
	};
	const rawResponse = JSON.stringify(result);
	console.log("OpenRouter response:", rawResponse);

	const textContent = result.choices?.[0]?.message?.content;
	if (!textContent) {
		throw new Error("No text in OpenRouter response");
	}

	return { text: textContent, raw: rawResponse };
}

export const extractFromImage = internalAction({
	args: { imageStorageId: v.id("_storage") },
	handler: async (ctx, { imageStorageId }) => {
		const deployment = resolveRuntimeDeployment(process.env);
		const imageUrl = await ctx.storage.getUrl(imageStorageId);
		if (!imageUrl) {
			throw new Error("Could not get image URL");
		}

		const imageBase64 = await fetchImageAsBase64(imageUrl);
		const currentDate = new Date().toISOString().split("T")[0];
		return extractVoucherData(imageBase64, currentDate, deployment.profile);
	},
});

export const extractFromUrl = internalAction({
	args: {
		imageUrl: v.string(),
		currentDate: v.optional(v.string()),
		useOpenRouter: v.optional(v.boolean()),
	},
	handler: async (_ctx, { imageUrl, currentDate, useOpenRouter }) => {
		const deployment = resolveRuntimeDeployment(process.env);
		const imageBase64 = await fetchImageAsBase64(imageUrl);
		const dateToUse = currentDate ?? new Date().toISOString().split("T")[0];
		return extractVoucherData(
			imageBase64,
			dateToUse,
			deployment.profile,
			useOpenRouter ?? false,
		);
	},
});

export const extractFromBase64 = internalAction({
	args: {
		imageBase64: v.string(),
		currentDate: v.string(),
		useOpenRouter: v.optional(v.boolean()),
	},
	handler: async (_ctx, { imageBase64, currentDate, useOpenRouter }) => {
		const deployment = resolveRuntimeDeployment(process.env);
		return extractVoucherData(
			imageBase64,
			currentDate,
			deployment.profile,
			useOpenRouter ?? false,
		);
	},
});

async function fetchImageAsBase64(url: string): Promise<string> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`Failed to fetch image: ${response.status}`);
	}

	const arrayBuffer = await response.arrayBuffer();
	const uint8Array = new Uint8Array(arrayBuffer);

	let binary = "";
	for (let i = 0; i < uint8Array.length; i++) {
		binary += String.fromCharCode(uint8Array[i]);
	}
	return btoa(binary);
}

// --- process.ts ---
function usePlaceholderOcr(): boolean {
	return process.env.OCR_BYPASS === "1";
}

async function storePlaceholderVoucher(
	ctx: ActionCtx,
	userId: Id<"users">,
	imageStorageId: Id<"_storage">,
) {
	const { profile } = resolveRuntimeDeployment(process.env);
	const placeholderOffer =
		profile.offers.find((offer) => offer.discount === 10) ?? profile.offers[0];
	if (!placeholderOffer) {
		throw new Error("No offer configured for dev OCR bypass");
	}
	const result = await ctx.runMutation(internal.ocr.storeVoucherFromOcr, {
		userId,
		imageStorageId,
		type: String(placeholderOffer.discount),
		spend: placeholderOffer.threshold,
		currency: profile.currency.code,
		regionRestriction: profile.region === "ni" ? "NI" : "IE",
		expiryDate: dayjs().add(14, "day").format("YYYY-MM-DD"),
		barcode: `DEV-${imageStorageId}`,
		isThreePlus: false,
		rawResponse: "dev-ocr-bypass",
	});
	console.log(
		result.success
			? `Dev OCR bypass: voucher created ${result.voucherId}`
			: `Dev OCR bypass: voucher rejected ${result.reason}`,
	);
}

export const processVoucherImage = internalAction({
	args: {
		userId: v.id("users"),
		imageStorageId: v.id("_storage"),
	},
	handler: async (ctx, args) => {
		const { userId, imageStorageId } = args;

		// Dev bypass: only when explicitly enabled (OCR_BYPASS=1) on a development
		// deployment. Never key this off a missing API key alone — prod must fail
		// loudly instead of storing placeholder vouchers.
		if (usePlaceholderOcr()) {
			await storePlaceholderVoucher(ctx, userId, imageStorageId);
			return;
		}

		try {
			const extracted = await ctx.runAction(internal.ocr.extractFromImage, {
				imageStorageId,
			});

			const result = await ctx.runMutation(internal.ocr.storeVoucherFromOcr, {
				userId,
				imageStorageId,
				type: String(extracted.type),
				spend: extracted.spend,
				currency: extracted.currency,
				regionRestriction: extracted.regionRestriction,
				validFrom: extracted.validFrom || undefined,
				expiryDate: extracted.expiryDate || undefined,
				barcode: extracted.barcode || undefined,
				isThreePlus: extracted.isThreePlus,
				rawResponse: extracted.rawResponse,
			});

			if (result.success) {
				console.log(`Voucher created: ${result.voucherId}`);
			} else {
				console.log(`Voucher rejected: ${result.reason}`);
				// Error message is sent by storeVoucherFromOcr
			}
		} catch (error: any) {
			console.error("OCR system error:", { userId, imageStorageId, error });

			const errorMessage = error?.message || String(error);

			await ctx.runMutation(internal.ocr.recordSystemError, {
				userId,
				imageStorageId,
				errorMessage: errorMessage.substring(0, 1000),
			});

			const user = await ctx.runQuery(internal.users.getUserById, { userId });
			if (user) {
				await ctx.scheduler.runAfter(0, internal.telegram.sendMessageAction, {
					chatId: user.telegramChatId,
					text: "❌ <b>Voucher Processing Failed</b>\n\nWe encountered an error while processing your voucher. Please try again.",
				});
			}
		}
	},
});

// --- store.ts ---
type VoucherOcrFailureReason =
	| "EXPIRED"
	| "TOO_LATE_TODAY"
	| "COULD_NOT_READ_AMOUNT"
	| "COULD_NOT_READ_BARCODE"
	| "COULD_NOT_READ_EXPIRY_DATE"
	| "MISSING_CURRENCY"
	| "UNKNOWN_CURRENCY"
	| "CURRENCY_MISMATCH"
	| "REGION_UNREADABLE"
	| "REGION_CONFLICT"
	| "INVALID_TYPE"
	| "MISSING_SPEND"
	| "INVALID_OFFER"
	| "DUPLICATE_BARCODE"
	| "UNKNOWN_ERROR";

async function recordFailedUpload(
	ctx: MutationCtx,
	userId: Id<"users">,
	imageStorageId: Id<"_storage">,
	reason: VoucherOcrFailureReason,
	ocrData: {
		rawResponse: string;
		type?: string;
		spend?: number;
		currency?: string;
		regionRestriction?: string;
		barcode?: string;
		expiryDate?: string;
		validFrom?: string;
	},
) {
	await ctx.db.insert("failedUploads", {
		userId,
		imageStorageId,
		failureType: "validation",
		failureReason: reason,
		rawOcrResponse: ocrData.rawResponse,
		extractedType: ocrData.type,
		extractedCurrency: ocrData.currency,
		extractedSpend: ocrData.spend,
		extractedRegionRestriction: ocrData.regionRestriction,
		extractedBarcode: ocrData.barcode,
		extractedExpiryDate: ocrData.expiryDate,
		extractedValidFrom: ocrData.validFrom,
	});
}

export const storeVoucherFromOcr = internalMutation({
	args: {
		userId: v.id("users"),
		imageStorageId: v.id("_storage"),
		type: v.string(),
		spend: v.optional(v.number()),
		currency: v.optional(v.string()),
		regionRestriction: v.optional(v.string()),
		validFrom: v.optional(v.string()),
		expiryDate: v.optional(v.string()),
		barcode: v.optional(v.string()),
		isThreePlus: v.optional(v.boolean()),
		rawResponse: v.string(),
	},
	handler: async (ctx, args) => {
		const deployment = resolveRuntimeDeployment(process.env);
		const { profile } = deployment;
		const {
			userId,
			imageStorageId,
			type,
			spend,
			currency,
			regionRestriction: rawRegionRestriction,
			validFrom,
			expiryDate,
			barcode,
			rawResponse,
		} = args;

		const user = await ctx.db.get(userId);
		if (!user) {
			throw new Error("User not found");
		}

		const ocrData = {
			rawResponse,
			type,
			spend,
			currency,
			regionRestriction: rawRegionRestriction,
			barcode,
			expiryDate,
			validFrom,
		};

		const fail = async (
			reason: VoucherOcrFailureReason,
			options?: {
				expiryDate?: number;
				suggestOtherRegion?: Region;
				barcode?: string;
			},
		) => {
			await recordFailedUpload(ctx, userId, imageStorageId, reason, {
				...ocrData,
				barcode: options?.barcode ?? barcode,
			});
			await sendErrorMessage(ctx, user.telegramChatId, reason, {
				expiryDate: options?.expiryDate,
				deployment,
				suggestOtherRegion: options?.suggestOtherRegion,
			});
			return options?.expiryDate !== undefined
				? {
						success: false as const,
						reason,
						expiryDate: options.expiryDate,
					}
				: { success: false as const, reason };
		};

		// 1. Independently validate observed currency and regional wording against
		// the deployment's server configuration. Never infer either from barcode.
		const rawCurrency = typeof currency === "string" ? currency.trim() : "";
		const observedCurrency = normalizeObservedCurrency(currency);
		if (!rawCurrency) {
			return await fail("MISSING_CURRENCY");
		}
		if (observedCurrency === "UNKNOWN") {
			return await fail("UNKNOWN_CURRENCY");
		}

		const restriction =
			normalizeObservedRegionRestriction(rawRegionRestriction);
		if (restriction === "UNKNOWN") {
			return await fail("REGION_UNREADABLE");
		}
		const currencyRegion: Region = observedCurrency === "EUR" ? "ie" : "ni";
		const restrictionRegion: Region | null =
			restriction === "IE" ? "ie" : restriction === "NI" ? "ni" : null;
		if (restrictionRegion && restrictionRegion !== currencyRegion) {
			return await fail("REGION_CONFLICT");
		}
		if (observedCurrency !== profile.currency.code) {
			return await fail("CURRENCY_MISMATCH", {
				suggestOtherRegion: currencyRegion,
			});
		}

		// 2. Validate the exact discount/spend offer pair against server config.
		const isValidType = type === "5" || type === "10" || type === "20";
		if (!isValidType) {
			return await fail("INVALID_TYPE");
		}
		const observedSpend = parseObservedSpend(spend);
		if (observedSpend === undefined) {
			return await fail("MISSING_SPEND");
		}
		const discount = Number(type);
		if (!isEligibleOffer(profile, { discount, threshold: observedSpend })) {
			return await fail("INVALID_OFFER");
		}

		const oneYearAgo = Date.now() - 365 * 24 * 60 * 60 * 1000;
		const now = dayjs();

		// 3. Keep expiry validity, expiry and same-day cutoff checks.
		const hasExpiryDate =
			typeof expiryDate === "string" && expiryDate.trim() !== "";
		const dayjsExpiry = hasExpiryDate ? dayjs(expiryDate) : dayjs("invalid");
		const isExpiryDateValid =
			hasExpiryDate &&
			dayjsExpiry.isValid() &&
			dayjsExpiry.valueOf() > oneYearAgo;
		if (!isExpiryDateValid) {
			return await fail("COULD_NOT_READ_EXPIRY_DATE");
		}

		const isAlreadyExpired = dayjsExpiry.isBefore(now, "day");
		const regionalHour = getRegionalHour(profile, new Date());
		const isTooLateToday =
			dayjsExpiry.isSame(now, "day") &&
			regionalHour >= profile.time.sameDayCutoffHour;
		// Store at 22:59 UTC so it displays as the correct day in both UTC+0 and UTC+1
		const expiryDateMs = Date.UTC(
			dayjsExpiry.year(),
			dayjsExpiry.month(),
			dayjsExpiry.date(),
			22,
			59,
			0,
			0,
		);

		if (isAlreadyExpired) {
			return await fail("EXPIRED", { expiryDate: expiryDateMs });
		}
		if (isTooLateToday) {
			return await fail("TOO_LATE_TODAY", { expiryDate: expiryDateMs });
		}

		// Parse validFrom for later validation
		const dayjsValidFrom = dayjs(validFrom);
		const isValidFromValid =
			validFrom &&
			dayjsValidFrom.isValid() &&
			dayjsValidFrom.valueOf() > oneYearAgo;

		// 4. Keep barcode and duplicate checks.
		const barcodeNumber = barcode ? stripBarcodeSpaces(barcode) : "";
		if (!barcodeNumber) {
			return await fail("COULD_NOT_READ_BARCODE");
		}

		const existing = await firstMatchingBarcode(barcodeNumber, (key) =>
			ctx.db
				.query("vouchers")
				.withIndex("by_barcode", (q) => q.eq("barcodeNumber", key))
				.first(),
		);

		if (existing) {
			return await fail("DUPLICATE_BARCODE", { barcode: barcodeNumber });
		}

		const nowMs = Date.now();
		const voucherId = await ctx.db.insert("vouchers", {
			type,
			currency: observedCurrency,
			spend: observedSpend,
			status: "available",
			imageStorageId,
			uploaderId: userId,
			expiryDate: expiryDateMs,
			validFrom:
				validFrom && isValidFromValid
					? Date.UTC(
							dayjsValidFrom.year(),
							dayjsValidFrom.month(),
							dayjsValidFrom.date(),
							0,
							0,
							0,
							0,
						)
					: undefined,
			barcodeNumber,
			ocrRawResponse: rawResponse,
			createdAt: nowMs,
		});

		const reward = profile.coins.uploadRewards[type];
		const { newBalance } = await applyCoinDelta(ctx, {
			userId,
			delta: reward,
			type: "upload_reward",
			voucherId,
		});

		await ctx.db.patch(userId, {
			uploadCount: (user.uploadCount || 0) + 1,
		});

		await ctx.scheduler.runAfter(0, internal.telegram.sendMessageAction, {
			chatId: user.telegramChatId,
			text: `✅ <b>Voucher Accepted!</b>\n\nThanks for sharing a ${formatMoney(profile, Number(type))} voucher.\nCoins earned: +${reward}\nNew balance: ${newBalance}`,
		});

		console.log(
			`Voucher created: ${voucherId} (type=${type}, currency=${observedCurrency}, barcode=${barcodeNumber})`,
		);

		return { success: true as const, voucherId };
	},
});

function formatOfferSummary(profile: RegionalProfile): string {
	return profile.offers
		.map(
			(offer) =>
				`${formatMoney(profile, offer.discount)} off ${formatMoney(profile, offer.threshold)}`,
		)
		.join(", ");
}

function formatDiscountList(profile: RegionalProfile): string {
	const discounts = Array.from(
		new Set(profile.offers.map((offer) => offer.discount)),
	).sort((a, b) => a - b);
	const labels = discounts.map((discount) => formatMoney(profile, discount));
	if (labels.length <= 1) return labels.join("");
	if (labels.length === 2) return `${labels[0]} or ${labels[1]}`;
	return `${labels.slice(0, -1).join(", ")}, or ${labels[labels.length - 1]}`;
}

function describeCurrency(profile: RegionalProfile): string {
	return profile.currency.code === "EUR" ? "euro (€)" : "sterling (£)";
}

async function sendErrorMessage(
	ctx: any,
	chatId: string | number,
	reason: VoucherOcrFailureReason,
	options: {
		deployment: ResolvedDeployment;
		expiryDate?: number;
		suggestOtherRegion?: Region;
	},
) {
	const { deployment, expiryDate } = options;
	const { profile } = deployment;
	let message = "❌ <b>Voucher Processing Failed</b>\n\n";

	switch (reason) {
		case "COULD_NOT_READ_AMOUNT":
			message += `We couldn't determine the voucher amount. Please make sure the value is clear in the photo.`;
			break;
		case "COULD_NOT_READ_EXPIRY_DATE":
			message += `We couldn't determine the expiry date. Please make sure it's clear in the photo.`;
			break;
		case "COULD_NOT_READ_BARCODE":
			message += `We couldn't read the barcode. Please ensure it's fully visible and clear.`;
			break;
		case "MISSING_CURRENCY":
		case "UNKNOWN_CURRENCY":
			message += `We couldn't determine whether this voucher is in ${describeCurrency(profile)} or another currency. Please upload a clear photo showing the printed currency symbol.`;
			break;
		case "CURRENCY_MISMATCH": {
			message += `This voucher is not in the currency accepted by this bot. This bot only accepts ${describeCurrency(profile)} vouchers.`;
			if (options.suggestOtherRegion) {
				const otherProfile = REGIONAL_PROFILES[options.suggestOtherRegion];
				const otherBotHandle = otherProfile.botHandles[deployment.environment];
				const otherBotLabel =
					otherProfile.region === "ni" ? "Northern Ireland bot" : "Irish bot";
				const otherCurrency = describeCurrency(otherProfile);
				message += otherBotHandle
					? ` Please upload it to the ${otherBotLabel} for ${otherCurrency} vouchers: @${otherBotHandle}.`
					: ` Please upload it to the ${otherBotLabel} for ${otherCurrency} vouchers.`;
			}
			break;
		}
		case "REGION_UNREADABLE":
			message +=
				"We couldn't read the regional wording on this voucher. Please upload a clear photo showing the full voucher.";
			break;
		case "REGION_CONFLICT":
			message +=
				"The currency and regional wording on this voucher conflict. Please upload a clear photo of the full voucher.";
			break;
		case "EXPIRED": {
			const dateStr = expiryDate
				? dayjs(expiryDate).format("DD-MM-YYYY")
				: "unknown";
			message += `This voucher expired on ${dateStr}.`;
			break;
		}
		case "TOO_LATE_TODAY": {
			const todayDateStr = expiryDate
				? dayjs(expiryDate).format("DD-MM-YYYY")
				: "today";
			message += `This voucher expires ${todayDateStr}, but it's after ${profile.time.sameDayCutoffHour - 12} PM. Vouchers expiring today can only be uploaded before ${profile.time.sameDayCutoffHour - 12} PM.`;
			break;
		}
		case "INVALID_TYPE":
			message += `This voucher does not appear to be a valid ${formatDiscountList(profile)} Dunnes voucher. We only accept these specific general spend vouchers.`;
			break;
		case "MISSING_SPEND":
			message += `We couldn't determine the qualifying spend amount. This bot accepts: ${formatOfferSummary(profile)}.`;
			break;
		case "INVALID_OFFER":
			message += `This voucher offer is not accepted by this bot. Accepted offers: ${formatOfferSummary(profile)}.`;
			break;
		case "DUPLICATE_BARCODE":
			message +=
				"This voucher has already been uploaded by someone. Each voucher can only be uploaded once.";
			break;
		default:
			message +=
				"We encountered an unknown error while processing your voucher. Please try again.";
	}

	await ctx.scheduler.runAfter(0, internal.telegram.sendMessageAction, {
		chatId,
		text: message,
	});
}

export const recordSystemError = internalMutation({
	args: {
		userId: v.id("users"),
		imageStorageId: v.id("_storage"),
		errorMessage: v.string(),
	},
	handler: async (ctx, args) => {
		await ctx.db.insert("failedUploads", {
			userId: args.userId,
			imageStorageId: args.imageStorageId,
			failureType: "system",
			failureReason: "SYSTEM_ERROR",
			errorMessage: args.errorMessage,
		});
	},
});
