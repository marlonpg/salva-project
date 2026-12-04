// Display labels for backend enum values. The enum values themselves are what the API stores.

export const statusOptions = [
  "DONE",
  "PENDING_PAYMENT",
  "PENDING_PAYMENT_CLIENT",
  "PENDING_PAYMENT_HOSPITAL",
  "PENDING_NF",
  "PENDING_NF_VET"
];

export const statusLabels = {
  DONE: "Concluído",
  PENDING_PAYMENT: "Pagamento pendente",
  PENDING_PAYMENT_CLIENT: "Pagamento pendente (cliente)",
  PENDING_PAYMENT_HOSPITAL: "Pagamento pendente (hospital)",
  PENDING_NF: "NF pendente",
  PENDING_NF_VET: "NF pendente (vet)"
};

export const roleOptions = ["DRIVER", "VETERINARIAN", "REQUESTER", "ASSISTANT"];

export const roleLabels = {
  DRIVER: "Motorista",
  VETERINARIAN: "Veterinário(a)",
  REQUESTER: "Requerente",
  ASSISTANT: "Assistente"
};

export const expenseCategories = ["GASOLINA", "IPVA", "MEDICAMENTOS", "SEGURO", "OXIGENIO", "LIMPEZA", "CELULAR", "CONTADOR", "MATERIAIS", "OUTRO"];

export const categoryLabels = {
  GASOLINA: "Gasolina",
  IPVA: "IPVA",
  MEDICAMENTOS: "Medicamentos",
  SEGURO: "Seguro",
  OXIGENIO: "Oxigênio",
  LIMPEZA: "Limpeza",
  CELULAR: "Celular",
  CONTADOR: "Contador",
  MATERIAIS: "Materiais",
  OUTRO: "Outro"
};

export const expenseTypes = ["UNICO", "MENSAL", "ANUAL"];

export const typeLabels = { UNICO: "Único", MENSAL: "Mensal", ANUAL: "Anual" };

export const loginStatusLabels = { PENDING: "Pendente", APPROVED: "Aprovado", REJECTED: "Rejeitado" };
