// NI-08: ten dev-only landing page studies at /?variant=1 through 10.
import { getRouteApi } from "@tanstack/react-router";
import {
	ArrowRight,
	ArrowUpRight,
	ChevronLeft,
	ChevronRight,
	Send,
	TicketPercent,
	ShoppingBasket,
	Repeat2,
	ReceiptText,
	Camera,
	Coins,
} from "lucide-react";
import { useEffect, useState } from "react";
import { communities, voucherValues } from "@/lib/publicWebsite";
import { Footer, LandingGuide } from "./LandingPage";
import "./landing-prototype.css";

const route = getRouteApi("/");
const description =
	"Share a voucher you won’t use. Earn coins to claim one for your next shop.";

function Regions({ prompt = "Where do you shop?" }: { prompt?: string }) {
	return (
		<section className="regions" aria-label="Telegram communities">
			{prompt && <h2>{prompt}</h2>}
			<div className="choices">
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
			className="groceries"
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

function Market() {
	return (
		<>
			<div className="intro">
				<h1>
					Swap your
					<br />
					Dunnes vouchers.
				</h1>
				<p>{description}</p>
				<Regions prompt="Join on Telegram" />
			</div>
			<Groceries />
		</>
	);
}
function Swiss() {
	return (
		<>
			<h1>
				Dunnes
				<br />
				voucher swap<span>.</span>
			</h1>
			<p>{description}</p>
			<Regions prompt="Choose your community" />
		</>
	);
}
function Messenger() {
	return (
		<>
			<div className="chat">
				<div>
					<Send size={20} /> Open Vouchers
				</div>
				<p>I’ve got a spare voucher.</p>
				<p>Send me a photo of it.</p>
				<p>
					<Camera /> Voucher uploaded
				</p>
				<p>
					<Coins /> You’ve earned 10 coins!
				</p>
			</div>
			<div>
				<h1>Swap Dunnes vouchers in Telegram.</h1>
				<p>
					Send your spare vouchers to the bot and use the coins you earn on your
					next shop.
				</p>
				<Regions />
			</div>
		</>
	);
}
function Club() {
	return (
		<>
			<div className="seal">
				<ShoppingBasket />
				OV
			</div>
			<h1>
				The Dunnes
				<br />
				voucher club
			</h1>
			<p>{description}</p>
			<Regions prompt="Pick your local Telegram community" />
		</>
	);
}
function Receipt() {
	return (
		<>
			<div>
				<h1>
					Keep the savings.
					<br />
					Pass on the voucher.
				</h1>
				<p>Swap spare Dunnes vouchers with other shoppers on Telegram.</p>
			</div>
			<div className="slip">
				<ReceiptText />
				<h3>OPEN VOUCHERS</h3>
				<div>
					SHARE A VOUCHER <b>+10 COINS</b>
				</div>
				<div>
					CLAIM ANOTHER <b>−10 COINS</b>
				</div>
				<small>Example: €10 / £10 voucher</small>
				<Regions />
				<div className="barcode" />
			</div>
		</>
	);
}
function Pocket() {
	return (
		<>
			<h1>Where do you shop?</h1>
			<p>Choose your Telegram community to swap Dunnes vouchers.</p>
			<Regions prompt="" />
			<a className="jump" href="#guide">
				How does swapping work? <ArrowRight />
			</a>
		</>
	);
}
function Poster() {
	return (
		<>
			<div className="posterTop">
				<h1>
					Spare Dunnes
					<br />
					voucher?
				</h1>
				<Groceries />
			</div>
			<div className="posterBottom">
				<p>{description}</p>
				<Regions prompt="" />
			</div>
		</>
	);
}
function Departure() {
	return (
		<>
			<div className="boardTitle">
				<h1>Voucher exchange</h1>
				<p>Share and claim Dunnes vouchers on Telegram.</p>
			</div>
			<Regions prompt="Select destination" />
			<div className="ticker">
				<Repeat2 /> Share vouchers <ArrowRight /> Earn coins <ArrowRight />{" "}
				Claim vouchers
			</div>
		</>
	);
}
function Journal() {
	return (
		<>
			<div className="cover" aria-hidden="true">
				<div>
					€<small>IRELAND</small>
				</div>
				<div>
					£<small>NORTHERN IRELAND</small>
				</div>
			</div>
			<div>
				<h1>One less voucher going to waste.</h1>
				<p>
					Give your spare Dunnes voucher to another shopper. Get coins to claim
					one when you need it.
				</p>
				<Regions />
			</div>
		</>
	);
}
function Calculator() {
	const [selected, setSelected] = useState(1);
	return (
		<>
			<h1>What’s your Dunnes voucher worth?</h1>
			<div className="calculator">
				<section>
					<h2>Choose a voucher</h2>
					<div>
						{voucherValues.map(({ label }, i) => (
							<button
								type="button"
								key={label}
								aria-pressed={selected === i}
								onClick={() => setSelected(i)}
							>
								{label}
							</button>
						))}
					</div>
					<output>
						<Coins /> Earn {voucherValues[selected].earn} coins
					</output>
					<p>
						Send it to your Telegram bot and spend the coins on another voucher.
					</p>
				</section>
				<Regions />
			</div>
		</>
	);
}

const designs = [
	{ title: "Market day", style: "market", Hero: Market },
	{ title: "Swiss type", style: "swiss", Hero: Swiss },
	{ title: "Messenger", style: "messenger", Hero: Messenger },
	{ title: "The club", style: "club", Hero: Club },
	{ title: "Till receipt", style: "receipt", Hero: Receipt },
	{ title: "Pocket wallet", style: "pocket", Hero: Pocket },
	{ title: "Shop poster", style: "poster", Hero: Poster },
	{ title: "Departure board", style: "departure", Hero: Departure },
	{ title: "Sunday journal", style: "journal", Hero: Journal },
	{ title: "Coin calculator", style: "calc", Hero: Calculator },
];

function PrototypeSwitcher({ index }: { index: number }) {
	const navigate = route.useNavigate();
	function choose(next: number) {
		const variant = ((next + designs.length) % designs.length) + 1;
		void navigate({
			search: (prev) => ({ ...prev, variant }),
			replace: true,
			resetScroll: true,
		});
	}
	useEffect(() => {
		function handle(event: KeyboardEvent) {
			if (
				event.altKey ||
				event.ctrlKey ||
				event.metaKey ||
				event.shiftKey ||
				(event.target instanceof HTMLElement &&
					(event.target.isContentEditable ||
						event.target.closest("input,textarea,select")))
			)
				return;
			if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
				event.preventDefault();
				choose(index + (event.key === "ArrowLeft" ? -1 : 1));
			}
		}
		window.addEventListener("keydown", handle);
		return () => window.removeEventListener("keydown", handle);
	});
	return (
		<nav className="design-switch" aria-label="Preview landing styles">
			<button
				type="button"
				aria-label="Previous style"
				onClick={() => choose(index - 1)}
			>
				<ChevronLeft />
			</button>
			<label>
				<span aria-live="polite">
					{index + 1} / 10 · {designs[index].title}
				</span>
				<select
					aria-label="Jump to style"
					value={index}
					onChange={(event) => choose(Number(event.target.value))}
				>
					{designs.map(({ title }, i) => (
						<option key={title} value={i}>
							{i + 1}. {title}
						</option>
					))}
				</select>
			</label>
			<button
				type="button"
				aria-label="Next style"
				onClick={() => choose(index + 1)}
			>
				<ChevronRight />
			</button>
		</nav>
	);
}

export default function LandingPrototype() {
	const { variant } = route.useSearch();
	const index =
		variant &&
		Number.isInteger(variant) &&
		variant >= 1 &&
		variant <= designs.length
			? variant - 1
			: 0;
	const { Hero, style } = designs[index];
	return (
		<div className={`ov-page study ${style}`}>
			<div className="mast">
				<header>
					<a href="#start">
						<TicketPercent />
						Open Vouchers
					</a>
					<nav>
						<a href="#guide">How it works</a>
						<a href="#faqs">FAQs</a>
					</nav>
				</header>
				<div className="stage" id="start">
					<Hero />
				</div>
			</div>
			<main className="ov-wrap">
				<LandingGuide />
			</main>
			<Footer />
			<PrototypeSwitcher index={index} />
		</div>
	);
}
