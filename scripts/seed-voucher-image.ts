import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import type { SeedFixtureSpec } from "../packages/backend/src/devTooling/seedFixtures";

const DAY_MS = 86_400_000;
const VALID_FROM_DAYS_BEFORE_EXPIRY = 9;

const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

const WEEKDAYS = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
];

function dayUtc(daysFromNow: number): Date {
	return new Date(Date.now() + daysFromNow * DAY_MS);
}

// Same 22:59 UTC expiry convention as devSeed.ts dayAtUtc / storeVoucherFromOcr,
// so the printed "Expires ..." matches the stored row.
function expiryMs(fixture: SeedFixtureSpec): number {
	const day = dayUtc(fixture.expiryDaysFromNow);
	return Date.UTC(
		day.getUTCFullYear(),
		day.getUTCMonth(),
		day.getUTCDate(),
		22,
		59,
		0,
	);
}

function fmtDay(daysFromNow: number): string {
	const d = dayUtc(daysFromNow);
	return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

function groupBarcode(barcode: string): string {
	return /^\d{13}$/.test(barcode)
		? `${barcode.slice(0, 7)} ${barcode.slice(7, 11)} ${barcode.slice(11, 13)}`
		: barcode;
}

// Deliberately not a real EAN-13 encoding (won't scan): deterministic,
// visually plausible bars for the dev-only image.
function drawBarcode(
	ctx: SKRSContext2D,
	barcode: string,
	centerX: number,
	top: number,
	height: number,
): void {
	const unit = 3;
	let total = 0;
	const widths: number[][] = [];
	for (let i = 0; i < barcode.length; i++) {
		const d = barcode.charCodeAt(i) - 48;
		const barA = 1 + (d % 3);
		const gap = 1 + (d % 2);
		const barB = 1 + ((d >> 1) % 3);
		const tailGap = 2;
		widths.push([barA, gap, barB, tailGap]);
		total += (barA + gap + barB + tailGap) * unit;
	}

	let x = centerX - total / 2;
	ctx.fillStyle = "#000000";
	for (const [barA, gap, barB, tailGap] of widths) {
		ctx.fillRect(x, top, barA * unit, height);
		x += (barA + gap) * unit;
		ctx.fillRect(x, top, barB * unit, height);
		x += (barB + tailGap) * unit;
	}
}

export function drawSeedVoucher(fixture: SeedFixtureSpec): Buffer {
	const canvas = createCanvas(600, 540);
	const ctx = canvas.getContext("2d") as SKRSContext2D;
	const symbol = fixture.currency === "GBP" ? "£" : "€";

	ctx.fillStyle = "#e5e5e5";
	ctx.fillRect(0, 0, 600, 540);
	ctx.fillStyle = "#ffffff";
	ctx.beginPath();
	ctx.roundRect(20, 20, 560, 500, 24);
	ctx.fill();

	ctx.fillStyle = "#000000";
	ctx.textAlign = "left";
	ctx.font = "bold 30px sans-serif";
	ctx.fillText("DUNNES", 48, 72);
	ctx.font = "14px sans-serif";
	ctx.fillText("STORES", 48, 92);

	const expiry = expiryMs(fixture);

	ctx.textAlign = "center";
	ctx.font = "bold 46px sans-serif";
	ctx.fillText(
		`${symbol}${fixture.type} OFF ${symbol}${fixture.spend}`,
		300,
		175,
	);
	ctx.font = "bold 30px sans-serif";
	ctx.fillText(`Expires ${WEEKDAYS[new Date(expiry).getUTCDay()]}`, 300, 220);
	ctx.font = "24px sans-serif";
	ctx.fillText(
		`Valid ${fmtDay(fixture.expiryDaysFromNow - VALID_FROM_DAYS_BEFORE_EXPIRY)} - ${fmtDay(fixture.expiryDaysFromNow)}`,
		300,
		255,
	);
	ctx.fillStyle = "#888888";
	ctx.font = "20px sans-serif";
	ctx.fillText(
		`When you spend ${symbol}${fixture.spend} or more on Groceries.`,
		300,
		290,
	);

	drawBarcode(ctx, fixture.barcode, 300, 320, 90);

	ctx.fillStyle = "#000000";
	ctx.font = "28px sans-serif";
	ctx.fillText(groupBarcode(fixture.barcode), 300, 448);

	ctx.fillStyle = "#888888";
	ctx.font = "18px sans-serif";
	const terms = "Terms and conditions apply";
	ctx.fillText(terms, 300, 498);
	const termsWidth = ctx.measureText(terms).width;
	ctx.fillRect(300 - termsWidth / 2, 504, termsWidth, 1);

	return canvas.toBuffer("image/png");
}

export function buildSeedImagesForTarget(
	fixtures: readonly SeedFixtureSpec[],
): Record<string, string> {
	const images: Record<string, string> = {};
	for (const fixture of fixtures) {
		images[fixture.barcode] = drawSeedVoucher(fixture).toString("base64");
	}
	return images;
}
