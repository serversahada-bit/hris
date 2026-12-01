import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

// Cek cepat (tanpa DB): halaman dashboard tanpa cookie sesi yang sah langsung ke halaman login.
// Hak akses menu & status aktif dicek lengkap di lib/auth.ts oleh setiap halaman/action/route.
export function proxy(request: NextRequest) {
  let session = null;
  try {
    session = verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  } catch (error) {
    console.error("Cek sesi gagal:", error);
  }

  if (!session) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Semua halaman kecuali login ("/"), API (dicek di masing-masing route), dan file statis.
  matcher: ["/((?!api|_next/static|_next/image|favicon\\.ico|.*\\.[a-zA-Z0-9]+$).+)"],
};
