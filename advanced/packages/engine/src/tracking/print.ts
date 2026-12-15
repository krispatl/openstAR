import type {TrackerTargetInfo} from './types'
export async function compilePrint(t:TrackerTargetInfo){
 if(!t.image)throw Error('Choose a print for '+t.name)
 const response=await fetch(t.image)
 if(!response.ok)throw Error('Missing print for '+t.name)
 const img=await createImageBitmap(await response.blob())
 const {width,height}=img
 if(Math.abs(width/height-.75)>.002){img.close();throw Error('8th Wall needs a portrait 3:4 print. Crop it in Quick Studio or use MindAR.')}
 const canvas=document.createElement('canvas')
 canvas.width=480;canvas.height=640
 const g=canvas.getContext('2d')!
 g.fillStyle='white';g.fillRect(0,0,480,640)
 g.filter='grayscale(100%)';g.drawImage(img,0,0,480,640);img.close()
 return {name:t.providerName,type:'PLANAR',imagePath:canvas.toDataURL(),metadata:null,properties:{width,height,originalWidth:width,originalHeight:height,isRotated:false,left:0,top:0},resources:{originalImage:t.image,croppedImage:t.image,thumbnailImage:t.image,luminanceImage:'luma.png'},created:Date.now(),updated:Date.now()}
}
