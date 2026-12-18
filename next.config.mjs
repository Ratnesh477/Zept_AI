/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  experimental: { instrumentationHook: true }, // starts the background-job worker when the server starts
  webpack: (config, { isServer }) => {
    if (isServer) config.externals.push({ 'node:sqlite': 'commonjs node:sqlite' });
    return config;
  },
};
