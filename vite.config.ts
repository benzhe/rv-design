import http from 'node:http';
import https from 'node:https';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const DEFAULT_DASHSCOPE_WS = 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime';

function attachQwenRealtimeProxy(httpServer: http.Server | null) {
  if (!httpServer) return;

  httpServer.on('upgrade', (req: IncomingMessage, clientSocket: Duplex, head: Buffer) => {
    const rawUrl = req.url ?? '';
    if (!rawUrl.startsWith('/api/qwen-realtime')) {
      return;
    }

    try {
      const parsed = new URL(rawUrl, 'http://localhost');
      const apiKey = parsed.searchParams.get('apiKey')?.trim() || '';
      const model = parsed.searchParams.get('model')?.trim() || 'qwen-audio-3.1-realtime-plus';
      const endpoint = parsed.searchParams.get('endpoint')?.trim() || DEFAULT_DASHSCOPE_WS;
      const workspace = parsed.searchParams.get('workspace')?.trim() || '';

      if (!apiKey) {
        clientSocket.write('HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\n\r\nMissing API Key');
        clientSocket.destroy();
        return;
      }

      let upstreamUrl: URL;
      try {
        upstreamUrl = new URL(endpoint);
      } catch {
        clientSocket.write('HTTP/1.1 400 Bad Request\r\nContent-Type: text/plain\r\n\r\nInvalid endpoint URL');
        clientSocket.destroy();
        return;
      }

      if (upstreamUrl.protocol !== 'wss:' && upstreamUrl.protocol !== 'ws:') {
        clientSocket.write('HTTP/1.1 400 Bad Request\r\nContent-Type: text/plain\r\n\r\nEndpoint must use ws:// or wss://');
        clientSocket.destroy();
        return;
      }

      if (model && !upstreamUrl.searchParams.has('model')) {
        upstreamUrl.searchParams.set('model', model);
      }

      const isSecure = upstreamUrl.protocol === 'wss:';
      const headers: Record<string, string> = {
        Host: upstreamUrl.host,
        Upgrade: 'websocket',
        Connection: 'Upgrade',
        Authorization: `Bearer ${apiKey}`,
        'User-Agent': 'VanCraft3D/1.0',
      };

      if (workspace) {
        headers['X-DashScope-WorkSpace'] = workspace;
      }

      const forwardHeaders = [
        'sec-websocket-key',
        'sec-websocket-version',
        'sec-websocket-protocol',
      ];
      for (const h of forwardHeaders) {
        const val = req.headers[h];
        if (typeof val === 'string' && val.length > 0) {
          headers[h] = val;
        }
      }

      const requestFn = isSecure ? https.request : http.request;
      const upstreamReq = requestFn({
        hostname: upstreamUrl.hostname,
        port: upstreamUrl.port ? Number(upstreamUrl.port) : isSecure ? 443 : 80,
        path: `${upstreamUrl.pathname}${upstreamUrl.search}`,
        method: 'GET',
        headers,
      });

      upstreamReq.on('upgrade', (upstreamRes, upstreamSocket, upstreamHead) => {
        const statusCode = upstreamRes.statusCode ?? 101;
        const statusMessage = upstreamRes.statusMessage ?? 'Switching Protocols';
        let responseHeaders = `HTTP/1.1 ${statusCode} ${statusMessage}\r\n`;
        for (const [key, value] of Object.entries(upstreamRes.headers)) {
          if (value === undefined) continue;
          if (Array.isArray(value)) {
            for (const v of value) {
              responseHeaders += `${key}: ${v}\r\n`;
            }
          } else {
            responseHeaders += `${key}: ${value}\r\n`;
          }
        }
        responseHeaders += '\r\n';

        clientSocket.write(responseHeaders);
        if (upstreamHead && upstreamHead.length > 0) {
          clientSocket.write(upstreamHead);
        }
        if (head && head.length > 0) {
          upstreamSocket.write(head);
        }

        upstreamSocket.pipe(clientSocket);
        clientSocket.pipe(upstreamSocket);

        const cleanup = () => {
          if (!clientSocket.destroyed) clientSocket.destroy();
          if (!upstreamSocket.destroyed) upstreamSocket.destroy();
        };

        clientSocket.on('error', cleanup);
        upstreamSocket.on('error', cleanup);
        clientSocket.on('close', cleanup);
        upstreamSocket.on('close', cleanup);
      });

      upstreamReq.on('response', (upstreamRes) => {
        const chunks: Buffer[] = [];
        upstreamRes.on('data', (chunk: Buffer) => chunks.push(chunk));
        upstreamRes.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          const status = upstreamRes.statusCode ?? 502;
          const msg = upstreamRes.statusMessage ?? 'Bad Gateway';
          console.error(`[qwen-realtime-proxy] Upstream HTTP ${status}: ${body}`);
          clientSocket.write(
            `HTTP/1.1 ${status} ${msg}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`
          );
          clientSocket.destroy();
        });
      });

      upstreamReq.on('error', (err) => {
        console.error('[qwen-realtime-proxy] Upstream connection error:', err.message);
        if (!clientSocket.destroyed) {
          clientSocket.write(
            `HTTP/1.1 502 Bad Gateway\r\nContent-Type: text/plain\r\n\r\n${err.message}`
          );
          clientSocket.destroy();
        }
      });

      upstreamReq.end();
    } catch (err) {
      console.error('[qwen-realtime-proxy] Unexpected error:', err);
      if (!clientSocket.destroyed) {
        clientSocket.destroy();
      }
    }
  });
}

function qwenRealtimeProxyPlugin(): Plugin {
  return {
    name: 'qwen-realtime-proxy',
    configureServer(server) {
      attachQwenRealtimeProxy(server.httpServer as http.Server | null);
    },
    configurePreviewServer(server) {
      attachQwenRealtimeProxy(server.httpServer as http.Server | null);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), qwenRealtimeProxyPlugin()],
});
