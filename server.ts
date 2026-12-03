import { createServer as createViteServer } from "vite";
import express from "express";
import path from "path";
import fs from "fs";
import { createApiApp } from "./server/app";

async function startServer() {
  const app = createApiApp();
  const PORT = 3000;

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, { index: false }));

    app.use((req, res) => {
      const indexPath = path.join(distPath, "index.html");
      if (fs.existsSync(indexPath)) {
        let html = fs.readFileSync(indexPath, "utf-8");

        const envScript = `<script>
      window.process = window.process || { env: {} };
      window.process.env = window.process.env || {};
      window.process.env.IS_DEV = ${JSON.stringify(process.env.NODE_ENV !== "production")};
    </script>`;

        const placeholderRegex = /<!-- ENV_VARIABLES_START -->[\s\S]*<!-- ENV_VARIABLES_END -->/;
        if (placeholderRegex.test(html)) {
          html = html.replace(placeholderRegex, envScript);
        } else {
          html = html.replace("</head>", `${envScript}</head>`);
        }

        res.send(html);
      } else {
        res.status(404).send("Not found. Did you run npm run build?");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
