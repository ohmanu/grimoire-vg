/** Nombre de archivo en la carpeta media: hash del original + sufijo de miniatura. */
export const MEDIA_FILE = /^[a-f0-9]{24}(-t)?\.jpg$/

export const thumbName = (file: string) => file.replace(/\.jpg$/, '-t.jpg')
