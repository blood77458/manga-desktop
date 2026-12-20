import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const profile=fs.mkdtempSync(path.resolve('.local/input-'))
const app=await electron.launch({
 executablePath:path.resolve(process.argv[2] || 'node_modules/electron/dist/electron.exe'),
 args:process.argv[2]?[]:['.'],env:{...process.env,HUAXU_PROFILE:profile},timeout:15000
})
try{
 const w=await app.firstWindow({timeout:10000})
 w.setDefaultTimeout(4000)
 const click=name=>w.getByRole('button',{name,exact:true}).click()
 const box=w.getByLabel('创作要求')
 await box.click()
 await w.keyboard.type('abc')
 await w.keyboard.insertText('中文')
 assert.equal(await box.inputValue(),'abc中文')
 await click('画格属性')
 for(const accept of [false,true]){
  await click('单幅')
  await w.getByRole('dialog').waitFor()
  if(accept)await click('确认')
  else await w.keyboard.press('Escape')
  await w.getByRole('dialog').waitFor({state:'hidden'})
 }
 await w.getByLabel('场景与光影').click()
 await w.keyboard.insertText('晴天')
 assert.ok((await w.getByLabel('场景与光影').inputValue()).includes('晴天'))
 await click('创作助手')
 await w.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='创作要求')
 await w.keyboard.press('End')
 await w.keyboard.press('Shift+Enter')
 await w.keyboard.insertText('继续输入')
 assert.equal(await box.inputValue(),'abc中文\n继续输入')
 await w.locator('[title="删除页面"]').click()
 await click('取消')
 await box.click()
 await w.keyboard.press('Control+End')
 await w.keyboard.type('ok')
 assert.ok((await box.inputValue()).endsWith('ok'))
 console.log('PASS assistant, layout cancel/confirm, inspector, tab focus, newline, delete cancel')
}finally{await app.close()}
