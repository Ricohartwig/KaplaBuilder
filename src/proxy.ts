import { NextResponse, type NextRequest } from 'next/server';
import { isLang, LANG_COOKIE, preferredLang } from '@/lang/types';

/**
 * Jede Seite gibt es fertig gezeichnet in beiden Sprachen unter `/de` und `/en`. Die Adresse bleibt für alle
 * gleich, damit ein geteilter Link beim Empfänger in dessen Sprache aufgeht.
 */
export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const [, first = '', ...rest] = url.pathname.split('/');
  if (isLang(first)) {
    // `/en` ist ein Link, der die Sprache gleich mitbringt.
    url.pathname = `/${rest.join('/')}`;
    const response = NextResponse.redirect(url);
    response.cookies.set(LANG_COOKIE, first, { path: '/', maxAge: 31_536_000, sameSite: 'lax' });
    return response;
  }
  const chosen = request.cookies.get(LANG_COOKIE)?.value;
  const lang = isLang(chosen) ? chosen : preferredLang(request.headers.get('accept-language'));
  url.pathname = `/${lang}${url.pathname === '/' ? '' : url.pathname}`;
  const response = NextResponse.rewrite(url);
  response.headers.set('Vary', 'Accept-Language, Cookie');
  return response;
}

export const config = { matcher: ['/', '/bauen', '/konto', '/zusammen', '/de/:path*', '/en/:path*'] };
