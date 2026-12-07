const DEFAULT_DASHSCOPE_WS = 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime';

interface Env {
  ASSETS: {
    fetch(request: Request | string): Promise<Response>;
  };
}

async function handleQwenRealtimeProxy(request: Request): Promise<Response> {
  const upgradeHeader = request.headers.get('Upgrade');
  if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
    return new Response('Expected Upgrade: websocket', { status: 426 });
  }

  const parsed = new URL(request.url);
  const apiKey = parsed.searchParams.get('apiKey')?.trim() || '';
  const model = parsed.searchParams.get('model')?.trim() || 'qwen-audio-3.1-realtime-plus';
  const endpoint = parsed.searchParams.get('endpoint')?.trim() || DEFAULT_DASHSCOPE_WS;
  const workspace = parsed.searchParams.get('workspace')?.trim() || '';

  if (!apiKey) {
    return new Response('Missing API Key', { status: 401 });
  }

  let upstreamUrl: URL;
  try {
    upstreamUrl = new URL(endpoint);
  } catch {
    return new Response('Invalid endpoint URL', { status: 400 });
  }

  if (upstreamUrl.protocol !== 'wss:' && upstreamUrl.protocol !== 'ws:') {
    return new Response('Endpoint must use ws:// or wss://', { status: 400 });
  }

  if (model && !upstreamUrl.searchParams.has('model')) {
    upstreamUrl.searchParams.set('model', model);
  }

  const fetchUrl = new URL(upstreamUrl.toString());
  fetchUrl.protocol = upstreamUrl.protocol === 'wss:' ? 'https:' : 'http:';

  const headers = new Headers({
    Upgrade: 'websocket',
    Authorization: `Bearer ${apiKey}`,
    'User-Agent': 'VanCraft3D/1.0',
  });

  if (workspace) {
    headers.set('X-DashScope-WorkSpace', workspace);
  }

  const wsProtocol = request.headers.get('sec-websocket-protocol');
  if (wsProtocol) {
    headers.set('sec-websocket-protocol', wsProtocol);
  }

  return fetch(fetchUrl.toString(), {
    method: 'GET',
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/qwen-realtime' || url.pathname.startsWith('/api/qwen-realtime/')) {
      return handleQwenRealtimeProxy(request);
    }

    return env.ASSETS.fetch(request);
  },
};
