import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hay un package-lock.json en ../ (fuera del repo); sin esto Turbopack lo toma como raíz.
  turbopack: { root: __dirname },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
