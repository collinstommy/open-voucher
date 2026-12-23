import { createFileRoute } from "@tanstack/react-router";
import { telegramRedirect } from "@/components/TelegramRedirect";

export const Route = createFileRoute("/telegram_/ni")(telegramRedirect("ni"));
