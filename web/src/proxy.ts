import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, heard, isLang } from "@/lib/say";

/** Every page is kept ready in the two languages, at /pt and /en. Here the reader gets the right one under the plain address, before anything is drawn:
 * the language that was chosen before or, the first time, the one of the browser. */
export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone(), [first, ...more] = url.pathname.split("/").filter(Boolean), kept = request.cookies.get(COOKIE)?.value;
  const lang = isLang(first) ? first : isLang(kept) ? kept : heard(request.headers.get("accept-language")), lost = isLang(first) ? more.length > 0 : first !== undefined;
  url.pathname = lost ? `/${lang}/lost` : `/${lang}`;
  // What is already there goes on by itself: sent again, it would come back here for ever.
  if (url.pathname === request.nextUrl.pathname) return NextResponse.next();
  return NextResponse.rewrite(url, lost ? { status: 404 } : undefined);
}
export const config = { matcher: ["/((?!api/|_next/|data/|icon\\.svg|opengraph-image\\.jpg).*)"] };
