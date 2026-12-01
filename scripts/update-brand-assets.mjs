import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

// Run manually when the supplied company mark changes; never runs during startup.
const source=process.argv[2];
if(!source)throw Error('Usage: node scripts/update-brand-assets.mjs <company-logo.png>');
const directory=fileURLToPath(new URL('../public/',import.meta.url));
await sharp(path.resolve(source)).resize({width:512,height:725,fit:'inside',withoutEnlargement:true})
  .png({compressionLevel:9}).toFile(path.join(directory,'uper-logo.png'));
for(const size of [192,512]){
  // Keep the complete artwork inside the installation icon's safe centre area.
  const artwork=await sharp(path.resolve(source)).resize({width:Math.round(size*.56),height:Math.round(size*.56),fit:'inside'}).png().toBuffer();
  await sharp({create:{width:size,height:size,channels:4,background:'#ffffff'}})
    .composite([{input:artwork,gravity:'centre'}]).png({compressionLevel:9})
    .toFile(path.join(directory,`uper-logo-${size}.png`));
}
