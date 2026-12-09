import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { browserLocalPersistence, connectAuthEmulator, getAuth, setPersistence, signInAnonymously, signInWithEmailAndPassword, type Auth, type User } from "firebase/auth";
import { connectDatabaseEmulator, getDatabase, type Database } from "firebase/database";

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  database: Database;
}

let emulatorsConnected = false;
const persistenceTasks = new WeakMap<Auth, Promise<void>>();

function emulatorAddress(value: string | undefined): { host: string; port: number } | null {
  if (!value) return null;
  const normalized = value.replace(/^https?:\/\//, "");
  const [host, portText] = normalized.split(":");
  const port = Number(portText);
  return host && Number.isInteger(port) && port > 0 ? { host, port } : null;
}

function firebaseOptions(): FirebaseOptions | null {
  const options: FirebaseOptions = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
  return options.apiKey && options.databaseURL && options.projectId && options.appId ? options : null;
}

export function firebaseIsConfigured(): boolean {
  return firebaseOptions() !== null;
}

export function getFirebaseServices(): FirebaseServices {
  const options = firebaseOptions();
  if (!options) throw new Error("Firebase ainda não foi configurado. Preencha o arquivo .env a partir de .env.example.");
  const app = getApps().length > 0 ? getApp() : initializeApp(options);
  const auth = getAuth(app);
  const database = getDatabase(app);
  if (!emulatorsConnected) {
    const authEmulator = emulatorAddress(import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST);
    const databaseEmulator = emulatorAddress(import.meta.env.VITE_FIREBASE_DATABASE_EMULATOR_HOST);
    if (authEmulator) connectAuthEmulator(auth, `http://${authEmulator.host}:${authEmulator.port}`, { disableWarnings: true });
    if (databaseEmulator) connectDatabaseEmulator(database, databaseEmulator.host, databaseEmulator.port);
    emulatorsConnected = Boolean(authEmulator || databaseEmulator);
  }
  return { app, auth, database };
}

export async function ensureAnonymousUser(auth = getFirebaseServices().auth): Promise<User> {
  // Explicita a persistência local: em navegadores comuns, fechar e reabrir a aba preserva o UID
  // que identifica Estação, Controle e terminais. O modo Privado ainda pode apagar tudo ao fechar;
  // nesse caso a Estação oferece o fluxo seguro de recuperação por um novo QR.
  let persistence = persistenceTasks.get(auth);
  if (!persistence) {
    persistence = setPersistence(auth, browserLocalPersistence).catch(() => undefined);
    persistenceTasks.set(auth, persistence);
  }
  await persistence;
  // A restauração do IndexedDB é assíncrona. Sem esta espera, uma recarga rápida pode observar
  // currentUser=null por alguns milissegundos e criar outro usuário, perdendo o pareamento.
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  return (await signInAnonymously(auth)).user;
}

export async function signInAdministrator(email: string, password: string, auth = getFirebaseServices().auth): Promise<User> {
  return (await signInWithEmailAndPassword(auth, email, password)).user;
}
