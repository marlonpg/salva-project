// Display labels for backend enum values. The enum values themselves are what the API stores.
// (Request statuses are not here: they are managed in the app, see lib/statuses.js.)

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

export const paymentMethodOptions = ["PIX", "TRANSFER", "CASH", "CARD", "BOLETO", "OTHER"];

export const paymentMethodLabels = {
  PIX: "Pix",
  TRANSFER: "Transferência",
  CASH: "Dinheiro",
  CARD: "Cartão",
  BOLETO: "Boleto",
  OTHER: "Outro"
};

export const loginStatusLabels = { PENDING: "Pendente", APPROVED: "Aprovado", REJECTED: "Rejeitado" };
