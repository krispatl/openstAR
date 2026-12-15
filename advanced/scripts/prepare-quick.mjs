import {cpSync, mkdirSync} from "node:fs"
import {execFileSync} from "node:child_process"
import {fileURLToPath} from "node:url"
const root=fileURLToPath(new URL("../../",import.meta.url))
execFileSync(process.execPath,["build.mjs"],{cwd:root,stdio:"inherit"})
const xr="apps/viewer/public/_tether/engine"
mkdirSync(xr,{recursive:true})
cpSync("../dist","apps/studio/public/quick",{recursive:true})
cpSync("../dist/engine",xr,{recursive:true})
cpSync("../dist/licenses.txt",xr+"/licenses.txt")
