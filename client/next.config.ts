import type { NextConfig } from "next";

const rawEnvApiUrl = process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_BETTER_AUTH_URL;
const apiUrl = (
  process.env.NODE_ENV === 'production' && (!rawEnvApiUrl || rawEnvApiUrl.includes('localhost'))
    ? 'https://api.coolstaffagency.com'
    : rawEnvApiUrl || 'http://localhost:4000'
).replace(/\/$/, '');

const nextConfig: NextConfig = {
  output: 'standalone',
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
    ],
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${apiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
