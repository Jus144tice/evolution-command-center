/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The experiment metadata lives outside the app dir; nothing special needed,
  // server code reads it directly via the Node fs/child_process APIs.
};

export default nextConfig;
