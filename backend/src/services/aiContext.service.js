const { generarRutinaEntrenamiento } = require('./aiTrainerPrompt.service');

const NIVELES_FISICOS = new Set([
  'Principiante',
  'Intermedio',
  'Avanzado',
]);

const obtenerContextoUsuario = async (usuarioId, { modelos } = {}) => {
  if (typeof usuarioId !== 'string' || usuarioId.trim().length === 0) {
    throw new Error('Se requiere el ID del usuario para obtener su contexto.');
  }

  const db = modelos || require('../models');
  const usuario = await db.Usuario.findByPk(usuarioId, {
    attributes: ['id', 'rachaActual'],
    include: [
      {
        model: db.PerfilCorporal,
        as: 'perfil',
        attributes: ['peso', 'altura', 'tipoSomatico', 'nivelFisico'],
        required: false,
      },
      {
        model: db.FatigaMuscular,
        as: 'estadoMuscular',
        attributes: ['grupoMuscularId', 'porcentajeFatiga'],
        include: [
          {
            model: db.GrupoMuscular,
            as: 'grupoMuscular',
            attributes: ['nombre'],
            required: false,
          },
        ],
        required: false,
      },
    ],
  });

  if (!usuario) {
    throw new Error(`No se encontró el usuario con ID ${usuarioId}.`);
  }

  if (!usuario.perfil) {
    throw new Error(
      `El usuario con ID ${usuarioId} no tiene un perfil corporal para obtener su nivel físico.`,
    );
  }

  if (!NIVELES_FISICOS.has(usuario.perfil.nivelFisico)) {
    throw new Error('El nivel físico del usuario no es válido.');
  }

  if (!Number.isInteger(usuario.rachaActual) || usuario.rachaActual < 0) {
    throw new Error('La racha actual del usuario no es válida.');
  }

  const fatigaMuscular = (usuario.estadoMuscular || []).map((registro) => {
    const grupoMuscular = registro.grupoMuscular?.nombre;
    const porcentajeFatiga = registro.porcentajeFatiga;

    if (
      !registro.grupoMuscularId ||
      !grupoMuscular ||
      typeof porcentajeFatiga !== 'number' ||
      !Number.isFinite(porcentajeFatiga) ||
      porcentajeFatiga < 0 ||
      porcentajeFatiga > 100
    ) {
      throw new Error(
        'El estado de fatiga muscular del usuario contiene datos inválidos.',
      );
    }

    return {
      grupoMuscularId: String(registro.grupoMuscularId),
      grupoMuscular,
      porcentajeFatiga,
    };
  });

  return {
    nivelFisico: usuario.perfil.nivelFisico,
    rachaActual: usuario.rachaActual,
    perfilCorporal: {
      peso: usuario.perfil.peso,
      altura: usuario.perfil.altura,
      tipoSomatico: usuario.perfil.tipoSomatico,
    },
    fatigaMuscular,
  };
};

const generarRutinaParaUsuario = async (entrada, opciones = {}) => {
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
    throw new Error('Se requiere una solicitud de rutina en formato objeto.');
  }

  const { usuarioId, ...datosRutina } = entrada;
  const contextoUsuario = await obtenerContextoUsuario(usuarioId, {
    modelos: opciones.modelos,
  });

  return generarRutinaEntrenamiento(
    { ...datosRutina, contextoUsuario },
    { timeoutMs: opciones.timeoutMs },
  );
};

module.exports = {
  obtenerContextoUsuario,
  generarRutinaParaUsuario,
};
