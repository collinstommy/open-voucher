import { useState } from "react";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminTarget } from "@/hooks/useAdminTarget";
import { getRegionDisplayName } from "@open-voucher/backend/src/lib/miniAppContent";

interface AdminAppProps {
	children: React.ReactNode;
}

function deploymentLabel(environment: "development" | "production") {
	return environment === "development" ? "Development" : "Production";
}

export function AdminApp({ children }: AdminAppProps) {
	const { isValid, isLoading, login } = useAdminAuth();
	const { target } = useAdminTarget();
	const [password, setPassword] = useState("");
	const [error, setError] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const targetLabel = `${getRegionDisplayName(target.region)} · ${deploymentLabel(target.environment)}`;

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setError("");
		setIsSubmitting(true);

		try {
			await login(password);
			setPassword("");
		} catch {
			setError("Invalid password");
		} finally {
			setIsSubmitting(false);
		}
	};

	if (isLoading) {
		return (
			<div className="admin-shell">
				<div className="gate">
					<p className="muted">Loading...</p>
				</div>
			</div>
		);
	}

	if (!isValid) {
		return (
			<div className="admin-shell">
				<div className="gate">
					<div className="gate-card">
						<h1>Admin login</h1>
						<p className="muted">{targetLabel}</p>
						<form onSubmit={handleSubmit}>
							<input
								className="input"
								type="password"
								placeholder="Password"
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								disabled={isSubmitting}
							/>
							<button
								type="submit"
								className="btn btn-gold"
								disabled={isSubmitting}
							>
								{isSubmitting ? "Logging in..." : "Log in"}
							</button>
							{error && <p className="warn">{error}</p>}
						</form>
					</div>
				</div>
			</div>
		);
	}

	return <>{children}</>;
}
