/** El módulo del «worker» de pdf.js no trae tipos: solo se importa para que deje `globalThis.pdfjsWorker` listo. */
declare module "pdfjs-dist/legacy/build/pdf.worker.mjs" {
  export const WorkerMessageHandler: unknown;
}
