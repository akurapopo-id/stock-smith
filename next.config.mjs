/** @type {import('next').NextConfig} */
const nextConfig = {
  // Aplikasi desktop memakai folder build sendiri agar tidak bentrok dengan `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  serverExternalPackages: ['@napi-rs/canvas', 'sharp', 'ssh2-sftp-client', 'ssh2', 'esbuild', '@remotion/bundler', '@remotion/renderer'],
  devIndicators: false,
};
export default nextConfig;
