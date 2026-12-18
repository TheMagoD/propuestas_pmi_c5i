/**
 * Error "operacional": algo previsible que le queremos explicar al cliente.
 * `detalles` viaja en la respuesta para que la interfaz haga algo más que
 * imprimir el mensaje. Nunca va aquí nada que no deba ver el cliente.
 */
export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly detalles?: unknown;

  constructor(statusCode: number, message: string, detalles?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.detalles = detalles;
    Object.setPrototypeOf(this, ApiError.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}
