export const text = (value, max = 200000) => String(value ?? '').trim().slice(0, max)
export const IMAGE_EXTENSIONS = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'image/bmp': '.bmp' }
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const MAX_IMAGES = 8
