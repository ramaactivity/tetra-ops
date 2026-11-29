import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
	return await updateSession(request);
}

export const config = {
	matcher: [
		/*
		 * Match all paths except:
		 * - _next/static (static files)
		 * - _next/image (image optimization)
		 * - favicon.ico, robots.txt, sitemap.xml
		 * - manifest.json, sw.js — Chrome fetches the manifest WITHOUT cookies,
		 *   so routing it through the auth gate 307s it to /login and Android
		 *   falls back to a plain shortcut instead of installing the PWA.
		 * - image and font asset extensions
		 */
		"/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.json|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|otf)$).*)",
	],
};
