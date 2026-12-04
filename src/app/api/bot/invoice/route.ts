import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedBot } from "@/lib/bot-auth";
import { buatDraftInvoiceBot } from "@/lib/documents/bot-invoice-run";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/bot/invoice — bot WA membuat/memperbarui DRAFT invoice dari quotation (keputusan Hermes
 * t_386b9db7 §2b). Nomor DRAF-…; nomor resmi + pengiriman menunggu persetujuan owner.
 */
export async function POST(req: NextRequest) {
	if (!isAuthorizedBot(req))
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	try {
		const json = await req.json().catch(() => null);
		const res = await buatDraftInvoiceBot(createAdminClient(), json);
		return NextResponse.json(res.body, { status: res.status });
	} catch (e) {
		console.error("[api/bot/invoice]", e);
		return NextResponse.json(
			{ error: e instanceof Error ? e.message : "Gagal membuat invoice" },
			{ status: 500 },
		);
	}
}
