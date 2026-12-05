# Despliegue de IRIS Document AI

La aplicación publica el frontend estático en Vercel y ejecuta la API FastAPI en Render. El backend sigue usando almacenamiento temporal en memoria.

## 1. Desplegar el backend en Render

1. Confirma los cambios en tu repositorio y conecta el repositorio a Render.
2. Crea un **Blueprint** y especifica `backend/render.yaml` como ruta del archivo Blueprint.
3. Render creará un servicio web Python gratuito. El directorio raíz del servicio es `backend`; instalará `requirements.txt` e iniciará `app.main:app` en `0.0.0.0:$PORT`.
4. Cuando Render solicite variables sin sincronizar, introduce:
   - `GROQ_API_KEY`: tu clave privada de Groq, como valor secreto en el panel de Render.
   - `CORS_ORIGINS`: déjalo vacío durante la primera creación si aún no tienes el dominio de Vercel. Añade después el origen exacto de producción.
5. Espera a que el despliegue indique que está disponible y copia la URL pública del servicio desde el panel de Render. No agregues `/api` al copiarla.

El Blueprint también establece `GROQ_MODEL=openai/gpt-oss-120b`, `MAX_UPLOAD_BYTES=10485760` y `MAX_DOCUMENT_CHUNKS=40`. Puedes ajustar esos valores en el panel de Render si lo necesitas.

## 2. Configurar la URL de la API para producción

Edita `frontend/js/config.js` y asigna a `PRODUCTION_API_BASE` la URL obtenida en Render, seguida de `/api`. Por ejemplo, sustituye la cadena vacía por:

```js
const PRODUCTION_API_BASE = "https://<tu-servicio>.onrender.com/api";
```

Reemplaza `<tu-servicio>` por el nombre real de tu servicio. No se incluye un dominio supuesto. En `localhost` y `127.0.0.1`, el archivo seguirá usando automáticamente `http://localhost:8000/api`.

## 3. Desplegar el frontend en Vercel

1. Importa el mismo repositorio en Vercel.
2. Mantén el directorio raíz del proyecto en la raíz del repositorio. La configuración raíz `vercel.json` usa `frontend` como directorio de salida y no configura funciones.
3. Despliega el proyecto como sitio estático. `frontend/index.html` será la entrada y las rutas relativas de CSS, JavaScript y assets se mantienen.
4. Copia el dominio de producción que Vercel asignó al proyecto.

Después de editar `frontend/js/config.js`, vuelve a desplegar Vercel para publicar la URL de API actualizada.

## 4. Configurar CORS en Render

En el servicio de Render, establece `CORS_ORIGINS` con el origen exacto de producción de Vercel, sin ruta ni barra final. Por ejemplo:

```text
https://<tu-dominio>.vercel.app
```

Para permitir otros dominios de Vercel, como un dominio de vista previa que uses, enumera explícitamente cada origen separado por comas:

```text
https://<tu-dominio>.vercel.app,https://<otro-dominio>.vercel.app
```

Guarda el cambio y deja que Render redepliegue el servicio. Los orígenes locales `localhost` y `127.0.0.1` en los puertos 5500 y 5501 siguen permitidos por el backend. No uses `*`; CORS no acepta comodines y `allow_credentials` permanece desactivado.

## 5. Variables de entorno

| Variable | Valor/uso |
|---|---|
| `GROQ_API_KEY` | Obligatoria; introdúcela como secreto únicamente en Render o en `backend/.env` local. |
| `GROQ_MODEL` | `openai/gpt-oss-120b` (configurado en el Blueprint). |
| `MAX_UPLOAD_BYTES` | `10485760` (10 MiB, configurado en el Blueprint). |
| `MAX_DOCUMENT_CHUNKS` | `40` (configurado en el Blueprint). |
| `CORS_ORIGINS` | Orígenes web adicionales explícitos, separados por comas. Incluye el dominio de Vercel en Render. |

No escribas claves reales en archivos versionados y **no subas `backend/.env` a GitHub**. `.gitignore` excluye ese archivo; `backend/.env.example` contiene solo valores de ejemplo.

## 6. Verificación

Comprueba el estado del servicio reemplazando el marcador por la URL de Render:

```powershell
Invoke-RestMethod "https://<tu-servicio>.onrender.com/api/health"
```

La respuesta esperada es:

```json
{"status":"ok"}
```

Después, abre el dominio de Vercel y verifica el flujo completo desde el analizador:

1. Carga un PDF o TXT pequeño con texto extraíble.
2. Ejecuta el análisis y confirma que aparecen el resumen y los datos relevantes.
3. Haz una pregunta sobre el contenido desde el chat contextual.

Una respuesta HTTP en `/api/health` confirma que la API está disponible; cargar y analizar un documento también requiere una `GROQ_API_KEY` válida y suficiente cuota en Groq.

## 7. Desarrollo local

No es necesario cambiar `frontend/js/config.js` para trabajar localmente. Desde la raíz del proyecto, inicia el backend en una terminal:

```powershell
.\backend\.venv\Scripts\Activate.ps1
uvicorn app.main:app --app-dir backend --reload
```

Y el frontend en otra:

```powershell
python -m http.server 5500 --directory frontend
```

Abre <http://localhost:5500>. En desarrollo, la configuración selecciona `http://localhost:8000/api` automáticamente. Conserva la configuración local de Groq en `backend/.env`.

## Limitaciones del almacenamiento y del plan gratuito

- Los documentos y conversaciones permanecen temporalmente en memoria. Una instancia distinta del backend puede no encontrar un documento cargado en otra instancia, y un reinicio del backend puede eliminarlos.
- El plan gratuito de Render puede suspender el servicio por inactividad; la primera solicitud posterior puede tardar mientras vuelve a iniciarse.
- No se ha configurado persistencia externa ni almacenamiento compartido.
