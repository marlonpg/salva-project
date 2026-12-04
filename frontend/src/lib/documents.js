// Brazilian document numbers (CPF / CNPJ): formatting and check-digit validation.

const onlyDigits = (value) => String(value || "").replace(/\D/g, "");

/** Formats 11 digits as CPF and 14 as CNPJ; anything else (RG, partial input) is returned as typed. */
export function formatDocument(value) {
  const d = onlyDigits(value);
  if (!/^[\d.\-/\s]*$/.test(String(value || ""))) return value;
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return value;
}

function validCpf(d) {
  if (/^(\d)\1{10}$/.test(d)) return false;
  const check = (len) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return check(9) === Number(d[9]) && check(10) === Number(d[10]);
}

function validCnpj(d) {
  if (/^(\d)\1{13}$/.test(d)) return false;
  const check = (len) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, w, i) => acc + Number(d[i]) * w, 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return check(12) === Number(d[12]) && check(13) === Number(d[13]);
}

/**
 * Returns a warning for a number that looks like a CPF/CNPJ but has wrong check digits,
 * or null. RGs and other formats are not judged.
 */
export function documentWarning(value) {
  if (!/^[\d.\-/\s]+$/.test(String(value || "").trim())) return null;
  const d = onlyDigits(value);
  if (d.length === 11 && !validCpf(d)) return "CPF inválido: confira os dígitos.";
  if (d.length === 14 && !validCnpj(d)) return "CNPJ inválido: confira os dígitos.";
  return null;
}
