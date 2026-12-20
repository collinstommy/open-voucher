import { Link } from "@tanstack/react-router";
import { TicketPercent } from "lucide-react";
import "./market-day.css";

export default function LandingNav() {
	return (
		<div className="md-wrap md-header">
			<Link to="/" className="md-brand">
				<TicketPercent aria-hidden="true" />
				Open Vouchers
			</Link>
			<nav className="md-nav" aria-label="Public website">
				<a href="/#guide">How it works</a>
				<a href="/#faqs">FAQs</a>
			</nav>
		</div>
	);
}
