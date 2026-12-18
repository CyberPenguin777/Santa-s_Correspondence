export type Lang = "es" | "en";

export interface CartaInput {
  nombre: string;
  ciudad: string;
  carta: string;
  lang?: Lang;
  nivelEspirituNavideno?: number;
}

export interface RespuestaSanta {
  saludo: string;
  cuerpo: string;
  despedida: string;
  firma: string;
  textoCompleto: string;
  codigoPostal: string;
  fechaTexto: string;
  plantillaId: string;
  tiempoLecturaMs: number;
}

export interface CartaRegistro {
  id: string;
  nombre: string;
  ciudad: string;
  carta: string;
  respuesta: RespuestaSanta;
  creadaEn: string;
  lang?: Lang;
  nivelEspirituNavideno?: number;
}

export interface GeocodeResult {
  ciudad: string;
  displayName: string;
  lat: number;
  lon: number;
}
