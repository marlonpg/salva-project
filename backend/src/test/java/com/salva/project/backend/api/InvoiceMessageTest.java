package com.salva.project.backend.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.YearMonth;

import org.junit.jupiter.api.Test;

class InvoiceMessageTest {

	private InvoiceService service(String cnpj) {
		return new InvoiceService(null, null, null, null, null, null, null, "America/Sao_Paulo", cnpj);
	}

	@Test
	void monthlyRequestFollowsTheTemplate() {
		String body = service("").requestBody("Maria Souza", YearMonth.of(2026, 12), 8, new BigDecimal("1200.00"));
		assertTrue(body.startsWith("Olá, Maria! Tudo bem?"), body);
		assertTrue(body.contains("fechamento dos serviços de dezembro."), body);
		assertTrue(body.contains("Quantidade de transportes: 8"), body);
		assertTrue(body.contains("Valor total dos serviços: R$ 1.200,00"), body);
		assertTrue(body.contains("Período: 01/12/2026 a 31/12/2026"), body);
		assertTrue(body.contains("contra o nosso CNPJ, no valor de R$ 1.200,00."), body);
		assertTrue(body.endsWith("Equipe Salva."), body);
	}

	@Test
	void quotesTheCnpjWhenConfigured() {
		String body = service("12.345.678/0001-90").requestBody("Ana", YearMonth.of(2026, 2), 1, new BigDecimal("150"));
		assertTrue(body.contains("contra o nosso CNPJ (12.345.678/0001-90), no valor de R$ 150,00."), body);
		assertTrue(body.contains("Período: 01/02/2026 a 28/02/2026"), body);
	}

	@Test
	void monthNamesInPortuguese() {
		assertEquals("março", InvoiceService.monthName(YearMonth.of(2026, 3)));
	}
}
