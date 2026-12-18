import { Firestore } from "@google-cloud/firestore";
import { buildSeedCartas } from "./santa";
import type { CartaRegistro } from "./types";

const COLLECTION = "cartas_santa";
const MAX_LOCAL_CARTAS = 50;

const globalStore = globalThis as typeof globalThis & {
  __cartasSantaStoreV2?: CartaRegistro[];
  __firestoreClient?: Firestore | null;
};

function getLocalStore(): CartaRegistro[] {
  if (!globalStore.__cartasSantaStoreV2) {
    globalStore.__cartasSantaStoreV2 = buildSeedCartas();
  }
  return globalStore.__cartasSantaStoreV2;
}

function getFirestore(): Firestore | null {
  const projectId =
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.ID_PROJECT?.trim();

  if (globalStore.__firestoreClient === undefined) {
    try {
      globalStore.__firestoreClient = projectId
        ? new Firestore({ projectId })
        : new Firestore();
    } catch {
      globalStore.__firestoreClient = null;
    }
  }
  return globalStore.__firestoreClient;
}

export async function getRecentCartas(limit = 5): Promise<CartaRegistro[]> {
  const db = getFirestore();
  if (db) {
    try {
      const snap = await db
        .collection(COLLECTION)
        .orderBy("creadaEn", "desc")
        .limit(limit)
        .get();

      const realCartas = snap.docs.map((doc) => doc.data() as CartaRegistro);
      if (realCartas.length >= limit) {
        return realCartas.slice(0, limit);
      }
      const seeds = buildSeedCartas().slice(0, limit - realCartas.length);
      return [...realCartas, ...seeds];
    } catch (err) {
      console.warn("[cartasStore] Fallback a memoria local en lectura:", err);
    }
  }
  return getLocalStore().slice(0, limit);
}

export async function saveCarta(registro: CartaRegistro): Promise<void> {
  const local = getLocalStore();
  local.unshift(registro);
  if (local.length > MAX_LOCAL_CARTAS) {
    local.length = MAX_LOCAL_CARTAS;
  }

  const db = getFirestore();
  if (!db) return;

  try {
    await db.collection(COLLECTION).doc(registro.id).set(registro);
  } catch (err) {
    console.warn("[cartasStore] No se pudo guardar en Firestore:", err);
  }
}
