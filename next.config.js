/** @type {import('next').NextConfig} */
const nextConfig = {
  // Docker 部署需要 standalone 输出模式
  output: 'standalone',
  // 启用响应压缩
  compress: true,
  experimental: {
    esmExternals: true,
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'source.unsplash.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'api.dicebear.com',
        pathname: '/**',
      },
    ],
  },
  // Only the gate build (scripts/gates/serve.mjs) sets this: bundle-budget reads the maps
  // to name the modules inside an oversized chunk. Deployed builds never ship source maps.
  productionBrowserSourceMaps: process.env.GATES_BUNDLE_SOURCEMAPS === '1',
  typescript: {
    // 生产构建时忽略 TypeScript 错误
    ignoreBuildErrors: true,
  },
  // 安全响应头
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // CSP 可根据需要配置
          // { key: 'Content-Security-Policy', value: "default-src 'self'" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
