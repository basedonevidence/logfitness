// Opening/cancelling only stores UI intent. Commit is reachable solely through confirm().
export function createPhotoDeleteConfirmation(commit){
 let pending=null,inFlight=false;
 return {
  request(intent){if(pending||inFlight)return false;pending=Object.freeze({...intent});return true;},
  cancel(){pending=null;},
  async confirm(){
   if(!pending||inFlight)return false;
   const intent=pending;pending=null;inFlight=true;
   try{await commit(intent);return true;}finally{inFlight=false;}
  },
 };
}
