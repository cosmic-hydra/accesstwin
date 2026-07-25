/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly MAIN_VITE_GEMINI_API_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare namespace NodeJS {
  interface ProcessEnv {
    GEMINI_API_KEY?: string
    ELECTRON_RENDERER_URL?: string
  }
}
