import { Link } from "@tanstack/react-router";
import "./landing.css";

export default function LandingNav() {
	return (
		<nav className="ov-wrap ov-nav" aria-label="Public website">
			<Link to="/" className="ov-brand">
				Open Vouchers
			</Link>
			<a href="/#faqs">FAQs</a>
		</nav>
	);
}
