import {unzipSync,strFromU8} from 'fflate'
import {parseManifest} from '@tether/engine'
import type {Api} from './api'

export async function importQuick(file:File,api:Api) {
 const allowed=new Set(['target.jpg','art.glb','manifest.json','project.json'])
 let total=0
 const zip=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:e=>{
   if(!allowed.has(e.name))return false
   if((total+=e.originalSize)>160000000)throw Error('Project exceeds 160 MB')
   return true
 }})
 if(!zip['project.json']||!zip['manifest.json']||!zip['target.jpg']||!zip['art.glb'])throw Error('Open the ZIP in Quick Studio and export it again to upgrade it.')
 const m=parseManifest(JSON.parse(strFromU8(zip['manifest.json'])))
 const [target]=m.targets
 const model=target?.content.find(c=>c.type==='model')
 if(m.targets.length!==1||!model||target.content.length!==2||target.content[0].type!=='group')throw Error('Expected a Quick Studio scene')
 const project=await api.create(m.title)
 try{
 const upload=async(name:string,type:string)=>api.upload(project.id,new File([zip[name] as BlobPart],name,{type}))
 target.image=(await upload('target.jpg','image/jpeg')).path
 model.src=(await upload('art.glb','model/gltf-binary')).path
 m.tracking={...m.tracking,provider:'8thwall',engineSrc:undefined,imageTargetData:[]}
 await api.save(project.id,m)
 return project.id
 }catch(e){await api.remove(project.id);throw e}
}
