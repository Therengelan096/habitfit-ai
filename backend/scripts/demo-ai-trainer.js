const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const {
  generarRutinaEntrenamiento,
} = require("../src/services/aiTrainerPrompt.service");

const entradaDemostracion = {
  solicitud: "Propón una rutina breve de fuerza para una persona principiante.",
  contextoUsuario: {
    nivelFisico: "Principiante",
    objetivo: "Mejorar fuerza general",
    fatigaMuscular: [
      {
        grupoMuscularId: "demo-pectoral",
        grupoMuscular: "Pectoral",
        porcentajeFatiga: 25,
      },
    ],
  },
  catalogoEjercicios: [
    {
      id: "demo-flexiones",
      nombre: "Flexiones de Pecho",
      grupoMuscular: "Pectoral",
      nivelDificultad: "Principiante",
      tipoMovimiento: "Empuje",
      requiereEquipo: false,
      equipamientoNecesario: "Ninguno",
      referenciaBibliografica:
        "Biomechanics of Calisthenics & Bodyweight Training",
      nivelEfectividad: "Alto",
    },
  ],
};

generarRutinaEntrenamiento(entradaDemostracion)
  .then(({ model, latencyMs, rutina }) => {
    console.log(JSON.stringify({ model, latencyMs, rutina }, null, 2));
  })
  .catch((error) => {
    console.error("No se pudo completar la demostración:", error.message);
    process.exitCode = 1;
  });
