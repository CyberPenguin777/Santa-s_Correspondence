import { headers } from "next/headers";
import { ChristmasWorkbench } from "@/components/ChristmasWorkbench";
import { getRecentCartas } from "@/lib/cartasStore";
import type { Lang } from "@/lib/types";

export const dynamic = "force-dynamic";

function detectInitialLang(acceptLanguage: string | null): Lang {
  if (!acceptLanguage) return "es";
  const primary = acceptLanguage.split(",")[0]?.trim().toLowerCase() ?? "";
  return primary.startsWith("en") ? "en" : "es";
}

function parseInitialTab(raw: string | string[] | undefined): "home" | "mailbox" | "about" {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toLowerCase() ?? "";
  if (value === "buzon" || value === "mailbox") return "mailbox";
  if (value === "acerca-de" || value === "acerca" || value === "about") return "about";
  return "home";
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [initialCartas, headerStore, resolvedParams] = await Promise.all([
    getRecentCartas(5),
    headers(),
    searchParams,
  ]);
  const initialLang = detectInitialLang(headerStore.get("accept-language"));
  const initialTab = parseInitialTab(resolvedParams?.tab);
  return (
    <ChristmasWorkbench
      initialCartas={initialCartas}
      initialLang={initialLang}
      initialTab={initialTab}
    />
  );
}
