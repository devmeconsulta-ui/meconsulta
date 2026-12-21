import { useState } from "react";
import { useAuth, type CurrentUser } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { savePhotoSession, type PhotoSession } from "@/lib/prontuarioFotos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

const KEY="meconsulta_workspaces";
type Profile={user:CurrentUser;session:PhotoSession};
function profiles():Profile[]{try{return JSON.parse(sessionStorage.getItem(KEY)||"[]");}catch{return [];}}
function remember(profile:Profile){sessionStorage.setItem(KEY,JSON.stringify([...profiles().filter(p=>p.user.id!==profile.user.id),profile]));}
export function WorkspaceSwitcher({ startVisit=false }: { startVisit?: boolean }){
 const {currentUser}=useAuth();
 const [open,setOpen]=useState(false),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 if(!currentUser||currentUser.isClinicaUser||!["medico","clinica"].includes(currentUser.tipo))return null;
 if(startVisit&&currentUser.tipo!=="clinica")return null;
 const target=currentUser.tipo==="medico"?"clinica":"medico";
 const alternative=profiles().find(p=>p.user.tipo===target&&Date.parse(p.session.expiresAt)>Date.now());
 function activate(profile:Profile){
  const previous=JSON.parse(localStorage.getItem("meconsulta_photo_session")||"null");
  if(previous?.token)remember({user:currentUser!,session:previous});
  remember(profile);savePhotoSession(profile.session);localStorage.setItem("meconsulta_user",JSON.stringify(profile.user));
  window.location.assign(target==="clinica"?"/clinica":startVisit?`/medico/consultas?atender=avulso&clinica=${encodeURIComponent(currentUser!.clinicaId||"")}`:"/medico");
 }
 async function switchProfile(){
  setBusy(true);setError("");
  try{
   if(!alternative){setOpen(true);return;}
   const {data,error}=await supabase.functions.invoke("prontuario-fotos",{body:{action:"session-check"},headers:{"x-photo-session":alternative.session.token}});
   if(error||data?.identity?.userId!==alternative.user.id||data.identity.tipo!==target||data.identity.source!=="usuarios"){
    sessionStorage.setItem(KEY,JSON.stringify(profiles().filter(p=>p.user.id!==alternative.user.id)));setOpen(true);setError("Entre novamente no outro perfil para continuar.");return;
   }
   activate({...alternative,user:{...alternative.user,clinicaId:data.identity.clinicaId || undefined,medicoId:data.identity.medicoId || undefined}});
  }catch{setOpen(true);setError("Não foi possível validar o acesso. Entre novamente.");}finally{setBusy(false);}
 }
 async function connect(e:React.FormEvent){
  e.preventDefault();setBusy(true);setError("");
  try{
   // Do not replace the active token until the other login has succeeded.
   const {data,error}=await supabase.functions.invoke("secure-auth/login",{body:{email:email.trim().toLowerCase(),password}});
   const user=data?.user;
   if(error||!user||data.error)throw Error(data?.error||"E-mail ou senha inválidos.");
   if(user.tipo!==target||user.isClinicaUser||user.deveTrocarSenha||!user.photoSession){
    if(user.photoSession?.token)void supabase.functions.invoke("prontuario-fotos",{body:{action:"logout"},headers:{"x-photo-session":user.photoSession.token}});
    throw Error(user.deveTrocarSenha?"Troque a senha desse perfil pela tela de entrada antes de vinculá-lo.":target==="clinica"?"Use uma conta proprietária da clínica já autorizada.":"Use sua conta de médico.");
   }
   const {photoSession,...account}=user;setPassword("");activate({user:account,session:photoSession});
  }catch(err){setError((err as Error).message);setPassword("");}finally{setBusy(false);}
 }
 return <><Button variant="outline" size="sm" disabled={busy} onClick={switchProfile}>{startVisit?"Atender avulso":target==="clinica"?"Gestão da clínica":"Área médica"}</Button><Dialog open={open} onOpenChange={v=>{if(!busy){setOpen(v);setPassword("");}}}><DialogContent><DialogHeader><DialogTitle>{target==="clinica"?"Acessar gestão da clínica":"Acessar área médica"}</DialogTitle><DialogDescription>{startVisit?"Entre com seu perfil de médico para abrir um atendimento avulso. Depois, use Gestão da clínica para retornar.":"Conecte sua conta existente para alternar entre os dois perfis neste navegador."} As senhas não são salvas. Cada perfil mantém suas próprias permissões.</DialogDescription></DialogHeader><form onSubmit={connect} className="space-y-3"><Label htmlFor="workspace-email">E-mail do outro perfil</Label><Input id="workspace-email" type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required/><Label htmlFor="workspace-password">Senha</Label><Input id="workspace-password" type="password" autoComplete="off" value={password} onChange={e=>setPassword(e.target.value)} required/>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<Button disabled={busy} type="submit">{busy?"Validando…":"Conectar e acessar"}</Button></form></DialogContent></Dialog></>;
}
