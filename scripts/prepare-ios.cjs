const fs=require('node:fs');fs.mkdirSync('www',{recursive:true});fs.copyFileSync('index.html','www/index.html');
