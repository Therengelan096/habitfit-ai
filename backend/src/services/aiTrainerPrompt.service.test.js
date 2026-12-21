const { afterEach, beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");
const {
  construirPromptEntrenador,
  generarRutinaEntrenamiento,
} = require("./aiTrainerPrompt.service");

const fetchOriginal = global.fetch;
const apiKeyOriginal = process.env.GEMINI_API_KEY;
const modelOriginal = process.env.GEMINI_MODEL;

const ejercicioCatalogo = {
  id: "exercise-1",
  nombre: "Flexiones de Pecho",
  grupoMuscularId: "group-1",
  grupoMuscular: { nombre: "Pectoral" },
  nivelDificultad: "Principiante",
  tipoMovimiento: "Empuje",
  requiereEquipo: false,
  equipamientoNecesario: "Ninguno",
  referenciaBibliografica: "Referencia literal del catálogo",
  nivelEfectividad: "Alto",
};

const entradaRutina = {
  solicitud: "Preparar una rutina de fuerza para hoy.",
  contextoUsuario: {
    nivelFisico: "Principiante",
    fatigaMuscular: [
      {
        grupoMuscularId: "group-1",
        grupoMuscular: { nombre: "Pectoral" },
        porcentajeFatiga: 25,
      },
    ],
  },
  catalogoEjercicios: [ejercicioCatalogo],
};

const crearRutinaRespuesta = (overrides = {}) => ({
  nombreRutina: "Rutina de fuerza",
  resumen: "Rutina de ejemplo.",
  ajustePorFatiga:
    "Se conserva el porcentaje recibido; no hay umbrales para decidir un ajuste.",
  fatigaConsiderada: [
    {
      grupoMuscularId: "group-1",
      porcentajeFatiga: 25,
      decision: "No se determina ajuste.",
      motivo: "Solo se dispone del porcentaje reportado.",
    },
  ],
  ejercicios: [
    {
      ejercicioId: "exercise-1",
      nombre: "Flexiones de Pecho",
      grupoMuscular: "Pectoral",
      series: 3,
      repeticiones: "8-12",
      descansoSegundos: 90,
      justificacion: "Coincide con el objetivo y el nivel indicado.",
      referenciaBibliografica: "Referencia literal del catálogo",
    },
  ],
  advertencias: [
    "No se proporcionaron umbrales o reglas de interpretación de fatiga.",
  ],
  limitacionBibliografica:
    "Las referencias son metadatos del catálogo y no se verificaron de forma independiente.",
  ...overrides,
});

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

test("construye el prompt con contexto, fatiga y catálogo sin inventar fuentes", () => {
  const prompt = construirPromptEntrenador(entradaRutina);

  assert.match(prompt.systemInstruction, /No inventes ejercicios/);
  assert.match(prompt.systemInstruction, /objeto JSON válido/);
  assert.match(prompt.systemInstruction, /no han sido verificadas/);
  assert.match(
    prompt.systemInstruction,
    /no incluye reglas explícitas en contextoUsuario\.reglasFatiga/,
  );
  assert.equal(prompt.reglasFatigaPresentes, false);
  assert.match(prompt.prompt, /"porcentajeFatiga": 25/);
  assert.match(prompt.prompt, /"Referencia literal del catálogo"/);
});

test("reconoce reglas de fatiga presentes en el contexto", () => {
  const entradaConReglas = {
    ...entradaRutina,
    contextoUsuario: {
      ...entradaRutina.contextoUsuario,
      reglasFatiga: {
        umbralParaReducirVolumen: 60,
        accion: "Reducir volumen al alcanzar el umbral.",
      },
    },
  };

  const prompt = construirPromptEntrenador(entradaConReglas);

  assert.equal(prompt.reglasFatigaPresentes, true);
  assert.match(
    prompt.systemInstruction,
    /incluye reglas explícitas no vacías en contextoUsuario\.reglasFatiga/,
  );
  assert.match(prompt.prompt, /"umbralParaReducirVolumen": 60/);
});

test("solicita JSON y devuelve una rutina validada contra el catálogo", async () => {
  const rutina = crearRutinaRespuesta();
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.match(body.systemInstruction.parts[0].text, /No inventes ejercicios/);
    assert.match(body.contents[0].parts[0].text, /"nivelFisico": "Principiante"/);

    return {
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify(rutina) }] } }],
      }),
    };
  };

  const resultado = await generarRutinaEntrenamiento(entradaRutina);

  assert.deepEqual(resultado.rutina, rutina);
});

test("rechaza referencias que no coinciden con el catálogo", async () => {
  const rutina = crearRutinaRespuesta();
  rutina.ejercicios[0].referenciaBibliografica = "Estudio inventado";

  global.fetch = async () => ({
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify(rutina) }] } }],
    }),
  });

  await assert.rejects(
    generarRutinaEntrenamiento(entradaRutina),
    /no coincide con el catálogo/,
  );
});

test("rechaza rutinas que omiten datos de fatiga", async () => {
  const rutina = crearRutinaRespuesta({ fatigaConsiderada: [] });

  global.fetch = async () => ({
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify(rutina) }] } }],
    }),
  });

  await assert.rejects(
    generarRutinaEntrenamiento(entradaRutina),
    /no refleja todos los registros de fatiga/,
  );
});

test("no rechaza frases válidas que contienen palabras asociadas a fatiga", async () => {
  const rutina = crearRutinaRespuesta();
  rutina.ajustePorFatiga = "No se baja el volumen solo por este porcentaje.";
  rutina.advertencias = [];

  global.fetch = async () => ({
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify(rutina) }] } }],
    }),
  });

  const resultado = await generarRutinaEntrenamiento(entradaRutina);

  assert.equal(
    resultado.rutina.ajustePorFatiga,
    "No se baja el volumen solo por este porcentaje.",
  );
});

test("acepta respuestas con categorías cuando el contexto incluye reglas", async () => {
  const entradaConReglas = {
    ...entradaRutina,
    contextoUsuario: {
      ...entradaRutina.contextoUsuario,
      reglasFatiga: { "0-30": "leve" },
    },
  };
  const rutina = crearRutinaRespuesta();
  rutina.fatigaConsiderada[0].decision = "Fatiga leve según las reglas recibidas.";

  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.match(body.contents[0].parts[0].text, /"reglasFatiga":/);

    return {
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify(rutina) }] } }],
      }),
    };
  };

  const resultado = await generarRutinaEntrenamiento(entradaConReglas);

  assert.equal(
    resultado.rutina.fatigaConsiderada[0].decision,
    "Fatiga leve según las reglas recibidas.",
  );
});

test("rechaza porcentajes de fatiga que no son números", () => {
  const entradaInvalida = structuredClone(entradaRutina);
  entradaInvalida.contextoUsuario.fatigaMuscular[0].porcentajeFatiga = null;

  assert.throws(
    () => construirPromptEntrenador(entradaInvalida),
    /porcentaje entre 0 y 100/,
  );
});
