const isLocalHost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);

const PRODUCTION_API_BASE = "https://iris-document-ai-api.onrender.com/api";

window.IRIS_CONFIG = Object.freeze({
  API_BASE: isLocalHost
    ? "http://localhost:8000/api"
    : PRODUCTION_API_BASE,
});