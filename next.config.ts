import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    resolveAlias: {
      "@point-of-sale/webserial-receipt-printer":
        "./node_modules/@point-of-sale/webserial-receipt-printer/dist/webserial-receipt-printer.esm.js",
      "@point-of-sale/webusb-receipt-printer":
        "./node_modules/@point-of-sale/webusb-receipt-printer/dist/webusb-receipt-printer.esm.js",
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
