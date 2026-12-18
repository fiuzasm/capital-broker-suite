// Gera uma página descartável com os componentes reais e transporte sintético offline.
import { build } from "esbuild";
import { writeFile } from "node:fs/promises";
import path from "node:path";

const directory = process.argv[2];
if (!directory) throw new Error("Informe o diretório temporário de saída.");
const fixture = `
const ops = new Map();
const product = location.hash === "#auto" ? "AUTO_EQUITY" : location.hash === "#sfi" ? "REAL_ESTATE_FINANCING" : "HOME_EQUITY";
const field = (key,label,canonical,options={}) => ({
  key,label,type:"text",required:true,options:Object.keys(options),
  form:{key:canonical,label,options}
});
export async function bankCall(input){
 const {action,institution:bank}=input;
 const op=ops.get(bank);
 const sfi=bank==="cashme" && product==="REAL_ESTATE_FINANCING";
 const fields=sfi?[field("credit_amount","Crédito desejado","credit_amount"),field("property_value","Valor do imóvel","property_value")]:[field(bank+"_cpf","CPF","cpf"),field(bank+"_civil","Estado civil","marital_status",bank==="galleria"?{"Casado(a)":"Casado"}:{Casado:"Casado"})];
 if(bank==="galleria")fields.push(field("galleria_responsible","Responsável","galleria_responsible"));
 switch(action){
 case "load":return {product,client:"cliente-sintetico",operations:[...ops.values()],audit:[],transfers:[]};
 case "catalog":return ["creditas","cashme","galleria"].map(id=>({id,products:id==="creditas"?["HOME_EQUITY","AUTO_EQUITY"]:["HOME_EQUITY","REAL_ESTATE_FINANCING"]}));
 case "form":return {fields,documents:[],checklist:{items:[]},defaults:sfi?{property_value:"500000",credit_amount:"200000"}:{cpf:"00000000000"},preview_available:true,sfi_draft_available:sfi,portal_limit:"Prévia de teste"};
 case "saveReview":return {revision:input.revision+1};
 case "prepare":{const item={institution:bank,product,preparation_id:bank,mode:"automatic"};ops.set(bank,item);return item;}
 case "progress":return {prepared:{job_id:bank,status:"completed",result:{}},draft:op.draft?{...op.draft,progress:{browser_phase:op.draft_phase}}:null,preview:op.preview_id?{status:"running"}:null};
 case "validate":return {values:input.values,revision:"teste-"+input.eligibility,pending:Object.fromEntries(fields.filter(f=>!input.values[f.key]).map(f=>[f.key,"obrigatorio"]))};
 case "ltv":return {analysis_id:"analise-"+bank,results:{[bank]:{status:"within_limit",current_ltv:"0.5"}}};
 case "cashmeDraft":if(!sfi || !input.saveDraft || input.revision!=="teste-"+input.eligibility)throw new Error("Sem autorização.");op.draft_phase="authenticating";op.draft={job_id:"rascunho-sintetico",status:"running"};setTimeout(()=>op.draft_phase="filling",4000);return op.draft;
 case "preview":if(input.revision!=="teste-"+input.eligibility || (product!=="AUTO_EQUITY" && !input.eligibility))throw new Error("A revisão mudou.");op.preview_id=bank;return {};
 case "frame":return {image:"",field:bank+"_cpf",at:1};
 default:throw new Error("Ação não esperada no teste: "+action);
 }}
`;
await build({
  stdin: {
    contents: `import React from "react";import {createRoot} from "react-dom/client";import {QueryClient,QueryClientProvider} from "@tanstack/react-query";import {LeadBanking} from "./src/components/LeadBanking";createRoot(document.getElementById("root")).render(<QueryClientProvider client={new QueryClient()}><LeadBanking lead="lead-sintetico" documents={[]}/></QueryClientProvider>);`,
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
        api.onResolve({ filter: /^@\/components\/AdminStepUp$/ }, () => ({
          path: "mfa",
          namespace: "test",
        }));
        api.onLoad({ filter: /.*/, namespace: "test" }, ({ path }) => ({
          contents:
            path === "bank"
              ? fixture
              : path === "mfa"
                ? 'export const AdminStepUp=()=> "Código do autenticador"'
                : 'export const supabase={auth:{mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:location.hash==="#mfa"?"aal1":"aal2"}})}}}',
        }));
      },
    },
  ],
});
await writeFile(
  path.join(directory, "index.html"),
  '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><div id="root"></div><script src="fixture.js"></script></html>',
);
