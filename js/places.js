/* =====================================================================
   PLACES - the standard "Stored at" list, grouped.
   Format of every line:  'Standard name | other spelling | another spelling'
   - Anything typed or saved with one of the other spellings is turned into the standard name.
   - A trailing "Area" is ignored automatically ("Workshop Area" = "Workshop"), and case/spaces/punctuation do not matter.
   - To add a place: add a line to the right group. To add a group: copy a block.  kind: 'rig' or 'office'
   ===================================================================== */
const PLACE_GROUPS=[
 {kind:'rig',en:'Drilling area',zh:'钻井区域',places:[
  'Rig Floor','Drawworks','Monkey Board','Rig Sub Base','Well Control','Cellar | Celler']},
 {kind:'rig',en:'Mud system',zh:'泥浆系统',places:[
  'Mud Tank | Reserved Mud Tank | Near Mud Tank | Near Mub Tank','Mud Pump','Mud Lab','Mud Logging Unit | Mud Log | Mud Logging','Shale Shaker | Shale Shacker']},
 {kind:'rig',en:'Power & fuel',zh:'动力与燃油',places:[
  'Generator Room | Generator','Generator Outside','Diesel Tank | Fuel Tank','VFD Room | VFD','MCC Room']},
 {kind:'rig',en:'Workshop & store',zh:'车间与仓库',places:[
  'Workshop | Workshop Area Inside','Store Room | Store','Warehouse','Chemical Storage']},
 {kind:'rig',en:'Emergency & safety',zh:'应急与安全',places:[
  'Fire Fighting Room | Fire Equipement Room | Fire Equipment Room','Fire Pit','First Aid Room','Check Post','HSE Office | HSE']},
 {kind:'rig',en:'Camp & kitchen',zh:'营地与厨房',places:[
  'Meeting Room','Chinese Meeting Room','Chinese Kitchen | Chines Cooking Room','Bangali Kitchen | Bangali Kitchen Room','Chinese Camp | Chines Leaving Area | Chinese Living Area','Kitchen']},
 {kind:'office',en:'Office',zh:'办公室',places:[
  'Common Space | Common Spcace','Conference Room','Dining','Front Desk','Kitchen']},
];

/* ---- matching ---- */
const placeKey=s=>{const k=String(s||'').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g,' ').trim().replace(/ area$/,'');return k};
const PLACE_MAP=new Map(), PLACE_NAMES=new Set();
PLACE_GROUPS.forEach(g=>g.places.forEach(p=>{const [name,...aka]=p.split('|').map(x=>x.trim());PLACE_NAMES.add(name);[name,...aka].forEach(x=>PLACE_MAP.set(placeKey(x),name))}));
/* any spelling -> the standard name (a place that is not in the list stays as typed, just tidied) */
const canonPlace=s=>{const raw=String(s||'').replace(/\s+/g,' ').trim(),k=placeKey(raw);return (k&&PLACE_MAP.get(k))||raw};

/* ---- RESERVE places: stock kept here is reserve. It is listed together and tagged; it may be used when another place is short. ---- */
const RESERVED_PLACES=['Fire Fighting Room'];
const isReserved=s=>RESERVED_PLACES.includes(canonPlace(s));
