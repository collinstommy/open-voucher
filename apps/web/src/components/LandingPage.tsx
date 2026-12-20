import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import LandingNav from "@/components/LandingNav";
import { LANDING_FAQ_ITEMS } from "@/lib/faqContent";
import { DISCORD_URL } from "@/lib/openDiscordLink";
import { communities, voucherValues } from "@/lib/publicWebsite";

const description =
	"Share a voucher you won’t use. Earn coins to claim one for your next shop.";

const steps = [
	[
		"Send a voucher",
		"Open your local Telegram bot and send a photo or screenshot. Make sure the full barcode is visible.",
	],
	[
		"Earn coins",
		"Once the bot accepts your voucher, someone else can use it. Keep the coins for a later shop.",
	],
	[
		"Claim a voucher",
		"Check what’s available in Telegram. Choose a voucher that suits your shop and show the barcode at the till.",
	],
];

function Regions({ prompt = "Where do you shop?" }: { prompt?: string }) {
	return (
		<section className="md-regions" aria-label="Telegram communities">
			{prompt && <h2>{prompt}</h2>}
			<div className="md-choices">
				{communities.map(({ name, currency, routes, region }) => (
					<a
						key={region}
						href={routes.telegram}
						aria-label={`${name} (${currency.symbol}) · Open in Telegram`}
					>
						<b>{currency.symbol}</b>
						<span>
							{name}
							<small>Open in Telegram</small>
						</span>
						<ArrowUpRight aria-hidden="true" />
					</a>
				))}
			</div>
			<p>Each community has its own vouchers and coin balance.</p>
		</section>
	);
}

function Groceries() {
	return (
		<svg
			className="md-groceries"
			viewBox="0 0 450 390"
			fill="none"
			stroke="currentColor"
			strokeWidth="4"
			strokeLinejoin="round"
			strokeLinecap="round"
			aria-hidden="true"
		>
			<ellipse cx="227" cy="351" rx="162" ry="17" fill="currentColor" />
			<g transform="rotate(-21 130 170)">
				<rect x="96" y="12" width="72" height="250" rx="36" fill="#ffb747" />
				<path d="M98 78q10-20 38-23M98 124q10-20 38-23M98 166q10-20 38-23" />
			</g>
			<path
				d="M228 183Q169 86 220 50Q254 32 258 92Q283 9 324 37Q362 65 298 123Q406 61 377 136Q365 168 228 183Z"
				fill="#b9acff"
			/>
			<path d="M251 181l61-116m-40 77 69-22" />
			<circle cx="191" cy="137" r="52" fill="#ff7757" />
			<path
				d="M191 99q0-24-20-39m18 28q-39 4-43-25 34-4 43 25"
				fill="currentColor"
			/>
			<path d="M91 158h266l-18 194H112z" fill="#fff" />
			<path d="M91 158h48l13 194h-40z" fill="#94b8ff" />
			<path
				d="M114 159l8 153 30 40m-30-40-10 40M191 190c0 100 105 100 105 0"
				strokeWidth="6"
			/>
			<path d="M223 293h2m42 0h2" strokeWidth="12" />
			<path d="M225 312q20 23 43-1" />
			<g transform="rotate(18 347 211)">
				<path
					d="M283 170h130v29q-20 10 0 22v31H283v-31q21-11 0-22z"
					fill="#ffdc50"
				/>
				<path d="M319 177v68" strokeDasharray="4 7" />
				<path d="M345 228l34-36" strokeWidth="7" />
				<circle cx="348" cy="197" r="6" />
				<circle cx="376" cy="224" r="6" />
			</g>
			<path d="M60 205v34m-17-17h34m298-179v28m-14-14h28M29 163l-15-6m25-10-6-12" />
		</svg>
	);
}

export default function LandingPage() {
	return (
		<div className="md-page">
			<header className="md-mast">
				<LandingNav />
				<div className="md-wrap md-stage" id="start">
					<div className="md-intro">
						<h1>
							Swap your
							<br />
							Dunnes vouchers.
						</h1>
						<p>{description}</p>
						<Regions prompt="Join on Telegram" />
					</div>
					<Groceries />
				</div>
			</header>
			<main className="md-main">
				<section id="guide" className="md-section">
					<h2>How it works</h2>
					<ol className="md-steps">
						{steps.map(([title, body]) => (
							<li key={title}>
								<h3>{title}</h3>
								<p>{body}</p>
							</li>
						))}
					</ol>
				</section>
				<section id="coins" className="md-section md-coins">
					<h2>What’s a voucher worth?</h2>
					<table>
						<thead>
							<tr>
								<th>Voucher</th>
								<th>Earn</th>
								<th>Spend</th>
							</tr>
						</thead>
						<tbody>
							{voucherValues.map(({ label, earn, spend }) => (
								<tr key={label}>
									<th scope="row">{label}</th>
									<td>{earn} coins</td>
									<td>{spend} coins</td>
								</tr>
							))}
						</tbody>
					</table>
				</section>
				<section id="faqs" className="md-section md-faq">
					<h2>Frequently asked questions</h2>
					<div>
						{LANDING_FAQ_ITEMS.map((faq) => (
							<details key={faq.id}>
								<summary>{faq.q}</summary>
								<div className="md-faq-answer">{faq.a}</div>
							</details>
						))}
					</div>
				</section>
			</main>
			<Footer />
		</div>
	);
}

export function Footer() {
	return (
		<footer className="md-footer">
			<div className="md-wrap">
				<nav aria-label="Community">
					<Link to="/updates">What’s new</Link>
					<a href={DISCORD_URL}>Join our Discord</a>
					<a href="https://buymeacoffee.com/openvouchers">Buy me a coffee</a>
				</nav>
				<p>
					Open Vouchers is an independent community. We’re not affiliated with
					Dunnes Stores.
				</p>
			</div>
		</footer>
	);
}
