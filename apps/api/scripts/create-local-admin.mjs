import {createStore,defaultDbPath} from '../src/db.js';
import {randomBytes,randomUUID,scryptSync} from 'node:crypto';
if(process.env.NODE_ENV==='production') throw Error('Local setup only');
const password=process.env.LOCAL_ADMIN_PASSWORD;
if(!password || password.length<9) throw Error('Set LOCAL_ADMIN_PASSWORD first');
const store=createStore(process.env.DB_PATH||defaultDbPath);
try {
 const email='admin@123';
 if(store.getUserByEmail(email)) throw Error('Account already exists; no changes made');
 const salt=randomBytes(16).toString('hex');
 const hash=`${salt}:${scryptSync(password,salt,64).toString('hex')}`;
 const id=randomUUID();
 store.createUser({id,name:'Admin',email,passwordHash:hash,role:'admin',status:'active'});
 store.setUserPassword(id,hash,{mustChange:true});
 store.recordActivity('Local setup','Created local administrator');
 console.log('Admin created. Change password at first login.');
} finally {store.close()}
