import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path) => readFileSync(join(__dirname, path), 'utf8');

const respond = (
  statusCode,
  contentType,
  body,
  extra = {},
) => ({
  statusCode,
  headers: {
    'content-type': contentType,
    'cache-control': contentType.startsWith('text/html')
      ? 'no-cache'
      : 'public, max-age=300',
    ...extra,
  },
  body,
});

export const handler = async (event) => {
  const method = event.requestContext?.http?.method ?? 'GET';
  const path = event.rawPath ?? '/';

  if (method !== 'GET' && method !== 'HEAD') {
    return respond(405, 'application/json; charset=utf-8', JSON.stringify({ error: 'read-only' }));
  }

  try {
    if (path === '/' || path === '') {
      return respond(200, 'text/html; charset=utf-8', read('static/index.html'));
    }

    if (path === '/app.js') {
      return respond(200, 'application/javascript; charset=utf-8', read('app.js'), {
        'access-control-allow-origin': '*',
      });
    }
  } catch (error) {
    return respond(
      500,
      'application/json; charset=utf-8',
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
    );
  }

  return respond(404, 'application/json; charset=utf-8', JSON.stringify({ error: `no route for ${path}` }));
};
