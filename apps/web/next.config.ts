import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: [
    '@10k-soat/api-client',
    '@10k-soat/contracts',
    '@10k-soat/design-tokens',
    '@10k-soat/domain',
  ],
};

export default nextConfig;
