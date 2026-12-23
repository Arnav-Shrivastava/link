// A stand-in for the OpenAI API. Tests queue replies: a screen step, `{ say }` for an answer, or
// `{ call, input }` for a tool. no request leaves this computer.
import { createServer } from 'node:http';

export const TEST_KEY = 'test-key-not-real-0001';

export async function startMockOpenAi() {
  const requests = [];
  const replies = [];
  const server = createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const raw = Buffer.concat(chunks);
      const send = (status, body) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(body));
      };
      if (request.headers.authorization !== `Bearer ${TEST_KEY}`) {
        send(401, { error: { message: `Incorrect API key: ${request.headers.authorization}` } });
      } else if (request.url === '/v1/models') {
        send(200, { object: 'list', data: [{ id: 'gpt-6.1-terra', object: 'model' }] });
      } else if (request.url === '/v1/responses') {
        const body = JSON.parse(raw.toString('utf8'));
        requests.push(body);
        const next = replies.shift();
        if (!next) return send(500, { error: { message: 'No reply queued' } });
        const step = typeof next === 'function' ? next(body) : next;
        send(200, {
          id: `resp_${requests.length}`,
          status: 'completed',
          output: step.output ?? [
            step.say
              ? { type: 'message', content: [{ type: 'output_text', text: step.say }] }
              : {
                  type: 'function_call',
                  id: 'fc_1',
                  call_id: `call_${requests.length}`,
                  name: step.call ?? 'next_step',
                  arguments: JSON.stringify(step.call ? step.input : step),
                },
          ],
          usage: {
            input_tokens: 1000,
            input_tokens_details: { cached_tokens: 200, cache_write_tokens: 0 },
            output_tokens: 50,
            output_tokens_details: { reasoning_tokens: 0 },
            total_tokens: 1050,
          },
        });
      } else {
        send(404, { error: { message: 'Not found' } });
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/v1`,
    requests,
    replies,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
