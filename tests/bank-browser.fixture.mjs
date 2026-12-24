// Gera uma página descartável com os componentes reais e transporte sintético offline.
import { build } from "esbuild";
import { copyFile, writeFile } from "node:fs/promises";
import path from "node:path";

const directory = process.argv[2];
if (!directory) throw new Error("Informe o diretório temporário de saída.");
const fixture = `
const ops = new Map();
let linkedFolder = location.hash === "#documents-existing" ? "pasta-existente" : location.hash.startsWith("#documents") ? null : "cliente-sintetico";
const product = location.hash === "#auto" ? "AUTO_EQUITY" : ["#sfi","#seller","#retry","#submission-ready"].includes(location.hash) ? "REAL_ESTATE_FINANCING" : "HOME_EQUITY";
const requests = window.bankRequests = [];
if(["#outcomes","#submission-ready"].includes(location.hash)){
 for(const bank of ["creditas","cashme","galleria"])ops.set(bank,{institution:bank,product,preparation_id:bank,preview_id:bank,mode:"automatic"});
}
if(location.hash==="#legacyGalleria")ops.set("galleria",{institution:"galleria",product,preparation_id:"galleria",preview_id:"legacy",mode:"automatic"});
if(location.hash==="#retry"){
 ops.set("creditas",{institution:"creditas",product,proposal_id:"proposta-historica",mode:"automatic"});
 ops.set("cashme",{institution:"cashme",product,preparation_id:"cashme",preview_id:"old-cashme",mode:"automatic",preview_error:"Prévia CashMe anterior falhou."});
}
const field = (key,label,canonical,options={}) => ({
  key,label,type:canonical==="cpf"?"cpf":canonical==="credit_amount"||canonical==="property_value"?"money":canonical==="property_area"?"area":"text",required:canonical!=="property_area",options:Object.keys(options),
  form:{key:canonical,label,options}
});
export async function bankCall(input){
 const {action,institution:bank}=input;
 requests.push({action,bank});
 const op=ops.get(bank);
 const sfi=bank==="cashme" && product==="REAL_ESTATE_FINANCING";
 const fields=sfi?[field("credit_amount","Crédito desejado","credit_amount"),field("property_value","Valor do imóvel","property_value"),
   field("cashme_client_is_owner","O cliente já é o proprietário do imóvel?","cashme_client_is_owner",{Sim:"Sim","Não":"Não"}),
   field("cashme_owner_confirmed","Titularidade confirmada na documentação do imóvel?","cashme_owner_confirmed",{Sim:"Sim","Não":"Não"}),
   field("cashme_ownership_structure","Estrutura da titularidade","cashme_ownership_structure",{"Único proprietário PF":"Único proprietário PF","Múltiplos proprietários":"Múltiplos proprietários"}),
   {...field("cashme_seller_name","Nome completo do vendedor","cashme_seller_name"),when:["cashme_client_is_owner","Não"]},
   {...field("cashme_seller_cpf","CPF do vendedor","cashme_seller_cpf"),type:"cpf",when:["cashme_client_is_owner","Não"]},
   {...field("cashme_seller_marital_status","Estado civil do vendedor","cashme_seller_marital_status",{Casado:"Casado",Solteiro:"Solteiro"}),when:["cashme_client_is_owner","Não"]},
   {...field("cashme_seller_consent_required","A CashMe confirmou a necessidade de anuência?","cashme_seller_consent_required",{Sim:"Sim","Não":"Não",Pendente:"Pendente"}),when:["cashme_seller_marital_status","Casado"]},
   {...field("cashme_seller_spouse_name","Nome completo do cônjuge do vendedor","cashme_seller_spouse_name"),when:["cashme_seller_consent_required","Sim"]},
   {...field("cashme_seller_spouse_cpf","CPF do cônjuge do vendedor","cashme_seller_spouse_cpf"),type:"cpf",when:["cashme_seller_consent_required","Sim"]}]:[field(bank+"_cpf","CPF","cpf"),field(bank+"_civil","Estado civil","marital_status",bank==="galleria"?{"Casado(a)":"Casado"}:{Casado:"Casado"})];
 if(bank==="galleria")fields.push(field("galleria_responsible","Responsável","galleria_responsible"),field("galleria_property_area","Área construída","property_area"));
 switch(action){
 case "portfolioStart":
 case "portfolioCoverage":
   return input.institutions.map(institution=>({institution,total:institution==="creditas"?2:0,last_success:"2026-12-20T12:00:00Z",
     job:{status:institution==="cashme"?"failed":"completed",proposals_found:institution==="creditas"?2:0,proposals_processed:institution==="creditas"?2:0,
       proposals_failed:0,finished_at:"2026-12-23T12:00:00Z",errors:institution==="cashme"?[{reason:"authentication_required"}]:[]}}));
 case "portfolioList":
   return {total:2,items:[["portfolio-001","Cliente da carteira","create"],["portfolio-002","Titular pendente","review"]]
     .map(([proposal,name,situation])=>({institution:bank,proposal,name,situation,product:"Home Equity",revision:1,seen:"2026-12-23T12:00:00Z",
        status:"Aprovado",updated:"2026-12-20",documentEnd:situation==="create"?"4725":null,lead:null,candidates:[]}))};
 case "portfolioLeadSearch":
   return [{id:"6d8a4fc0-0baf-45bf-8d74-d4abc3a5fb24",client_name:"Cliente existente sintético"}];
 case "portfolioImport":
   return input.items.map(({institution,proposal,decision,lead,document})=>{
     if(decision==="review" && lead!=="6d8a4fc0-0baf-45bf-8d74-d4abc3a5fb24")throw new Error("Selecione o cadastro encontrado.");
     if(decision==="reviewCreate" && document!=="52998224725")throw new Error("Confira o documento de teste.");
     return {institution,proposal,result:decision==="review"?"linked":"created"};
   });
 case "load":return {product,client:linkedFolder,operations:[...ops.values()],audit:[],transfers:[]};
 case "folderSearch":if(location.hash==="#documents-offline")throw new Error("Nextcloud indisponível.");return [{id:"pasta-existente",name:"Cliente Sintético",path:"Crédito/Cliente Sintético"}];
 case "folderSelect":if(!input.confirmed || input.client!=="pasta-existente")throw new Error("Confirmação obrigatória.");linkedFolder=input.client;return {};
 case "folderCreate":linkedFolder="pasta-existente";return {reused_folder:true};
 case "formContext":return {defaults:{cpf:"00000000000",marital_status:"Casado",property_value:"500000",credit_amount:"200000",property_area:"120.50",cashme_client_is_owner:location.hash==="#seller"?"Não":"Sim",
 cashme_owner_confirmed:"Sim",cashme_ownership_structure:"Único proprietário PF",cashme_seller_name:"Vendedor Sintético",cashme_seller_cpf:"11144477735",
 cashme_seller_marital_status:"Casado",cashme_seller_consent_required:"Sim",cashme_seller_spouse_name:"Anuente Sintético",cashme_seller_spouse_cpf:"12345678909"},documents:[]};
 case "catalog":return ["creditas","cashme","galleria"].map(id=>({id,products:id==="creditas"?["HOME_EQUITY","AUTO_EQUITY","REAL_ESTATE_FINANCING"]:id==="galleria"?["HOME_EQUITY","GALLERIA_FINANCING_50_LTV"]:["HOME_EQUITY","REAL_ESTATE_FINANCING"]}));
 case "details":return {items:[],total:0};
 case "form":return {fields,documents:[],checklist:{items:[]},defaults:sfi?{property_value:"500000",credit_amount:"200000"}:{cpf:"00000000000"},preview_available:true,sfi_draft_available:sfi,sfi_participant_draft_available:false,portal_limit:"Prévia de teste"};
 case "saveReview":return {revision:input.revision+1};
 case "prepare":{const item=op?.preparation_id===bank ? op : {institution:bank,product,preparation_id:bank,mode:"automatic"};ops.set(bank,item);return {...item,preparation:{job_id:bank,status:"completed",result:{}}};}
 case "progress":if(location.hash==="#submission-ready"){
 return {prepared:{job_id:bank,status:"completed",result:{}},
  preview:{job_id:bank,status:"completed",result:{revision:"teste-analise-"+bank,preview_mode:"official_portal",portal_steps:bank==="galleria"?["Revisão final"]:["/home-financing/lead/step-final"]}},
  draft:bank==="cashme"?{job_id:"rascunho-sintetico",status:"completed",result:{product:"ACQUISITION_SFI",draft_id:"rascunho-sintetico",reviewed_property_owner:"buyer"}}:null,
  submission:{available:true,job:null}};
 }
 if(location.hash==="#outcomes"){
 const data={
  creditas:{status:"failed",result:{verified_fields:["cpf"],field_errors:{city:"Etapa indisponível"}}},
  cashme:{status:"failed",error:"Execução cancelada: aviso de verificação humana"},
  galleria:{status:"completed",result:{verified_fields:["cpf"],portal_steps:["Revisão final"],preview_mode:"official_portal"}}
 };
 return {prepared:{job_id:bank,status:"completed",result:{}},draft:null,preview:{job_id:bank,...data[bank]}};
 }
 return {prepared:{job_id:bank,status:"completed",result:{}},draft:op.draft?{...op.draft,progress:{browser_phase:op.draft_phase}}:null,preview:op.preview_id==="legacy"?{status:"completed",result:{revision:"teste-analise-galleria",preview_mode:"isolated_fixture"}}:op.preview_id?op.preview_error?{status:"failed",error:op.preview_error}: {job_id:op.preview_id,status:"running",created_at:new Date(Date.now()-12000).toISOString(),updated_at:new Date().toISOString(),progress:{browser_phase:"authenticating"}}:null};
 case "validate":return {values:input.values,revision:"teste-"+input.eligibility,pending:Object.fromEntries(fields.filter(f=>f.required&&(!f.when||input.values[f.when[0]]===f.when[1])&&!input.values[f.key]).map(f=>[f.key,"obrigatorio"]))};
 case "ltv":return {analysis_id:"analise-"+bank,results:{[bank]:{status:"within_limit",current_ltv:"0.5"}}};
 case "cashmeDraft":if(!sfi || !input.saveDraft || input.revision!=="teste-"+input.eligibility)throw new Error("Sem autorização.");op.draft_phase="authenticating";op.draft={job_id:"rascunho-sintetico",status:"running"};setTimeout(()=>op.draft_phase="filling",4000);return op.draft;
 case "preview":if(input.revision!=="teste-"+input.eligibility || (product!=="AUTO_EQUITY" && !input.eligibility))throw new Error("A revisão mudou.");op.preview_id=bank;return {};
 case "frame":if(input.job!==op.preview_id&&input.job!==op.draft?.job_id)throw new Error("Outro job.");{
 const canvas=document.createElement("canvas");
 canvas.width=800;canvas.height=340;const context=canvas.getContext("2d");
 context.fillStyle="#f7f6f4";context.fillRect(0,0,800,340);
 context.fillStyle="#fff";context.fillRect(20,24,760,285);
 context.fillStyle="#27272a";context.font="bold 24px sans-serif";
 context.fillText("Navegador sintético da prévia",44,88);
 context.font="18px sans-serif";context.fillText("Sessão de teste · "+bank,44,127);
 return {image:canvas.toDataURL("image/jpeg").split(",")[1],field:bank+"_cpf",at:1};
 }
 default:throw new Error("Ação não esperada no teste: "+action);
 }}
`;
await build({
  stdin: {
    contents: `import React from "react";import {createRoot} from "react-dom/client";import {QueryClient,QueryClientProvider} from "@tanstack/react-query";import {LeadBanking} from "./src/components/LeadBanking";import {BankPortfolioImport} from "./src/components/BankPortfolioImport";import {NextcloudLeadFolder} from "./src/components/NextcloudLeadFolder";createRoot(document.getElementById("root")).render(<QueryClientProvider client={new QueryClient()}>{location.hash==="#portfolio"?<BankPortfolioImport/>:location.hash.startsWith("#documents")?<NextcloudLeadFolder lead="lead-sintetico"/>:<LeadBanking lead="lead-sintetico" summary={{name:"Cliente Sintético", amount:200000, modality:"Crédito com garantia", collateral:"Apartamento"}} documents={[]}/>}</QueryClientProvider>);`,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  jsx: "automatic",
  outfile: path.join(directory, "fixture.js"),
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "offline",
      setup(api) {
        api.onResolve({ filter: /^@\/lib\/bank-integration\/browser$/ }, () => ({
          path: "bank",
          namespace: "test",
        }));
        api.onResolve({ filter: /^@\/integrations\/supabase\/client$/ }, () => ({
          path: "auth",
          namespace: "test",
        }));
        api.onResolve({ filter: /^(?:@\/components\/|\.\/)AdminStepUp$/ }, () => ({
          path: "mfa",
          namespace: "test",
        }));
        api.onLoad({ filter: /.*/, namespace: "test" }, ({ path }) => ({
          contents:
            path === "bank"
              ? fixture
              : path === "mfa"
                ? 'export const AdminStepUp=()=> "Código do autenticador"'
                : 'export const supabase={auth:{mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal1"}})}}}',
        }));
      },
    },
  ],
});
if (process.env.FCC_FIXTURE_CSS)
  await copyFile(process.env.FCC_FIXTURE_CSS, path.join(directory, "fixture.css"));
await writeFile(
  path.join(directory, "index.html"),
  '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="fixture.css"><body style="margin:16px"><div id="root"></div><script src="fixture.js"></script></html>',
);
