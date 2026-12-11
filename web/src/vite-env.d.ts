/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GNO_RPC_URL?: string;
  readonly VITE_CHAIN_ID?: string;
  readonly VITE_REALM_PATH?: string;
  readonly VITE_GOOGLE_MAPS_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
