import type { NextRequest } from 'next/server';
import { timingSafeEqual } from 'node:crypto';

const requests = {
  static: 0,
  pages: 0,
};

const secretsEqual = (provided: string | null, expected: string | undefined): boolean => {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
};

const unauthorized = () => new Response('Unauthorized', {
  status: 401,
  headers: { 'WWW-Authenticate': 'Basic' },
});

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/metrics')) {
    if (!secretsEqual(request.headers.get('Authorization'), process.env.METRICS_PASSWORD)) {
      // Proper 401 instead of Response.error(): the client sees a real
      // HTTP status and the Basic challenge instead of a network error.
      return unauthorized();
    }

    const responseString = [
      '# HELP http_requests Number of all HTTP requests',
      '# TYPE http_requests gauge',
      `http_requests ${requests.pages + requests.static}`,

      '# HELP http_requests_static Number of static requests',
      '# TYPE http_requests_static gauge',
      `http_requests_static ${requests.static}`,

      '# HELP http_requests_pages Number of pages requests',
      '# TYPE http_requests_pages gauge',
      `http_requests_pages ${requests.pages}`,
    ].join('\n');

    const response = new Response(responseString);
    response.headers.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');

    requests.static = 0;
    requests.pages = 0;

    return response;
  }

  if (pathname.startsWith('/_next/static')) {
    requests.static += 1;
  } else {
    requests.pages += 1;
  }
}

export const config = {
  matcher: '/:path*',
}
