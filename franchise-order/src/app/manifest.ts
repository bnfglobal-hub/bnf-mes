import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BNF ORDER",
    short_name: "BNF ORDER",
    description: "BNF ORDER — 가맹점 발주 (㈜비엔에프글로벌)",
    start_url: "/app",
    display: "standalone",
    background_color: "#f5f1ed",
    theme_color: "#d94f1e",
    lang: "ko",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
