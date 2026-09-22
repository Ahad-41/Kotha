import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kotha - AI Speech Enhancement",
    short_name: "Kotha",
    description: "Real-time AI speech enhancement and noise removal",
    start_url: "/",
    display: "standalone",
    background_color: "#050303",
    theme_color: "#780F20",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icon-1024.png",
        sizes: "1024x1024",
        type: "image/png",
      },
    ],
  };
}
