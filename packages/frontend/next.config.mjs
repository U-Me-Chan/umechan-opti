/** @type {import('next').NextConfig} */
const nextConfig = {
  skipProxyUrlNormalize: true,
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
