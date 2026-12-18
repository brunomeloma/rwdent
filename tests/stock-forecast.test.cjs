const test=require('node:test'), assert=require('node:assert/strict');
const {predict,expiry}=require('../rw-stock-forecast.js');
test('baixas registradas, janela exata, deduplicação e cobertura',()=>{
  const materials=[{id:5,nome:'Luva',unid:'unid',preco:749.18},{id:6,nome:'Gaze'},{id:7,nome:'Arquivado',arquivado:true}], balances={5:{atual:10,min:5,compra:6}};
  const mk=(id,dataFinal,qtd,status='finalizada')=>({id,dataFinal,status,consumo:qtd===null?null:[{matId:5,qtd}]});
  const sales=[mk(1,'2026-12-18',15),mk(2,'2026-12-17',15),mk(3,'2026-12-16',15),mk(3,'2026-12-16',15),mk(4,'2026-12-16',99,'cancelada'),
    mk(5,'2026-12-15',null),mk(6,'2026-11-18',99),mk(7,'2026-12-19',99),mk(8,'2026-12-16',-1),mk(9,'2026-02-30',99)];
  const before=JSON.stringify({materials,balances,sales});
  const r=predict(materials,balances,sales,'2026-12-18');
  assert.equal(r.rows[0].used,45);assert.equal(r.rows[0].cover,10/(45/30));assert.equal(r.rows[0].level,3);assert.equal(r.rows[1].actual,null);
  assert.equal(r.valid,3);assert.equal(r.missing,2);assert.equal(r.rows.length,2);
  assert.equal(predict(materials,balances,sales.slice(0,1),'2026-12-18').rows[0].cover,null);
  assert.equal(JSON.stringify({materials,balances,sales}),before);
});
test('validade, mudança de ano e datas impossíveis',()=>{
  assert.equal(expiry('2026-12-17','2026-12-18').text,'Vencido');
  assert.equal(expiry('2026-12-18','2026-12-18').text,'Vence hoje');
  assert.equal(expiry('2027-01-17','2026-12-18').n,30);
  assert.equal(expiry('2027-01-18','2026-12-18').text,'Em dia');
  assert.equal(expiry('2026-02-29','2026-12-18'),null);
});
