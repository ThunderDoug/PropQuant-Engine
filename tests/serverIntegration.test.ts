import assert from 'node:assert/strict';
import { describe, it, after } from 'node:test';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../server.ts';
import type { CreateAppOptions } from '../server.ts';

/**
 * Ciclo F · Workstream A — testes de integração HTTP de nível real.
 *
 * Exercitam o Express completo (middleware de segurança, origem/CORS, body
 * parser 128kb, rate limiter, rota de consult com SSE e handlers de erro)
 * sobre `createApp()`. O único serviço externo (Gemini) é mockado na
 * fronteira `createAiClient` — nenhuma chamada de rede real ocorre.
 */

const ORIGINAL_API_KEY = process.env.GEMINI_API_KEY;
const TEST_API_KEY = 'test-gemini-key-never-real';

function restoreEnv() {
  if (ORIGINAL_API_KEY === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = ORIGINAL_API_KEY;
  }
}
after(restoreEnv);

interface RunningApp {
  base: string;
  close: () => Promise<void>;
}

async function startApp(options: CreateAppOptions = {}): Promise<RunningApp> {
  const app = createApp(options);
  const server: Server = app.listen(0);
  await new Promise<void>((resolve, reject) => {
    server.once('listening', () => resolve());
    server.once('error', reject);
  });
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

function validConsultBody() {
  return JSON.stringify({
    messages: [{ role: 'user', content: 'Qual o fator de hedge?' }],
    intent: 'A',
  });
}

/**
 * Cliente IA falso (fronteira de mock — zero rede): emite `chunks` e registra
 * abort. Com `hangAtEnd`, permanece pendurado após emitir (ou sem emitir) e
 * só termina lançando AbortError quando o servidor aborta — espelha o
 * comportamento do SDK real sob timeout/desconexão.
 */
function fakeAiClient(
  chunks: string[],
  state: { aborted?: boolean } = {},
  opts: { hangAtEnd?: boolean } = {}
) {
  return {
    createAiClient: () => ({
      models: {
        generateContentStream: (options: {
          config: { abortSignal: AbortSignal };
        }) => {
          const abortSignal = options.config.abortSignal;
          return (async function* () {
            abortSignal.addEventListener(
              'abort',
              () => {
                if (state) state.aborted = true;
              },
              { once: true }
            );
            for (const text of chunks) {
              yield { text };
            }
            if (opts.hangAtEnd) {
              if (!abortSignal.aborted) {
                await new Promise<void>((resolve) => {
                  abortSignal.addEventListener('abort', () => resolve(), { once: true });
                });
              }
              const abortError = new Error('The operation was aborted.');
              abortError.name = 'AbortError';
              throw abortError;
            }
          })();
        },
      },
    }),
  } satisfies CreateAppOptions;
}

describe('Server integration — /api/health', () => {
  it('responde ok sem vazar segredos e com cabeçalhos de segurança', async () => {
    delete process.env.GEMINI_API_KEY;
    const app = await startApp();
    try {
      const res = await fetch(`${app.base}/api/health`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-powered-by'), null);
      const body = (await res.json()) as Record<string, unknown>;
      assert.equal(body.ok, true);
      assert.equal(body.service, 'propquant-engine');
      assert.equal(body.geminiConfigured, false);
      assert.ok(!JSON.stringify(body).includes('API_KEY'), 'health não deve mencionar a chave');
    } finally {
      await app.close();
      restoreEnv();
    }
  });

  it('geminiConfigured reflete a presença da chave sem expor seu valor', async () => {
    process.env.GEMINI_API_KEY = TEST_API_KEY;
    const app = await startApp();
    try {
      const res = await fetch(`${app.base}/api/health`);
      const text = await res.text();
      assert.equal(res.status, 200);
      assert.ok(text.includes('"geminiConfigured":true'));
      assert.ok(!text.includes(TEST_API_KEY), 'valor da chave jamais pode aparecer');
    } finally {
      await app.close();
      restoreEnv();
    }
  });
});

describe('Server integration — origem/CORS', () => {
  it('rejeita origem não autorizada em POST /api/quant/consult (403)', async () => {
    const app = await startApp();
    try {
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://evil.example' },
        body: validConsultBody(),
      });
      assert.equal(res.status, 403);
      const body = (await res.json()) as { error: string };
      assert.match(body.error, /Origem da requisição não autorizada/);
    } finally {
      await app.close();
    }
  });

  it('rejeita origem hosteada em outra origem também no GET /api/health', async () => {
    const app = await startApp();
    try {
      const res = await fetch(`${app.base}/api/health`, {
        headers: { origin: 'http://evil.example' },
      });
      assert.equal(res.status, 403);
    } finally {
      await app.close();
    }
  });

  it('libera preflight OPTIONS de origem localhost com CORS ecoado', async () => {
    const app = await startApp();
    try {
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'OPTIONS',
        headers: { origin: 'http://localhost:5173' },
      });
      assert.equal(res.status, 204);
      assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173');
      assert.ok(res.headers.get('access-control-allow-methods')?.includes('POST'));
    } finally {
      await app.close();
    }
  });

  it('aceita origem igual ao host (mesma origem do servidor)', async () => {
    delete process.env.GEMINI_API_KEY;
    const app = await startApp();
    try {
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: app.base,
        },
        body: validConsultBody(),
      });
      // Passa pela checagem de origem e cai no gate de credencial (503 sem chave).
      assert.equal(res.status, 503);
    } finally {
      await app.close();
      restoreEnv();
    }
  });
});

describe('Server integration — validação de requisição', () => {
  it('payload sem mensagens → 400 com mensagem segura', async () => {
    process.env.GEMINI_API_KEY = TEST_API_KEY;
    const app = await startApp();
    try {
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ intent: 'A' }),
      });
      assert.equal(res.status, 400);
      const body = (await res.json()) as { error: string };
      assert.match(body.error, /Nenhuma mensagem/);
      assert.ok(!('stack' in body));
    } finally {
      await app.close();
      restoreEnv();
    }
  });

  it('JSON malformado → 400 sem vazar stack', async () => {
    const app = await startApp();
    try {
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"messages": [',
      });
      assert.equal(res.status, 400);
      const text = await res.text();
      assert.ok(text.includes('JSON malformado'));
      assert.ok(!text.toLowerCase().includes('stack'));
      assert.ok(!text.includes('SyntaxError'));
    } finally {
      await app.close();
    }
  });

  it('corpo acima de 128 KB → 413', async () => {
    const app = await startApp();
    try {
      const huge = `{"pad":"${'x'.repeat(140 * 1024)}"}`;
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: huge,
      });
      assert.equal(res.status, 413);
      const text = await res.text();
      assert.ok(text.includes('128 KB'));
    } finally {
      await app.close();
    }
  });

  it('exceção inesperada do parser (charset não suportado) vira erro seguro 500', async () => {
    const app = await startApp();
    try {
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=not-a-real-charset' },
        body: '{}',
      });
      // charset.unsupported (415 cru) é repassado ao handler de erro da API
      // e mapeado para a mensagem pública genérica (500) sem vazamentos.
      assert.equal(res.status, 500);
      const text = await res.text();
      assert.ok(text.includes('Não foi possível concluir a análise quantitativa'));
      assert.ok(!text.includes('charset'));
      assert.ok(!text.includes('stack'));
      assert.ok(!text.includes('at Object'));
    } finally {
      await app.close();
    }
  });
});

describe('Server integration — credenciais e rate limit', () => {
  it('sem GEMINI_API_KEY → 503 com mensagem pública', async () => {
    delete process.env.GEMINI_API_KEY;
    const app = await startApp();
    try {
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: validConsultBody(),
      });
      assert.equal(res.status, 503);
      const body = (await res.json()) as { error: string };
      assert.match(body.error, /GEMINI_API_KEY não configurada/);
    } finally {
      await app.close();
      restoreEnv();
    }
  });

  it('21ª requisição no minuto → 429 com Retry-After e remaining decrescente', async () => {
    delete process.env.GEMINI_API_KEY;
    const app = await startApp();
    try {
      let firstRemaining: string | null = null;
      for (let i = 0; i < 20; i++) {
        const res = await fetch(`${app.base}/api/quant/consult`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        });
        if (i === 0) firstRemaining = res.headers.get('x-ratelimit-remaining');
        assert.equal(res.status, 503, `requisição ${i + 1} deveria passar pelo rate limit`);
      }
      assert.equal(firstRemaining, '19');

      const blocked = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(blocked.status, 429);
      const retryAfter = Number(blocked.headers.get('retry-after'));
      assert.ok(Number.isFinite(retryAfter) && retryAfter >= 1);
      const body = (await blocked.json()) as { error: string };
      assert.match(body.error, /Limite de consultas atingido/);
    } finally {
      await app.close();
      restoreEnv();
    }
  });
});

describe('Server integration — fluxo com IA mockada (sem rede)', () => {
  it('sucesso: SSE com chunks e evento done; chave nunca aparece no corpo', async () => {
    process.env.GEMINI_API_KEY = TEST_API_KEY;
    const app = await startApp(fakeAiClient(['Fator ', 'F = 1.124']));
    try {
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: validConsultBody(),
      });
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/);
      const text = await res.text();
      assert.ok(text.includes('event: chunk'));
      assert.ok(text.includes('Fator '));
      assert.ok(text.includes('event: done'));
      assert.ok(!text.includes(TEST_API_KEY), 'chave não pode vazar no SSE');
      assert.ok(!text.includes('systemInstruction'));
    } finally {
      await app.close();
      restoreEnv();
    }
  });

  it('falha de autenticação da IA → evento error com mensagem pública segura', async () => {
    process.env.GEMINI_API_KEY = TEST_API_KEY;
    const app = await startApp({
      createAiClient: () => ({
        models: {
          generateContentStream: () => {
            throw new Error(`API_KEY_INVALID: ${TEST_API_KEY}`);
          },
        },
      }),
    });
    try {
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: validConsultBody(),
      });
      const text = await res.text();
      assert.ok(text.includes('event: error'));
      assert.ok(text.includes('Falha de autenticação com o serviço de IA'));
      assert.ok(!text.includes('API_KEY_INVALID'), 'erro cru não pode aparecer');
      assert.ok(!text.includes(TEST_API_KEY), 'valor da chave não pode aparecer');
    } finally {
      await app.close();
      restoreEnv();
    }
  });

  it('timeout do consult aborta o upstream e emite error seguro', async () => {
    process.env.GEMINI_API_KEY = TEST_API_KEY;
    const app = await startApp({
      ...fakeAiClient([], {}, { hangAtEnd: true }), // só termina via abort
      consultTimeoutMs: 60,
    });
    try {
      const startedAt = Date.now();
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: validConsultBody(),
      });
      const text = await res.text();
      const elapsed = Date.now() - startedAt;
      assert.ok(elapsed < 3000, `resposta deveria terminar em <3s, levou ${elapsed}ms`);
      assert.ok(text.includes('event: error'));
      assert.ok(text.includes('Tempo limite excedido'));
      assert.ok(!text.includes('AbortError'));
    } finally {
      await app.close();
      restoreEnv();
    }
  });

  it('desconexão do cliente aborta a chamada da IA (client disconnect)', async () => {
    process.env.GEMINI_API_KEY = TEST_API_KEY;
    const state: { aborted?: boolean } = {};
    const app = await startApp({
      ...fakeAiClient(['primeiro'], state, { hangAtEnd: true }),
      consultTimeoutMs: 10_000,
    });
    try {
      const controller = new AbortController();
      const res = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: validConsultBody(),
        signal: controller.signal,
      });
      assert.equal(res.status, 200);
      const reader = res.body!.getReader();
      const first = await reader.read();
      assert.ok(first.value && new TextDecoder().decode(first.value).includes('primeiro'));
      controller.abort();

      // O servidor deve abortar o upstream em razão do close da resposta.
      const deadline = Date.now() + 2000;
      while (!state.aborted && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 25));
      }
      assert.equal(state.aborted, true, 'IA mockada deveria receber abort após desconexão');
    } finally {
      await app.close();
      restoreEnv();
    }
  });
});

describe('Server security — identidade de rate limit e trust proxy (Ciclo G)', () => {
  it('H1: X-Forwarded-For forjado NÃO cria nova identidade (trust proxy off por padrão)', async () => {
    delete process.env.GEMINI_API_KEY;
    const app = await startApp();
    try {
      //20 requisições cada uma forjando um IP diferente no XFF: se o header
      //forjasse identidade, nunca ocorreria 429.
      for (let i = 0; i < 20; i++) {
        const res = await fetch(`${app.base}/api/quant/consult`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': `10.9.8.${i + 1}`,
          },
          body: '{}',
        });
        assert.equal(res.status, 503, `requisição ${i + 1} deveria passar pelo gate`);
      }
      const blocked = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '10.9.8.99',
        },
        body: '{}',
      });
      assert.equal(
        blocked.status,
        429,
        'identidade deve ser o IP do socket, não o XFF forjado'
      );
    } finally {
      await app.close();
      restoreEnv();
    }
  });

  it('H1: com trust proxy explícito, a identidade segue o XFF do proxy legítimo', async () => {
    delete process.env.GEMINI_API_KEY;
    const app = await startApp({ trustProxy: 1 });
    try {
      for (let i = 0; i < 20; i++) {
        const res = await fetch(`${app.base}/api/quant/consult`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': '10.1.1.1',
          },
          body: '{}',
        });
        assert.equal(res.status, 503);
      }
      const sameIdentity = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.1.1.1' },
        body: '{}',
      });
      assert.equal(sameIdentity.status, 429);
      const otherIdentity = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.2.2.2' },
        body: '{}',
      });
      assert.equal(otherIdentity.status, 503, 'outro cliente atrás do proxy tem cota própria');
    } finally {
      await app.close();
      restoreEnv();
    }
  });

  it('H1: TRUST_PROXY via variável de ambiente é honrado (configuração explícita)', async () => {
    delete process.env.GEMINI_API_KEY;
    process.env.TRUST_PROXY = '1';
    try {
      const app = await startApp();
      try {
        // XFFs diferentes com TRUST_PROXY=1: identidades diferentes → nenhum
        // 429. Se a env fosse ignorada (identidade = socket), a 21ª daria 429.
        for (let i = 0; i < 21; i++) {
          const res = await fetch(`${app.base}/api/quant/consult`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-forwarded-for': `172.16.0.${i + 1}`,
            },
            body: '{}',
          });
          assert.equal(res.status, 503, `requisição ${i + 1}: env TRUST_PROXY deve ser honrada`);
        }
      } finally {
        await app.close();
      }
    } finally {
      delete process.env.TRUST_PROXY;
      restoreEnv();
    }
  });

  it('M1: teto de consultas concorrentes → 503 seguro e slot liberado ao final', async () => {
    process.env.GEMINI_API_KEY = TEST_API_KEY;
    const app = await startApp({
      ...fakeAiClient(['x'], {}, { hangAtEnd: true }),
      maxConcurrentConsults: 1,
      consultTimeoutMs: 10_000,
    });
    try {
      const controller1 = new AbortController();
      const first = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: validConsultBody(),
        signal: controller1.signal,
      });
      assert.equal(first.status, 200); // stream aberto, slot ocupado

      const second = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: validConsultBody(),
      });
      assert.equal(second.status, 503);
      const body = (await second.json()) as { error: string };
      assert.match(body.error, /análises em andamento/);
      assert.ok(!('stack' in body));

      controller1.abort();
      await new Promise((r) => setTimeout(r, 250)); // finally libera o slot

      const controller2 = new AbortController();
      const third = await fetch(`${app.base}/api/quant/consult`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: validConsultBody(),
        signal: controller2.signal,
      });
      assert.equal(third.status, 200, 'slot deveria estar liberado após o abort');
      controller2.abort();
    } finally {
      await app.close();
      restoreEnv();
    }
  });
});
