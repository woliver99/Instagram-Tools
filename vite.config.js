import { defineConfig } from "vite";
import monkey from "vite-plugin-monkey";

export default defineConfig({
  plugins: [
    monkey({
      entry: "src/main.js",
      userscript: {
        name: "Instagram Tools",
        version: "2.0.0",
        description:
          "Manage Instagram followers and bulk-clean interaction history.",
        match: ["https://www.instagram.com/*"],
        grant: "none",
      },
      build: {
        fileName: "instagram-tools.user.js",
        autoGrant: false,
      },
    }),
  ],
});
