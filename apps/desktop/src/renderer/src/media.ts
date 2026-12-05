/** URL de una imagen de la carpeta media (miniatura por defecto). */
export function mediaUrl(file: string, thumb = true): string {
  return `grimoire-media://m/${thumb ? file.replace(/\.jpg$/, '-t.jpg') : file}`
}
