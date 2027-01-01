import { sb } from './db.js';
import '../../achicar-imagen.js';

// Fotos para la web: se achican en el navegador (lado mayor 1200 px, WebP o JPEG) y se suben a un
// bucket público de Supabase Storage ("sabores" o "web"). En la base queda la URL pública; también
// vale una ruta del sitio (img/…).
const LADO_MAX = 1200;

// src para mostrarla dentro de /admin (las rutas del sitio son relativas a la raíz).
export const srcFoto = (f) => (!f ? null : /^https?:\/\//.test(f) ? f : `/${f.replace(/^\/+/, '')}`);

const rutaEnBucket = (bucket, url) => url?.match(new RegExp(`/storage/v1/object/public/${bucket}/(.+)$`))?.[1] ?? null;

// Achica la foto (`achicar`: las opciones de achicarImagen) y la sube. Devuelve su ruta en el bucket: `nombre` más la extensión.
export async function subirAlBucket(bucket, nombre, archivo, { achicar, cacheControl }) {
  const blob = await globalThis.achicarImagen(archivo, achicar)
    .catch(() => { throw new Error('No se pudo leer la imagen'); });
  if (!blob) throw new Error('No se pudo achicar la imagen');
  const ruta = `${nombre}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
  const { error } = await sb.storage.from(bucket).upload(ruta, blob, { contentType: blob.type, cacheControl });
  if (error) throw new Error(`No se pudo subir la foto: ${error.message}`);
  return ruta;
}

// WebP si el navegador lo genera; si no, JPEG.
export async function subirFoto(bucket, archivo, base) {
  const nombre = `${(base || 'foto').toLowerCase().replace(/[^a-z0-9-]+/g, '-')}-${Date.now()}`;
  const ruta = await subirAlBucket(bucket, nombre, archivo, {
    achicar: { ladoMax: LADO_MAX, tipos: ['image/webp', 'image/jpeg'], calidad: 0.82 }, cacheControl: '31536000',
  });
  return sb.storage.from(bucket).getPublicUrl(ruta).data.publicUrl;
}

// Borra una foto del bucket si es de ese bucket (las rutas img/… y los links externos no se tocan).
export async function borrarFotoDelBucket(bucket, url) {
  const ruta = rutaEnBucket(bucket, url);
  if (ruta) await sb.storage.from(bucket).remove([decodeURIComponent(ruta)]).catch(() => {});
}
