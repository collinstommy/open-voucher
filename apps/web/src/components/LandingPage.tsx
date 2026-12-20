import { Link } from "@tanstack/react-router";
import LandingNav from "@/components/LandingNav";
import { DISCORD_URL } from "@/lib/openDiscordLink";
import { communities, voucherValues } from "@/lib/publicWebsite";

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

const questions = [
	[
		"Which community should I join?",
		"Choose Ireland for euro vouchers or Northern Ireland for sterling vouchers. If you shop in both, you can join both. Coins and vouchers can’t move between them.",
	],
	[
		"Is it free to swap?",
		"Yes. Both Telegram communities are free to join. Coins are points you earn by sharing vouchers. You can’t buy or sell them.",
	],
	[
		"Why can a smaller voucher cost more coins?",
		"More people can use a €5 or £5 voucher because the minimum spend is lower. That’s why sharing one earns you more coins in either community.",
	],
	[
		"Can I share a voucher from the Dunnes app?",
		"Yes. Send a screenshot from the app or your email, or a photo of a paper voucher. Once you share it, don’t use it yourself.",
	],
	[
		"What if a voucher has already been used?",
		"Report it as already used in Telegram. You can get a replacement if one is available, or have your coins refunded.",
	],
	[
		"Can I share a voucher that expires today?",
		"Yes. Share it before 9pm local time to earn coins and give someone time to use it.",
	],
	[
		"Are there daily limits?",
		"You can upload up to 10 vouchers and claim up to 5 in 24 hours. You can report up to 2 vouchers a day.",
	],
];

export default function LandingPage() {
	return (
		<div className="ov-page">
			<LandingNav />
			<main className="ov-wrap">
				<header className="ov-hero">
					<div>
						<h1>
							Swap your
							<br />
							<strong>Dunnes vouchers</strong>
						</h1>
						<p>
							Got a voucher you won’t use? Share it to earn coins, then use them
							to get a voucher for your next shop.
						</p>
					</div>
					<section aria-labelledby="communities">
						<h2 id="communities">Where do you shop?</h2>
						{communities.map(({ name, region, currency, routes }) => (
							<a
								key={region}
								className="ov-ticket"
								href={routes.telegram}
								aria-label={`${name} (${currency.symbol}) · Open in Telegram`}
							>
								<span aria-hidden="true">{currency.symbol}</span>
								<div>
									{name}
									<small>Open in Telegram</small>
								</div>
							</a>
						))}
						<p>Each community has its own vouchers and coin balance.</p>
					</section>
				</header>
				<LandingGuide />
			</main>
			<Footer />
		</div>
	);
}

export function LandingGuide() {
	return (
		<>
			<section id="guide" className="ov-section">
				<h2>How it works</h2>
				<ol className="ov-steps">
					{steps.map(([title, body]) => (
						<li key={title}>
							<h3>{title}</h3>
							<p>{body}</p>
						</li>
					))}
				</ol>
			</section>
			<section className="ov-section ov-coins">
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
			<section id="faqs" className="ov-section ov-faq">
				<h2>Frequently asked questions</h2>
				<div>
					{questions.map(([question, answer]) => (
						<details key={question}>
							<summary>{question}</summary>
							<p>{answer}</p>
						</details>
					))}
				</div>
			</section>
		</>
	);
}

export function Footer() {
	return (
		<footer className="ov-footer">
			<div className="ov-wrap">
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
