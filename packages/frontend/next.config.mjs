const apiOrigin = (() => {
  try {
    return process.env.NEXT_PUBLIC_EPDS_API ? new URL(process.env.NEXT_PUBLIC_EPDS_API).origin : "";
  } catch {
    return "";
  }
})();

const pissykakaOrigin = (() => {
  try {
    return process.env.NEXT_PUBLIC_PISSYKAKA_API ? new URL(process.env.NEXT_PUBLIC_PISSYKAKA_API).origin : "";
  } catch {
    return "";
  }
})();

const connectSrc = ["'self'", apiOrigin, pissykakaOrigin].filter(Boolean).join(" ");
const imgSrc = ["'self'", "data:", "blob:", "https:", "http:"].join(" ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  skipProxyUrlNormalize: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              `img-src ${imgSrc}`,
              "media-src 'self' https: http:",
              `connect-src ${connectSrc}`,
              "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/',
        destination: '/feed',
        permanent: true,
      },
    ];
  },
  // NOTE: no `images` config on purpose — every <img> in the app is a raw
  // tag with loading="lazy"/decoding="async" (media URLs are dynamic backend
  // hosts and the API exposes no intrinsic dimensions, so the image optimizer
  // has nothing useful to do here). Revisit together with next/image if the
  // media API starts returning width/height.
};

export default nextConfig;
