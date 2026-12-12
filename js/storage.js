(function (root) {
  "use strict";

  const LOCAL_KEY = "boundary-board-state-v5";
  const CHANNEL = "boundary-board-live-v5";
  let mode = "local";
  let db = null;
  let auth = null;
  let docRef = null;
  let unsubscribe = null;
  let broadcast = null;
  let stateCallback = function () {};
  let modeCallback = function () {};
  let authCallback = function () {};

  function clean(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function configured() {
    const config = root.BOUNDARY_FIREBASE_CONFIG || {};
    return Boolean(config.apiKey && config.projectId && config.appId);
  }

  function localState() {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_KEY));
      return saved && saved.version === 5 ? saved : root.BoundaryEngine.emptyState();
    } catch (error) {
      return root.BoundaryEngine.emptyState();
    }
  }

  function setMode(nextMode, detail) {
    mode = nextMode;
    modeCallback({ mode, detail: detail || "" });
  }

  function initLocal(detail) {
    setMode("local", detail || "Firebase is not configured");
    stateCallback(localState());
    if ("BroadcastChannel" in root) {
      broadcast = new BroadcastChannel(CHANNEL);
      broadcast.onmessage = (event) => stateCallback(event.data);
    }
    root.addEventListener("storage", (event) => {
      if (event.key === LOCAL_KEY && event.newValue) {
        try { stateCallback(JSON.parse(event.newValue)); } catch (error) { /* ignore malformed external data */ }
      }
    });
  }

  function firebaseError(error) {
    console.error("Boundary Board Firebase error:", error);
    const detail = error && error.message ? error.message : String(error);
    setMode("firebase-error", detail);
  }

  async function initialize(options) {
    stateCallback = options.onState || stateCallback;
    modeCallback = options.onMode || modeCallback;
    authCallback = options.onAuth || authCallback;

    if (!configured() || !root.firebase) {
      initLocal(!configured() ? "Add the Firebase web configuration" : "Firebase SDK did not load");
      return;
    }

    try {
      const app = root.firebase.apps.length ? root.firebase.app() : root.firebase.initializeApp(root.BOUNDARY_FIREBASE_CONFIG);
      db = app.firestore();
      auth = app.auth ? app.auth() : null;
      docRef = db.collection("boundaryBoard").doc("state");
      setMode("firebase", "Connected to Cloud Firestore");

      if (auth) {
        auth.onAuthStateChanged((user) => authCallback(user || null));
      } else {
        authCallback(null);
      }

      unsubscribe = docRef.onSnapshot((snapshot) => {
        if (snapshot.exists) {
          const incoming = snapshot.data();
          stateCallback(incoming && incoming.version === 5 ? incoming : root.BoundaryEngine.emptyState());
        } else {
          stateCallback(root.BoundaryEngine.emptyState());
        }
      }, firebaseError);
    } catch (error) {
      firebaseError(error);
    }
  }

  async function save(state) {
    const payload = clean(state);
    payload.updatedAt = new Date().toISOString();
    if (mode === "firebase") {
      if (!auth || !auth.currentUser) throw new Error("Sign in with the scorer account before saving.");
      await docRef.set(payload);
      return payload;
    }
    if (mode === "firebase-error") throw new Error("Firebase is not available. Fix the displayed connection error before scoring.");
    localStorage.setItem(LOCAL_KEY, JSON.stringify(payload));
    if (broadcast) broadcast.postMessage(payload);
    stateCallback(payload);
    return payload;
  }

  async function signIn(email, password) {
    if (mode !== "firebase" || !auth) throw new Error("Firebase Authentication is not available.");
    return auth.signInWithEmailAndPassword(email, password);
  }

  async function signOut() {
    if (auth) await auth.signOut();
  }

  function currentUser() {
    return auth && auth.currentUser ? auth.currentUser : null;
  }

  function exportState(state) {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `boundary-board-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function close() {
    if (unsubscribe) unsubscribe();
    if (broadcast) broadcast.close();
  }

  root.BoundaryStorage = { initialize, save, signIn, signOut, currentUser, exportState, close, configured, getMode: () => mode };
})(typeof globalThis !== "undefined" ? globalThis : window);
