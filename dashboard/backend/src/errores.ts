/** Error cuyo mensaje se puede mostrar a quien hizo la petición. */
export class ErrorHttp extends Error {
  constructor(
    readonly estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}
