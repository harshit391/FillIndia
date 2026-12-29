import type { MetadataRoute } from "next";

/** Lets phones install FillIndia to the home screen with its own icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FillIndia",
    short_name: "FillIndia",
    description: "Colour in the map of India as you complete 407 short trips.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0f766e",
    icons: [
      { src: "/brand/fillindia-mark.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/brand/fillindia-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
