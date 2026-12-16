const { afterEach, beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");
const { generarContenido } = require("./aiClient.service");

const fetchOriginal = global.fetch;
const apiKeyOriginal = process.env.GEMINI_API_KEY;
const modelOriginal = process.env.GEMINI_MODEL;

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key";
  process.env.GEMINI_MODEL = "test-model";
});

afterEach(() => {
  global.fetch = fetchOriginal;

  if (apiKeyOriginal === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = apiKeyOriginal;
  }

  if (modelOriginal === undefined) {
    delete process.env.GEMINI_MODEL;
  } else {
    process.env.GEMINI_MODEL = modelOriginal;
  }
});

test("envía el prompt y devuelve la respuesta de Gemini", async () => {
  global.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent",
    );
    assert.equal(options.method, "POST");
    assert.equal(options.headers["x-goog-api-key"], "test-key");

    const body = JSON.parse(options.body);
    assert.equal(body.contents[0].parts[0].text, "Prueba");

    return {
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [{ text: '{"ok":true}' }],
            },
          },
        ],
        usageMetadata: { totalTokenCount: 5 },
      }),
    };
  };

  const result = await generarContenido("Prueba");

  assert.equal(result.model, "test-model");
  assert.equal(result.text, '{"ok":true}');
  assert.equal(result.usageMetadata.totalTokenCount, 5);
  assert.equal(typeof result.latencyMs, "number");
});

test("informa el error cuando Gemini responde con HTTP 429", async () => {
  global.fetch = async () => ({
    ok: false,
    status: 429,
    statusText: "Too Many Requests",
    json: async () => ({
      error: { message: "Quota exceeded" },
    }),
  });

  await assert.rejects(
    generarContenido("Prueba"),
    /Gemini respondió con HTTP 429: Quota exceeded/,
  );
});

test("conserva el código HTTP si Gemini responde con HTML", async () => {
  global.fetch = async () => ({
    ok: false,
    status: 503,
    statusText: "Service Unavailable",
    json: async () => {
      throw new SyntaxError("Unexpected token '<'");
    },
  });

  await assert.rejects(
    generarContenido("Prueba"),
    /Gemini respondió con HTTP 503: Service Unavailable/,
  );
});

test("informa cuando la solicitud a Gemini excede el timeout", async () => {
  global.fetch = async (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      const fallbackTimer = setTimeout(
        () => reject(new Error("El mock no recibió la señal de timeout.")),
        1000,
      );
      const rejectOnAbort = () => {
        clearTimeout(fallbackTimer);
        reject(signal.reason);
      };

      if (signal.aborted) {
        rejectOnAbort();
        return;
      }

      signal.addEventListener("abort", rejectOnAbort, { once: true });
    });

  await assert.rejects(
    generarContenido("Prueba", { timeoutMs: 10 }),
    /Gemini no respondió dentro de 10 ms/,
  );
});

test("falla explícitamente si falta la API key", async () => {
  delete process.env.GEMINI_API_KEY;
  global.fetch = async () => {
    throw new Error("fetch no debió ejecutarse");
  };

  await assert.rejects(
    generarContenido("Prueba"),
    /Falta configurar GEMINI_API_KEY/,
  );
});

test("rechaza un prompt vacío", async () => {
  await assert.rejects(
    generarContenido("   "),
    /El prompt debe ser un texto no vacío/,
  );
});
