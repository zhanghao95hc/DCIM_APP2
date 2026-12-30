import {cpSync} from 'node:fs'
for(const part of ['standard_fonts','cmaps','wasm'])cpSync('node_modules/pdfjs-dist/'+part,'public/'+part,{recursive:true})
