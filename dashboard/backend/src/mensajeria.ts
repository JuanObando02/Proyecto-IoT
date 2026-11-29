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
