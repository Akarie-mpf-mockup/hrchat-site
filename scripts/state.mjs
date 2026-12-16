import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

export async function syncState({mode, uri, token, initialize = false, directory = '.private', request = fetch}) {
 const match = uri?.match(/^gs:\/\/([^/]+)\/(.+)$/);
 if (!match) throw Error('ARTICLE_STATE_GCS_URI must name a private GCS object');
 if (!['load','save'].includes(mode)) throw Error('Use load or save');
 const headers = {Authorization:`Bearer ${token}`};
 const [,bucket,object] = match;
 const endpoint = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(object)}`;
 fs.mkdirSync(directory,{recursive:true});
 const generationFile = path.join(directory,'generation'), stateFile = path.join(directory,'state.json');
 if (mode === 'load') {
  const response = await request(endpoint,{headers});
  if (response.status === 404 && initialize) {
   fs.writeFileSync(generationFile,'0');
   fs.writeFileSync(stateFile,JSON.stringify({version:1,articles:[]}));
  } else {
   if (!response.ok) throw Error(`State load failed: ${response.status}; initialize explicitly only on first run`);
   const metadata = await response.json();
   if (!/^[1-9]\d*$/.test(metadata.generation)) throw Error('Invalid GCS generation');
   const content = await request(`${endpoint}?alt=media&generation=${metadata.generation}`,{headers});
   if (!content.ok) throw Error(`State read failed: ${content.status}`);
   fs.writeFileSync(generationFile,metadata.generation);
   fs.writeFileSync(stateFile,await content.text());
  }
 } else {
  const generation = fs.readFileSync(generationFile,'utf8').trim();
  if (!/^\d+$/.test(generation)) throw Error('Invalid saved GCS generation');
  const response = await request(`https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?uploadType=media&name=${encodeURIComponent(object)}&ifGenerationMatch=${generation}`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:fs.readFileSync(stateFile)});
  if (!response.ok) throw Error(`State save failed: ${response.status}; do not deploy; retry with fresh state`);
 }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
 await syncState({mode:process.argv[2],uri:process.env.ARTICLE_STATE_GCS_URI,initialize:process.env.INITIALIZE_ARTICLE_STATE === 'true',token:execFileSync('gcloud',['auth','print-access-token'],{encoding:'utf8'}).trim()});
}
