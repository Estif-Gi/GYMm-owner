import { useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { Modal } from "./ui";

export function RegisterMember({ gymId, onClose, onCreated }: { gymId: string; onClose: () => void; onCreated: () => void }) {
 const [login,setLogin]=useState("");
 const [displayName,setDisplayName]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [member,setMember]=useState<{memberNumber:string;profile:{displayName:string;phone:string}}>();
 const lock=useRef(false);
 async function submit(e:FormEvent) {
  e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError("");
  try {
   const result=await api.post<{memberNumber:string;profile:{displayName:string;phone:string}}>(`/gyms/${gymId}/members/register`,{login,displayName:displayName.trim()});
   setMember(result);onCreated();
  } catch(e) {
   const code=(e as {code?:string}).code;
   setError(code==="MEMBER_ALREADY_REGISTERED"?"This phone number is already registered as a member of this gym. Find the member in your directory.":code==="GYM_ACCESS_REACTIVATION_REQUIRED"?"This account has inactive gym access. Ask the owner to reactivate it.":errorText(e));
  } finally {lock.current=false;setBusy(false);}
 }
 const input={display:"block",width:"100%",padding:12,border:"1px solid #cbd5e1",borderRadius:10,marginTop:6};
 return <Modal title="Register member without invitation" onClose={()=>{if(!busy)onClose();}}>
 {member?<section style={{display:"grid",gap:16}}><p role="status"><strong>{member.profile.displayName}</strong> is registered.</p><p>Member number <strong>{member.memberNumber}</strong></p><p>Phone number {member.profile.phone}</p><p>You can now record their membership payment and use manual check-in. No invitation or smartphone is required.</p><button type="button" className="button gym-primary-btn" onClick={onClose}>Done</button></section>:<form onSubmit={e=>void submit(e)} style={{display:"grid",gap:16}}>
 <p>For members who do not use the app. Register their name and phone number, then manage payments and check-ins at the front desk.</p>
 <label>Full name<input autoFocus required maxLength={100} autoComplete="name" value={displayName} onChange={e=>setDisplayName(e.target.value)} style={input}/></label>
 <label>Phone number with country code<input required type="tel" autoComplete="tel" placeholder="+251912345678" value={login} onChange={e=>setLogin(e.target.value)} style={input}/></label>
 <p style={{fontSize:13}}>If this phone number already has an account, its existing name and password are kept. Registration does not activate a paid membership.</p>
 {error&&<p role="alert" style={{color:"#b42318"}}>{error}</p>}
 <button type="submit" className="button primary gym-primary-btn" style={{padding:12,borderRadius:10}} disabled={busy||!displayName.trim()||!/^\+[1-9]\d{7,14}$/.test(login.replace(/[\s()-]/g,""))}>{busy?"Registering...":"Register member"}</button>
 </form>}
 </Modal>;
}
