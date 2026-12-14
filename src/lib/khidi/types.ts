export type PairingManifest = {
  version: 1; name: string; domain: string; mediaBaseUrl: string; seller: { name: string; taxId: string };
};
export type PairingState = "SUBMITTING" | "PENDING" | "APPROVED" | "REJECTED" | "DISCONNECTED" | "INVALID";
export type PairedStore = { id: string; storeKey: string; sealedBearer: string; catalogReady?: boolean };
export type PairingApplication = {
  id: string; codeHash: string; state: PairingState; manifest: PairingManifest;
  sealedBearer: string | null; sealedCode: string | null; actor: string; createdAt: string;
};
export type PairingView = {
  connected: boolean; state: PairingState | null;
  catalog?: "live" | "browse" | "empty" | "retry";
  products?: number;
  replacedActive?: boolean;
  issue?: "code" | "profile" | "busy" | "network" | "secret";
};
export type PairingProfile = { name: string; domain: string | null; mediaBaseUrl: string | null; seller: string | null; taxId: string | null };
