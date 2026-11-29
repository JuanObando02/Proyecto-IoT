import type { VistaEvento } from "@iot/compartido";
import { Link } from "react-router";
import { fechaHora, NOMBRES_TIPO, notaDeReloj, valorDe } from "../formato";
import { Pastilla } from "./Pastilla";

interface Props {
  eventos: VistaEvento[];
  /** Se omite en la pantalla de un solo monitoreo. */
  conEnvio?: boolean;
}

export function TablaEventos({ eventos, conEnvio = true }: Props) {
  return (
    <div className="tarjeta tabla eventos">
      <table>
        <thead>
          <tr>
            <th>Medido</th>
            <th>Evento</th>
            <th>Valor</th>
            <th>Estado</th>
            {conEnvio && <th>Pedido y nevera</th>}
            <th>Nodo</th>
          </tr>
        </thead>
        <tbody>
          {eventos.map((e) => (
            <tr key={e.id}>
              <td className="medido">
                {fechaHora(e.medidoEn)}
                {notaDeReloj(e) && <small>{notaDeReloj(e)}</small>}
              </td>
              <td className="tipo">{NOMBRES_TIPO[e.tipo]}</td>
              <td className="cifra">{valorDe(e)}</td>
              <td className="estado">
                {e.alerta ? <Pastilla tono="mal">Alerta</Pastilla> : <Pastilla>Normal</Pastilla>}
              </td>
              {conEnvio && (
                <td className="envio-de">
                  {e.monitoreo ? (
                    <Link to={`/monitoreos/${e.monitoreo.id}`}>
                      {e.monitoreo.pedido.codigo}
                      <small>{e.monitoreo.nevera.etiqueta}</small>
                    </Link>
                  ) : (
                    <span className="suave">Sin monitoreo</span>
                  )}
                </td>
              )}
              <td className="nodo">{e.nodo.codigo}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
