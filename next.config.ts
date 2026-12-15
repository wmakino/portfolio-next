import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  redirects: async () => [
    {
      source: "/:path*",
      has: [{ type: "host", value: "www.wmakino.com" }],
      destination: "https://wmakino.com/:path*",
      permanent: true,
    },
  ],
};

export default nextConfig;
