import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit", "nodemailer"],
  outputFileTracingIncludes: {
    "/api/reports/revenue/pdf": ["./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf"],
    "/api/tickets/*/pdf": ["./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf"],
  },
  turbopack: {
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
        condition: {
          path: "**/public/icons/**",
        },
      },
    },
  },
  experimental: {
    serverActions: {
      allowedOrigins: [
        "localhost:3000",
        "https://0tkw7nxr-3000.eun1.devtunnels.ms",
      ],
    },
  },
};

export default nextConfig;
