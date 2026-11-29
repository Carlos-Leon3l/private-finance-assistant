/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base da API; padrao `/api/v1` (mesma origem). */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
