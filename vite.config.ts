import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { TanStackRouterVite } from '@tanstack/router-plugin/vite';
import fs from 'node:fs';
import path from 'path';

import login from './api/login';
import logout from './api/logout';
import me from './api/me';
import relay from './api/relay';
import student from './api/student';
import students from './api/students';

type Handler = (request: Request) => Promise<Response>;

// The share-image functions pull in the image renderer, so load them on first use.
const lazy =
  (load: () => Promise<{ default?: Handler; GET?: Handler }>): Handler =>
  async (request) => {
    const module = await load();
    // Node.js-runtime functions export GET; edge functions export a default handler.
    return (module.GET ?? module.default!)(request);
  };

const API_ROUTES: Record<string, Handler> = {
  '/api/login': login,
  '/api/logout': logout,
  '/api/me': me,
  '/api/relay': relay,
  '/api/student': student,
  '/api/students': students,
  '/api/stats': lazy(() => import('./api/stats')),
  '/api/og': lazy(() => import('./api/og')),
  '/api/card': lazy(() => import('./api/card')),
  '/api/share': lazy(() => import('./api/share')),
  '/api/health': lazy(() => import('./api/health')),
  '/api/cache': lazy(() => import('./api/cache')),
  '/api/sync-sheet': lazy(() => import('./api/sync-sheet')),
  '/api/team': lazy(() => import('./api/team')),
  '/api/delivery': lazy(() => import('./api/delivery')),
  '/api/assessments': lazy(() => import('./api/assessments')),
  '/api/notifications': lazy(() => import('./api/notifications')),
  '/api/issues': lazy(() => import('./api/issues')),
  '/api/placements': lazy(() => import('./api/placements')),
  '/api/timeline': lazy(() => import('./api/timeline')),
  '/api/prime': lazy(() => import('./api/prime')),
  '/api/push': lazy(() => import('./api/push')),
  '/api/ask': lazy(() => import('./api/ask')),
  '/api/student-form': lazy(() => import('./api/student-form')),
  '/api/auth/methods': lazy(() => import('./api/auth/methods')),
  '/api/auth/otp': lazy(() => import('./api/auth/otp')),
  '/api/auth/google-callback': lazy(() => import('./api/auth/google-callback')),
  '/api/auth/google': lazy(() => import('./api/auth/google')),
};

// In production Vercel serves the files in api/ as Edge Functions. Locally there is no
// Vercel, so mount the same handlers on the Vite dev and preview servers.
function toRequest(req: Connect.IncomingMessage, body?: Buffer) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
  }
  return new Request(`http://${req.headers.host ?? 'localhost'}${req.originalUrl ?? req.url}`, {
    method: req.method,
    headers,
    body: req.method !== 'GET' && req.method !== 'HEAD' && body ? new Uint8Array(body) : undefined,
  });
}

async function send(res: import('http').ServerResponse, response: Response) {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(Buffer.from(await response.arrayBuffer()));
}

function apiPlugin(): Plugin {
  const mount = (middlewares: Connect.Server) => {
    for (const [route, handler] of Object.entries(API_ROUTES)) {
      middlewares.use(route, async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);

        let response: Response;
        try {
          response = await handler(toRequest(req, Buffer.concat(chunks)));
        } catch (error) {
          console.error(`[${route}]`, error);
          response = new Response(String(error), { status: 500 });
        }
        await send(res, response);
      });
    }
  };

  return {
    name: 'sunstone-api',
    configureServer: (server) => mount(server.middlewares),
    configurePreviewServer: (server) => mount(server.middlewares),
  };
}

// Link-preview crawlers need absolute URLs. SITE_URL wins; otherwise use the production
// domain Vercel provides at build time, so previews work without any configuration.
function siteUrlPlugin(siteUrl: string): Plugin {
  return {
    name: 'sunstone-site-url',
    transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', siteUrl),
  };
}

/**
 * Converge pages for converge.* addresses (converge.localhost in development), as
 * vercel.json does in production: page requests get converge.html instead of index.html.
 */
function convergePagePlugin(): Plugin {
  return {
    name: 'converge-page',
    configureServer: (server) => {
      server.middlewares.use((req, _res, next) => {
        const host = req.headers.host ?? '';
        const page = (req.headers.accept ?? '').includes('text/html');
        if (
          /converge/i.test(host) &&
          page &&
          !/^\/(api|src|@|node_modules)\//.test(req.url ?? '')
        ) {
          req.url = '/converge.html';
        }
        next();
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // The api/ handlers read process.env, as they do on Vercel; feed them .env.local in dev.
  const env = loadEnv(mode, process.cwd(), [
    'SHEET_',
    'SITE_',
    'AUTH_',
    'DATABASE_',
    'CONVERGE_',
    'CRON_',
    'GOOGLE_',
    'RESEND_',
    'BREVO_',
    'MAILJET_',
    'EMAIL_',
    'STAFF_',
    'GROQ_',
    'CLOUDINARY_',
  ]);
  Object.assign(process.env, env);

  const vercelDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const siteUrl = (
    env.SITE_URL || (vercelDomain ? `https://${vercelDomain}` : 'http://localhost:3002')
  ).replace(/\/+$/, '');

  return {
    plugins: [
      TanStackRouterVite(),
      react(),
      tailwindcss(),
      apiPlugin(),
      siteUrlPlugin(siteUrl),
      convergePagePlugin(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      rollupOptions: {
        // Two sites: Vertex (index.html) and Converge (converge.html), see api/_app.ts.
        // Converge joins the build once its pages exist (src/converge/main.tsx).
        input: {
          main: path.resolve(__dirname, 'index.html'),
          ...(fs.existsSync(path.resolve(__dirname, 'src/converge/main.tsx'))
            ? { converge: path.resolve(__dirname, 'converge.html') }
            : {}),
        },
        output: {
          manualChunks: {
            'tanstack-vendor': ['@tanstack/react-router', '@tanstack/react-query'],
          },
        },
      },
    },
    server: {
      // InterviewCafe frontend owns 3000 and UpCurve 3001; Sunstone sits next to them.
      port: 3002,
      host: true,
    },
  };
});
