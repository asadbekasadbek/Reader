import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanText, completedIds, makeQueue, modelPath, validateSettings } from '../extension/core.js';
import { linesFromContent } from '../extension/pdf-text.js';
test('migration discards cloud keys and keeps only local voice settings', () => {
  const settings=validateSettings({apiKey:'obsolete-secret',region:'westeurope',language:'ru-RU',voice:'ru-RU-SvetlanaNeural'});
  assert.equal(settings.engine,'system');assert.equal(settings.voice,'ru_RU-irina-medium');assert.ok(!JSON.stringify(settings).includes('obsolete-secret'));
});
test('voice follows target language and speed is bounded',()=>{
  const settings=validateSettings({language:'en-US',voice:'ru_RU-irina-medium',rate:Infinity});assert.equal(settings.voice,'en_US-lessac-medium');assert.equal(settings.rate,2);
});
test('long original text retains source IDs and every word',()=>{
  const text='Hello world. Original English stays highlighted. '.repeat(150),queue=makeQueue([{text,id:'original-p2',page:2}]);assert.ok(queue.length>1);assert.equal(queue.map(item=>item.text).join(' '),cleanText(text));assert.ok(queue.every(item=>item.id==='original-p2'&&item.page===2&&item.text.length<=600));
});
test('unbroken text never splits UTF16 emoji pairs',()=>{const text='a'+'🌻'.repeat(1000),queue=makeQueue([{text}]);assert.equal(queue.map(item=>item.text).join(''),text);assert.ok(queue.every(item=>!/[\uD800-\uDBFF]$/.test(item.text)));});
test('empty or oversized input errors without silent truncation',()=>{assert.throws(()=>makeQueue([{text:'  '}]),/Не найден текст/);assert.throws(()=>makeQueue([{text:'x'.repeat(500001)}]),/500 000/);});
test('skipped source text is never colored as read',()=>{
  const queue=[{id:'first'},{id:'second'},{id:'second'},{id:'third'}];assert.deepEqual(completedIds(queue,[0,3]),['first','third']);assert.deepEqual(completedIds(queue,[1]),[]);assert.deepEqual(completedIds(queue,[1,2]),['second']);
});
test('model paths are restricted to the bundled voice catalogue',()=>{assert.equal(modelPath('ru_RU-irina-medium'),'ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx');assert.throws(()=>modelPath('../../evil'),/Неизвестный/);});
test('PDF source text and geometry retain stable IDs across rendering',()=>{
  const item=(str,x,y)=>({str,width:30,height:12,transform:[12,0,0,12,x,y]});const lines=linesFromContent([item('Original',10,700),item('English',45,700),item('Next line',10,680)],2);assert.equal(lines.length,2);assert.equal(lines[0].text,'Original English');assert.equal(lines[0].id,'pdf-2-0');assert.equal(lines[0].width,65);assert.equal(lines[1].page,2);
});
