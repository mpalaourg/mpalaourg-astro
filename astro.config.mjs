// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  site: 'https://mpalaourg.dev',
  output: 'server',
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => !page.includes('api/') && !/\/(?:el\/)?chat\/?$/.test(new URL(page).pathname),
      i18n: {
        defaultLocale: 'en',
        locales: {
          en: 'en-US',
          el: 'el-GR',
        },
      },
    }),
  ],

  vite: {
    plugins: [tailwindcss()],
    // Prepare the lazy chat module's dependencies before the first launcher click.
    optimizeDeps: {
      include: ['fflate', 'mdast-util-from-markdown', 'micromark-extension-math', 'mdast-util-math'],
    },
  },

  adapter: cloudflare(),
});
