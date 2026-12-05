const isLocalHost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
const PRODUCTION_API_BASE = "";

window.IRIS_CONFIG = Object.freeze({
  API_BASE: isLocalHost ? "http://localhost:8000/api" : PRODUCTION_API_BASE,
});
