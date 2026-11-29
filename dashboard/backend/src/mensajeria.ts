/** Efectos por MQTT de los cambios de gestión. La implementación llega con #10 y #11. */
export interface Mensajeria {
  publicarConfig(mac: string): Promise<void>;
  borrarConfig(mac: string): Promise<void>;
  desconectar(mac: string): Promise<void>;
}

export const sinMensajeria: Mensajeria = {
  publicarConfig: async () => {},
  borrarConfig: async () => {},
  desconectar: async () => {},
};

/**
 * Ejecuta avisos después de guardar un cambio. Un fallo se registra y no
 * deshace la operación: la configuración se republica al reconectar.
 */
export async function avisar(
  registrar: (mensaje: string) => void,
  ...avisos: (() => Promise<void>)[]
) {
  for (const aviso of avisos) {
    await aviso().catch((error: Error) => registrar(`Aviso MQTT fallido: ${error.message}`));
  }
}
