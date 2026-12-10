/* ============================================================
   HR Star Gift — image-utils.js
   ย่อและบีบอัดรูปภาพฝั่งเบราว์เซอร์ก่อนอัปโหลด
   - ลดขนาดด้านยาวสุดเหลือไม่เกิน 640px
   - เข้ารหัส WebP (ถ้าเบราว์เซอร์ไม่รองรับจะถอยไป JPEG)
   - ลดคุณภาพ/ขนาดซ้ำจนกว่าไฟล์จะเล็กกว่าเพดานที่กำหนด
   รองรับรูปจากมือถือ (รวมรูปที่ถูกหมุนจาก EXIF) และไฟล์ HEIC
   ที่เบราว์เซอร์สามารถถอดรหัสได้
   ============================================================ */

const DEFAULTS = {
  maxDimension: 640,
  maxBytes: 200 * 1024,
  quality: 0.82
};

function dataUrlBytes(dataUrl) {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return 0;
  const base64 = dataUrl.slice(comma + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor(base64.length * 3 / 4) - padding);
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
    img.src = src;
  });
}

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close?.()
      };
    } catch { /* เบราว์เซอร์บางตัวอ่านรูปแบบนี้ไม่ได้ -> ลองวิธีสำรอง */ }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(url);
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      release: () => URL.revokeObjectURL(url)
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function encodeCanvas(canvas, quality) {
  let dataUrl = canvas.toDataURL('image/webp', quality);
  let type = 'image/webp';
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    type = 'image/jpeg';
  }
  return { dataUrl, type, bytes: dataUrlBytes(dataUrl) };
}

/**
 * ย่อรูปภาพจากไฟล์ที่ผู้ใช้เลือก
 * @param {File|Blob} file
 * @param {{maxDimension?:number, maxBytes?:number, quality?:number}} options
 * @returns {Promise<{dataUrl:string, type:string, bytes:number, width:number, height:number}>}
 */
export async function shrinkImage(file, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  if (!file || !String(file.type || '').startsWith('image/')) {
    throw new Error('NOT_AN_IMAGE');
  }

  const decoded = await decode(file);
  try {
    const { source, width, height } = decoded;
    const baseScale = Math.min(1, opts.maxDimension / Math.max(width, height));
    let scale = baseScale;
    let best = null;

    for (let round = 0; round < 5; round += 1) {
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('CANVAS_UNSUPPORTED');

      /* พื้นขาว ป้องกันพื้นหลังดำเมื่อต้องแปลงเป็น JPEG และทำให้รูปโปร่งใสดูสะอาด */
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, w, h);

      for (const quality of [opts.quality, 0.72, 0.62]) {
        const encoded = encodeCanvas(canvas, quality);
        if (!best || encoded.bytes < best.bytes) {
          best = { ...encoded, width: w, height: h };
        }
        if (encoded.bytes <= opts.maxBytes) {
          return { ...encoded, width: w, height: h };
        }
      }

      scale *= 0.8;
    }

    if (!best) throw new Error('IMAGE_ENCODE_FAILED');
    return best;
  } finally {
    decoded.release?.();
  }
}

export default shrinkImage;
