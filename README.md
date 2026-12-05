# IRIS Document AI

Aplicación web en español, desarrollada por Mijael Damian bajo la marca MJD Labs, para extraer texto de PDF y TXT, generar análisis documental con Groq y el modelo configurado por entorno, y responder preguntas respaldadas por el documento. La interfaz usa HTML, CSS y JavaScript vanilla; la API utiliza FastAPI. Los documentos se conservan únicamente en memoria mientras el proceso del backend está activo.

## Tecnologías

- Python 3.10 o posterior, FastAPI, Pydantic y Uvicorn
- PyMuPDF para extracción de PDF
- SDK oficial de Groq y `python-dotenv`
- HTML5, CSS3 y JavaScript vanilla con Fetch API
- pytest y FastAPI TestClient para pruebas

## Requisitos

- Python 3.10+
- Una API key de Groq: [console.groq.com/keys](https://console.groq.com/keys)
- Windows PowerShell (las instrucciones de abajo asumen que la terminal está en la raíz del proyecto)

## Instalación y configuración en Windows

```powershell
cd C:\Users\Lenovo\analizador-documentos-ia
py -3 -m venv backend\.venv
.\backend\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```

En `backend\.env`, define `GROQ_API_KEY` con tu clave privada y `GROQ_MODEL=openai/gpt-oss-120b`. No incluyas la clave en el frontend ni la compartas. El mismo valor de `GROQ_MODEL` se utiliza para el análisis por fragmentos, el resumen y extracción estructurada, y las preguntas y respuestas.

## Ejecutar

Abre dos terminales PowerShell desde la raíz del proyecto.

Terminal 1 — backend:

```powershell
cd C:\Users\Lenovo\analizador-documentos-ia
.\backend\.venv\Scripts\Activate.ps1
uvicorn app.main:app --app-dir backend --reload
```

Terminal 2 — frontend:

```powershell
cd C:\Users\Lenovo\analizador-documentos-ia
python -m http.server 5500 --directory frontend
```

Abre <http://localhost:5500>. La documentación interactiva de la API está disponible en <http://localhost:8000/docs> y el estado del servicio en <http://localhost:8000/api/health>.

## Funcionalidades

- Carga por selector o arrastrar y soltar, validación de PDF/TXT y tamaño máximo de 10 MB.
- Extracción de texto, vista previa, conteo de caracteres y páginas, y rechazo de archivos vacíos/no procesables.
- Resumen, ideas, conclusiones, palabras clave, entidades, fechas, cifras y conceptos generados por Groq.
- Chunking de documentos largos con análisis por etapas y recuperación léxica de fragmentos para preguntas.
- Chat contextual con respuestas restringidas al documento y rechazo indicado por el modelo cuando falta información.
- Identidad visual Liquid Glass, fondo oficial local de IRIS y fondos predefinidos personalizables.
- Tema claro/oscuro, opacidad, desenfoque, iluminación, posición y ajuste del fondo adaptables y persistentes.
- Imágenes personalizadas JPG/JPEG, PNG o WEBP (máximo 10 MB), validadas y almacenadas localmente en IndexedDB; nunca se envían al backend.
- Limpieza del documento en memoria, notificaciones y diseño adaptable.

Las preferencias de apariencia se guardan en `localStorage`; la imagen personalizada se almacena como archivo en IndexedDB. Al restaurar los valores predeterminados se recuperan el tema oscuro y el fondo oficial SVG de IRIS. Si una imagen personalizada no se puede recuperar, se aplica el fondo oficial.

El límite de procesamiento predeterminado es de 40 fragmentos, con 9.000 caracteres por fragmento y solapamiento. Se configura mediante `MAX_DOCUMENT_CHUNKS`. Los límites de carga se pueden ajustar con `MAX_UPLOAD_BYTES`. Los PDF escaneados que no contienen una capa de texto no se procesan: esta versión no implementa OCR.

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/health` | Estado del backend |
| `POST` | `/api/documents/upload` | Recibe `multipart/form-data` (`file`), valida y extrae texto |
| `POST` | `/api/documents/{document_id}/analyze` | Analiza y estructura el documento con Groq |
| `POST` | `/api/documents/{document_id}/ask` | Recibe JSON `{"question":"..."}` y devuelve una respuesta basada en fragmentos relevantes |
| `DELETE` | `/api/documents/{document_id}` | Elimina el documento de la memoria |

Las respuestas de error usan `{"error":{"code":"...","message":"..."}}`. Los errores de autenticación de Groq, límite de solicitudes, conexión y timeout se reportan diferenciados. El chat opcionalmente acepta `history`, una lista reciente de mensajes `role`/`content`; el documento sigue siendo la única fuente de hechos.

## Pruebas

Desde la raíz, con el entorno virtual activado:

```powershell
python -m pytest backend\tests -q
```

Las pruebas cubren extracción TXT/PDF, archivos vacíos y PDF sin texto, fragmentación y recuperación, validación de carga, flujo de API, limpieza y errores del servicio IA. Las llamadas reales a Groq requieren una clave y conexión válidas; no se usan respuestas simuladas en la aplicación.
