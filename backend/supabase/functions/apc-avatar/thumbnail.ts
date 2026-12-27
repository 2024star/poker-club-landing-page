// Private list previews only: no external image service or persistent thumbnail storage.
import jpeg from 'npm:jpeg-js@0.4.4';

export const THUMBNAIL_MAX_BYTES = 50 * 1024;
const MAX_SIDE = 128;

// The browser applied JPEG EXIF orientation to the original. Rotate pixels in
// the miniature instead of retaining any EXIF metadata (which can be private).
function exifOrientation(exif?: Uint8Array) {
  if (!exif || exif.length < 9) return 1;
  try {
    const base = exif[0]===0 ? 1 : 0;
    const view = new DataView(exif.buffer,exif.byteOffset,exif.byteLength);
    const marker=view.getUint16(base);
    if(marker!==0x4949&&marker!==0x4d4d)return 1;
    const little=marker===0x4949;
    if(view.getUint16(base+2,little)!==42)return 1;
    const offset=base+view.getUint32(base+4,little),count=view.getUint16(offset,little);
    for(let i=0;i<count;i++){
      const at=offset+2+i*12;
      if(at+12>view.byteLength)break;
      if(view.getUint16(at,little)===0x0112&&view.getUint16(at+2,little)===3&&view.getUint32(at+4,little)===1){
        const o=view.getUint16(at+8,little);return o>=1&&o<=8?o:1;
      }
    }
  }catch{/* Malformed metadata is ignored. */}
  return 1;
}
function rotatePreview(data:Uint8Array,width:number,height:number,orientation:number){
  if(orientation===1)return {data,width,height};
  const swap=orientation>=5,w=swap?height:width,h=swap?width:height;
  const pixels=new Uint8Array(data.length);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    let tx=x,ty=y;
    switch(orientation){
      case 2:tx=width-1-x;break;
      case 3:tx=width-1-x;ty=height-1-y;break;
      case 4:ty=height-1-y;break;
      case 5:tx=y;ty=x;break;
      case 6:tx=height-1-y;ty=x;break;
      case 7:tx=height-1-y;ty=width-1-x;break;
      case 8:tx=y;ty=width-1-x;break;
    }
    const src=(y*width+x)*4,dst=(ty*w+tx)*4;
    pixels.set(data.subarray(src,src+4),dst);
  }
  return {data:pixels,width:w,height:h};
}

export function avatarThumbnail(bytes: Uint8Array, mime: string) {
  // All measured live captures are JPEG. Never return a full-resolution file as a
  // fallback for an unsupported preview; the explicit original view still supports it.
  if (mime !== 'image/jpeg') return null;
  try {
    const src = jpeg.decode(bytes, {
      useTArray: true, formatAsRGBA: true, tolerantDecoding: false,
      maxResolutionInMP: 8, maxMemoryUsageInMB: 72,
    });
    if (!src.width || !src.height || src.data.length !== src.width * src.height * 4) return null;
    const factor = Math.min(1, MAX_SIDE / Math.max(src.width, src.height));
    const width = Math.max(1, Math.round(src.width * factor));
    const height = Math.max(1, Math.round(src.height * factor));
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      const sy = Math.max(0, Math.min(src.height - 1, (y + .5) * src.height / height - .5));
      const y0 = Math.floor(sy), y1 = Math.min(src.height - 1, y0 + 1), fy = sy - y0;
      for (let x = 0; x < width; x++) {
        const sx = Math.max(0, Math.min(src.width - 1, (x + .5) * src.width / width - .5));
        const x0 = Math.floor(sx), x1 = Math.min(src.width - 1, x0 + 1), fx = sx - x0;
        const out = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) {
          const top = src.data[(y0 * src.width + x0) * 4 + c] * (1 - fx) + src.data[(y0 * src.width + x1) * 4 + c] * fx;
          const bottom = src.data[(y1 * src.width + x0) * 4 + c] * (1 - fx) + src.data[(y1 * src.width + x1) * 4 + c] * fx;
          data[out + c] = Math.round(top * (1 - fy) + bottom * fy);
        }
        data[out + 3] = 255;
      }
    }
    // The re-encoded preview also omits original EXIF metadata.
    const orientation=exifOrientation((src as typeof src & {exifBuffer?:Uint8Array}).exifBuffer);
    const encoded = jpeg.encode(rotatePreview(data,width,height,orientation), 72).data;
    return encoded.length <= THUMBNAIL_MAX_BYTES ? new Uint8Array(encoded) : null;
  } catch {
    return null; // Fail closed for malformed or oversized images.
  }
}
