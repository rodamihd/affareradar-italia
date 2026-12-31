import {readFileSync,statSync} from 'node:fs';
import {reviewIntake} from './review.mjs';
const [file,now]=process.argv.slice(2);
try{if(!file||!now||statSync(file).size>1000000)throw Error('INPUT');const data=JSON.parse(readFileSync(file,'utf8'));process.stdout.write(JSON.stringify(reviewIntake(data,now),null,2)+'\n');}catch{process.stderr.write('INVALID_INPUT\n');process.exitCode=1;}
