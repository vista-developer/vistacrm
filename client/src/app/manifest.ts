import type { MetadataRoute } from "next";

// A manifest holds literal colours (CSS variables do not work here): the light-theme
// background and primary from globals.css. iPhone and iPad need this to allow push.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vista Client Platform",
    short_name: "Vista",
    description: "CRM, client lifecycle and billing reminders",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1447e6",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
