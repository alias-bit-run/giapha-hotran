import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from './db.js';
test('lock revokes session; unlock does not restore it; login timestamp persists',()=>{
 const s=createStore(':memory:'); try {
 s.createUser({id:'test-user',name:'Test',email:'test@example.com',passwordHash:'fixture',role:'member',status:'active'});
 s.markLogin('test-user'); assert.ok(s.getUserById('test-user').lastLoginAt);
 s.createSession('fixture-token','test-user',Date.now()+60000);
 assert.ok(s.getSessionUser('fixture-token')); s.disableUser('test-user');
 assert.equal(s.getSessionUser('fixture-token'),null); assert.equal(s.listManagedUsers().find(u=>u.id==='test-user').status,'disabled');
 s.enableUser('test-user'); assert.equal(s.getSessionUser('fixture-token'),null); assert.equal(s.getUserById('test-user').status,'active');
 } finally {s.close();}
});
test('activity filters and pagination',()=>{
 const s=createStore(':memory:'); try {
 s.recordActivity('UniqueActor','created fixture'); s.recordActivity('UniqueActor','deleted fixture');
 assert.equal(s.queryActivity({actor:'UniqueActor',action:'created'}).total,1);
 assert.equal(s.queryActivity({actor:'UniqueActor',limit:1,offset:1}).rows.length,1);
 assert.equal(s.queryActivity({actor:'UniqueActor',from:'2999-01-01'}).total,0);
 } finally {s.close();}
});
