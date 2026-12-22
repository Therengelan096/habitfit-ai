const { afterEach, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { DataTypes } = require('sequelize');
const definirPerfilCorporal = require('../models/usuario/perfilCorporal.model');
const {
  obtenerContextoUsuario,
  generarRutinaParaUsuario,
} = require('./aiContext.service');

const fetchOriginal = global.fetch;
const apiKeyOriginal = process.env.GEMINI_API_KEY;
const modelOriginal = process.env.GEMINI_MODEL;

const perfil = {
  peso: 70,
  altura: 1.75,
  tipoSomatico: 'mesomorfo',
  nivelFisico: 'Intermedio',
};

const usuarioBase = {
  id: 'user-1',
  rachaActual: 5,
  perfil,
  estadoMuscular: [
    {
      grupoMuscularId: 'group-1',
      porcentajeFatiga: 25,
      grupoMuscular: { nombre: 'Pectoral' },
    },
  ],
};

const crearModelos = (usuario = usuarioBase) => ({
  Usuario: {
    findByPk: async () => usuario,
  },
  PerfilCorporal: {},
  FatigaMuscular: {},
  GrupoMuscular: {},
});

test('el nivel físico del perfil tiene los valores y default acordados', () => {
  const modelo = definirPerfilCorporal(
    {
      define: (_nombre, atributos) => ({ atributos }),
    },
    DataTypes,
  );

  assert.deepEqual(modelo.atributos.nivelFisico.type.values, [
    'Principiante',
    'Intermedio',
    'Avanzado',
  ]);
  assert.equal(modelo.atributos.nivelFisico.defaultValue, 'Principiante');
});

beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.GEMINI_MODEL = 'test-model';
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

test('arma el contexto físico con nivel, racha, perfil y fatiga muscular', async () => {
  const contexto = await obtenerContextoUsuario('user-1', {
    modelos: crearModelos(),
  });

  assert.deepEqual(contexto, {
    nivelFisico: 'Intermedio',
    rachaActual: 5,
    perfilCorporal: {
      peso: 70,
      altura: 1.75,
      tipoSomatico: 'mesomorfo',
    },
    fatigaMuscular: [
      {
        grupoMuscularId: 'group-1',
        grupoMuscular: 'Pectoral',
        porcentajeFatiga: 25,
      },
    ],
  });
});

test('falla explícitamente si el usuario no tiene perfil con nivel físico', async () => {
  await assert.rejects(
    obtenerContextoUsuario('user-1', {
      modelos: crearModelos({ ...usuarioBase, perfil: null }),
    }),
    /no tiene un perfil corporal/,
  );
});

test('falla si la consulta no encuentra al usuario', async () => {
  await assert.rejects(
    obtenerContextoUsuario('missing-user', {
      modelos: crearModelos(null),
    }),
    /No se encontró el usuario/,
  );
});

test('adjunta el contexto extraído al prompt antes de llamar a Gemini', async () => {
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    const prompt = body.contents[0].parts[0].text;
    const contextoPrompt = JSON.parse(prompt).contextoUsuario;

    assert.deepEqual(contextoPrompt, {
      nivelFisico: 'Intermedio',
      rachaActual: 5,
      perfilCorporal: {
        peso: 70,
        altura: 1.75,
        tipoSomatico: 'mesomorfo',
      },
      fatigaMuscular: [
        {
          grupoMuscularId: 'group-1',
          grupoMuscular: 'Pectoral',
          porcentajeFatiga: 25,
        },
      ],
    });

    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    nombreRutina: 'Rutina de fuerza',
                    resumen: 'Rutina validada.',
                    ajustePorFatiga: 'No se configuraron reglas de fatiga.',
                    fatigaConsiderada: [
                      {
                        grupoMuscularId: 'group-1',
                        porcentajeFatiga: 25,
                        decision: 'No se determina ajuste.',
                        motivo: 'No se configuraron reglas de fatiga.',
                      },
                    ],
                    ejercicios: [
                      {
                        ejercicioId: 'exercise-1',
                        nombre: 'Flexiones',
                        grupoMuscular: 'Pectoral',
                        series: 3,
                        repeticiones: '8-12',
                        descansoSegundos: 90,
                        justificacion: 'Ejercicio del catálogo.',
                        referenciaBibliografica: 'Referencia de prueba.',
                      },
                    ],
                    advertencias: [],
                    limitacionBibliografica: 'Referencia de prueba.',
                  }),
                },
              ],
            },
          },
        ],
      }),
    };
  };

  const resultado = await generarRutinaParaUsuario(
    {
      usuarioId: 'user-1',
      solicitud: 'Crear una rutina.',
      catalogoEjercicios: [
        {
          id: 'exercise-1',
          nombre: 'Flexiones',
          grupoMuscular: { nombre: 'Pectoral' },
          referenciaBibliografica: 'Referencia de prueba.',
        },
      ],
    },
    { modelos: crearModelos() },
  );

  assert.equal(resultado.rutina.nombreRutina, 'Rutina de fuerza');
});
