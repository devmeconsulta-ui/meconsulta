import { supabase } from "@/integrations/supabase/client";
import { documentDigits, normalizePatientName, normalizePatientPhone, samePatientIdentity, type PatientIdentity } from "@/lib/patientIdentity";
import { photoSessionHeaders } from "@/lib/prontuarioFotos";
import { medicalRequestError } from "@/lib/accountSession";

export async function findExistingPatient(identity: PatientIdentity, clinicaId?: string) {
  const headers=photoSessionHeaders();
  if(!headers["x-photo-session"])throw new Error("Entre novamente para conferir o cadastro do paciente antes de agendar.");
  if(clinicaId){
    const {data,error}=await supabase.functions.invoke("medico-atendimento",{body:{action:"match",clinicaId,patientIdentity:identity},headers});
    if(error||data?.error)throw new Error(await medicalRequestError(error,data));
    return data.patient;
  }
  const fields = "id, nome, telefone, cpf, data_nascimento, endereco, bairro, cidade, estado, created_at, usuario_id";
  const candidates = new Map<string, any>();
  const cpf = documentDigits(identity.cpf);
  if (cpf.length === 11) {
    const formatted = cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
    const { data, error } = await supabase.from("pacientes").select(fields).in("cpf", [cpf, formatted]);
    if (error) throw error;
    data?.forEach(patient => candidates.set(patient.id, patient));
  }
  const firstName = identity.nome.trim().split(/\s+/)[0].replace(/[\\%_]/g, "\\$&");
  if (!firstName) return null;
  const { data, error } = await supabase.from("pacientes").select(fields).ilike("nome", `${firstName}%`).limit(100);
  if (error) throw error;
  data?.forEach(patient => candidates.set(patient.id, patient));
  const matches = [...candidates.values()].filter(patient => samePatientIdentity(patient, identity))
    .sort((a, b) => Number(!!b.usuario_id) - Number(!!a.usuario_id)
      || (a.created_at || "").localeCompare(b.created_at || "") || a.id.localeCompare(b.id));
  if (matches.length) return matches[0];
  const conflicting = [...candidates.values()].some(patient => {
    const sameDocument = cpf.length === 11 && !/^(\d)\1+$/.test(cpf) && documentDigits(patient.cpf) === cpf;
    const phone = normalizePatientPhone(identity.telefone);
    const sameNamePhone = normalizePatientName(patient.nome) === normalizePatientName(identity.nome)
      && phone.length >= 10 && normalizePatientPhone(patient.telefone) === phone;
    return sameDocument || sameNamePhone;
  });
  if (conflicting) throw new Error("Existe um cadastro com dados de identificação divergentes. Confira e selecione o paciente existente antes de agendar.");
  if (data?.length === 100) throw new Error("Refine a busca e selecione o cadastro existente do paciente antes de agendar.");
  return null;
}
