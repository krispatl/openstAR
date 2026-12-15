import {launchBrowser} from '../../scripts/browser.mjs'
import {execFileSync} from 'node:child_process'
import {serve} from '@hono/node-server'
import {createApp} from '../../apps/server/src/app.ts'
import {mkdtempSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
const token=randomUUID()
mkdirSync('tests/e2e/.out',{recursive:true})
const fixture=resolve('tests/e2e/.out/solar.y4m')
execFileSync('ffmpeg',['-loglevel','error','-y','-i','tests/e2e/solar.jpg','-vf','scale=360:480,pad=960:720:300:120:white','-pix_fmt','yuv420p',fixture])
const {app,db}=createApp({adminToken:token,dataDir:mkdtempSync('tests/e2e/.out/run-'),studioDist:resolve('apps/studio/dist'),viewerDist:resolve('apps/viewer/dist')})
const server=serve({fetch:app.fetch,port:4192,hostname:'127.0.0.1'})
const base='http://127.0.0.1:4192'
const browser=await launchBrowser({args:['--enable-unsafe-swiftshader','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+fixture]})
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}})
 page.setDefaultTimeout(15000)
 page.on('pageerror',e=>console.log(e.message))
 page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))})
 await page.goto(base+'/studio/quick/index.html')
 const [dl]=await Promise.all([page.waitForEvent('download'),page.click('#export')])
 await dl.saveAs('tests/e2e/.out/quick.zip')
 await page.goto(base+'/studio/')
 await page.fill('input[type=password]',token)
 await page.getByText('enter',{exact:true}).click()
 await page.locator('input[accept*="zip"]').setInputFiles('tests/e2e/.out/quick.zip')
 await page.locator('.editor').waitFor()
 await page.waitForTimeout(1400)
 await page.screenshot({path:'tests/e2e/.out/openstar-advanced.jpg'})
 await page.getByText('publish',{exact:true}).click()
 await page.locator('.modal .primary').click()
 const link=await page.locator('.modal .links a').first().getAttribute('href')
 console.log(link)
 await page.setViewportSize({width:640,height:480})
 await page.goto(link)
 await page.waitForTimeout(1500)
 console.log(await page.locator('body').innerText())
 await page.getByRole('button',{name:/start/i}).first().click()
 await page.waitForTimeout(7000)
 console.log(await page.locator('body').innerText())
 if(!await page.evaluate(()=>window.tether.scene.children.some(c=>c.name==='anchor:print'&&c.visible)&&Number.isFinite(window.tether.camera.projectionMatrix.elements[0])))throw Error('Missing tracked anchor');
 await page.screenshot({path:'tests/e2e/.out/openstar-published.jpg'})
}finally{await browser.close();server.close();db.close()}



