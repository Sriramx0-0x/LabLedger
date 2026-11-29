import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // the lab PC / phones open the dev server by LAN address
  allowedDevOrigins: ["10.20.190.163", "localhost"],
  experimental: {
    serverActions: { bodySizeLimit: "8mb" },
  },
};

export default nextConfig;
