import 'reflect-metadata';
import {Controller,Get,Post,Req,Body,Param,HttpCode,Module,HttpException} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {timingSafeEqual} from 'node:crypto';
import {command,operations,health,historyRead,branchRead} from './service.mjs';
const credentials=['MANAGER','READER','MAKER'].map(role=>{
 const user=process.env['CONTROL_'+role+'_USERNAME'],pass=process.env['CONTROL_'+role+'_PASSWORD'];
 if(!user||!pass||pass.length<20)throw Error('missing disposable identity');
 return {role:role.toLowerCase(),username:user,branch:'b1',credential:'Basic '+Buffer.from(user+':'+pass).toString('base64')};
});
if(process.env.CONTROL_DISPOSABLE!=='yes')throw Error('Disposable control only');
function identity(request){
 const supplied=Buffer.from(request.headers.authorization??'');
 const found=credentials.find(x=>{const want=Buffer.from(x.credential);return supplied.length===want.length&&timingSafeEqual(supplied,want);});
 if(!found)throw new HttpException({message:'unauthenticated'},401);
 return found;
}
class CreditController{
 async health(){return health();}
}
Get('/health')(CreditController.prototype,'health',Object.getOwnPropertyDescriptor(CreditController.prototype,'health'));
for(const op of operations){
 Object.defineProperty(CreditController.prototype,op,{configurable:true,value:async function(req,body){
  try{return await command(op,body,identity(req));}catch(e){
   if(e instanceof HttpException)throw e;
   if(!e.status)console.error('conventional operation failed',op,e.code??e.message);
   throw new HttpException({message:e.status?e.message:'internal error'},e.status??500);
  }
 }});
 const descriptor=Object.getOwnPropertyDescriptor(CreditController.prototype,op);
 Post('/api/'+op.replaceAll('_','-'))(CreditController.prototype,op,descriptor);
 HttpCode(200)(CreditController.prototype,op,descriptor);
 Req()(CreditController.prototype,op,0);Body()(CreditController.prototype,op,1);
}
for(const [name,path,kind] of [['creditSchedule','/api/credit-cases/:id/schedule','schedule'],['cashJournal','/api/cash-pools/:id/journal','journal'],['cashClosures','/api/cash-pools/:id/closures','closures'],['getBranch','/api/branches/:id',null]]){
 Object.defineProperty(CreditController.prototype,name,{configurable:true,value:async function(req,key){
  try{return kind?await historyRead(kind,key,req.originalUrl,identity(req)):await branchRead(key,identity(req));}
  catch(e){if(e instanceof HttpException)throw e;throw new HttpException({message:e.status?e.message:'internal error'},e.status??500);}
 }});
 const d=Object.getOwnPropertyDescriptor(CreditController.prototype,name);
 Get(path)(CreditController.prototype,name,d);Req()(CreditController.prototype,name,0);Param('id')(CreditController.prototype,name,1);
}
Controller()(CreditController);
class AppModule{}
Module({controllers:[CreditController]})(AppModule);
const app=await NestFactory.create(AppModule,{logger:['error','warn']});
await app.listen(8080,'0.0.0.0');
