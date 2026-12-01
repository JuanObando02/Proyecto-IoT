/** Ajustes generales: el rango de temperatura que se considera correcto. */
import { LIMITES_VALOR, RANGO_TEMPERATURA, type RangoTemperatura } from "@iot/compartido";
import { useState } from "react";
import { api } from "../api";
import { Cargando } from "../componentes/Cargando";
import { Formulario } from "../componentes/Formulario";
import { Pagina } from "../componentes/Pagina";
import { textoDeRango, useRango } from "../rango";

const { minimo: MENOR, maximo: MAYOR } = LIMITES_VALOR.temperatura;

function Campo({ nombre, titulo, valor }: { nombre: string; titulo: string; valor: number }) {
  return (
    <label>
      {titulo}
      <input
        name={nombre}
        type="number"
        step="0.1"
        min={MENOR}
        max={MAYOR}
        defaultValue={valor}
        required
      />
    </label>
  );
}

export function Ajustes() {
  const { rango, error, recargar } = useRango();
  const [aviso, setAviso] = useState("");

  async function guardar(nuevo: RangoTemperatura) {
    setAviso("");
    if (!(nuevo.minimo < nuevo.maximo)) {
      throw new Error("El mínimo debe ser menor que el máximo");
    }
    await api("/api/rango", { metodo: "PATCH", cuerpo: nuevo });
    await recargar();
    setAviso(`Guardado: ${textoDeRango(nuevo)}.`);
  }

  return (
    <Pagina
      titulo="Ajustes"
      descripcion="El rango de temperatura es el mismo para todos los envíos."
    >
      {error && <Cargando error={error} />}
      {!rango ? (
        !error && <Cargando />
      ) : (
        <Formulario
          // Al cambiar el valor guardado, los campos vuelven a partir de él.
          key={`${rango.minimo}_${rango.maximo}`}
          titulo="Rango de temperatura"
          boton="Guardar rango"
          alEnviar={({ minimo, maximo }) =>
            guardar({ minimo: Number(minimo), maximo: Number(maximo) })
          }
        >
          <Campo nombre="minimo" titulo="Mínimo (°C)" valor={rango.minimo} />
          <Campo nombre="maximo" titulo="Máximo (°C)" valor={rango.maximo} />
        </Formulario>
      )}
      {aviso && (
        <p className="aviso" role="status">
          {aviso}
        </p>
      )}
      <p className="suave">
        Se aplica a las lecturas que lleguen desde ahora; las anteriores conservan su resultado. El
        rango de conservación habitual es de {textoDeRango(RANGO_TEMPERATURA)}.
      </p>
    </Pagina>
  );
}
