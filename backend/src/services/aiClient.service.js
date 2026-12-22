const { performance } = require("node:perf_hooks");

const API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_TIMEOUT_MS = 2800;

const generarContenido = async (
  prompt,
  {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    systemInstruction,
    responseMimeType,
  } = {},
) => {
  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    throw new Error("El prompt debe ser un texto no vacío.");
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;

  if (!apiKey) {
    throw new Error("Falta configurar GEMINI_API_KEY.");
  }

  if (!model) {
    throw new Error("Falta configurar GEMINI_MODEL.");
  }

  const url = `${API_BASE_URL}/models/${encodeURIComponent(model)}:generateContent`;
  const startTime = performance.now();

  let response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        ...(systemInstruction
          ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
          : {}),
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }],
          },
        ],
        ...(responseMimeType
          ? { generationConfig: { responseMimeType } }
          : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      throw new Error(`Gemini no respondió dentro de ${timeoutMs} ms.`);
    }

    throw new Error(`No se pudo conectar con Gemini: ${error.message}`);
  }

  if (!response.ok) {
    let message = response.statusText || "Sin detalle";

    try {
      const errorData = await response.json();
      message = errorData?.error?.message || message;
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw new Error(
          `Gemini respondió con HTTP ${response.status}, pero no se pudo leer el detalle: ${error.message}`,
        );
      }
    }

    throw new Error(`Gemini respondió con HTTP ${response.status}: ${message}`);
  }

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("Gemini devolvió una respuesta que no es JSON válido.");
  }

  const text = (data.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text || "")
    .join("")
    .trim();

  if (!text) {
    throw new Error("Gemini respondió sin contenido de texto.");
  }

  return {
    model,
    text,
    latencyMs: Math.round(performance.now() - startTime),
    usageMetadata: data.usageMetadata || null,
  };
};

module.exports = { generarContenido };
