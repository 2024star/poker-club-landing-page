import jpeg from 'npm:jpeg-js@0.4.4';
import {avatarThumbnail,THUMBNAIL_MAX_BYTES} from './thumbnail.ts';

Deno.test('JPEG avatar preview reduces bytes and dimensions without changing original',()=>{
 const width=960,height=720,data=new Uint8Array(width*height*4);
 let seed=123456;
 for(let i=0;i<data.length;i+=4){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  data[i]=seed>>>24;data[i+1]=seed>>>16;data[i+2]=seed>>>8;data[i+3]=255;
 }
 const full=new Uint8Array(jpeg.encode({data,width,height},85).data);
 const before=full.slice();
 const small=avatarThumbnail(full,'image/jpeg');
 if(!small||small.length>THUMBNAIL_MAX_BYTES||small.length>=full.length/5)throw new Error('Thumbnail did not reduce egress');
 const parsed=jpeg.decode(small);
 if(parsed.width!==128||parsed.height!==96)throw new Error('Unexpected dimensions/aspect ratio');
 if(full.some((b,i)=>b!==before[i]))throw new Error('Original modified');
 console.log('Synthetic JPEG bytes:',full.length,'→',small.length);
});
Deno.test('unsupported or corrupt previews fail without returning originals',()=>{
 if(avatarThumbnail(new Uint8Array([255,216,0]),'image/jpeg')!==null)throw new Error('Invalid JPEG accepted');
 if(avatarThumbnail(new Uint8Array([137,80,78,71]),'image/png')!==null)throw new Error('Unexpected original fallback');
});

Deno.test('EXIF orientation is applied to pixels, not copied to the preview',()=>{
 const raw=jpeg.encode({width:64,height:32,data:new Uint8Array(64*32*4).fill(255)},70).data;
 // APP1 Exif TIFF, little endian, orientation=6 (90 degrees clockwise).
 const exif=new Uint8Array([255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0]);
 const full=new Uint8Array(raw.length+exif.length);
 full.set(raw.subarray(0,2));full.set(exif,2);full.set(raw.subarray(2),2+exif.length);
 const small=avatarThumbnail(full,'image/jpeg');
 if(!small)throw new Error('Preview unexpectedly absent');
 const resized=jpeg.decode(small);
 if(resized.width!==32||resized.height!==64)throw new Error('Incorrect orientation');
 if((resized as typeof resized & {exifBuffer?:Uint8Array}).exifBuffer)throw new Error('EXIF retained');
});
