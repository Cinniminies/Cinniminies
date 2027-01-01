# Modelos del lector de tickets

Los usa `api/_lib/ocr.js` para leer la foto de un ticket (/admin → Compras → /api/leer-ticket).

| Archivo | Qué es |
|---|---|
| `pp-ocrv5-deteccion.onnx` | PP-OCRv5 mobile: encuentra dónde hay texto |
| `pp-ocrv5-lectura-latin.onnx` | PP-OCRv5 mobile latin: lee cada texto |
| `pp-ocrv5-letras-latin.txt` | Las letras que conoce el modelo de lectura, una por línea |

Son de [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) (Baidu, licencia Apache 2.0), en la versión ONNX de
[RapidOCR](https://github.com/RapidAI/RapidOCR) v3.10.0.
