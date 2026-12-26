import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'path';
import {defineConfig, Plugin} from 'vite';

function portfolioEditorDevPlugin(): Plugin {
  return {
    name: 'portfolio-editor-dev-plugin',
    configureServer(server) {
      server.middlewares.use('/__editor/save-config', (req, res, next) => {
        if (req.method !== 'POST') return next();
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            const configPath = path.resolve(import.meta.dirname, 'src/config/portfolio.config.ts');
            const fileContent = `import { PortfolioConfig, PortfolioConfigSchema } from './schema';\n\nconst rawConfig: PortfolioConfig = ${JSON.stringify(
              parsed,
              null,
              2
            )};\n\nexport const defaultPortfolioConfig: PortfolioConfig = PortfolioConfigSchema.parse(rawConfig);\nexport default defaultPortfolioConfig;\n`;
            fs.writeFileSync(configPath, fileContent, 'utf8');
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: (err as Error).message }));
          }
        });
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), portfolioEditorDevPlugin()],
  };
});
