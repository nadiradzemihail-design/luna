const key = "luna.local.v1";

export function loadState(storage = localStorage) {
  const saved = storage.getItem(key);
  if (saved === null) return { alena: null, relatives: [], history: {} };
  const state = JSON.parse(saved);
  if (!state || !Array.isArray(state.relatives) || !state.history || !("alena" in state)) {
    throw new Error("Не удалось прочитать данные «Луны».");
  }
  return state;
}

export function saveState(state, storage = localStorage) {
  storage.setItem(key, JSON.stringify(state));
}
